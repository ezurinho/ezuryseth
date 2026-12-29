'use strict';

// Repo agent: a small autonomous loop for this repository. It has no LLM and
// it is not a chatbot. OBSERVE reads the real repo checks, DECIDE ranks the
// safe actions with rules and the learned success rate, ACT applies the best
// one, and LEARN saves the outcome in .agent/memory.json so the next choice is
// better. An action that fails twice in a row for the same context is left
// alone until it works again.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const MEMORY_REL = path.join('.agent', 'memory.json');
const TEST_CACHE_REL = path.join('.agent', 'test-cache.json');
const MEMORY_VERSION = 1;
const HISTORY_CAP = 200;
const TEST_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const RENDER_TOLERANCE_MS = 60 * 1000;
const TEST_TIMEOUT_MS = 10 * 60 * 1000;
const RENDER_TIMEOUT_MS = 15 * 60 * 1000;
const LINT_TIMEOUT_MS = 2 * 60 * 1000;
const CHANGELOG_NOTE_LIMIT = 3;

const KIND_LABELS = {
  sync_version_consistency: 'sync version consistency',
  sync_short_changelog: 'sync the short changelog',
  repair_memory_file: 'repair the agent memory',
  fix_lint_issues: 'auto-fix lint findings',
  refresh_test_cache: 'refresh the test cache',
  refresh_renders: 'rebuild the page renders',
};

const TEST_SOURCES = [
  'main.js',
  'preload.js',
  'package.json',
  'eslint.config.js',
  'src',
  'renderer',
  'scripts',
  'test',
  'tools/check-english.js',
  'tools/check-readme.js',
];

const RENDER_SOURCES = [
  'renderer',
  'tools/render-pages.js',
];

function resolveRoot(options = {}) {
  return options && options.root ? path.resolve(options.root) : ROOT;
}

function memoryPathFor(root) {
  return path.join(root, MEMORY_REL);
}

function testCachePathFor(root) {
  return path.join(root, TEST_CACHE_REL);
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function readJson(file, fallback = null) {
  const text = readText(file);
  if (text === null) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function writeFileAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  fs.writeFileSync(temp, text, 'utf8');
  try {
    fs.renameSync(temp, file);
  } catch (error) {
    try { fs.rmSync(temp, { force: true }); } catch { /* best effort */ }
    throw error;
  }
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function emptyMemory() {
  return { version: MEMORY_VERSION, stats: {}, blocked: [], history: [] };
}

function normalizeMemory(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.version !== MEMORY_VERSION) return null;
  if (!raw.stats || typeof raw.stats !== 'object' || Array.isArray(raw.stats)) return null;
  const stats = {};
  for (const [kind, value] of Object.entries(raw.stats)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const wins = Number(value.wins);
    const losses = Number(value.losses);
    const tries = Number(value.tries);
    if (!Number.isFinite(wins) || !Number.isFinite(losses) || !Number.isFinite(tries)) return null;
    if (wins < 0 || losses < 0 || tries < 0) return null;
    stats[kind] = {
      wins,
      losses,
      tries,
      last: typeof value.last === 'string' ? value.last : null,
    };
  }
  if (!Array.isArray(raw.blocked)) return null;
  const blocked = [];
  for (const item of raw.blocked) {
    if (!item || typeof item !== 'object') return null;
    if (typeof item.kind !== 'string' || typeof item.context !== 'string') return null;
    blocked.push({
      kind: item.kind,
      context: item.context,
      failures: Number(item.failures) || 0,
      since: typeof item.since === 'string' ? item.since : null,
    });
  }
  if (!Array.isArray(raw.history)) return null;
  const history = [];
  for (const item of raw.history) {
    if (!item || typeof item !== 'object') return null;
    if (typeof item.kind !== 'string' || typeof item.ts !== 'string') return null;
    history.push({
      ts: item.ts,
      kind: item.kind,
      context: typeof item.context === 'string' ? item.context : '',
      score: Number(item.score) || 0,
      ok: item.ok === true,
      detail: typeof item.detail === 'string' ? item.detail : '',
    });
  }
  return { version: MEMORY_VERSION, stats, blocked, history: history.slice(-HISTORY_CAP) };
}

function inspectMemory(file) {
  if (!fs.existsSync(file)) {
    return { exists: false, valid: true, memory: emptyMemory(), detail: 'no memory file yet' };
  }
  const text = readText(file);
  if (text === null) {
    return { exists: true, valid: false, memory: emptyMemory(), detail: 'memory file cannot be read' };
  }
  try {
    const parsed = JSON.parse(text);
    const memory = normalizeMemory(parsed);
    if (!memory) {
      return { exists: true, valid: false, memory: emptyMemory(), detail: 'memory file has an unexpected shape' };
    }
    return { exists: true, valid: true, memory, detail: 'memory file is valid' };
  } catch (error) {
    return { exists: true, valid: false, memory: emptyMemory(), detail: `memory file is not valid JSON: ${error.message}` };
  }
}

function loadMemory(options = {}) {
  return inspectMemory(memoryPathFor(resolveRoot(options))).memory;
}

function loadValidMemory(file) {
  const state = inspectMemory(file);
  return state.exists && state.valid ? state.memory : null;
}

function rateFor(stats, kind) {
  const entry = (stats && stats[kind]) || { wins: 0, losses: 0 };
  return (entry.wins + 1) / (entry.wins + entry.losses + 2);
}

function scoreFor(base, rate) {
  return round4(base * (0.25 + 0.75 * rate));
}

function rate(kind, memoryOrOptions) {
  let memory;
  if (memoryOrOptions && typeof memoryOrOptions === 'object' && memoryOrOptions.stats) {
    memory = normalizeMemory(memoryOrOptions) || emptyMemory();
  } else {
    memory = loadMemory(memoryOrOptions || {});
  }
  return rateFor(memory.stats, kind);
}

function hit_rate(memoryOrOptions) {
  let memory;
  if (memoryOrOptions && typeof memoryOrOptions === 'object' && memoryOrOptions.stats) {
    memory = normalizeMemory(memoryOrOptions) || emptyMemory();
  } else {
    memory = loadMemory(memoryOrOptions || {});
  }
  let wins = 0;
  let tries = 0;
  for (const entry of Object.values(memory.stats)) {
    wins += entry.wins;
    tries += entry.tries;
  }
  return tries > 0 ? round4(wins / tries) : 0;
}

function summarizeMemory(memory) {
  let wins = 0;
  let tries = 0;
  const perKind = {};
  for (const [kind, entry] of Object.entries(memory.stats)) {
    wins += entry.wins;
    tries += entry.tries;
    perKind[kind] = {
      wins: entry.wins,
      losses: entry.losses,
      tries: entry.tries,
      rate: round4(rateFor(memory.stats, kind)),
      last: entry.last || null,
    };
  }
  const lastEntry = memory.history.length ? memory.history[memory.history.length - 1] : null;
  return {
    hit_rate: tries > 0 ? round4(wins / tries) : 0,
    wins,
    tries,
    per_kind: perKind,
    blocked: memory.blocked.map((entry) => ({ ...entry })),
    last: lastEntry ? { ...lastEntry } : null,
    history_count: memory.history.length,
  };
}

function reportLine(label, memory) {
  const summary = summarizeMemory(memory);
  const percent = Math.round(summary.hit_rate * 100);
  return `agent: ${label || 'nothing to do'} · hit rate ${percent}% (${summary.wins}/${summary.tries}) · ${summary.blocked.length} blocked`;
}

function repoSlug(pkg) {
  const url = String((pkg && pkg.repository && pkg.repository.url) || '');
  const match = url.match(/github\.com\/([^/]+)\/([^/.]+)/i);
  return match ? `${match[1]}/${match[2]}` : 'ezurinho/ezuryseth';
}

function newestChangelogBullets(changelog) {
  const lines = String(changelog || '').replace(/\r\n/g, '\n').split('\n');
  const bullets = [];
  let started = false;
  for (const line of lines) {
    if (/^##\s+/.test(line)) {
      if (started) break;
      started = true;
      continue;
    }
    if (!started) continue;
    const match = line.match(/^\s*[-*]\s+(.+)$/);
    if (match) {
      bullets.push(match[1]
        .replace(/\*\*/g, '')
        .replace(/`/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase());
    }
  }
  return bullets;
}

function readShortChangelog(root) {
  const source = readText(path.join(root, 'renderer', 'app.js'));
  if (source === null) return { ok: false, notes: null, detail: 'renderer/app.js is missing' };
  const match = source.match(/const CURRENT_CHANGELOG = \[([\s\S]*?)\];/);
  if (!match) return { ok: false, notes: null, detail: 'renderer/app.js has no CURRENT_CHANGELOG' };
  try {
    const notes = vm.runInNewContext(`[${match[1]}]`, {});
    if (!Array.isArray(notes)) return { ok: false, notes: null, detail: 'CURRENT_CHANGELOG is not an array' };
    return { ok: true, notes: notes.map((note) => String(note)), detail: '' };
  } catch (error) {
    return { ok: false, notes: null, detail: `CURRENT_CHANGELOG cannot be read: ${error.message}` };
  }
}

function checkVersionConsistency(root, pkg) {
  const version = String(pkg.version || '');
  const mismatches = [];
  const lock = readJson(path.join(root, 'package-lock.json'), null);
  const lockVersion = lock && lock.version;
  const rootPackageVersion = lock && lock.packages && lock.packages[''] && lock.packages[''].version;
  if (!lock || lockVersion !== version || rootPackageVersion !== version) mismatches.push('package-lock.json');

  const readme = readText(path.join(root, 'README.md'));
  const readmeCurrent = readme ? (readme.match(/Current local build: \*\*(\d+\.\d+\.\d+)\*\*/) || [])[1] : null;
  const readmeTag = readme ? (readme.match(/releases\/tag\/v(\d+\.\d+\.\d+)/) || [])[1] : null;
  const readmeArtifacts = readme
    ? [...readme.matchAll(/`(Ezuryseth-[A-Za-z]+-(\d+\.\d+\.\d+)\.exe)`/g)].map((match) => match[2])
    : [];
  const readmeOk = Boolean(readme)
    && readmeCurrent === version
    && readmeTag === version
    && readmeArtifacts.length >= 2
    && readmeArtifacts.every((value) => value === version);
  if (!readmeOk) mismatches.push('README.md');

  const changelog = readText(path.join(root, 'CHANGELOG.md'));
  const heading = changelog ? (changelog.match(/^##\s+(\d+\.\d+\.\d+)(?:\s+-\s+.*)?$/m) || [])[1] : null;
  if (!changelog || heading !== version) mismatches.push('CHANGELOG.md');

  if (!version) {
    return { name: 'version_consistency', ok: false, detail: 'mismatch: package.json (no version)' };
  }
  if (!mismatches.length) {
    return {
      name: 'version_consistency',
      ok: true,
      detail: `package.json, package-lock.json, README.md and CHANGELOG.md agree on ${version}`,
    };
  }
  return {
    name: 'version_consistency',
    ok: false,
    detail: `mismatch: ${mismatches.join(', ')} (package.json is ${version})`,
  };
}

function checkShortChangelog(root) {
  const changelog = readText(path.join(root, 'CHANGELOG.md'));
  if (changelog === null) {
    return { name: 'short_changelog', ok: false, detail: 'CHANGELOG.md is missing' };
  }
  const expected = newestChangelogBullets(changelog).slice(0, CHANGELOG_NOTE_LIMIT);
  if (!expected.length) {
    return { name: 'short_changelog', ok: false, detail: 'CHANGELOG.md has no bullets in the newest section' };
  }
  const current = readShortChangelog(root);
  if (!current.ok) {
    return { name: 'short_changelog', ok: false, detail: current.detail };
  }
  const same = JSON.stringify(current.notes) === JSON.stringify(expected);
  if (same) {
    return { name: 'short_changelog', ok: true, detail: 'the short changelog in renderer/app.js matches CHANGELOG.md' };
  }
  return {
    name: 'short_changelog',
    ok: false,
    detail: 'mismatch: renderer/app.js short changelog is out of date with CHANGELOG.md',
  };
}

function checkEnglish(root) {
  try {
    const gate = require('../tools/check-english.js');
    const findings = gate.check(root);
    if (findings.length === 0) {
      return { name: 'english', ok: true, detail: 'all copy files are clean English' };
    }
    return {
      name: 'english',
      ok: false,
      detail: `${findings.length} finding(s): ${findings[0]}`,
    };
  } catch (error) {
    return { name: 'english', ok: false, detail: `english check failed: ${error.message}` };
  }
}

function helpFlagsFromMain(root) {
  const source = readText(path.join(root, 'main.js'));
  const flags = new Set();
  if (!source) return flags;
  const start = source.indexOf("console.log('Options:')");
  if (start === -1) return flags;
  const end = source.indexOf('process.exit(0);', start);
  const block = source.slice(start, end === -1 ? undefined : end);
  for (const match of block.matchAll(/--([a-z][a-z0-9-]*)/g)) flags.add(match[1]);
  return flags;
}

function checkReadmeTruth(root, pkg) {
  const readme = readText(path.join(root, 'README.md'));
  if (readme === null) {
    return { name: 'readme_truth', ok: false, detail: 'README.md is missing' };
  }
  const failures = [];
  const scripts = pkg.scripts || {};
  const missingScripts = [...readme.matchAll(/npm run ([a-z][a-z0-9:-]*)/g)]
    .map((match) => match[1])
    .filter((name) => !scripts[name]);
  if (missingScripts.length) failures.push(`missing npm scripts: ${missingScripts.join(', ')}`);

  const accepted = helpFlagsFromMain(root);
  const documented = new Set([...readme.matchAll(/(?<![\w-])--([a-z][a-z0-9-]*)/g)].map((match) => match[1]));
  const missingFlags = [...accepted].filter((flag) => !documented.has(flag));
  const extraFlags = [...documented].filter((flag) => !accepted.has(flag));
  if (missingFlags.length) failures.push(`README misses flags: ${missingFlags.map((flag) => `--${flag}`).join(', ')}`);
  if (extraFlags.length) failures.push(`README names unknown flags: ${extraFlags.map((flag) => `--${flag}`).join(', ')}`);

  const folder = readme.match(/%APPDATA%\\([A-Za-z0-9]+)/);
  const product = pkg.build && pkg.build.productName;
  if (!folder || folder[1] !== product) failures.push('README data folder does not match productName');
  if (!readme.includes('SHA256SUMS.txt')) failures.push('README does not name SHA256SUMS.txt');

  if (!failures.length) {
    return { name: 'readme_truth', ok: true, detail: `${accepted.size} flags, npm scripts and data folder agree` };
  }
  return { name: 'readme_truth', ok: false, detail: failures.join('; ') };
}

function nodeCommand(extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  // Inside Electron, process.execPath is electron.exe. The switch below makes
  // it run as plain Node, so the child scripts stay hidden and headless.
  if (process.versions && process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1';
  return { command: process.execPath, env };
}

function eslintBin() {
  try {
    const api = require.resolve('eslint');
    const bin = path.resolve(path.dirname(api), '..', 'bin', 'eslint.js');
    return fs.existsSync(bin) ? bin : null;
  } catch {
    return null;
  }
}

function eslintCachePath(root) {
  if (path.resolve(root) === ROOT) {
    return path.join(os.tmpdir(), 'ezuryseth-repo-agent-eslint-cache.json');
  }
  const hash = Buffer.from(path.resolve(root)).toString('hex').slice(0, 24);
  return path.join(os.tmpdir(), `ezuryseth-repo-agent-eslint-${hash}.json`);
}

function runEslint(root, args, timeoutMs = LINT_TIMEOUT_MS) {
  const bin = eslintBin();
  if (!bin) return { ok: false, results: null, detail: 'eslint is not installed (run npm ci)' };
  const { command, env } = nodeCommand();
  const result = spawnSync(command, [bin, '.', '--format', 'json', ...args], {
    cwd: root,
    env,
    encoding: 'utf8',
    windowsHide: true,
    timeout: timeoutMs,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.error) return { ok: false, results: null, detail: `eslint did not run: ${result.error.message}` };
  let results;
  try {
    results = JSON.parse(String(result.stdout || ''));
  } catch {
    const tail = String(result.stderr || result.stdout || '').trim().split('\n').slice(-2).join(' ');
    return { ok: false, results: null, detail: `eslint printed no JSON report (exit ${result.status}): ${tail || 'no output'}` };
  }
  if (!Array.isArray(results)) {
    return { ok: false, results: null, detail: 'eslint printed an unexpected report' };
  }
  return { ok: true, results, status: result.status, detail: '' };
}

function lintSummary(results) {
  let errors = 0;
  let warnings = 0;
  let first = '';
  for (const file of results) {
    errors += Number(file.errorCount) || 0;
    warnings += Number(file.warningCount) || 0;
    if (!first && Array.isArray(file.messages)) {
      const message = file.messages.find((entry) => entry.severity === 2);
      if (message) {
        first = `${path.basename(file.filePath)}:${message.line} ${message.ruleId || message.message}`;
      }
    }
  }
  return { errors, warnings, first };
}

function checkLint(root, options) {
  if (options && options.lint === false) {
    return { name: 'lint', ok: true, detail: 'lint skipped by option' };
  }
  const run = runEslint(root, ['--cache', '--cache-location', eslintCachePath(root)]);
  if (!run.ok) {
    return { name: 'lint', ok: false, detail: run.detail };
  }
  const summary = lintSummary(run.results);
  if (summary.errors === 0) {
    const warningNote = summary.warnings ? ` · ${summary.warnings} warning(s)` : '';
    return { name: 'lint', ok: true, detail: `eslint is clean${warningNote}` };
  }
  return {
    name: 'lint',
    ok: false,
    detail: `${summary.errors} lint error(s)${summary.first ? `: ${summary.first}` : ''}`,
  };
}

function listFilesRecursive(folder) {
  const found = [];
  let entries;
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      found.push(...listFilesRecursive(full));
    } else if (entry.isFile()) {
      found.push(full);
    }
  }
  return found;
}

function newestMtime(root, relatives, filter) {
  let newest = 0;
  let newestFile = '';
  for (const relative of relatives) {
    const full = path.join(root, relative);
    let stat;
    try {
      stat = fs.statSync(full);
    } catch {
      continue;
    }
    const files = stat.isDirectory() ? listFilesRecursive(full) : [full];
    for (const file of files) {
      if (filter && !filter(file)) continue;
      try {
        const mtime = fs.statSync(file).mtimeMs;
        if (mtime > newest) {
          newest = mtime;
          newestFile = path.relative(root, file).split(path.sep).join('/');
        }
      } catch { /* skip unreadable file */ }
    }
  }
  return { newest, newestFile };
}

function readTests(root) {
  const cachePath = testCachePathFor(root);
  const cache = readJson(cachePath, null);
  const source = newestMtime(root, TEST_SOURCES, (file) => /\.(js|mjs|cjs|json|html|css)$/.test(file));
  if (!cache || typeof cache.total !== 'number') {
    return {
      tests: { total: 0, passed: 0, failed: 0, skipped: 0, command: 'npm test' },
      cache: null,
      check: { name: 'tests', ok: false, detail: 'no saved test result yet (run the agent once to fill the cache)' },
    };
  }
  const ts = Date.parse(cache.ts);
  const staleBySource = Number.isFinite(ts) && source.newest > ts + 1000;
  const staleByAge = !Number.isFinite(ts) || (Date.now() - ts) > TEST_CACHE_TTL_MS;
  const failed = Number(cache.failed) || 0;
  const tests = {
    total: Number(cache.total) || 0,
    passed: Number(cache.passed) || 0,
    failed,
    skipped: Number(cache.skipped) || 0,
    command: cache.command || 'npm test',
    cached: true,
    ran_at: cache.ts || null,
  };
  let check;
  if (failed > 0) {
    const names = Array.isArray(cache.failedTests) && cache.failedTests.length
      ? ` (${cache.failedTests.slice(0, 3).join('; ')})`
      : '';
    check = { name: 'tests', ok: false, detail: `tests failing: ${failed} of ${tests.total}${names}` };
  } else if (staleBySource) {
    check = { name: 'tests', ok: false, detail: `test result is stale: ${source.newestFile || 'a source file'} changed after the last run` };
  } else if (staleByAge) {
    check = { name: 'tests', ok: false, detail: `test result is stale: last run ${cache.ts || 'unknown'}` };
  } else {
    check = {
      name: 'tests',
      ok: true,
      detail: `${tests.passed} pass · ${tests.skipped} skipped · 0 fail (${tests.total} tests)`,
    };
  }
  return { tests, cache, check };
}

function readRenders(root) {
  const renderFolder = path.join(root, 'docs', 'renders');
  let renders = [];
  try {
    renders = fs.readdirSync(renderFolder).filter((name) => name.endsWith('.png'));
  } catch {
    renders = [];
  }
  const renderMtime = newestMtime(root, ['docs/renders'], (file) => file.endsWith('.png'));
  const source = newestMtime(root, RENDER_SOURCES, (file) => /\.(js|html|css)$/.test(file));
  if (!renders.length) {
    return { check: { name: 'renders_fresh', ok: false, detail: 'no renders in docs/renders' }, count: 0 };
  }
  const stale = source.newest > renderMtime.newest + RENDER_TOLERANCE_MS;
  if (stale) {
    return {
      check: {
        name: 'renders_fresh',
        ok: false,
        detail: `renders are older than ${source.newestFile || 'the renderer'} (${renders.length} images)`,
      },
      count: renders.length,
    };
  }
  return {
    check: { name: 'renders_fresh', ok: true, detail: `${renders.length} renders match the renderer` },
    count: renders.length,
  };
}

function readDeps(root, pkg) {
  const declared = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  const names = Object.keys(declared);
  const lock = readJson(path.join(root, 'package-lock.json'), null);
  let missing = 0;
  let pinned = 0;
  for (const name of names) {
    const spec = String(declared[name] || '').trim();
    if (/^\d+\.\d+\.\d+/.test(spec)) pinned += 1;
    if (!lock || !lock.packages || !lock.packages[`node_modules/${name}`]) missing += 1;
  }
  return { missing, outdated: 0, pinned };
}

function readCi(root, pkg, options) {
  const folder = path.join(root, '.github', 'workflows');
  let workflows = [];
  try {
    workflows = fs.readdirSync(folder).filter((name) => /\.ya?ml$/.test(name)).sort();
  } catch {
    workflows = [];
  }
  const slug = repoSlug(pkg);
  let state = 'unknown';
  let last = null;
  let detail = workflows.length ? `${workflows.length} workflow file(s) present` : 'no workflow files';
  const enabled = (!options || options.ci !== false) && workflows.length > 0 && Boolean(pkg && pkg.repository);
  if (enabled) {
    try {
      const result = spawnSync(
        'gh',
        ['run', 'list', '--repo', slug, '--limit', '1', '--json', 'conclusion,status,headSha,workflowName'],
        { encoding: 'utf8', windowsHide: true, timeout: 4000 }
      );
      if (!result.error && result.status === 0 && String(result.stdout || '').trim()) {
        const runs = JSON.parse(result.stdout);
        if (Array.isArray(runs) && runs.length) {
          const run = runs[0];
          last = {
            workflow: run.workflowName || '',
            status: run.status || '',
            conclusion: run.conclusion || '',
            headSha: run.headSha || '',
          };
          if (run.status && run.status !== 'completed') state = 'pending';
          else if (run.conclusion === 'success') state = 'success';
          else if (run.conclusion === 'failure') state = 'failure';
          detail = `${last.workflow}: ${last.conclusion || last.status || 'unknown'}`;
        }
      }
    } catch {
      state = 'unknown';
    }
  }
  return { state, workflows, last, detail };
}

function observe(options = {}) {
  const root = resolveRoot(options);
  const pkg = readJson(path.join(root, 'package.json'), {}) || {};
  const version = typeof pkg.version === 'string' ? pkg.version : '';
  const memoryFile = memoryPathFor(root);
  const memoryState = inspectMemory(memoryFile);
  const testsState = readTests(root);
  const renders = readRenders(root);

  const checks = [
    checkVersionConsistency(root, pkg),
    checkShortChangelog(root),
    checkEnglish(root),
    checkReadmeTruth(root, pkg),
    checkLint(root, options),
    testsState.check,
    renders.check,
    {
      name: 'memory_valid',
      ok: memoryState.valid,
      detail: memoryState.detail,
    },
  ];

  const errors = [];
  for (const entry of memoryState.memory.history) {
    if (!entry.ok) errors.push(`${entry.kind} (${entry.context}): ${entry.detail}`);
  }
  if (testsState.cache && Array.isArray(testsState.cache.failedTests)) {
    for (const name of testsState.cache.failedTests) errors.push(`test failed: ${name}`);
  }

  return {
    version,
    tests: testsState.tests,
    checks,
    ci: readCi(root, pkg, options),
    errors: errors.slice(-10),
    deps: readDeps(root, pkg),
    timestamp: new Date().toISOString(),
  };
}

function decide(observation, options = {}) {
  const memory = options.memory
    ? (normalizeMemory(options.memory) || emptyMemory())
    : loadMemory(options);
  const stats = memory.stats;
  const checks = new Map((observation && observation.checks ? observation.checks : []).map((check) => [check.name, check]));
  const version = (observation && observation.version) || '';
  const candidates = [];

  const add = (kind, context, title, reason, base, expected) => {
    candidates.push({
      id: `${kind}:${context}`,
      kind,
      context,
      title,
      reason,
      base,
      score: scoreFor(base, rateFor(stats, kind)),
      expected,
    });
  };

  const versionCheck = checks.get('version_consistency');
  if (versionCheck && !versionCheck.ok) {
    const detail = String(versionCheck.detail || '');
    if (detail.includes('package-lock.json')) {
      add(
        'sync_version_consistency',
        'package-lock.json',
        'sync package-lock version',
        `package-lock.json does not match package.json ${version}`,
        0.95,
        `package-lock.json reads ${version}`
      );
    }
    if (detail.includes('README.md')) {
      add(
        'sync_version_consistency',
        'README.md',
        'sync README version',
        `README.md does not match package.json ${version}`,
        0.92,
        `README.md current build, release link and artifacts read ${version}`
      );
    }
  }

  const shortCheck = checks.get('short_changelog');
  if (shortCheck && !shortCheck.ok) {
    add(
      'sync_short_changelog',
      'renderer/app.js',
      'sync the short changelog',
      'the short changelog in renderer/app.js is out of date with CHANGELOG.md',
      0.88,
      'renderer/app.js lists the newest CHANGELOG lines'
    );
  }

  const memoryCheck = checks.get('memory_valid');
  if (memoryCheck && !memoryCheck.ok) {
    add(
      'repair_memory_file',
      '.agent/memory.json',
      'repair the agent memory',
      String(memoryCheck.detail || 'the agent memory file is not valid'),
      0.9,
      '.agent/memory.json is valid again'
    );
  }

  const lintCheck = checks.get('lint');
  if (lintCheck && !lintCheck.ok) {
    add(
      'fix_lint_issues',
      'eslint',
      'auto-fix lint findings',
      String(lintCheck.detail || 'eslint reported errors'),
      0.72,
      'eslint reports no errors'
    );
  }

  const testsCheck = checks.get('tests');
  if (testsCheck && !testsCheck.ok) {
    const failing = /failing/.test(String(testsCheck.detail || ''));
    add(
      'refresh_test_cache',
      'npm test',
      'refresh the test cache',
      String(testsCheck.detail || 'the test result is missing or stale'),
      failing ? 0.62 : 0.5,
      'npm test passes and .agent/test-cache.json is fresh'
    );
  }

  const rendersCheck = checks.get('renders_fresh');
  if (rendersCheck && !rendersCheck.ok) {
    add(
      'refresh_renders',
      'docs/renders',
      'rebuild the page renders',
      String(rendersCheck.detail || 'docs/renders is out of date'),
      0.38,
      'docs/renders matches the renderer'
    );
  }

  candidates.sort((left, right) => (
    right.score - left.score
    || right.base - left.base
    || left.kind.localeCompare(right.kind)
    || left.context.localeCompare(right.context)
  ));
  return candidates;
}

function actSyncVersion(root, context, dryRun) {
  const pkg = readJson(path.join(root, 'package.json'), {}) || {};
  const version = typeof pkg.version === 'string' ? pkg.version : '';
  if (!version) return { ok: false, changed: false, detail: 'package.json is missing or has no version' };
  if (context === 'package-lock.json') {
    const file = path.join(root, 'package-lock.json');
    const lock = readJson(file, null);
    if (!lock) return { ok: false, changed: false, detail: 'package-lock.json is missing or not valid JSON' };
    let changed = false;
    if (lock.version !== version) { lock.version = version; changed = true; }
    if (lock.packages && lock.packages[''] && lock.packages[''].version !== version) {
      lock.packages[''].version = version;
      changed = true;
    }
    if (!changed) return { ok: true, changed: false, detail: `package-lock.json already matches ${version}` };
    if (!dryRun) writeFileAtomic(file, `${JSON.stringify(lock, null, 2)}\n`);
    return {
      ok: true,
      changed: true,
      detail: `${dryRun ? 'would set' : 'set'} package-lock.json to ${version}`,
    };
  }
  if (context === 'README.md') {
    const file = path.join(root, 'README.md');
    const before = readText(file);
    if (before === null) return { ok: false, changed: false, detail: 'README.md is missing' };
    const slug = repoSlug(pkg).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let text = before;
    text = text.replace(/(Current local build: \*\*)\d+\.\d+\.\d+(\*\*)/, `$1${version}$2`);
    text = text.replace(
      new RegExp(`(\\[)\\d+\\.\\d+\\.\\d+(\\]\\(https://github\\.com/${slug}/releases/tag/v)\\d+\\.\\d+\\.\\d+(\\))`),
      `$1${version}$2${version}$3`
    );
    text = text.replace(/`(Ezuryseth-[A-Za-z]+-)\d+\.\d+\.\d+(\.exe)`/g, `\`$1${version}$2\``);
    if (text === before) return { ok: true, changed: false, detail: `README.md already matches ${version}` };
    if (!dryRun) writeFileAtomic(file, text);
    return {
      ok: true,
      changed: true,
      detail: `${dryRun ? 'would set' : 'set'} README.md to ${version}`,
    };
  }
  return { ok: false, changed: false, detail: `unknown version context: ${context || '(none)'}` };
}

function actSyncShortChangelog(root, dryRun) {
  const changelog = readText(path.join(root, 'CHANGELOG.md'));
  if (changelog === null) return { ok: false, changed: false, detail: 'CHANGELOG.md is missing' };
  const expected = newestChangelogBullets(changelog).slice(0, CHANGELOG_NOTE_LIMIT);
  if (!expected.length) return { ok: false, changed: false, detail: 'CHANGELOG.md has no bullets in the newest section' };
  const file = path.join(root, 'renderer', 'app.js');
  const source = readText(file);
  if (source === null) return { ok: false, changed: false, detail: 'renderer/app.js is missing' };
  const pattern = /const CURRENT_CHANGELOG = \[[\s\S]*?\];/;
  const match = source.match(pattern);
  if (!match) return { ok: false, changed: false, detail: 'renderer/app.js has no CURRENT_CHANGELOG' };
  const lines = expected.map((note) => `  ${JSON.stringify(note)},`).join('\n');
  const block = `const CURRENT_CHANGELOG = [\n${lines}\n];`;
  if (match[0] === block) {
    return { ok: true, changed: false, detail: 'renderer/app.js short changelog already matches CHANGELOG.md' };
  }
  if (!dryRun) writeFileAtomic(file, source.replace(pattern, block));
  return {
    ok: true,
    changed: true,
    detail: `${dryRun ? 'would sync' : 'synced'} renderer/app.js with the ${expected.length} newest CHANGELOG line(s)`,
  };
}

function actRepairMemory(root, dryRun) {
  const file = memoryPathFor(root);
  if (!fs.existsSync(file)) {
    return { ok: true, changed: false, detail: 'no memory file to repair' };
  }
  const state = inspectMemory(file);
  if (state.valid) {
    return { ok: true, changed: false, detail: '.agent/memory.json is already valid' };
  }
  const raw = readText(file);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const archive = path.join(path.dirname(file), `memory.archive-${stamp}.json`);
  if (!dryRun) {
    if (raw !== null) writeFileAtomic(archive, raw);
    writeFileAtomic(file, `${JSON.stringify(emptyMemory(), null, 2)}\n`);
  }
  return {
    ok: true,
    changed: true,
    detail: `${dryRun ? 'would archive' : 'archived'} the broken memory file and started fresh`,
  };
}

function actFixLint(root, dryRun) {
  if (dryRun) {
    const run = runEslint(root, ['--fix-dry-run']);
    if (!run.ok) return { ok: false, changed: false, detail: run.detail };
    const summary = lintSummary(run.results);
    const changedFiles = run.results.filter((entry) => typeof entry.output === 'string').length;
    const ok = summary.errors === 0;
    return {
      ok,
      changed: changedFiles > 0,
      detail: ok
        ? `would auto-fix ${changedFiles} file(s) and leave eslint clean`
        : `would auto-fix ${changedFiles} file(s) but ${summary.errors} lint error(s) would remain`,
    };
  }
  const run = runEslint(root, ['--fix', '--cache', '--cache-location', eslintCachePath(root)]);
  if (!run.ok) return { ok: false, changed: false, detail: run.detail };
  const summary = lintSummary(run.results);
  const changedFiles = run.results.filter((entry) => typeof entry.output === 'string').length;
  const ok = summary.errors === 0;
  return {
    ok,
    changed: changedFiles > 0,
    detail: ok
      ? (changedFiles > 0 ? `fixed ${changedFiles} file(s) · eslint is clean` : 'eslint is already clean')
      : `${summary.errors} lint error(s) remain after auto-fix${summary.first ? `: ${summary.first}` : ''}`,
  };
}

function parseTapSummary(output) {
  const text = String(output || '');
  const pick = (name) => {
    const match = text.match(new RegExp(`^# ${name} (\\d+)\\s*$`, 'm'));
    return match ? Number(match[1]) : null;
  };
  const total = pick('tests');
  const passed = pick('pass');
  const failed = pick('fail');
  const skipped = pick('skipped');
  if (total === null || passed === null || failed === null) return null;
  const failedTests = [];
  for (const line of text.split('\n')) {
    const match = line.match(/^not ok \d+ - (.+?)(?: # .*)?$/);
    if (match) failedTests.push(match[1].trim());
  }
  return { total, passed, failed, skipped: skipped === null ? 0 : skipped, failedTests };
}

function unitTestFiles(root) {
  const folder = path.join(root, 'test');
  let names = [];
  try {
    names = fs.readdirSync(folder);
  } catch {
    names = [];
  }
  return names
    .filter((name) => name.endsWith('.test.js')
      && !name.endsWith('.browser.test.js')
      && name !== 'e2e-packaged.test.js')
    .sort()
    .map((name) => path.join('test', name));
}

function actRefreshTestCache(root, dryRun) {
  if (dryRun) {
    return { ok: true, changed: true, detail: 'would run npm test and save .agent/test-cache.json' };
  }
  const files = unitTestFiles(root);
  if (!files.length) return { ok: false, changed: false, detail: 'no unit test files found in test/' };
  const { command, env: baseEnv } = nodeCommand();
  const env = { ...baseEnv };
  // Node skips nested runs when NODE_TEST_CONTEXT is set (for example when
  // the agent runs inside a test process). A fresh run needs a clean env.
  delete env.NODE_TEST_CONTEXT;
  const started = Date.now();
  const result = spawnSync(command, ['--test', '--test-reporter=tap', ...files], {
    cwd: root,
    env,
    encoding: 'utf8',
    windowsHide: true,
    timeout: TEST_TIMEOUT_MS,
    maxBuffer: 64 * 1024 * 1024,
  });
  const durationMs = Date.now() - started;
  if (result.error) {
    return { ok: false, changed: false, detail: `npm test did not run: ${result.error.message}` };
  }
  const summary = parseTapSummary(result.stdout);
  if (!summary) {
    const tail = String(result.stderr || result.stdout || '').trim().split('\n').slice(-2).join(' ');
    return { ok: false, changed: false, detail: `npm test printed no TAP summary (exit ${result.status}): ${tail || 'no output'}` };
  }
  const ok = summary.failed === 0 && result.status === 0;
  const cache = {
    version: 1,
    ts: new Date().toISOString(),
    command: 'npm test',
    total: summary.total,
    passed: summary.passed,
    failed: summary.failed,
    skipped: summary.skipped,
    ok,
    durationMs,
    failedTests: summary.failedTests.slice(0, 10),
  };
  writeFileAtomic(testCachePathFor(root), `${JSON.stringify(cache, null, 2)}\n`);
  if (ok) {
    return {
      ok: true,
      changed: true,
      detail: `npm test: ${summary.passed} pass · ${summary.skipped} skipped · 0 fail (${summary.total} tests)`,
    };
  }
  const names = summary.failedTests.length ? ` (${summary.failedTests.slice(0, 3).join('; ')})` : '';
  return {
    ok: false,
    changed: true,
    detail: `npm test: ${summary.failed} fail · ${summary.passed} pass · ${summary.skipped} skipped${names}`,
  };
}

function chromiumEnv() {
  const env = { ...process.env };
  if (env.CHROMIUM_PATH) return env;
  try {
    const { chromium } = require('playwright');
    if (fs.existsSync(chromium.executablePath())) return env;
  } catch { /* playwright may not be installed */ }
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const cache = path.join(base, 'ms-playwright');
  let entries = [];
  try {
    entries = fs.readdirSync(cache).filter((name) => /^chromium-\d+$/.test(name));
  } catch {
    entries = [];
  }
  for (const entry of entries.sort().reverse()) {
    for (const sub of ['chrome-win64', 'chrome-win']) {
      const candidate = path.join(cache, entry, sub, 'chrome.exe');
      if (fs.existsSync(candidate)) {
        env.CHROMIUM_PATH = candidate;
        return env;
      }
    }
  }
  return env;
}

function actRefreshRenders(root, dryRun) {
  if (dryRun) {
    return { ok: true, changed: true, detail: 'would rebuild the page renders with node tools/render-pages.js' };
  }
  const script = path.join(root, 'tools', 'render-pages.js');
  if (!fs.existsSync(script)) return { ok: false, changed: false, detail: 'tools/render-pages.js is missing' };
  const { command, env } = nodeCommand(chromiumEnv());
  const result = spawnSync(command, ['tools/render-pages.js'], {
    cwd: root,
    env,
    encoding: 'utf8',
    windowsHide: true,
    timeout: RENDER_TIMEOUT_MS,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.error) return { ok: false, changed: false, detail: `render-pages did not run: ${result.error.message}` };
  if (result.status !== 0) {
    const tail = String(result.stderr || result.stdout || '').trim().split('\n').slice(-2).join(' ');
    return { ok: false, changed: false, detail: `render-pages failed (exit ${result.status}): ${tail || 'no output'}` };
  }
  const renders = readRenders(root);
  return {
    ok: renders.check.ok,
    changed: true,
    detail: renders.check.ok ? `rebuilt the page renders in docs/renders` : renders.check.detail,
  };
}

function act(candidate, options = {}) {
  const root = resolveRoot(options);
  const dryRun = options.dryRun === true;
  const kind = candidate && candidate.kind;
  const context = candidate && candidate.context;
  switch (kind) {
    case 'sync_version_consistency':
      return actSyncVersion(root, context, dryRun);
    case 'sync_short_changelog':
      return actSyncShortChangelog(root, dryRun);
    case 'repair_memory_file':
      return actRepairMemory(root, dryRun);
    case 'fix_lint_issues':
      return actFixLint(root, dryRun);
    case 'refresh_test_cache':
      return actRefreshTestCache(root, dryRun);
    case 'refresh_renders':
      return actRefreshRenders(root, dryRun);
    default:
      return { ok: false, changed: false, detail: `unknown action kind: ${kind || '(none)'}` };
  }
}

function learn(candidate, result, options = {}) {
  const root = resolveRoot(options);
  const file = options.memoryPath ? path.resolve(options.memoryPath) : memoryPathFor(root);
  const memory = loadValidMemory(file) || normalizeMemory(options.memory) || emptyMemory();
  const ts = new Date().toISOString();
  const ok = Boolean(result && result.ok === true);
  const kind = String((candidate && candidate.kind) || 'unknown');
  const context = String((candidate && candidate.context) || '');
  const detail = String((result && result.detail) || '').slice(0, 500);
  const score = candidate && Number.isFinite(candidate.score) ? candidate.score : 0;

  const stat = memory.stats[kind] || { wins: 0, losses: 0, tries: 0, last: null };
  stat.tries += 1;
  if (ok) stat.wins += 1;
  else stat.losses += 1;
  stat.last = ts;
  memory.stats[kind] = stat;

  memory.history.push({ ts, kind, context, score, ok, detail });
  if (memory.history.length > HISTORY_CAP) {
    memory.history = memory.history.slice(memory.history.length - HISTORY_CAP);
  }

  const pair = memory.history.filter((entry) => entry.kind === kind && entry.context === context);
  let streak = 0;
  for (let index = pair.length - 1; index >= 0 && !pair[index].ok; index -= 1) streak += 1;

  const blockedIndex = memory.blocked.findIndex((entry) => entry.kind === kind && entry.context === context);
  if (ok) {
    if (blockedIndex !== -1) memory.blocked.splice(blockedIndex, 1);
  } else if (streak >= 2 || blockedIndex !== -1) {
    if (blockedIndex === -1) {
      memory.blocked.push({ kind, context, failures: streak, since: ts });
    } else {
      const previous = memory.blocked[blockedIndex];
      memory.blocked[blockedIndex] = {
        kind,
        context,
        failures: Math.max(streak, previous.failures + 1),
        since: previous.since || ts,
      };
    }
  }

  writeFileAtomic(file, `${JSON.stringify(memory, null, 2)}\n`);
  return summarizeMemory(memory);
}

function status(options = {}) {
  const root = resolveRoot(options);
  const file = options.memoryPath ? path.resolve(options.memoryPath) : memoryPathFor(root);
  const state = inspectMemory(file);
  const summary = summarizeMemory(state.memory);
  const last = summary.last;
  const label = last ? (KIND_LABELS[last.kind] || last.kind) : 'nothing to do';
  return {
    ...summary,
    valid: state.valid,
    exists: state.exists,
    memory_path: file,
    report_line: reportLine(label, state.memory),
  };
}

function resetMemory(options = {}) {
  const root = resolveRoot(options);
  const file = options.memoryPath ? path.resolve(options.memoryPath) : memoryPathFor(root);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  let archived = null;
  if (fs.existsSync(file)) {
    const raw = readText(file);
    const archive = path.join(path.dirname(file), `memory.archive-${stamp}.json`);
    if (raw !== null) writeFileAtomic(archive, raw);
    archived = archive;
  }
  writeFileAtomic(file, `${JSON.stringify(emptyMemory(), null, 2)}\n`);
  return { archived, memory_path: file };
}

function run_cycle(options = {}) {
  const root = resolveRoot(options);
  const dryRun = options.dryRun === true;
  const observation = observe(options);
  const file = options.memoryPath ? path.resolve(options.memoryPath) : memoryPathFor(root);
  const memoryBefore = inspectMemory(file).memory;
  const all = decide(observation, { memory: memoryBefore });
  const blockedKeys = new Set(memoryBefore.blocked.map((entry) => `${entry.kind}|${entry.context}`));
  const available = all.filter((candidate) => !blockedKeys.has(`${candidate.kind}|${candidate.context}`));
  const chosen = available[0] || null;
  let result = null;
  let memoryAfter = memoryBefore;
  let summary = summarizeMemory(memoryBefore);
  if (chosen) {
    result = act(chosen, { dryRun, root });
    if (!dryRun) {
      summary = learn(chosen, result, { root, memoryPath: file });
      memoryAfter = memoryBefore;
    }
  }
  const label = chosen ? chosen.title : 'nothing to do';
  const updated = dryRun ? memoryBefore : (loadValidMemory(file) || memoryAfter);
  return {
    observation,
    candidates: available,
    chosen,
    result,
    memory: {
      hit_rate: summary.hit_rate,
      wins: summary.wins,
      tries: summary.tries,
      per_kind: summary.per_kind,
      blocked: summary.blocked,
    },
    report_line: reportLine(label, updated),
  };
}

module.exports = {
  observe,
  decide,
  act,
  learn,
  run_cycle,
  status,
  hit_rate,
  rate,
  rateFor,
  scoreFor,
  emptyMemory,
  normalizeMemory,
  summarizeMemory,
  resetMemory,
  memoryPathFor,
  testCachePathFor,
  MEMORY_REL,
  TEST_CACHE_REL,
  HISTORY_CAP,
  KIND_LABELS,
};
