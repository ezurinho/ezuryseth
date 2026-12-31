'use strict';

// Repo agent tests: the observe, decide, act and learn loop on small temp
// checkouts, a temp copy of this repo and the command line. The last tests
// read the real repository checks.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const agent = require('../src/agent');

const REPO_ROOT = path.resolve(__dirname, '..');
const CLI = path.join(REPO_ROOT, 'tools', 'agent-cli.mjs');
const PACKAGE = require('../package.json');
const sandboxes = [];

function write(root, relative, text) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
  return file;
}

function read(root, relative) {
  return fs.readFileSync(path.join(root, relative), 'utf8');
}

function pngStub(width, height) {
  const png = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
  png.writeUInt32BE(13, 8);
  png.write('IHDR', 12, 'ascii');
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(height, 20);
  return png;
}

function tempRoot(prefix = 'ezuryseth-agent-') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  sandboxes.push(root);
  return root;
}

function freshCache(root, overrides = {}) {
  const cache = {
    version: 1,
    ts: new Date().toISOString(),
    command: 'npm test',
    total: 5,
    passed: 5,
    failed: 0,
    skipped: 0,
    ok: true,
    durationMs: 10,
    failedTests: [],
    ...overrides,
  };
  write(root, '.agent/test-cache.json', `${JSON.stringify(cache, null, 2)}\n`);
  return cache;
}

function makeFixture(overrides = {}) {
  const root = tempRoot();
  const version = overrides.version || '2.0.0';
  const pkg = {
    name: 'ezuryseth',
    productName: 'Ezuryseth',
    version,
    repository: { url: 'https://github.com/ezurinho/ezuryseth.git' },
    scripts: { test: 'node scripts/run-tests.mjs' },
    build: { productName: 'Ezuryseth' },
  };
  if (overrides.dependencies) pkg.dependencies = overrides.dependencies;
  write(root, 'package.json', `${JSON.stringify(pkg, null, 2)}\n`);
  const lockVersion = overrides.lockVersion || version;
  write(root, 'package-lock.json', `${JSON.stringify({
    name: 'ezuryseth',
    version: lockVersion,
    lockfileVersion: 3,
    requires: true,
    packages: { '': { name: 'ezuryseth', version: lockVersion, license: 'MIT' } },
  }, null, 2)}\n`);
  const readmeVersion = overrides.readmeVersion || version;
  write(root, 'README.md', [
    '# Ezuryseth',
    '',
    `Current local build: **${readmeVersion}**. The latest published release is [${readmeVersion}](https://github.com/ezurinho/ezuryseth/releases/tag/v${readmeVersion}).`,
    '',
    `- \`Ezuryseth-Setup-${readmeVersion}.exe\``,
    `- \`Ezuryseth-Portable-${readmeVersion}.exe\``,
    '',
    'Verify against `SHA256SUMS.txt`. Settings stay in %APPDATA%\\Ezuryseth.',
    '',
    'Docs: [PRIVACY.md](PRIVACY.md).',
    '',
  ].join('\n'));
  write(root, 'PRIVACY.md', '# Privacy\n');
  write(root, 'CHANGELOG.md', overrides.changelog || [
    `## ${version} - 2026-12-29`,
    '',
    '- **First thing**: the first bullet.',
    '- **Second thing**: the second bullet.',
    `- Version ${version}.`,
    '',
  ].join('\n'));
  write(root, 'renderer/app.js', overrides.app || [
    'const CURRENT_CHANGELOG = [',
    "  'first thing: the first bullet.',",
    "  'second thing: the second bullet.',",
    `  'version ${version}.',`,
    '];',
    '',
  ].join('\n'));
  write(root, 'renderer/index.html', '<!doctype html>\n<script src="app.js"></script>\n');
  write(root, 'docs/renders/ezuryseth.png', 'png');
  write(root, 'docs/VERIFY.md', `# Verify\n\n## Feature (${version})\n\n1. Check the feature.\n`);
  write(root, 'docs/research/round-' + version + '.md', `# Round ${version} research\n\nNotes for ${version}.\n`);
  write(root, 'scripts/run-tests.mjs', "import process from 'node:process';\nprocess.exit(0);\n");
  write(root, 'scripts/make-icon.js', [
    "const fs = require('node:fs');",
    "const path = require('node:path');",
    "const dir = path.join(__dirname, '..', 'assets');",
    'fs.mkdirSync(dir, { recursive: true });',
    'const png = Buffer.alloc(24);',
    'Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);',
    'png.writeUInt32BE(13, 8);',
    "png.write('IHDR', 12, 'ascii');",
    'png.writeUInt32BE(256, 16);',
    'png.writeUInt32BE(256, 20);',
    "fs.writeFileSync(path.join(dir, 'icon.png'), png);",
    "const ico = Buffer.alloc(22);",
    'ico.writeUInt16LE(0, 0); ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4);',
    "fs.writeFileSync(path.join(dir, 'icon.ico'), ico);",
    '',
  ].join('\n'));
  const png = pngStub(256, 256);
  const ico = Buffer.alloc(22);
  ico.writeUInt16LE(0, 0);
  ico.writeUInt16LE(1, 2);
  ico.writeUInt16LE(1, 4);
  write(root, 'assets/icon.png', png);
  write(root, 'assets/icon.ico', ico);
  if (overrides.testCache !== false) freshCache(root);
  return root;
}

function candidate(kind, context, base = 0.5) {
  return {
    id: `${kind}:${context}`,
    kind,
    context,
    title: kind,
    reason: 'test',
    base,
    score: agent.scoreFor(base, 0.5),
    expected: 'test',
  };
}

function checkObservation(overrides = {}) {
  const checks = [
    { name: 'version_consistency', ok: true, detail: 'agree' },
    { name: 'short_changelog', ok: true, detail: 'ok' },
    { name: 'changelog_order', ok: true, detail: 'ok' },
    { name: 'english', ok: true, detail: 'clean' },
    { name: 'readme_truth', ok: true, detail: 'ok' },
    { name: 'readme_links', ok: true, detail: '1 local link(s) resolve' },
    { name: 'readme_history', ok: true, detail: 'README versions match' },
    { name: 'icon_assets', ok: true, detail: 'ok' },
    { name: 'docs_freshness', ok: true, detail: 'research note and VERIFY section exist' },
    { name: 'package_files', ok: true, detail: 'build files and script targets exist' },
    { name: 'deps_locked', ok: true, detail: 'deps locked' },
    { name: 'renderer_assets', ok: true, detail: 'renderer assets resolve' },
    { name: 'renderer_ids', ok: true, detail: 'renderer ids match' },
    { name: 'renderer_files', ok: true, detail: 'renderer files used' },
    { name: 'workflow_targets', ok: true, detail: 'workflow targets exist' },
    { name: 'workflow_pins', ok: true, detail: 'ok' },
    { name: 'workflow_hygiene', ok: true, detail: 'ok' },
    { name: 'workflow_permissions', ok: true, detail: 'workflow permissions declared' },
    { name: 'workflow_node', ok: true, detail: 'node versions agree' },
    { name: 'workflow_concurrency', ok: true, detail: 'workflow concurrency declared' },
    { name: 'lint', ok: true, detail: 'clean' },
    { name: 'tests', ok: true, detail: 'ok' },
    { name: 'renders_fresh', ok: true, detail: 'ok' },
    { name: 'memory_valid', ok: true, detail: 'ok' },
    { name: 'memory_health', ok: true, detail: 'memory is tidy' },
    ...(overrides.checks || []),
  ];
  return {
    version: overrides.version || '2.0.0',
    tests: { total: 5, passed: 5, failed: 0, skipped: 0, command: 'npm test' },
    checks,
    ci: { state: 'unknown', workflows: [], last: null, detail: 'none' },
    errors: [],
    deps: { missing: 0, outdated: 0, pinned: 0 },
    timestamp: new Date().toISOString(),
  };
}

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: options.cwd || REPO_ROOT,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 120000,
  });
}

function copyRepo() {
  const tmp = tempRoot('ezuryseth-agent-copy-');
  fs.cpSync(REPO_ROOT, tmp, {
    recursive: true,
    filter: (source) => {
      const relative = path.relative(REPO_ROOT, source).split(path.sep).join('/');
      if (!relative) return true;
      if (relative === 'node_modules' || relative.startsWith('node_modules/')) return false;
      if (relative === '.git' || relative.startsWith('.git/')) return false;
      if (relative === 'dist' || relative.startsWith('dist/')) return false;
      if (relative === '.agent/test-cache.json') return false;
      if (relative === '.agent/lint-cache.json') return false;
      if (relative === '.agent/ci-cache.json') return false;
      if (relative === '.agent/english-cache.json') return false;
      if (relative === '.agent/memory.json') return false;
      return true;
    },
  });
  const renders = path.join(tmp, 'docs', 'renders');
  if (fs.existsSync(renders)) {
    const stamp = new Date();
    for (const name of fs.readdirSync(renders)) {
      if (name.endsWith('.png')) fs.utimesSync(path.join(renders, name), stamp, stamp);
    }
  }
  freshCache(tmp);
  return tmp;
}

test.after(() => {
  for (const dir of sandboxes) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* temp cleanup */ }
  }
});

test('observe reads the real checks on a clean fixture', () => {
  const root = makeFixture();
  const observation = agent.observe({ root, lint: false, ci: false });
  assert.equal(observation.version, '2.0.0');
  assert.deepEqual(observation.tests, {
    total: 5,
    passed: 5,
    failed: 0,
    skipped: 0,
    command: 'npm test',
    cached: true,
    ran_at: observation.tests.ran_at,
  });
  const names = observation.checks.map((check) => check.name);
  assert.deepEqual(names, [
    'version_consistency',
    'short_changelog',
    'changelog_order',
    'english',
    'readme_truth',
    'readme_links',
    'readme_history',
    'icon_assets',
    'docs_freshness',
    'package_files',
    'deps_locked',
    'renderer_assets',
    'renderer_ids',
    'renderer_files',
    'workflow_targets',
    'workflow_pins',
    'workflow_hygiene',
    'workflow_permissions',
    'workflow_node',
    'workflow_concurrency',
    'lint',
    'tests',
    'renders_fresh',
    'memory_valid',
    'memory_health',
  ]);
  for (const check of observation.checks) {
    assert.equal(typeof check.ok, 'boolean', check.name);
    assert.equal(typeof check.detail, 'string', check.name);
    assert.equal(typeof check.duration_ms, 'number', check.name);
    assert.ok(check.duration_ms >= 0, check.name);
    assert.equal(check.ok, true, `${check.name}: ${check.detail}`);
  }
  assert.equal(typeof observation.duration_ms, 'number');
  assert.equal(observation.checks.find((check) => check.name === 'readme_links').detail, '1 local link(s) resolve');
  assert.equal(observation.checks.find((check) => check.name === 'icon_assets').detail, 'assets/icon.png (256x256) and assets/icon.ico match scripts/make-icon.js');
  assert.equal(observation.checks.find((check) => check.name === 'docs_freshness').detail, 'research note and VERIFY section exist for 2.0.0');
  assert.equal(observation.checks.find((check) => check.name === 'package_files').detail, '0 build file(s), 1 script target(s) exist');
  assert.equal(observation.checks.find((check) => check.name === 'readme_history').detail, '1 README version(s) match CHANGELOG.md');
  assert.equal(observation.checks.find((check) => check.name === 'deps_locked').detail, 'no dependencies declared');
  assert.equal(observation.checks.find((check) => check.name === 'changelog_order').detail, '1 version(s) in descending order');
  assert.equal(observation.checks.find((check) => check.name === 'renderer_assets').detail, '1 renderer script(s) and style(s) resolve');
  assert.equal(observation.checks.find((check) => check.name === 'renderer_ids').detail, '0 element reference(s) match renderer/index.html');
  assert.equal(observation.checks.find((check) => check.name === 'renderer_files').detail, '1 renderer file(s) are used by the page');
  assert.equal(observation.checks.find((check) => check.name === 'workflow_targets').detail, 'no workflow files to check');
  assert.equal(observation.checks.find((check) => check.name === 'workflow_pins').detail, 'no workflow files to check');
  assert.equal(observation.checks.find((check) => check.name === 'workflow_hygiene').detail, 'no workflow files to check');
  assert.equal(observation.checks.find((check) => check.name === 'workflow_permissions').detail, 'no workflow files to check');
  assert.equal(observation.checks.find((check) => check.name === 'workflow_node').detail, 'no workflow files to check');
  assert.equal(observation.checks.find((check) => check.name === 'workflow_concurrency').detail, 'no workflow files to check');
  assert.equal(observation.checks.find((check) => check.name === 'memory_health').detail, 'memory is tidy (0 kind(s), 0 block(s))');
  assert.equal(typeof observation.slowest.name, 'string');
  assert.equal(typeof observation.slowest.duration_ms, 'number');
  assert.ok(observation.checks.some((check) => check.name === observation.slowest.name));
  assert.deepEqual(observation.ci, {
    state: 'unknown',
    workflows: [],
    last: null,
    detail: 'no workflow files',
  });
  assert.deepEqual(observation.deps, { missing: 0, outdated: 0, pinned: 0 });
  assert.deepEqual(observation.errors, []);
  assert.match(observation.timestamp, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  assert.deepEqual(agent.decide(observation, { root }), []);
});

test('observe reports a missing test cache and dependency gaps', () => {
  const root = makeFixture({
    testCache: false,
    dependencies: { systeminformation: '^5.33.19', pinnedlib: '1.2.3' },
  });
  const observation = agent.observe({ root, lint: false, ci: false });
  assert.equal(observation.tests.total, 0);
  assert.equal(observation.tests.failed, 0);
  const testsCheck = observation.checks.find((check) => check.name === 'tests');
  assert.equal(testsCheck.ok, false);
  assert.match(testsCheck.detail, /no saved test result/);
  assert.deepEqual(observation.deps, { missing: 2, outdated: 0, pinned: 1 });
  const depsCheck = observation.checks.find((check) => check.name === 'deps_locked');
  assert.equal(depsCheck.ok, false);
  assert.equal(depsCheck.detail, 'missing from package-lock.json: pinnedlib, systeminformation');
  const candidates = agent.decide(observation, { root });
  assert.equal(candidates[0].kind, 'refresh_test_cache');
  assert.equal(candidates[0].base, 0.5);
});

test('the rate starts at 0.5 and the score uses the learned rate', () => {
  const empty = agent.emptyMemory();
  assert.equal(agent.rateFor(empty.stats, 'anything'), 0.5);
  assert.equal(agent.rate('anything', empty), 0.5);
  assert.equal(agent.hit_rate(empty), 0);
  assert.equal(agent.scoreFor(0.8, 0.5), 0.5);
  assert.equal(agent.scoreFor(1, 0.5), 0.625);
  assert.equal(agent.scoreFor(0.5, 1), 0.5);
  assert.equal(agent.scoreFor(0.5, 0), 0.125);

  const observation = checkObservation({
    checks: [
      { name: 'version_consistency', ok: false, detail: 'mismatch: package-lock.json (package.json is 2.0.0)' },
      { name: 'short_changelog', ok: false, detail: 'mismatch: renderer/app.js short changelog is out of date with CHANGELOG.md' },
      { name: 'tests', ok: false, detail: 'no saved test result yet' },
      { name: 'renders_fresh', ok: false, detail: 'no renders in docs/renders' },
    ],
  });
  const candidates = agent.decide(observation, { memory: empty });
  assert.equal(candidates.length, 4);
  assert.deepEqual(candidates.map((entry) => entry.kind), [
    'sync_version_consistency',
    'sync_short_changelog',
    'refresh_test_cache',
    'refresh_renders',
  ]);
  for (const entry of candidates) {
    assert.equal(entry.score, agent.scoreFor(entry.base, 0.5));
    for (const key of ['id', 'kind', 'context', 'title', 'reason', 'base', 'score', 'expected']) {
      assert.ok(key in entry, `${key} is missing`);
    }
  }
  for (let index = 1; index < candidates.length; index += 1) {
    assert.ok(candidates[index - 1].score >= candidates[index].score, 'candidates are sorted by score');
  }
});

test('successes raise the rate and change the chosen action', () => {
  const root = makeFixture();
  const observation = checkObservation({
    checks: [
      { name: 'lint', ok: false, detail: '1 lint error(s): app.js:1 no-extra-semi' },
      { name: 'tests', ok: false, detail: 'tests failing: 2 of 10' },
    ],
  });
  const before = agent.decide(observation, { root });
  assert.equal(before[0].kind, 'fix_lint_issues');
  assert.equal(before[0].score, 0.45);
  const testsBefore = before.find((entry) => entry.kind === 'refresh_test_cache');
  assert.equal(testsBefore.score, 0.3875);

  const testsCandidate = candidate('refresh_test_cache', 'npm test', 0.62);
  const summary = agent.learn(testsCandidate, { ok: true, detail: 'npm test passed' }, { root });
  assert.equal(summary.per_kind.refresh_test_cache.wins, 1);
  assert.equal(summary.per_kind.refresh_test_cache.rate, 0.6667);
  assert.equal(agent.hit_rate({ root }), 1);

  const after = agent.decide(observation, { root });
  assert.equal(after[0].kind, 'refresh_test_cache');
  assert.equal(after[0].score, 0.465);
  const testsAfter = after.find((entry) => entry.kind === 'refresh_test_cache');
  assert.ok(testsAfter.score > testsBefore.score, 'the learned score goes up');
  assert.equal(agent.rate('refresh_test_cache', { root }), 2 / 3);
});

test('two failures for the same kind and context block the action', () => {
  const root = makeFixture({ lockVersion: '1.0.0' });
  const target = candidate('sync_version_consistency', 'package-lock.json', 0.95);
  let summary = agent.learn(target, { ok: false, detail: 'first failure' }, { root });
  assert.equal(summary.blocked.length, 0);
  assert.equal(summary.per_kind.sync_version_consistency.losses, 1);
  summary = agent.learn(target, { ok: false, detail: 'second failure' }, { root });
  assert.equal(summary.blocked.length, 1);
  assert.deepEqual(
    { kind: summary.blocked[0].kind, context: summary.blocked[0].context, failures: summary.blocked[0].failures },
    { kind: 'sync_version_consistency', context: 'package-lock.json', failures: 2 }
  );
  assert.match(summary.blocked[0].since, /^\d{4}-\d{2}-\d{2}T/);

  const observation = agent.observe({ root, lint: false, ci: false });
  const ranked = agent.decide(observation, { root });
  assert.equal(ranked[0].kind, 'sync_version_consistency', 'decide still ranks every rule');

  const report = agent.run_cycle({ root, dryRun: true, lint: false, ci: false });
  assert.equal(report.chosen, null, 'the blocked action is skipped and nothing else is needed');
  assert.equal(report.candidates.length, 0);
  assert.equal(report.result, null);
  assert.equal(report.report_line, 'agent: nothing to do · hit rate 0% (0/2) · 1 blocked');
  assert.equal(read(root, 'package-lock.json').includes('1.0.0'), true, 'the blocked action did not run');
});

test('a blocked action lets the next candidate run and a success clears the block', () => {
  const root = makeFixture({ lockVersion: '1.0.0' });
  const lockCandidate = candidate('sync_version_consistency', 'package-lock.json', 0.95);
  agent.learn(lockCandidate, { ok: false, detail: 'no' }, { root });
  agent.learn(lockCandidate, { ok: false, detail: 'no' }, { root });
  write(root, 'CHANGELOG.md', '## 2.0.0 - 2026-12-29\n\n- **Fresh thing**: a new line.\n');
  const blockedRun = agent.run_cycle({ root, dryRun: true, lint: false, ci: false });
  assert.equal(blockedRun.chosen.kind, 'sync_short_changelog', 'the next candidate runs when the top one is blocked');
  assert.equal(blockedRun.candidates.some((entry) => entry.kind === 'sync_version_consistency'), false);

  const observation = checkObservation({
    checks: [
      { name: 'version_consistency', ok: false, detail: 'mismatch: package-lock.json (package.json is 2.0.0)' },
    ],
  });
  const ranked = agent.decide(observation, { root });
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].kind, 'sync_version_consistency');

  const summary = agent.learn(lockCandidate, { ok: true, detail: 'fixed' }, { root });
  assert.equal(summary.blocked.length, 0, 'a success clears the block');
  assert.equal(summary.per_kind.sync_version_consistency.wins, 1);
  assert.equal(summary.per_kind.sync_version_consistency.losses, 2);
  assert.equal(summary.per_kind.sync_version_consistency.tries, 3);
  assert.equal(summary.per_kind.sync_version_consistency.rate, 0.4);

  write(root, 'CHANGELOG.md', '## 2.0.0 - 2026-12-29\n\n- **First thing**: the first bullet.\n- **Second thing**: the second bullet.\n- Version 2.0.0.\n');
  write(root, 'renderer/app.js', "const CURRENT_CHANGELOG = [\n  'first thing: the first bullet.',\n  'second thing: the second bullet.',\n  'version 2.0.0.',\n];\n");
  const report = agent.run_cycle({ root, dryRun: true, lint: false, ci: false });
  assert.equal(report.chosen.kind, 'sync_version_consistency');
  assert.equal(report.chosen.context, 'package-lock.json');
  assert.equal(report.result.detail, 'would set package-lock.json to 2.0.0');
});

test('memory persists across runs and keeps the schema', () => {
  const root = makeFixture();
  const target = candidate('refresh_test_cache', 'npm test', 0.5);
  agent.learn(target, { ok: true, detail: 'npm test: 5 pass' }, { root });
  const raw = read(root, '.agent/memory.json');
  const saved = JSON.parse(raw);
  assert.equal(saved.version, 1);
  assert.deepEqual(Object.keys(saved), ['version', 'stats', 'blocked', 'history']);
  assert.deepEqual(saved.stats.refresh_test_cache.wins, 1);
  assert.deepEqual(saved.stats.refresh_test_cache.losses, 0);
  assert.deepEqual(saved.stats.refresh_test_cache.tries, 1);
  assert.equal(saved.stats.refresh_test_cache.streak, 0);
  assert.equal(saved.stats.refresh_test_cache.last_failure, null);
  assert.deepEqual(saved.stats.refresh_test_cache.recent, [true]);
  assert.equal(saved.stats.refresh_test_cache.contexts['npm test'].wins, 1);
  assert.equal(saved.stats.refresh_test_cache.contexts['npm test'].tries, 1);
  assert.equal(saved.history.length, 1);
  assert.deepEqual(Object.keys(saved.history[0]), ['ts', 'kind', 'context', 'score', 'ok', 'detail']);
  assert.equal(saved.history[0].ok, true);
  assert.equal(saved.history[0].kind, 'refresh_test_cache');
  assert.equal(saved.history[0].context, 'npm test');
  assert.equal(saved.history[0].score, 0.3125);
  assert.equal(saved.history[0].detail, 'npm test: 5 pass');

  const status = agent.status({ root });
  assert.equal(status.hit_rate, 1);
  assert.equal(status.wins, 1);
  assert.equal(status.tries, 1);
  assert.equal(status.per_kind.refresh_test_cache.tries, 1);
  assert.equal(status.per_kind.refresh_test_cache.rate, 0.6667);
  assert.equal(status.per_kind.refresh_test_cache.laplace_rate, 0.6667);
  assert.equal(status.per_kind.refresh_test_cache.recent_rate, 0.6667);
  assert.equal(status.per_kind.refresh_test_cache.streak, 0);
  assert.equal(status.per_kind.refresh_test_cache.last_failure, null);
  assert.equal(status.per_kind.refresh_test_cache.confidence, 'low');
  assert.equal(status.per_kind.refresh_test_cache.contexts['npm test'].wins, 1);
  assert.equal(status.per_kind.refresh_test_cache.contexts['npm test'].rate, 0.6667);
  assert.deepEqual(status.blocked, []);
  assert.equal(status.blocked_active, 0);
  assert.equal(status.last.kind, 'refresh_test_cache');
  assert.equal(status.valid, true);
  assert.equal(status.report_line, 'agent: refresh the test cache · hit rate 100% (1/1) · 0 blocked');

  const again = agent.observe({ root, lint: false, ci: false });
  assert.equal(again.checks.find((check) => check.name === 'memory_valid').ok, true);
  const leftovers = fs.readdirSync(path.join(root, '.agent')).filter((name) => name.includes('.tmp-'));
  assert.deepEqual(leftovers, [], 'no temp file is left behind');
});

test('history is capped at the newest 200 records', () => {
  const root = makeFixture();
  const target = candidate('sync_short_changelog', 'renderer/app.js', 0.88);
  for (let index = 0; index < 205; index += 1) {
    agent.learn(target, { ok: true, detail: `win ${index}` }, { root });
  }
  const saved = JSON.parse(read(root, '.agent/memory.json'));
  assert.equal(saved.history.length, 200);
  assert.equal(saved.history[0].detail, 'win 5');
  assert.equal(saved.history[199].detail, 'win 204');
  assert.equal(saved.stats.sync_short_changelog.tries, 205);
  assert.equal(saved.stats.sync_short_changelog.wins, 205);
  assert.equal(saved.stats.sync_short_changelog.losses, 0);
});

test('dry run writes no files and leaves memory unchanged', () => {
  const root = makeFixture({ lockVersion: '1.0.0', readmeVersion: '1.0.0' });
  const lockBefore = read(root, 'package-lock.json');
  const readmeBefore = read(root, 'README.md');
  assert.equal(fs.existsSync(path.join(root, '.agent', 'memory.json')), false);

  const report = agent.run_cycle({ root, dryRun: true, lint: false, ci: false });
  assert.equal(report.chosen.kind, 'sync_version_consistency');
  assert.equal(report.chosen.context, 'package-lock.json');
  assert.equal(report.result.ok, true);
  assert.equal(report.result.changed, true);
  assert.match(report.result.detail, /^would set package-lock\.json to 2\.0\.0$/);
  assert.equal(read(root, 'package-lock.json'), lockBefore);
  assert.equal(read(root, 'README.md'), readmeBefore);
  assert.equal(fs.existsSync(path.join(root, '.agent', 'memory.json')), false);
  assert.equal(report.memory.tries, 0);
  assert.equal(report.report_line, 'agent: sync package-lock version · hit rate 0% (0/0) · 0 blocked');

  const saved = agent.learn(candidate('refresh_test_cache', 'npm test', 0.5), { ok: true, detail: 'win' }, { root });
  assert.equal(saved.tries, 1);
  const memoryBefore = read(root, '.agent/memory.json');
  const second = agent.run_cycle({ root, dryRun: true, lint: false, ci: false });
  assert.equal(second.chosen.context, 'package-lock.json');
  assert.equal(read(root, '.agent/memory.json'), memoryBefore);
  assert.equal(read(root, 'package-lock.json'), lockBefore);

  const appBefore = read(root, 'renderer/app.js');
  write(root, 'CHANGELOG.md', '## 2.0.0 - 2026-12-29\n\n- **Fresh thing**: a new line.\n');
  const dry = agent.act(candidate('sync_short_changelog', 'renderer/app.js', 0.88), { root, dryRun: true });
  assert.equal(dry.ok, true);
  assert.equal(dry.changed, true);
  assert.equal(read(root, 'renderer/app.js'), appBefore);
});

test('version sync fixes package-lock and README and is idempotent', () => {
  const root = makeFixture({ lockVersion: '1.0.0', readmeVersion: '1.0.0' });
  const lockCandidate = candidate('sync_version_consistency', 'package-lock.json', 0.95);
  const first = agent.act(lockCandidate, { root });
  assert.deepEqual(first, { ok: true, changed: true, detail: 'set package-lock.json to 2.0.0' });
  const lock = JSON.parse(read(root, 'package-lock.json'));
  assert.equal(lock.version, '2.0.0');
  assert.equal(lock.packages[''].version, '2.0.0');
  const second = agent.act(lockCandidate, { root });
  assert.deepEqual(second, { ok: true, changed: false, detail: 'package-lock.json already matches 2.0.0' });

  const readmeCandidate = candidate('sync_version_consistency', 'README.md', 0.92);
  const readmeFirst = agent.act(readmeCandidate, { root });
  assert.deepEqual(readmeFirst, { ok: true, changed: true, detail: 'set README.md to 2.0.0' });
  const readme = read(root, 'README.md');
  assert.match(readme, /Current local build: \*\*2\.0\.0\*\*/);
  assert.match(readme, /\[2\.0\.0\]\(https:\/\/github\.com\/ezurinho\/ezuryseth\/releases\/tag\/v2\.0\.0\)/);
  assert.match(readme, /`Ezuryseth-Setup-2\.0\.0\.exe`/);
  assert.match(readme, /`Ezuryseth-Portable-2\.0\.0\.exe`/);
  const readmeSecond = agent.act(readmeCandidate, { root });
  assert.deepEqual(readmeSecond, { ok: true, changed: false, detail: 'README.md already matches 2.0.0' });

  const observation = agent.observe({ root, lint: false, ci: false });
  assert.equal(observation.checks.find((check) => check.name === 'version_consistency').ok, true);
  const unknown = agent.act(candidate('sync_version_consistency', 'other.md', 0.5), { root });
  assert.equal(unknown.ok, false);
  assert.match(unknown.detail, /unknown version context/);
});

test('short changelog sync rebuilds renderer/app.js and is idempotent', () => {
  const root = makeFixture({
    changelog: [
      '## 2.0.0 - 2026-12-29',
      '',
      "- **New thing**: it's a fresh \"line\" with `code`.",
      '- **Second thing**: another line.',
      '- Version 2.0.0.',
      '',
    ].join('\n'),
  });
  const observation = agent.observe({ root, lint: false, ci: false });
  const shortCheck = observation.checks.find((check) => check.name === 'short_changelog');
  assert.equal(shortCheck.ok, false);
  assert.equal(agent.decide(observation, { root })[0].kind, 'sync_short_changelog');

  const target = agent.decide(observation, { root })[0];
  const first = agent.act(target, { root });
  assert.equal(first.ok, true);
  assert.equal(first.changed, true);
  assert.match(first.detail, /synced renderer\/app\.js with the 3 newest CHANGELOG line/);
  const app = read(root, 'renderer/app.js');
  const vm = require('node:vm');
  const arrayText = app.match(/const CURRENT_CHANGELOG = (\[[\s\S]*?\]);/)[1];
  const notes = vm.runInNewContext(arrayText, {});
  assert.equal(notes[0], 'new thing: it\'s a fresh "line" with code.');
  assert.equal(notes[1], 'second thing: another line.');
  assert.equal(notes[2], 'version 2.0.0.');
  const after = agent.observe({ root, lint: false, ci: false });
  assert.equal(after.checks.find((check) => check.name === 'short_changelog').ok, true);
  const second = agent.act(target, { root });
  assert.deepEqual(second, { ok: true, changed: false, detail: 'renderer/app.js short changelog already matches CHANGELOG.md' });
});

test('repair memory archives a broken file and starts fresh', () => {
  const root = makeFixture();
  write(root, '.agent/memory.json', '{broken');
  const observation = agent.observe({ root, lint: false, ci: false });
  const memoryCheck = observation.checks.find((check) => check.name === 'memory_valid');
  assert.equal(memoryCheck.ok, false);
  assert.match(memoryCheck.detail, /not valid JSON/);
  assert.equal(agent.decide(observation, { root })[0].kind, 'repair_memory_file');

  const dry = agent.act(candidate('repair_memory_file', '.agent/memory.json', 0.9), { root, dryRun: true });
  assert.equal(dry.ok, true);
  assert.equal(dry.changed, true);
  assert.equal(read(root, '.agent/memory.json'), '{broken');
  assert.equal(fs.readdirSync(path.join(root, '.agent')).filter((name) => name.startsWith('memory.archive-')).length, 0);

  const target = agent.decide(observation, { root })[0];
  const fixed = agent.act(target, { root });
  assert.equal(fixed.ok, true);
  assert.equal(fixed.changed, true);
  assert.match(fixed.detail, /archived the broken memory file and started fresh/);
  const fresh = JSON.parse(read(root, '.agent/memory.json'));
  assert.deepEqual(fresh, { version: 1, stats: {}, blocked: [], history: [] });
  const archives = fs.readdirSync(path.join(root, '.agent')).filter((name) => name.startsWith('memory.archive-'));
  assert.equal(archives.length, 1);
  assert.equal(read(root, `.agent/${archives[0]}`), '{broken');
  const second = agent.act(target, { root });
  assert.deepEqual(second, { ok: true, changed: false, detail: '.agent/memory.json is already valid' });

  write(root, '.agent/memory.json', '{"version":2,"stats":{},"blocked":[],"history":[]}');
  const wrongShape = agent.observe({ root, lint: false, ci: false });
  assert.equal(wrongShape.checks.find((check) => check.name === 'memory_valid').ok, false);
  assert.match(wrongShape.checks.find((check) => check.name === 'memory_valid').detail, /unexpected shape/);
});

test('reset memory archives the old file and starts fresh', () => {
  const root = makeFixture();
  const target = candidate('refresh_test_cache', 'npm test', 0.5);
  agent.learn(target, { ok: true, detail: 'win' }, { root });
  const before = read(root, '.agent/memory.json');
  const result = agent.resetMemory({ root });
  assert.ok(result.archived && fs.existsSync(result.archived));
  assert.equal(path.basename(result.archived).startsWith('memory.archive-'), true);
  assert.equal(fs.readFileSync(result.archived, 'utf8'), before);
  assert.deepEqual(JSON.parse(read(root, '.agent/memory.json')), { version: 1, stats: {}, blocked: [], history: [] });
  const status = agent.status({ root });
  assert.equal(status.hit_rate, 0);
  assert.equal(status.tries, 0);
  assert.equal(status.report_line, 'agent: nothing to do · hit rate 0% (0/0) · 0 blocked');

  const empty = tempRoot();
  const resetEmpty = agent.resetMemory({ root: empty });
  assert.equal(resetEmpty.archived, null);
  assert.equal(fs.existsSync(path.join(empty, '.agent', 'memory.json')), true);
});

test('errors list keeps the ten newest failures', () => {
  const root = makeFixture();
  for (let index = 0; index < 12; index += 1) {
    agent.learn(candidate('refresh_renders', `context-${index}`, 0.38), { ok: false, detail: `failed ${index}` }, { root });
  }
  freshCache(root, { failed: 2, passed: 3, total: 5, ok: false, failedTests: ['sample one', 'sample two'] });
  const observation = agent.observe({ root, lint: false, ci: false });
  assert.equal(observation.errors.length, 10);
  assert.match(observation.errors[0], /refresh_renders \(context-4\): failed 4/);
  assert.match(observation.errors[7], /refresh_renders \(context-11\): failed 11/);
  assert.match(observation.errors[8], /test failed: sample one/);
  assert.match(observation.errors[9], /test failed: sample two/);
  const testsCheck = observation.checks.find((check) => check.name === 'tests');
  assert.equal(testsCheck.ok, false);
  assert.match(testsCheck.detail, /tests failing: 2 of 5/);
  const testCandidate = agent.decide(observation, { root }).find((entry) => entry.kind === 'refresh_test_cache');
  assert.equal(testCandidate.base, 0.62);
});

test('lint action auto-fixes a fixable error and reports an unfixable one', () => {
  const root = tempRoot('ezuryseth-agent-lint-');
  write(root, 'package.json', `${JSON.stringify({ name: 'lint-fixture', version: '1.0.0' }, null, 2)}\n`);
  fs.copyFileSync(path.join(REPO_ROOT, 'eslint.config.js'), path.join(root, 'eslint.config.js'));
  const modules = path.join(REPO_ROOT, 'node_modules');
  fs.symlinkSync(modules, path.join(root, 'node_modules'), 'junction');
  write(root, 'src/sample.js', 'const value = 1;\nif (!!value) {\n  console.log(value);\n}\n');

  const before = agent.observe({ root, ci: false });
  const lintBefore = before.checks.find((check) => check.name === 'lint');
  assert.equal(lintBefore.ok, false);
  assert.match(lintBefore.detail, /no-extra-boolean-cast/);
  const target = agent.decide(before, { root }).find((entry) => entry.kind === 'fix_lint_issues');
  assert.ok(target, 'fix_lint_issues is a candidate');
  const dry = agent.act(target, { root, dryRun: true });
  assert.equal(dry.ok, true);
  assert.equal(dry.changed, true);
  assert.match(read(root, 'src/sample.js'), /!!value/);

  const fixed = agent.act(target, { root });
  assert.equal(fixed.ok, true);
  assert.equal(fixed.changed, true);
  assert.equal(read(root, 'src/sample.js'), 'const value = 1;\nif (value) {\n  console.log(value);\n}\n');
  const second = agent.act(target, { root });
  assert.equal(second.ok, true);
  assert.equal(second.changed, false);
  assert.match(second.detail, /eslint is already clean/);

  write(root, 'src/sample.js', 'console.log(missingName);\n');
  const broken = agent.act(target, { root });
  assert.equal(broken.ok, false);
  assert.match(broken.detail, /lint error\(s\) remain after auto-fix/);
});

test('test cache action runs the suite, saves counts and handles failures', () => {
  const root = makeFixture({ testCache: false });
  write(root, 'test/sample.test.js', [
    "const test = require('node:test');",
    "const assert = require('node:assert/strict');",
    "test('adds one and one', () => assert.equal(1 + 1, 2));",
    "test('adds two and two', () => assert.equal(2 + 2, 4));",
    "test('a skipped check', { skip: true }, () => {});",
    '',
  ].join('\n'));
  const target = candidate('refresh_test_cache', 'npm test', 0.5);
  const dry = agent.act(target, { root, dryRun: true });
  assert.equal(dry.ok, true);
  assert.equal(dry.changed, true);
  assert.equal(fs.existsSync(path.join(root, '.agent', 'test-cache.json')), false);

  const result = agent.act(target, { root });
  assert.equal(result.ok, true);
  assert.equal(result.changed, true);
  assert.match(result.detail, /2 pass · 1 skipped · 0 fail \(3 tests\)/);
  const cache = JSON.parse(read(root, '.agent/test-cache.json'));
  assert.equal(cache.total, 3);
  assert.equal(cache.passed, 2);
  assert.equal(cache.skipped, 1);
  assert.equal(cache.failed, 0);
  assert.equal(cache.ok, true);
  assert.equal(cache.command, 'npm test');
  const observation = agent.observe({ root, lint: false, ci: false });
  const testsCheck = observation.checks.find((check) => check.name === 'tests');
  assert.equal(testsCheck.ok, true);
  assert.equal(observation.tests.total, 3);
  assert.equal(observation.tests.passed, 2);
  assert.equal(observation.tests.skipped, 1);

  write(root, 'test/sample.test.js', [
    "const test = require('node:test');",
    "const assert = require('node:assert/strict');",
    "test('a failing check', () => assert.equal(1, 2));",
    '',
  ].join('\n'));
  const failing = agent.act(target, { root });
  assert.equal(failing.ok, false);
  assert.match(failing.detail, /1 fail/);
  const failedCache = JSON.parse(read(root, '.agent/test-cache.json'));
  assert.equal(failedCache.failed, 1);
  assert.equal(failedCache.ok, false);
  assert.match(failedCache.failedTests[0], /a failing check/);

  const second = agent.run_cycle({ root, lint: false, ci: false });
  assert.equal(second.chosen.kind, 'refresh_test_cache');
  assert.equal(second.result.ok, false);
  assert.equal(second.memory.blocked.length, 0);
  const third = agent.run_cycle({ root, lint: false, ci: false });
  assert.equal(third.result.ok, false);
  assert.equal(third.memory.blocked.length, 1);
  assert.equal(third.memory.blocked[0].kind, 'refresh_test_cache');
  assert.equal(third.memory.blocked[0].failures, 2);
  const fourth = agent.run_cycle({ root, lint: false, ci: false });
  assert.equal(fourth.chosen, null, 'the failing action is left alone after two failures');
  assert.match(fourth.report_line, /^agent: nothing to do · hit rate 0% \(0\/2\) · 1 blocked$/);
});

test('render action dry run and failure report honestly', () => {
  const root = tempRoot('ezuryseth-agent-renders-');
  write(root, 'package.json', `${JSON.stringify({ name: 'renders-fixture', version: '1.0.0' }, null, 2)}\n`);
  const target = candidate('refresh_renders', 'docs/renders', 0.38);
  const dry = agent.act(target, { root, dryRun: true });
  assert.equal(dry.ok, true);
  assert.equal(dry.changed, true);
  assert.match(dry.detail, /would rebuild the page renders/);
  const missing = agent.act(target, { root });
  assert.equal(missing.ok, false);
  assert.match(missing.detail, /tools\/render-pages\.js is missing/);
});

test('unknown actions and bad memory shapes fail honestly', () => {
  const root = makeFixture();
  const result = agent.act({ kind: 'not_a_kind', context: 'x' }, { root });
  assert.equal(result.ok, false);
  assert.equal(result.changed, false);
  assert.match(result.detail, /unknown action kind/);
  assert.equal(agent.normalizeMemory(null), null);
  assert.equal(agent.normalizeMemory({ version: 2, stats: {}, blocked: [], history: [] }), null);
  assert.equal(agent.normalizeMemory({ version: 1, stats: { a: { wins: -1, losses: 0, tries: 0 } }, blocked: [], history: [] }), null);
  assert.equal(agent.normalizeMemory({ version: 1, stats: {}, blocked: 'no', history: [] }), null);
  assert.equal(agent.normalizeMemory({ version: 1, stats: {}, blocked: [], history: [{}] }), null);
  const valid = agent.normalizeMemory({ version: 1, stats: {}, blocked: [], history: [] });
  assert.deepEqual(valid, { version: 1, stats: {}, blocked: [], history: [] });
});

test('status on an empty repo reports the honest idle line', () => {
  const root = makeFixture();
  const status = agent.status({ root });
  assert.equal(status.hit_rate, 0);
  assert.equal(status.wins, 0);
  assert.equal(status.tries, 0);
  assert.deepEqual(status.per_kind, {});
  assert.deepEqual(status.blocked, []);
  assert.equal(status.last, null);
  assert.equal(status.exists, false);
  assert.equal(status.valid, true);
  assert.equal(status.report_line, 'agent: nothing to do · hit rate 0% (0/0) · 0 blocked');
});

test('cli status, run, dry run and reset memory work', () => {
  const root = makeFixture({ lockVersion: '1.0.0' });
  const status = runCli(['status', '--json', '--root', root]);
  assert.equal(status.status, 0, status.stderr);
  const statusJson = JSON.parse(status.stdout);
  assert.equal(statusJson.hit_rate, 0);
  assert.equal(statusJson.report_line, 'agent: nothing to do · hit rate 0% (0/0) · 0 blocked');
  assert.equal(statusJson.memory_path, path.join(root, '.agent', 'memory.json'));

  const lockBefore = read(root, 'package-lock.json');
  const dry = runCli(['run', '--dry-run', '--json', '--root', root]);
  assert.equal(dry.status, 0, dry.stderr);
  const dryReport = JSON.parse(dry.stdout);
  assert.equal(dryReport.chosen.kind, 'sync_version_consistency');
  assert.equal(dryReport.result.detail, 'would set package-lock.json to 2.0.0');
  assert.match(dryReport.report_line, /^agent: sync package-lock version · hit rate 0% \(0\/0\) · 0 blocked$/);
  assert.equal(read(root, 'package-lock.json'), lockBefore);
  assert.equal(fs.existsSync(path.join(root, '.agent', 'memory.json')), false);

  const real = runCli(['run', '--root', root]);
  assert.equal(real.status, 0, real.stderr);
  assert.match(real.stdout, /^agent: sync package-lock version · hit rate 100% \(1\/1\) · 0 blocked/m);
  assert.match(real.stdout, /chosen: sync_version_consistency \(package-lock\.json\) · score 0\.5938/);
  assert.match(real.stdout, /result: ok · set package-lock\.json to 2\.0\.0/);
  const saved = JSON.parse(read(root, '.agent/memory.json'));
  assert.equal(saved.history.length, 1);
  assert.equal(saved.history[0].ok, true);

  const textStatus = runCli(['status', '--root', root]);
  assert.equal(textStatus.status, 0, textStatus.stderr);
  assert.match(textStatus.stdout, /^agent: sync version consistency · hit rate 100% \(1\/1\) · 0 blocked/m);
  assert.match(textStatus.stdout, /kind: sync_version_consistency · 1\/1 · rate 66\.67%|kind: sync_version_consistency · 1\/1 · rate 67%/);
  assert.match(textStatus.stdout, /observed: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z · \d+\/\d+ checks ok · failed: version_consistency/);

  const reset = runCli(['reset-memory', '--root', root]);
  assert.equal(reset.status, 0, reset.stderr);
  assert.match(reset.stdout, /memory archived to .*memory\.archive-.*\.json and started fresh/);
  const fresh = JSON.parse(read(root, '.agent/memory.json'));
  assert.deepEqual(fresh, { version: 1, stats: {}, blocked: [], history: [] });
  const archives = fs.readdirSync(path.join(root, '.agent')).filter((name) => name.startsWith('memory.archive-'));
  assert.equal(archives.length, 1);

  const help = runCli(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /run \[--dry-run\] \[--json\]/);
  const bad = runCli(['nonsense', '--root', root]);
  assert.equal(bad.status, 1);
});

test('the real repo passes the real checks and ranks the real signals', () => {
  const observation = agent.observe({ root: REPO_ROOT, ci: false });
  assert.equal(observation.version, PACKAGE.version);
  assert.match(observation.version, /^\d+\.\d+\.\d+$/);
  const checks = new Map(observation.checks.map((check) => [check.name, check]));
  assert.equal(checks.size, 25);
  for (const name of ['version_consistency', 'short_changelog', 'changelog_order', 'english', 'readme_truth', 'readme_links', 'readme_history', 'icon_assets', 'docs_freshness', 'package_files', 'deps_locked', 'renderer_assets', 'renderer_ids', 'renderer_files', 'workflow_targets', 'workflow_pins', 'workflow_hygiene', 'workflow_permissions', 'workflow_node', 'workflow_concurrency', 'lint', 'memory_valid', 'memory_health']) {
    assert.equal(checks.get(name).ok, true, `${name}: ${checks.get(name).detail}`);
  }
  assert.match(checks.get('version_consistency').detail, new RegExp(PACKAGE.version.replace(/\./g, '\\.')));
  assert.match(checks.get('english').detail, /clean English/);
  assert.match(checks.get('readme_truth').detail, /flags, npm scripts and data folder agree/);
  assert.match(checks.get('readme_links').detail, /local link\(s\) resolve/);
  assert.match(checks.get('icon_assets').detail, /assets\/icon\.png \(256x256\) and assets\/icon\.ico match scripts\/make-icon\.js/);
  assert.match(checks.get('docs_freshness').detail, new RegExp(`research note and VERIFY section exist for ${PACKAGE.version.replace(/\./g, '\\.')}`));
  assert.match(checks.get('package_files').detail, /build file\(s\), \d+ script target\(s\) exist/);
  assert.match(checks.get('renderer_assets').detail, /\d+ renderer script\(s\) and style\(s\) resolve/);
  assert.match(checks.get('renderer_ids').detail, /\d+ element reference\(s\) match renderer\/index\.html/);
  assert.match(checks.get('renderer_files').detail, /\d+ renderer file\(s\) are used by the page/);
  assert.match(checks.get('workflow_targets').detail, /\d+ workflow command\(s\) point to real scripts and files/);
  assert.match(checks.get('changelog_order').detail, /\d+ version\(s\) in descending order/);
  assert.match(checks.get('workflow_pins').detail, /\d+ action use\(s\) pinned to commit SHAs/);
  assert.match(checks.get('workflow_hygiene').detail, /\d+ job\(s\) set timeout-minutes/);
  assert.match(checks.get('workflow_hygiene').detail, /\d+ checkout\(s\) drop the token/);
  assert.match(checks.get('workflow_hygiene').detail, /\d+ actionlint pin\(s\) hold/);
  assert.match(checks.get('workflow_permissions').detail, /\d+ workflow file\(s\) declare top-level permissions/);
  assert.match(checks.get('workflow_node').detail, /\d+ setup-node step\(s\) agree on Node \d+/);
  assert.match(checks.get('workflow_concurrency').detail, /\d+ workflow file\(s\) declare concurrency/);
  assert.equal(typeof observation.slowest.name, 'string');
  assert.equal(typeof observation.slowest.duration_ms, 'number');
  assert.match(checks.get('readme_history').detail, /\d+ README version\(s\) match CHANGELOG\.md/);
  assert.match(checks.get('deps_locked').detail, /\d+ dependency\(ies\) locked in package-lock\.json/);
  assert.match(checks.get('memory_health').detail, /memory is tidy/);
  assert.ok(observation.checks.every((check) => typeof check.duration_ms === 'number'));
  assert.equal(typeof observation.duration_ms, 'number');
  assert.equal(typeof checks.get('tests').ok, 'boolean');
  assert.equal(typeof checks.get('renders_fresh').ok, 'boolean');
  assert.equal(typeof observation.tests.total, 'number');
  assert.equal(typeof observation.tests.passed, 'number');
  assert.equal(observation.tests.command, 'npm test');
  assert.equal(observation.ci.workflows.includes('ci.yml'), true);
  assert.equal(observation.ci.workflows.includes('windows-release.yml'), true);
  assert.ok(['unknown', 'success', 'failure', 'pending'].includes(observation.ci.state));
  assert.equal(typeof observation.deps.missing, 'number');
  assert.equal(typeof observation.deps.outdated, 'number');
  assert.equal(typeof observation.deps.pinned, 'number');
  assert.ok(Array.isArray(observation.errors) && observation.errors.length <= 10);
  assert.match(observation.timestamp, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);

  const candidates = agent.decide(observation);
  assert.ok(Array.isArray(candidates));
  for (let index = 1; index < candidates.length; index += 1) {
    assert.ok(candidates[index - 1].score >= candidates[index].score);
  }
  for (const entry of candidates) {
    assert.ok(['sync_version_consistency', 'sync_short_changelog', 'repair_memory_file', 'fix_lint_issues', 'rebuild_icon', 'refresh_test_cache', 'refresh_renders'].includes(entry.kind));
  }

  const status = agent.status({ root: REPO_ROOT });
  assert.equal(typeof status.hit_rate, 'number');
  assert.ok(Array.isArray(status.blocked));
  assert.equal(typeof status.per_kind, 'object');
  assert.match(status.report_line, /^agent: .+ · hit rate \d+% \(\d+\/\d+\) · \d+ blocked$/);
});

test('a real cycle on a copy of the repo fixes the lock and writes memory', { timeout: 180000 }, () => {
  const tmp = copyRepo();
  const lockPath = path.join(tmp, 'package-lock.json');
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  lock.version = '0.0.1';
  lock.packages[''].version = '0.0.1';
  fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);

  const report = agent.run_cycle({ root: tmp, ci: false, lint: false });
  assert.equal(report.observation.version, PACKAGE.version);
  assert.equal(report.chosen.kind, 'sync_version_consistency');
  assert.equal(report.chosen.context, 'package-lock.json');
  assert.equal(report.result.ok, true);
  assert.equal(report.result.changed, true);
  assert.equal(report.result.detail, `set package-lock.json to ${PACKAGE.version}`);
  const fixed = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  assert.equal(fixed.version, PACKAGE.version);
  assert.equal(fixed.packages[''].version, PACKAGE.version);
  assert.equal(report.memory.hit_rate, 1);
  assert.equal(report.memory.tries, 1);
  assert.equal(report.report_line, 'agent: sync package-lock version · hit rate 100% (1/1) · 0 blocked');

  const memoryPath = path.join(tmp, '.agent', 'memory.json');
  assert.equal(fs.existsSync(memoryPath), true);
  const saved = JSON.parse(fs.readFileSync(memoryPath, 'utf8'));
  assert.equal(saved.version, 1);
  assert.equal(saved.stats.sync_version_consistency.wins, 1);
  assert.equal(saved.history.length, 1);
  assert.equal(saved.history[0].ok, true);
  const leftovers = fs.readdirSync(path.dirname(memoryPath)).filter((name) => name.includes('.tmp-'));
  assert.deepEqual(leftovers, []);

  const again = agent.run_cycle({ root: tmp, ci: false, lint: false });
  assert.equal(again.chosen, null, 'the clean copy has nothing left to fix');
  assert.equal(again.report_line, 'agent: nothing to do · hit rate 100% (1/1) · 0 blocked');
  assert.equal(again.candidates.length, 0);
});

test('the app wires the agent panel row, IPC and flags', () => {
  const main = fs.readFileSync(path.join(REPO_ROOT, 'main.js'), 'utf8');
  const preload = fs.readFileSync(path.join(REPO_ROOT, 'preload.js'), 'utf8');
  const html = fs.readFileSync(path.join(REPO_ROOT, 'renderer', 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(REPO_ROOT, 'renderer', 'agent.js'), 'utf8');
  const css = fs.readFileSync(path.join(REPO_ROOT, 'renderer', 'redesign.css'), 'utf8');

  assert.match(main, /const repoAgent = require\('\.\/src\/agent'\);/);
  assert.match(main, /handle\('agent:status', async \(\) => repoAgent\.status\(\)\);/);
  assert.match(main, /handle\('agent:run', async \(payload\) => \{/);
  assert.match(main, /payload\.run !== true/);
  assert.match(main, /app\.isPackaged/);
  assert.match(main, /ELECTRON_RUN_AS_NODE: '1'/);
  assert.match(main, /--agent-run\s+run one repo agent cycle and exit/);
  assert.match(main, /--agent-status\s+print the repo agent status and exit/);
  assert.match(main, /--dry-run\s+with --agent-run/);
  assert.match(main, /--json\s+with --agent-run or --agent-status/);
  assert.match(main, /if \(process\.argv\.includes\('--agent-status'\)\)/);
  assert.match(main, /if \(process\.argv\.includes\('--agent-run'\)\)/);

  assert.match(preload, /getAgentStatus: \(\) => invoke\('agent:status'\),/);
  assert.match(preload, /runAgent: \(\) => invoke\('agent:run', \{ run: true \}\),/);

  assert.match(html, /id="agentRow"/);
  assert.match(html, /id="agentLine"/);
  assert.match(html, /id="agentRun"/);
  assert.match(html, /<script src="agent\.js"><\/script>/);
  assert.ok(html.indexOf('<script src="agent.js">') > html.indexOf('<script src="accounts.js">'));

  assert.match(renderer, /function paintAgent\(\)/);
  assert.match(renderer, /async function loadAgentStatus\(\)/);
  assert.match(renderer, /async function runAgentUi\(\)/);
  assert.match(renderer, /function wireAgent\(\)/);
  assert.match(renderer, /AGENT_IDLE_LINE = 'agent: nothing to do · hit rate 0% \(0\/0\) · 0 blocked'/);

  assert.match(css, /\.agent-row \{/);
  assert.match(css, /\.agent-line \{/);
  assert.match(css, /\.score-card > \.agent-row/);
  assert.match(css, /@media \(max-width: 640px\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(fs.readFileSync(path.join(REPO_ROOT, 'eslint.config.js'), 'utf8'), /renderer\/agent\.js/);
  assert.ok(PACKAGE.build.files.includes('.agent/memory.json'));
});

test('context-aware rates rank a working context higher than a failing one', () => {
  const root = makeFixture({ lockVersion: '1.0.0', readmeVersion: '1.0.0' });
  const lock = candidate('sync_version_consistency', 'package-lock.json', 0.95);
  const readme = candidate('sync_version_consistency', 'README.md', 0.92);
  for (let index = 0; index < 3; index += 1) {
    agent.learn(lock, { ok: true, detail: 'fixed lock' }, { root });
  }
  agent.learn(readme, { ok: false, detail: 'readme locked' }, { root });
  agent.learn(readme, { ok: false, detail: 'readme locked' }, { root });
  const memory = JSON.parse(read(root, '.agent/memory.json'));
  const kindRate = agent.rate('sync_version_consistency', memory);
  const lockRate = agent.rate('sync_version_consistency', memory, 'package-lock.json');
  const readmeRate = agent.rate('sync_version_consistency', memory, 'README.md');
  assert.ok(lockRate > kindRate, 'the working context beats the kind average');
  assert.ok(kindRate > readmeRate, 'the failing context falls below the kind average');
  assert.ok(Math.abs(kindRate - 4 / 7) < 1e-9);
  assert.ok(Math.abs(lockRate - (4 / 7 + (3 / 5) * (0.8 - 4 / 7))) < 1e-9);
  assert.ok(Math.abs(readmeRate - (4 / 7 + 0.25) / 2) < 1e-9);

  const observation = agent.observe({ root, lint: false, ci: false });
  const ranked = agent.decide(observation, { root });
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].context, 'package-lock.json');
  assert.ok(ranked[0].score > ranked[1].score);
  assert.equal(ranked[0].score, agent.scoreFor(0.95, lockRate));
  assert.equal(ranked[1].score, agent.scoreFor(0.92, readmeRate));

  const status = agent.status({ root });
  assert.equal(status.per_kind.sync_version_consistency.contexts['package-lock.json'].rate, 0.8);
  assert.equal(status.per_kind.sync_version_consistency.contexts['README.md'].rate, 0.25);
  assert.equal(status.per_kind.sync_version_consistency.contexts['README.md'].streak, 2);
});

test('recent outcomes move the rate faster than the plain Laplace prior', () => {
  const root = makeFixture();
  const target = candidate('refresh_test_cache', 'npm test', 0.5);
  for (let index = 0; index < 10; index += 1) {
    agent.learn(target, { ok: true, detail: `win ${index}` }, { root });
  }
  let memory = JSON.parse(read(root, '.agent/memory.json'));
  assert.equal(agent.rate('refresh_test_cache', memory), (11 / 12 + 6 / 7) / 2);
  for (let index = 0; index < 3; index += 1) {
    agent.learn(target, { ok: false, detail: `loss ${index}` }, { root });
  }
  memory = JSON.parse(read(root, '.agent/memory.json'));
  const entry = memory.stats.refresh_test_cache;
  assert.equal(agent.rateFor(memory.stats, 'refresh_test_cache'), 11 / 15);
  assert.equal(agent.recentRateFor(entry), 3 / 7);
  assert.equal(agent.rate('refresh_test_cache', memory), (11 / 15 + 3 / 7) / 2);
  assert.ok(agent.rate('refresh_test_cache', memory) < agent.rateFor(memory.stats, 'refresh_test_cache'));

  const status = agent.status({ root });
  assert.equal(status.per_kind.refresh_test_cache.laplace_rate, 0.7333);
  assert.equal(status.per_kind.refresh_test_cache.recent_rate, 0.4286);
  assert.equal(status.per_kind.refresh_test_cache.rate, 0.581);
  assert.equal(status.per_kind.refresh_test_cache.streak, 3);

  const observation = checkObservation({
    checks: [
      { name: 'tests', ok: false, detail: 'test result is stale: last run unknown' },
      { name: 'icon_assets', ok: false, detail: 'assets/icon.ico is missing' },
    ],
  });
  const withRecent = agent.decide(observation, { memory });
  assert.equal(withRecent[0].kind, 'rebuild_icon', 'recent losses drop the test action below the healthy one');
  assert.equal(withRecent[1].kind, 'refresh_test_cache');
  assert.equal(withRecent[1].score, 0.3429);

  const flat = JSON.parse(JSON.stringify(memory));
  flat.history = [];
  flat.stats.refresh_test_cache.recent = [];
  flat.stats.refresh_test_cache.contexts['npm test'].recent = [];
  const laplaceOnly = agent.decide(observation, { memory: flat });
  assert.equal(laplaceOnly[0].kind, 'refresh_test_cache', 'without the recent window the old prior still wins');
  assert.equal(laplaceOnly[0].score, 0.4);
});

test('the failure streak resets on success and counts again after it', () => {
  const root = makeFixture();
  const target = candidate('refresh_renders', 'docs/renders', 0.38);
  let summary = agent.learn(target, { ok: false, detail: 'fail 1' }, { root });
  assert.equal(summary.per_kind.refresh_renders.streak, 1);
  assert.equal(summary.per_kind.refresh_renders.contexts['docs/renders'].streak, 1);
  assert.equal(summary.blocked.length, 0);
  summary = agent.learn(target, { ok: false, detail: 'fail 2' }, { root });
  assert.equal(summary.per_kind.refresh_renders.streak, 2);
  assert.equal(summary.blocked.length, 1);
  assert.equal(summary.blocked[0].failures, 2);
  assert.match(summary.blocked[0].until, /^\d{4}-\d{2}-\d{2}T/);
  summary = agent.learn(target, { ok: true, detail: 'worked' }, { root });
  assert.equal(summary.per_kind.refresh_renders.streak, 0);
  assert.equal(summary.per_kind.refresh_renders.contexts['docs/renders'].streak, 0);
  assert.equal(summary.blocked.length, 0, 'success clears the block and the streak');
  summary = agent.learn(target, { ok: false, detail: 'fail 3' }, { root });
  assert.equal(summary.per_kind.refresh_renders.streak, 1, 'the streak starts again after a success');
  assert.equal(summary.blocked.length, 0, 'one failure after a success does not block');
  const saved = JSON.parse(read(root, '.agent/memory.json'));
  assert.deepEqual(saved.stats.refresh_renders.recent, [false, false, true, false]);
});

test('a blocked action waits for the cooldown and retries with a penalty', () => {
  const root = makeFixture({ lockVersion: '1.0.0' });
  write(root, 'CHANGELOG.md', '## 2.0.0 - 2026-12-29\n\n- **Fresh thing**: a new line.\n');
  const lock = candidate('sync_version_consistency', 'package-lock.json', 0.95);
  const t0 = Date.parse('2026-12-29T22:00:00.000Z');
  for (let index = 0; index < 3; index += 1) {
    agent.learn(lock, { ok: true, detail: 'fixed' }, { root, now: t0 - 60 * 60 * 1000 });
  }
  agent.learn(lock, { ok: false, detail: 'no 1' }, { root, now: t0 });
  const summary = agent.learn(lock, { ok: false, detail: 'no 2' }, { root, now: t0 });
  assert.equal(summary.blocked.length, 1);
  assert.equal(summary.blocked[0].until, '2026-12-29T22:30:00.000Z');

  // Inside the cooldown the top action is skipped and the next one runs.
  const inside = agent.run_cycle({ root, dryRun: true, lint: false, ci: false, now: t0 + 10 * 60 * 1000 });
  assert.equal(inside.chosen.kind, 'sync_short_changelog');
  assert.equal(inside.explored, true, 'the agent explores the lower-ranked action');
  assert.equal(inside.skipped.length, 1);
  assert.equal(inside.skipped[0].kind, 'sync_version_consistency');
  assert.equal(inside.skipped[0].until, '2026-12-29T22:30:00.000Z');
  const statusInside = agent.status({ root, now: t0 + 10 * 60 * 1000 });
  assert.equal(statusInside.blocked_active, 1);
  assert.equal(statusInside.blocked[0].active, true);

  // Still blocked right before the cooldown ends.
  const before = agent.run_cycle({ root, dryRun: true, lint: false, ci: false, now: t0 + 29 * 60 * 1000 });
  assert.equal(before.chosen.kind, 'sync_short_changelog');
  assert.equal(before.skipped.length, 1);

  // After the cooldown the action returns with a retry penalty and is marked retrying.
  const after = agent.decide(agent.observe({ root, lint: false, ci: false }), { root, now: t0 + 31 * 60 * 1000 });
  const retry = after.find((entry) => entry.context === 'package-lock.json');
  assert.equal(retry.retrying, true);
  const baseScore = agent.scoreFor(0.95, agent.rate('sync_version_consistency', { root }, 'package-lock.json', t0 + 31 * 60 * 1000));
  assert.equal(retry.score, Math.round(baseScore * agent.RETRY_PENALTY * 10000) / 10000);
  assert.ok(retry.score < 0.55, 'the retry penalty lets the healthy action go first');
  const statusAfter = agent.status({ root, now: t0 + 31 * 60 * 1000 });
  assert.equal(statusAfter.blocked_active, 0);
  assert.equal(statusAfter.blocked[0].active, false);
  const run = agent.run_cycle({ root, dryRun: true, lint: false, ci: false, now: t0 + 31 * 60 * 1000 });
  assert.equal(run.chosen.kind, 'sync_short_changelog');
  assert.equal(run.skipped.length, 0);
  assert.equal(run.candidates.find((entry) => entry.context === 'package-lock.json').retrying, true);

  // Fix the short changelog so the retry is the only useful action left.
  const fixed = agent.act(candidate('sync_short_changelog', 'renderer/app.js', 0.88), { root });
  assert.equal(fixed.ok, true);
  freshCache(root);
  const retryRun = agent.run_cycle({ root, dryRun: true, lint: false, ci: false, now: t0 + 31 * 60 * 1000 });
  assert.equal(retryRun.chosen.kind, 'sync_version_consistency');
  assert.equal(retryRun.chosen.context, 'package-lock.json');
  assert.equal(retryRun.chosen.retrying, true);
  assert.equal(retryRun.result.ok, true);
  assert.equal(retryRun.result.detail, 'would set package-lock.json to 2.0.0');

  // A failed retry doubles the cooldown and raises the failure count.
  const failed = agent.learn(lock, { ok: false, detail: 'no 3' }, { root, now: t0 + 31 * 60 * 1000 });
  assert.equal(failed.blocked[0].failures, 3);
  assert.equal(failed.blocked[0].until, '2026-12-29T23:31:00.000Z');
  // A successful retry clears the block.
  const cleared = agent.learn(lock, { ok: true, detail: 'fixed' }, { root, now: t0 + 62 * 60 * 1000 });
  assert.equal(cleared.blocked.length, 0);
});

test('status shows per-kind confidence, streak, recent rate and contexts', () => {
  const root = makeFixture();
  const target = candidate('refresh_renders', 'docs/renders', 0.38);
  agent.learn(target, { ok: true, detail: 'one' }, { root, durationMs: 30 });
  assert.equal(agent.status({ root }).per_kind.refresh_renders.confidence, 'low');
  agent.learn(target, { ok: true, detail: 'two' }, { root, durationMs: 50 });
  assert.equal(agent.status({ root }).per_kind.refresh_renders.confidence, 'low');
  agent.learn(target, { ok: true, detail: 'three' }, { root, durationMs: 40 });
  assert.equal(agent.status({ root }).per_kind.refresh_renders.confidence, 'medium');
  for (let index = 0; index < 5; index += 1) {
    agent.learn(target, { ok: true, detail: `more ${index}` }, { root });
  }
  const status = agent.status({ root });
  assert.equal(status.per_kind.refresh_renders.tries, 8);
  assert.equal(status.per_kind.refresh_renders.confidence, 'high');
  assert.equal(status.per_kind.refresh_renders.avg_ms, 40);
  assert.equal(status.per_kind.refresh_renders.contexts['docs/renders'].confidence, 'high');
  assert.equal(status.per_kind.refresh_renders.contexts['docs/renders'].avg_ms, 40);
  const text = runCli(['status', '--root', root]);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /kind: refresh_renders · 8\/8 · rate 88% · confidence high · streak 0 · recent 86% · avg 40 ms/);
  assert.match(text.stdout, /context docs\/renders · 8\/8 · rate 88% · confidence high/);
});

test('icon check catches bad files and rebuild_icon rebuilds them', () => {
  const root = makeFixture();
  fs.rmSync(path.join(root, 'assets', 'icon.ico'));
  const before = agent.observe({ root, lint: false, ci: false });
  const iconCheck = before.checks.find((check) => check.name === 'icon_assets');
  assert.equal(iconCheck.ok, false);
  assert.match(iconCheck.detail, /assets\/icon\.ico is missing/);
  const ranked = agent.decide(before, { root });
  assert.equal(ranked[0].kind, 'rebuild_icon');
  assert.equal(ranked[0].context, 'assets/icon.ico');
  assert.equal(ranked[0].base, 0.6);

  const dry = agent.act(ranked[0], { root, dryRun: true });
  assert.equal(dry.ok, true);
  assert.equal(dry.changed, true);
  assert.match(dry.detail, /would rebuild assets\/icon\.png and assets\/icon\.ico/);
  assert.equal(fs.existsSync(path.join(root, 'assets', 'icon.ico')), false);

  const real = agent.act(ranked[0], { root });
  assert.equal(real.ok, true);
  assert.equal(real.changed, true);
  assert.equal(real.detail, 'rebuilt assets/icon.png and assets/icon.ico');
  const after = agent.observe({ root, lint: false, ci: false });
  assert.equal(after.checks.find((check) => check.name === 'icon_assets').ok, true);

  const again = agent.act(ranked[0], { root });
  assert.deepEqual(again, { ok: true, changed: false, detail: 'assets/icon.png and assets/icon.ico were already up to date' });

  write(root, 'assets/icon.png', 'not a png');
  const badPng = agent.observe({ root, lint: false, ci: false }).checks.find((check) => check.name === 'icon_assets');
  assert.equal(badPng.ok, false);
  assert.match(badPng.detail, /not a PNG/);
  const fixed = agent.act(ranked[0], { root });
  assert.equal(fixed.ok, true);
  assert.equal(fixed.changed, true);

  const empty = tempRoot('ezuryseth-agent-icon-');
  const missing = agent.act(ranked[0], { root: empty });
  assert.equal(missing.ok, false);
  assert.match(missing.detail, /scripts\/make-icon\.js is missing/);
});

test('the renders check flags any render older than the renderer', () => {
  const root = makeFixture();
  write(root, 'docs/renders/ezuryseth-extra.png', 'png');
  const old = new Date(Date.now() - 10 * 60 * 1000);
  fs.utimesSync(path.join(root, 'docs/renders/ezuryseth-extra.png'), old, old);
  const stale = agent.observe({ root, lint: false, ci: false }).checks.find((check) => check.name === 'renders_fresh');
  assert.equal(stale.ok, false);
  assert.match(stale.detail, /renders are older than/);
  const now = new Date();
  fs.utimesSync(path.join(root, 'docs/renders/ezuryseth-extra.png'), now, now);
  const fresh = agent.observe({ root, lint: false, ci: false }).checks.find((check) => check.name === 'renders_fresh');
  assert.equal(fresh.ok, true);
  assert.equal(fresh.detail, '2 renders match the renderer');
});

test('readme links check reports broken local links', () => {
  const root = makeFixture();
  const ok = agent.observe({ root, lint: false, ci: false }).checks.find((check) => check.name === 'readme_links');
  assert.equal(ok.ok, true);
  assert.equal(ok.detail, '1 local link(s) resolve');
  write(root, 'README.md', `${read(root, 'README.md')}\nSee [the missing guide](docs/NOPE.md#part).\n`);
  const broken = agent.observe({ root, lint: false, ci: false });
  const linkCheck = broken.checks.find((check) => check.name === 'readme_links');
  assert.equal(linkCheck.ok, false);
  assert.match(linkCheck.detail, /broken local link\(s\): docs\/NOPE\.md/);
  assert.deepEqual(agent.decide(broken, { root }), []);
});

test('old memory files gain recent outcomes, streaks and contexts from history', () => {
  const legacy = {
    version: 1,
    stats: {
      sync_short_changelog: { wins: 1, losses: 2, tries: 3, last: '2026-12-29T20:00:00.000Z' },
    },
    blocked: [
      { kind: 'sync_short_changelog', context: 'renderer/app.js', failures: 2, since: '2026-12-29T20:00:00.000Z' },
    ],
    history: [
      { ts: '2026-12-29T19:00:00.000Z', kind: 'sync_short_changelog', context: 'renderer/app.js', score: 0.5, ok: true, detail: 'win' },
      { ts: '2026-12-29T19:30:00.000Z', kind: 'sync_short_changelog', context: 'renderer/app.js', score: 0.5, ok: false, detail: 'fail' },
      { ts: '2026-12-29T20:00:00.000Z', kind: 'sync_short_changelog', context: 'renderer/app.js', score: 0.5, ok: false, detail: 'fail' },
    ],
  };
  const memory = agent.normalizeMemory(legacy);
  assert.deepEqual(memory.stats.sync_short_changelog.recent, [true, false, false]);
  assert.equal(memory.stats.sync_short_changelog.streak, 2);
  assert.equal(memory.stats.sync_short_changelog.last_failure, '2026-12-29T20:00:00.000Z');
  assert.equal(memory.stats.sync_short_changelog.contexts['renderer/app.js'].wins, 1);
  assert.equal(memory.stats.sync_short_changelog.contexts['renderer/app.js'].losses, 2);
  assert.equal(memory.stats.sync_short_changelog.contexts['renderer/app.js'].streak, 2);
  assert.equal(memory.stats.sync_short_changelog.contexts['renderer/app.js'].last_failure, '2026-12-29T20:00:00.000Z');
  assert.equal(memory.blocked[0].until, null);
  const since = Date.parse('2026-12-29T20:00:00.000Z');
  assert.equal(agent.cooldownUntilMs(memory.blocked[0]), since + agent.BLOCK_COOLDOWN_MS);
  assert.equal(agent.isBlockedAt(memory.blocked[0], since + 60 * 1000), true);
  assert.equal(agent.isBlockedAt(memory.blocked[0], since + agent.BLOCK_COOLDOWN_MS + 1), false);
  const active = agent.summarizeMemory(memory, since + 60 * 1000);
  assert.equal(active.blocked[0].active, true);
  assert.equal(active.blocked_active, 1);
  const expired = agent.summarizeMemory(memory, since + agent.BLOCK_COOLDOWN_MS + 1);
  assert.equal(expired.blocked[0].active, false);
  assert.equal(expired.blocked_active, 0);
});

test('cli run prints skipped and explored actions while the top one is blocked', () => {
  const root = makeFixture({ lockVersion: '1.0.0' });
  write(root, 'CHANGELOG.md', '## 2.0.0 - 2026-12-29\n\n- **Fresh thing**: a new line.\n');
  const since = new Date().toISOString();
  const until = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  write(root, '.agent/memory.json', `${JSON.stringify({
    version: 1,
    stats: {
      sync_version_consistency: {
        wins: 3,
        losses: 2,
        tries: 5,
        last: since,
        streak: 2,
        recent: [true, true, true, false, false],
        contexts: {
          'package-lock.json': {
            wins: 3,
            losses: 2,
            tries: 5,
            streak: 2,
            recent: [true, true, true, false, false],
            last: since,
          },
        },
      },
    },
    blocked: [{ kind: 'sync_version_consistency', context: 'package-lock.json', failures: 2, since, until }],
    history: [],
  }, null, 2)}\n`);
  const result = runCli(['run', '--dry-run', '--root', root]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^agent: sync the short changelog · hit rate 60% \(3\/5\) · 1 blocked/m);
  assert.match(result.stdout, /skipped: sync_version_consistency \(package-lock\.json\) · blocked until /);
  assert.match(result.stdout, /chosen: sync_short_changelog \(renderer\/app\.js\) · score 0\.55/);
  assert.match(result.stdout, /explored: sync_short_changelog \(renderer\/app\.js\) · the top action is blocked/);
});

test('a real cycle on a copy of the repo rebuilds a missing icon', { timeout: 180000 }, () => {
  const tmp = copyRepo();
  fs.rmSync(path.join(tmp, 'assets', 'icon.ico'));
  const report = agent.run_cycle({ root: tmp, ci: false, lint: false });
  assert.equal(report.chosen.kind, 'rebuild_icon');
  assert.equal(report.chosen.context, 'assets/icon.ico');
  assert.equal(report.result.ok, true);
  assert.equal(report.result.changed, true);
  assert.equal(fs.existsSync(path.join(tmp, 'assets', 'icon.ico')), true);
  assert.equal(fs.existsSync(path.join(tmp, 'assets', 'icon.png')), true);
  assert.equal(report.memory.tries, 1);
  assert.equal(report.memory.per_kind.rebuild_icon.wins, 1);
  const saved = JSON.parse(fs.readFileSync(path.join(tmp, '.agent', 'memory.json'), 'utf8'));
  assert.equal(saved.stats.rebuild_icon.contexts['assets/icon.ico'].wins, 1);
});

test('docs freshness and package files checks report real gaps', () => {
  const root = makeFixture();
  const observeClean = () => {
    freshCache(root);
    return agent.observe({ root, lint: false, ci: false });
  };
  fs.rmSync(path.join(root, 'docs', 'research', 'round-2.0.0.md'));
  const noNote = observeClean();
  const noteCheck = noNote.checks.find((check) => check.name === 'docs_freshness');
  assert.equal(noteCheck.ok, false);
  assert.match(noteCheck.detail, /docs\/research\/round-2\.0\.0\.md is missing/);
  assert.deepEqual(agent.decide(noNote, { root }), []);
  write(root, 'docs/research/round-2.0.0.md', '   \n');
  const emptyNote = observeClean().checks.find((check) => check.name === 'docs_freshness');
  assert.equal(emptyNote.ok, false);
  assert.match(emptyNote.detail, /is empty/);
  write(root, 'docs/research/round-2.0.0.md', '# Notes\n');
  write(root, 'docs/VERIFY.md', '# Verify\n\n## Other (1.0.0)\n');
  const noSection = observeClean().checks.find((check) => check.name === 'docs_freshness');
  assert.equal(noSection.ok, false);
  assert.match(noSection.detail, /docs\/VERIFY\.md has no section for 2\.0\.0/);
  write(root, 'docs/VERIFY.md', '# Verify\n\n## Feature (2.0.0)\n');
  assert.equal(observeClean().checks.find((check) => check.name === 'docs_freshness').ok, true);

  fs.rmSync(path.join(root, 'scripts', 'run-tests.mjs'));
  const missingScript = observeClean();
  const scriptCheck = missingScript.checks.find((check) => check.name === 'package_files');
  assert.equal(scriptCheck.ok, false);
  assert.match(scriptCheck.detail, /script test points to missing scripts\/run-tests\.mjs/);
  assert.deepEqual(agent.decide(missingScript, { root }), []);
  write(root, 'scripts/run-tests.mjs', 'process.exit(0);\n');
  const pkg = JSON.parse(read(root, 'package.json'));
  pkg.main = 'main.js';
  pkg.build.files = ['main.js', 'src/**/*', 'assets/icon.png'];
  write(root, 'package.json', `${JSON.stringify(pkg, null, 2)}\n`);
  const missingMain = observeClean().checks.find((check) => check.name === 'package_files');
  assert.equal(missingMain.ok, false);
  assert.match(missingMain.detail, /main entry main\.js is missing/);
  assert.match(missingMain.detail, /build file main\.js is missing/);
  assert.match(missingMain.detail, /build file src\/\*\*\/\* is missing/);
  write(root, 'main.js', "'use strict';\n");
  write(root, 'src/app.js', "'use strict';\n");
  const fixed = observeClean().checks.find((check) => check.name === 'package_files');
  assert.equal(fixed.ok, true);
  assert.equal(fixed.detail, 'main entry, 3 build file(s), 1 script target(s) exist');
});

test('prune memory removes stale blocks and unknown kinds and is idempotent', () => {
  const root = makeFixture();
  const now = Date.parse('2026-12-30T12:00:00.000Z');
  const staleSince = new Date(now - 3 * 24 * 60 * 60 * 1000).toISOString();
  const activeSince = new Date(now - 10 * 60 * 1000).toISOString();
  const activeUntil = new Date(now + 20 * 60 * 1000).toISOString();
  write(root, '.agent/memory.json', `${JSON.stringify({
    version: 1,
    stats: {
      refresh_test_cache: { wins: 2, losses: 0, tries: 2, last: staleSince, streak: 0, recent: [true, true], contexts: {} },
      old_action: { wins: 1, losses: 1, tries: 2, last: staleSince, streak: 0, recent: [true, false], contexts: {} },
    },
    blocked: [
      { kind: 'refresh_renders', context: 'docs/renders', failures: 2, since: staleSince, until: staleSince },
      { kind: 'refresh_test_cache', context: 'npm test', failures: 2, since: activeSince, until: activeUntil },
      { kind: 'old_action', context: 'old', failures: 2, since: activeSince, until: activeUntil },
    ],
    history: [
      { ts: staleSince, kind: 'refresh_test_cache', context: 'npm test', score: 0.5, ok: true, detail: 'win' },
      { ts: staleSince, kind: 'old_action', context: 'old', score: 0.5, ok: false, detail: 'old fail' },
    ],
  }, null, 2)}\n`);
  const before = agent.observe({ root, lint: false, ci: false, now });
  const health = before.checks.find((check) => check.name === 'memory_health');
  assert.equal(health.ok, false);
  assert.match(health.detail, /1 stale block\(s\)/);
  assert.match(health.detail, /3 record\(s\) for unknown kind\(s\)/);
  const ranked = agent.decide(before, { root, now });
  assert.equal(ranked[0].kind, 'prune_memory');
  assert.equal(ranked[0].context, '.agent/memory.json');
  assert.equal(ranked[0].base, 0.3);
  assert.equal(ranked[0].score, 0.3 * (0.25 + 0.75 * 0.5));

  const dry = agent.act(ranked[0], { root, dryRun: true, now });
  assert.equal(dry.ok, true);
  assert.equal(dry.changed, true);
  assert.match(dry.detail, /would prune 1 stale block\(s\) and 3 record\(s\) for unknown kind\(s\)/);
  const untouched = JSON.parse(read(root, '.agent/memory.json'));
  assert.equal(untouched.blocked.length, 3);

  const pruned = agent.act(ranked[0], { root, now });
  assert.equal(pruned.ok, true);
  assert.equal(pruned.changed, true);
  assert.equal(pruned.detail, 'pruned 1 stale block(s) and 3 record(s) for unknown kind(s)');
  const saved = JSON.parse(read(root, '.agent/memory.json'));
  assert.deepEqual(Object.keys(saved.stats), ['refresh_test_cache']);
  assert.deepEqual(saved.blocked.map((entry) => entry.kind), ['refresh_test_cache']);
  assert.equal(saved.blocked[0].context, 'npm test');
  assert.deepEqual(saved.history.map((entry) => entry.kind), ['refresh_test_cache']);

  const again = agent.act(ranked[0], { root, now });
  assert.deepEqual(again, { ok: true, changed: false, detail: 'memory is already tidy' });
  freshCache(root);
  const after = agent.observe({ root, lint: false, ci: false, now });
  const tidy = after.checks.find((check) => check.name === 'memory_health');
  assert.equal(tidy.ok, true);
  assert.equal(tidy.detail, 'memory is tidy (1 kind(s), 1 block(s))');
  assert.deepEqual(agent.decide(after, { root, now }), []);

  write(root, '.agent/memory.json', '{broken');
  const invalid = agent.observe({ root, lint: false, ci: false, now });
  const invalidHealth = invalid.checks.find((check) => check.name === 'memory_health');
  assert.equal(invalidHealth.ok, false);
  assert.equal(invalidHealth.detail, 'memory file is not valid');
  assert.deepEqual(agent.decide(invalid, { root, now }).map((entry) => entry.kind), ['repair_memory_file']);
  const refused = agent.act(ranked[0], { root, now });
  assert.equal(refused.ok, false);
  assert.match(refused.detail, /repair it first/);
});

test('each failed retry doubles the cooldown up to six hours', () => {
  assert.equal(agent.cooldownForFailures(1), agent.BLOCK_COOLDOWN_MS);
  assert.equal(agent.cooldownForFailures(2), 30 * 60 * 1000);
  assert.equal(agent.cooldownForFailures(3), 60 * 60 * 1000);
  assert.equal(agent.cooldownForFailures(4), 120 * 60 * 1000);
  assert.equal(agent.cooldownForFailures(5), 240 * 60 * 1000);
  assert.equal(agent.cooldownForFailures(6), 360 * 60 * 1000);
  assert.equal(agent.cooldownForFailures(12), agent.MAX_BLOCK_COOLDOWN_MS);

  const root = makeFixture();
  const target = candidate('refresh_renders', 'docs/renders', 0.38);
  const t0 = Date.parse('2026-12-30T10:00:00.000Z');
  let summary = agent.learn(target, { ok: false, detail: 'fail 1' }, { root, now: t0 });
  assert.equal(summary.blocked.length, 0);
  summary = agent.learn(target, { ok: false, detail: 'fail 2' }, { root, now: t0 + 1000 });
  assert.equal(summary.blocked[0].failures, 2);
  assert.equal(summary.blocked[0].until, '2026-12-30T10:30:01.000Z');
  summary = agent.learn(target, { ok: false, detail: 'fail 3' }, { root, now: Date.parse('2026-12-30T10:31:00.000Z') });
  assert.equal(summary.blocked[0].failures, 3);
  assert.equal(summary.blocked[0].until, '2026-12-30T11:31:00.000Z');
  summary = agent.learn(target, { ok: false, detail: 'fail 4' }, { root, now: Date.parse('2026-12-30T11:32:00.000Z') });
  assert.equal(summary.blocked[0].failures, 4);
  assert.equal(summary.blocked[0].until, '2026-12-30T13:32:00.000Z');
  summary = agent.learn(target, { ok: false, detail: 'fail 5' }, { root, now: Date.parse('2026-12-30T13:33:00.000Z') });
  assert.equal(summary.blocked[0].failures, 5);
  assert.equal(summary.blocked[0].until, '2026-12-30T17:33:00.000Z');
  summary = agent.learn(target, { ok: false, detail: 'fail 6' }, { root, now: Date.parse('2026-12-30T17:34:00.000Z') });
  assert.equal(summary.blocked[0].failures, 6);
  assert.equal(summary.blocked[0].until, '2026-12-30T23:34:00.000Z');
  summary = agent.learn(target, { ok: false, detail: 'fail 7' }, { root, now: Date.parse('2026-12-30T23:35:00.000Z') });
  assert.equal(summary.blocked[0].failures, 7);
  assert.equal(summary.blocked[0].until, '2026-12-31T05:35:00.000Z');
});

test('a real cycle saves the last observation and skips unchanged writes', () => {
  const root = makeFixture({ lockVersion: '1.0.0' });
  assert.equal(fs.existsSync(path.join(root, '.agent', 'memory.json')), false);
  const dry = agent.run_cycle({ root, dryRun: true, lint: false, ci: false });
  assert.equal(dry.chosen.kind, 'sync_version_consistency');
  assert.equal(fs.existsSync(path.join(root, '.agent', 'memory.json')), false);

  const first = agent.run_cycle({ root, lint: false, ci: false });
  assert.equal(first.result.ok, true);
  const saved = JSON.parse(read(root, '.agent/memory.json'));
  assert.equal(saved.history.length, 1);
  const observed = saved.last_observation;
  assert.equal(observed.version, '2.0.0');
  assert.equal(observed.checks_total, 25);
  assert.equal(observed.checks_ok, 24);
  assert.deepEqual(observed.failed, ['version_consistency']);
  assert.deepEqual(observed.tests, { total: 5, passed: 5, failed: 0 });
  assert.equal(observed.ci, 'unknown');
  assert.equal(observed.errors, 0);
  assert.equal(typeof observed.slowest_check, 'string');
  assert.equal(typeof observed.slowest_ms, 'number');
  assert.equal(typeof observed.observe_ms, 'number');
  assert.match(observed.timestamp, /^\d{4}-\d{2}-\d{2}T/);

  const status = agent.status({ root });
  assert.deepEqual(status.last_observation, observed);
  const text = runCli(['status', '--root', root]);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /observed: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z · 24\/25 checks ok · failed: version_consistency · slowest [a-z_]+ \d+ ms/);

  const second = agent.run_cycle({ root, lint: false, ci: false });
  assert.equal(second.chosen, null);
  const afterIdle = JSON.parse(read(root, '.agent/memory.json'));
  assert.equal(afterIdle.history.length, 1);
  assert.equal(afterIdle.last_observation.checks_ok, 25);
  assert.deepEqual(afterIdle.last_observation.failed, []);
  const before = read(root, '.agent/memory.json');
  const third = agent.run_cycle({ root, lint: false, ci: false });
  assert.equal(third.chosen, null);
  assert.equal(read(root, '.agent/memory.json'), before, 'an unchanged observation is not written again');
});

test('lint results are cached until a source file changes', () => {
  const root = tempRoot('ezuryseth-agent-lintcache-');
  write(root, 'package.json', `${JSON.stringify({ name: 'lint-cache-fixture', version: '1.0.0' }, null, 2)}\n`);
  fs.copyFileSync(path.join(REPO_ROOT, 'eslint.config.js'), path.join(root, 'eslint.config.js'));
  const modules = path.join(REPO_ROOT, 'node_modules');
  fs.symlinkSync(modules, path.join(root, 'node_modules'), 'junction');
  write(root, 'src/sample.js', 'const value = 1;\nconsole.log(value);\n');
  const cachePath = path.join(root, '.agent', 'lint-cache.json');
  assert.equal(fs.existsSync(cachePath), false);

  const first = agent.observe({ root, ci: false });
  const lintFirst = first.checks.find((check) => check.name === 'lint');
  assert.equal(lintFirst.ok, true, lintFirst.detail);
  assert.equal(lintFirst.detail, 'eslint is clean');
  assert.equal(fs.existsSync(cachePath), true);
  const cache = JSON.parse(read(root, '.agent/lint-cache.json'));
  assert.equal(cache.version, 1);
  assert.equal(cache.ok, true);

  const second = agent.observe({ root, ci: false });
  const lintSecond = second.checks.find((check) => check.name === 'lint');
  assert.equal(lintSecond.ok, true);
  assert.equal(lintSecond.detail, 'eslint is clean (cached)');

  write(root, 'src/sample.js', 'const value = 2;\nconsole.log(value);\n');
  const third = agent.observe({ root, ci: false });
  const lintThird = third.checks.find((check) => check.name === 'lint');
  assert.equal(lintThird.ok, true);
  assert.equal(lintThird.detail, 'eslint is clean');

  write(root, 'src/sample.js', 'if (!!value) {\n  console.log(value);\n}\n');
  const broken = agent.observe({ root, ci: false });
  const lintBroken = broken.checks.find((check) => check.name === 'lint');
  assert.equal(lintBroken.ok, false);
  assert.match(lintBroken.detail, /no-extra-boolean-cast/);
  assert.equal(fs.existsSync(cachePath), false, 'a failing lint run removes the cached clean result');
});

test('renderer assets and workflow targets checks report real gaps', () => {
  const root = makeFixture();
  const observeClean = () => {
    freshCache(root);
    return agent.observe({ root, lint: false, ci: false });
  };
  write(root, 'renderer/index.html', [
    '<!doctype html>',
    '<link rel="stylesheet" href="styles.css">',
    '<script src="app.js"></script>',
    '<script src="https://example.com/remote.js"></script>',
    '<script src="app.js?v=2"></script>',
    '<script src="extra.js"></script>',
    '',
  ].join('\n'));
  const missing = observeClean();
  const assetCheck = missing.checks.find((check) => check.name === 'renderer_assets');
  assert.equal(assetCheck.ok, false);
  assert.match(assetCheck.detail, /missing renderer file\(s\): styles\.css, extra\.js/);
  assert.deepEqual(agent.decide(missing, { root }), []);
  write(root, 'renderer/styles.css', 'body { color: #111; }\n');
  write(root, 'renderer/extra.js', "'use strict';\n");
  const assetsOk = observeClean().checks.find((check) => check.name === 'renderer_assets');
  assert.equal(assetsOk.ok, true);
  assert.equal(assetsOk.detail, '3 renderer script(s) and style(s) resolve');

  write(root, '.github/workflows/ci.yml', [
    'name: CI',
    'permissions:',
    '  contents: read',
    'concurrency:',
    '  group: ci',
    'jobs:',
    '  test:',
    '    steps:',
    '      - run: npm run lint',
    '      - run: node tools/check-readme.js && python3 tools/check_action_pins.py --self-test',
    '      - run: npm run lint',
    '',
  ].join('\n'));
  const broken = observeClean();
  const workflowCheck = broken.checks.find((check) => check.name === 'workflow_targets');
  assert.equal(workflowCheck.ok, false);
  assert.match(workflowCheck.detail, /names missing npm script lint/);
  assert.match(workflowCheck.detail, /runs missing file tools\/check-readme\.js/);
  assert.match(workflowCheck.detail, /runs missing file tools\/check_action_pins\.py/);
  assert.deepEqual(agent.decide(broken, { root }), []);
  const pkg = JSON.parse(read(root, 'package.json'));
  pkg.scripts.lint = 'eslint .';
  write(root, 'package.json', `${JSON.stringify(pkg, null, 2)}\n`);
  write(root, 'tools/check-readme.js', "'use strict';\n");
  write(root, 'tools/check_action_pins.py', 'print("ok")\n');
  const ok = observeClean().checks.find((check) => check.name === 'workflow_targets');
  assert.equal(ok.ok, true);
  assert.equal(ok.detail, '3 workflow command(s) point to real scripts and files');
});

test('higher failure counts lower the retry penalty and a streak drops confidence', () => {
  assert.equal(agent.retryPenaltyFor(2), 0.85);
  assert.equal(agent.retryPenaltyFor(3), 0.7225);
  assert.equal(agent.retryPenaltyFor(4), 0.6141);
  assert.equal(agent.retryPenaltyFor(5), 0.522);
  assert.equal(agent.retryPenaltyFor(6), 0.4437);
  assert.equal(agent.retryPenaltyFor(7), agent.RETRY_PENALTY_FLOOR);
  assert.equal(agent.retryPenaltyFor(20), agent.RETRY_PENALTY_FLOOR);
  assert.equal(agent.confidenceFor(10, 0), 'high');
  assert.equal(agent.confidenceFor(10, 1), 'high');
  assert.equal(agent.confidenceFor(10, 2), 'low');
  assert.equal(agent.confidenceFor(5, 2), 'low');
  assert.equal(agent.confidenceFor(2, 0), 'low');

  const root = makeFixture({ lockVersion: '1.0.0' });
  const lock = candidate('sync_version_consistency', 'package-lock.json', 0.95);
  const t0 = Date.parse('2026-12-30T10:00:00.000Z');
  for (let index = 0; index < 8; index += 1) {
    agent.learn(lock, { ok: true, detail: 'fixed' }, { root, now: t0 });
  }
  let status = agent.status({ root });
  assert.equal(status.per_kind.sync_version_consistency.confidence, 'high');
  for (let index = 0; index < 2; index += 1) {
    agent.learn(lock, { ok: false, detail: `no ${index}` }, { root, now: t0 + 1000 });
  }
  status = agent.status({ root });
  assert.equal(status.per_kind.sync_version_consistency.streak, 2);
  assert.equal(status.per_kind.sync_version_consistency.confidence, 'low');
  assert.equal(status.per_kind.sync_version_consistency.contexts['package-lock.json'].confidence, 'low');
  agent.learn(lock, { ok: true, detail: 'fixed again' }, { root, now: t0 + 2000 });
  status = agent.status({ root });
  assert.equal(status.per_kind.sync_version_consistency.confidence, 'high');

  const memory = agent.emptyMemory();
  memory.stats.sync_version_consistency = {
    wins: 0,
    losses: 4,
    tries: 4,
    last: '2026-12-30T10:00:00.000Z',
    streak: 4,
    recent: [false, false, false, false],
    contexts: {
      'package-lock.json': {
        wins: 0,
        losses: 4,
        tries: 4,
        streak: 4,
        recent: [false, false, false, false],
        last: '2026-12-30T10:00:00.000Z',
      },
    },
  };
  memory.blocked = [{
    kind: 'sync_version_consistency',
    context: 'package-lock.json',
    failures: 4,
    since: '2026-12-30T10:00:00.000Z',
    until: '2026-12-30T10:30:00.000Z',
  }];
  const observation = checkObservation({
    checks: [
      { name: 'version_consistency', ok: false, detail: 'mismatch: package-lock.json (package.json is 2.0.0)' },
      { name: 'renders_fresh', ok: false, detail: 'renders are older than renderer/app.js' },
    ],
  });
  const ranked = agent.decide(observation, { memory, now: t0 + 60 * 60 * 1000 });
  const retry = ranked.find((entry) => entry.context === 'package-lock.json');
  assert.equal(retry.retrying, true);
  assert.equal(retry.retry_penalty, 0.6141);
  const baseScore = agent.scoreFor(0.95, agent.rate('sync_version_consistency', memory, 'package-lock.json'));
  assert.equal(retry.score, Math.round(baseScore * 0.6141 * 10000) / 10000);
  assert.equal(ranked[0].kind, 'refresh_renders', 'the healthy lower action goes first after four failures');
});

test('ci results are cached for two minutes and refreshed after', () => {
  const root = makeFixture();
  write(root, '.github/workflows/ci.yml', 'name: CI\n');
  const cachePath = agent.ciCachePathFor(root);
  assert.equal(cachePath, path.join(root, '.agent', 'ci-cache.json'));
  write(root, '.agent/ci-cache.json', `${JSON.stringify({
    version: 1,
    ts: new Date().toISOString(),
    slug: 'ezurinho/ezuryseth',
    state: 'success',
    last: { workflow: 'CI', status: 'completed', conclusion: 'success', headSha: 'abc123' },
    detail: 'CI: success',
  }, null, 2)}\n`);
  const cached = agent.observe({ root, lint: false });
  assert.equal(cached.ci.state, 'success');
  assert.equal(cached.ci.last.workflow, 'CI');
  assert.equal(cached.ci.last.headSha, 'abc123');
  assert.equal(cached.ci.detail, 'CI: success (cached)');
  assert.deepEqual(cached.ci.workflows, ['ci.yml']);

  write(root, '.agent/ci-cache.json', `${JSON.stringify({
    version: 1,
    ts: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
    slug: 'ezurinho/ezuryseth',
    state: 'failure',
    last: { workflow: 'stale-workflow', status: 'completed', conclusion: 'failure', headSha: 'old' },
    detail: 'stale-workflow: failure',
  }, null, 2)}\n`);
  const stale = agent.observe({ root, lint: false });
  assert.equal(stale.ci.detail.endsWith('(cached)'), false);
  assert.notEqual(stale.ci.last && stale.ci.last.workflow, 'stale-workflow');

  write(root, '.agent/ci-cache.json', `${JSON.stringify({
    version: 1,
    ts: new Date().toISOString(),
    slug: 'someone/else',
    state: 'success',
    last: { workflow: 'other-workflow', status: 'completed', conclusion: 'success', headSha: 'zzz' },
    detail: 'other-workflow: success',
  }, null, 2)}\n`);
  const wrongSlug = agent.observe({ root, lint: false });
  assert.equal(wrongSlug.ci.detail.endsWith('(cached)'), false);
  assert.notEqual(wrongSlug.ci.last && wrongSlug.ci.last.workflow, 'other-workflow');
});

test('workflow pins and changelog order checks report real gaps', () => {
  const root = makeFixture();
  const observeClean = () => {
    freshCache(root);
    return agent.observe({ root, lint: false, ci: false });
  };
  write(root, '.github/workflows/ci.yml', [
    'name: CI',
    'permissions:',
    '  contents: read',
    'concurrency:',
    '  group: ci',
    'jobs:',
    '  test:',
    '    steps:',
    '      - uses: actions/checkout@v7',
    '      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0',
    '      - uses: ./local-action',
    '      - run: |',
    '          echo "uses: actions/fake@v1"',
    '',
  ].join('\n'));
  const broken = observeClean();
  const pinCheck = broken.checks.find((check) => check.name === 'workflow_pins');
  assert.equal(pinCheck.ok, false);
  assert.match(pinCheck.detail, /ci\.yml uses actions\/checkout@v7 without a full commit SHA/);
  assert.match(pinCheck.detail, /ci\.yml uses missing local action \.\/local-action/);
  assert.equal(/actions\/fake/.test(pinCheck.detail), false, 'a uses line inside a run block is not an action');
  assert.deepEqual(agent.decide(broken, { root }), []);
  write(root, 'local-action/action.yml', 'name: Local\n');
  write(root, '.github/workflows/ci.yml', [
    'name: CI',
    'permissions:',
    '  contents: read',
    'concurrency:',
    '  group: ci',
    'jobs:',
    '  test:',
    '    steps:',
    '      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0',
    '      - uses: ./local-action',
    '',
  ].join('\n'));
  const pinsOk = observeClean().checks.find((check) => check.name === 'workflow_pins');
  assert.equal(pinsOk.ok, true);
  assert.equal(pinsOk.detail, '2 action use(s) pinned to commit SHAs');

  write(root, 'CHANGELOG.md', [
    '## 2.0.0 - 2026-12-29',
    '',
    '- **First thing**: the first bullet.',
    '- **Second thing**: the second bullet.',
    '- Version 2.0.0.',
    '',
    '## 1.9.0 - 2026-12-28',
    '',
    '- **Older**: one line.',
    '',
    '## 1.10.0 - 2026-12-27',
    '',
    '- **Newer**: two lines.',
    '',
    '## 1.9.0 - 2026-12-26',
    '',
    '- **Repeat**: three lines.',
    '',
  ].join('\n'));
  const orderBroken = observeClean();
  const orderCheck = orderBroken.checks.find((check) => check.name === 'changelog_order');
  assert.equal(orderCheck.ok, false);
  assert.match(orderCheck.detail, /1\.10\.0 is newer than 1\.9\.0 above it/);
  assert.match(orderCheck.detail, /1\.9\.0 appears more than once/);
  assert.deepEqual(agent.decide(orderBroken, { root }), []);
});

test('action durations are learned and break ties between equal actions', () => {
  const memory = agent.emptyMemory();
  memory.stats.sync_version_consistency = {
    wins: 1,
    losses: 0,
    tries: 1,
    last: '2026-12-30T10:00:00.000Z',
    streak: 0,
    recent: [true],
    avg_ms: 120,
    contexts: {},
  };
  memory.stats.refresh_test_cache = {
    wins: 1,
    losses: 0,
    tries: 1,
    last: '2026-12-30T10:00:00.000Z',
    streak: 0,
    recent: [true],
    avg_ms: 15,
    contexts: {},
  };
  assert.equal(agent.averageMsFor(memory, 'refresh_test_cache'), 15);
  assert.equal(agent.averageMsFor(memory, 'fix_lint_issues'), null);
  const ranked = agent.rankCandidates([
    { kind: 'sync_version_consistency', context: 'package-lock.json', score: 0.5, base: 0.8 },
    { kind: 'fix_lint_issues', context: 'eslint', score: 0.5, base: 0.8 },
    { kind: 'refresh_test_cache', context: 'npm test', score: 0.5, base: 0.8 },
  ], memory);
  assert.deepEqual(ranked.map((entry) => entry.kind), [
    'refresh_test_cache',
    'sync_version_consistency',
    'fix_lint_issues',
  ]);
  const higherScore = agent.rankCandidates([
    { kind: 'sync_version_consistency', context: 'package-lock.json', score: 0.5, base: 0.8 },
    { kind: 'refresh_test_cache', context: 'npm test', score: 0.6, base: 0.8 },
  ], memory);
  assert.equal(higherScore[0].kind, 'refresh_test_cache', 'the score still comes first');
  const higherBase = agent.rankCandidates([
    { kind: 'refresh_test_cache', context: 'npm test', score: 0.5, base: 0.7 },
    { kind: 'sync_version_consistency', context: 'package-lock.json', score: 0.5, base: 0.8 },
  ], memory);
  assert.equal(higherBase[0].kind, 'sync_version_consistency', 'the base still comes before the speed');

  const root = makeFixture({ lockVersion: '1.0.0' });
  const target = candidate('refresh_test_cache', 'npm test', 0.5);
  agent.learn(target, { ok: true, detail: 'one' }, { root, durationMs: 30 });
  const summary = agent.learn(target, { ok: true, detail: 'two' }, { root, durationMs: 50 });
  assert.equal(summary.per_kind.refresh_test_cache.avg_ms, 40);
  assert.equal(summary.per_kind.refresh_test_cache.contexts['npm test'].avg_ms, 40);
  const saved = JSON.parse(read(root, '.agent/memory.json'));
  assert.equal(saved.stats.refresh_test_cache.avg_ms, 40);
  assert.equal(saved.stats.refresh_test_cache.contexts['npm test'].avg_ms, 40);
  assert.equal(saved.history[1].duration_ms, 50);
  const status = agent.status({ root });
  assert.equal(status.per_kind.refresh_test_cache.avg_ms, 40);
  const text = runCli(['status', '--root', root]);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /kind: refresh_test_cache · 2\/2 · rate 75% · confidence low · streak 0 · recent 75% · avg 40 ms/);

  const cycle = agent.run_cycle({ root, ci: false, lint: false });
  assert.equal(cycle.chosen.kind, 'sync_version_consistency');
  const afterCycle = JSON.parse(read(root, '.agent/memory.json'));
  assert.equal(typeof afterCycle.stats.sync_version_consistency.avg_ms, 'number');
  assert.ok(afterCycle.stats.sync_version_consistency.avg_ms >= 0);
  assert.equal(typeof afterCycle.history[afterCycle.history.length - 1].duration_ms, 'number');
});

test('english check is cached until a copy file changes', () => {
  const root = makeFixture();
  const cachePath = agent.englishCachePathFor(root);
  assert.equal(cachePath, path.join(root, '.agent', 'english-cache.json'));
  const first = agent.observe({ root, lint: false, ci: false }).checks.find((check) => check.name === 'english');
  assert.equal(first.ok, true);
  assert.equal(first.detail, 'all copy files are clean English');
  assert.equal(fs.existsSync(cachePath), true);
  const cache = JSON.parse(read(root, '.agent/english-cache.json'));
  assert.equal(cache.version, 1);
  assert.equal(cache.ok, true);
  assert.equal(typeof cache.files, 'number');
  assert.match(cache.sig, /^\d+:\d+:\d+$/);
  const second = agent.observe({ root, lint: false, ci: false }).checks.find((check) => check.name === 'english');
  assert.equal(second.ok, true);
  assert.equal(second.detail, 'all copy files are clean English (cached)');

  const readme = read(root, 'README.md');
  write(root, 'README.md', `${readme}\nEl equipo revisa la ventana.\n`);
  const broken = agent.observe({ root, lint: false, ci: false }).checks.find((check) => check.name === 'english');
  assert.equal(broken.ok, false);
  assert.match(broken.detail, /finding\(s\)/);
  assert.equal(fs.existsSync(cachePath), false, 'a failing check removes the cached clean result');

  write(root, 'README.md', readme);
  const fixed = agent.observe({ root, lint: false, ci: false }).checks.find((check) => check.name === 'english');
  assert.equal(fixed.ok, true);
  assert.equal(fixed.detail, 'all copy files are clean English');
  const stale = JSON.parse(read(root, '.agent/english-cache.json'));
  stale.ts = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
  write(root, '.agent/english-cache.json', `${JSON.stringify(stale, null, 2)}\n`);
  const again = agent.observe({ root, lint: false, ci: false }).checks.find((check) => check.name === 'english');
  assert.equal(again.ok, true);
  assert.equal(again.detail, 'all copy files are clean English');
});

test('workflow hygiene check flags missing timeouts and token-keeping checkouts', () => {
  const root = makeFixture();
  write(root, '.github/workflows/ci.yml', [
    'name: CI',
    'permissions:',
    '  contents: read',
    'concurrency:',
    '  group: ci',
    'jobs:',
    '  test:',
    '    timeout-minutes: 10',
    '    steps:',
    '      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
    '      - run: npm test',
    '  slow:',
    '    steps:',
    '      - run: npm test',
    '',
  ].join('\n'));
  const broken = agent.observe({ root, lint: false, ci: false });
  const hygiene = broken.checks.find((check) => check.name === 'workflow_hygiene');
  assert.equal(hygiene.ok, false);
  assert.match(hygiene.detail, /ci\.yml job slow has no timeout-minutes/);
  assert.match(hygiene.detail, /ci\.yml checkout on line 10 keeps the token/);
  assert.equal(/job test/.test(hygiene.detail), false, 'a job with a timeout passes');
  assert.deepEqual(agent.decide(broken, { root }), []);
  write(root, '.github/workflows/ci.yml', [
    'name: CI',
    'permissions:',
    '  contents: read',
    'concurrency:',
    '  group: ci',
    'jobs:',
    '  test:',
    '    timeout-minutes: 10',
    '    steps:',
    '      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
    '        with:',
    '          persist-credentials: false',
    '      - run: npm test',
    '  slow:',
    '    timeout-minutes: 5',
    '    steps:',
    '      - run: npm test',
    '',
  ].join('\n'));
  write(root, '.github/workflows/release.yml', [
    'name: Release',
    'permissions:',
    '  contents: read',
    'jobs:',
    '  release:',
    '    timeout-minutes: 20',
    '    steps:',
    '      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
    '      - run: git push origin main',
    '',
  ].join('\n'));
  const fixed = agent.observe({ root, lint: false, ci: false }).checks.find((check) => check.name === 'workflow_hygiene');
  assert.equal(fixed.ok, true);
  assert.equal(fixed.detail, '3 job(s) set timeout-minutes · 1 checkout(s) drop the token');
});

test('changelog order action sorts sections and refuses duplicates', () => {
  const root = makeFixture();
  const outOfOrder = [
    '# Changelog',
    '',
    '## 2.0.0 - 2026-12-29',
    '',
    '- **First thing**: the first bullet.',
    '- **Second thing**: the second bullet.',
    '- Version 2.0.0.',
    '',
    '## 1.9.0 - 2026-12-28',
    '',
    '- **Older**: one line.',
    '',
    '## 1.10.0 - 2026-12-27',
    '',
    '- **Newer**: two lines.',
    '',
  ].join('\n');
  write(root, 'CHANGELOG.md', outOfOrder);
  const broken = agent.observe({ root, lint: false, ci: false });
  const orderCheck = broken.checks.find((check) => check.name === 'changelog_order');
  assert.equal(orderCheck.ok, false);
  assert.match(orderCheck.detail, /1\.10\.0 is newer than 1\.9\.0 above it/);
  const candidates = agent.decide(broken, { root });
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].kind, 'sort_changelog_sections');
  assert.equal(candidates[0].context, 'CHANGELOG.md');
  assert.equal(candidates[0].base, 0.42);

  const dry = agent.run_cycle({ root, dryRun: true, lint: false, ci: false });
  assert.equal(dry.chosen.kind, 'sort_changelog_sections');
  assert.equal(dry.result.detail, 'would sort 3 CHANGELOG section(s) into descending order');
  assert.equal(read(root, 'CHANGELOG.md'), outOfOrder);

  const real = agent.run_cycle({ root, lint: false, ci: false });
  assert.equal(real.chosen.kind, 'sort_changelog_sections');
  assert.equal(real.result.ok, true);
  assert.equal(real.result.changed, true);
  assert.equal(real.result.detail, 'sorted 3 CHANGELOG section(s) into descending order');
  const sorted = read(root, 'CHANGELOG.md');
  assert.match(sorted, /^# Changelog\n\n## 2\.0\.0 - 2026-12-29/);
  assert.ok(sorted.indexOf('## 1.10.0') < sorted.indexOf('## 1.9.0'), 'the newer section comes first');
  const after = agent.observe({ root, lint: false, ci: false });
  const afterOrder = after.checks.find((check) => check.name === 'changelog_order');
  assert.equal(afterOrder.ok, true);
  assert.equal(afterOrder.detail, '3 version(s) in descending order');
  assert.deepEqual(agent.decide(after, { root }), []);
  const again = agent.act(candidate('sort_changelog_sections', 'CHANGELOG.md', 0.42), { root });
  assert.deepEqual(again, { ok: true, changed: false, detail: 'CHANGELOG.md is already in descending order' });

  write(root, 'CHANGELOG.md', [
    '## 2.0.0 - 2026-12-29',
    '',
    '- **First thing**: the first bullet.',
    '- **Second thing**: the second bullet.',
    '- Version 2.0.0.',
    '',
    '## 1.9.0 - 2026-12-28',
    '',
    '- **Older**: one line.',
    '',
    '## 1.9.0 - 2026-12-27',
    '',
    '- **Repeat**: two lines.',
    '',
  ].join('\n'));
  const duplicates = agent.observe({ root, lint: false, ci: false });
  const duplicateCheck = duplicates.checks.find((check) => check.name === 'changelog_order');
  assert.equal(duplicateCheck.ok, false);
  assert.match(duplicateCheck.detail, /1\.9\.0 appears more than once/);
  assert.deepEqual(agent.decide(duplicates, { root }), [], 'duplicates need a manual fix');
  const refused = agent.act(candidate('sort_changelog_sections', 'CHANGELOG.md', 0.42), { root });
  assert.equal(refused.ok, false);
  assert.equal(refused.changed, false);
  assert.equal(refused.detail, 'duplicate version 1.9.0 needs a manual fix');

  write(root, 'CHANGELOG.md', '## Unreleased\n\n- **Soon**: one line.\n\n## 2.0.0 - 2026-12-29\n\n- **First thing**: the first bullet.\n- **Second thing**: the second bullet.\n- Version 2.0.0.\n');
  const nonVersion = agent.act(candidate('sort_changelog_sections', 'CHANGELOG.md', 0.42), { root });
  assert.equal(nonVersion.ok, false);
  assert.match(nonVersion.detail, /not a version heading: ## Unreleased/);
});

test('confidence drops when three of the last five tries failed', () => {
  assert.equal(agent.confidenceFor(10, 0, [true, true, false, false, false]), 'low');
  assert.equal(agent.confidenceFor(10, 0, [true, true, true, false, false]), 'high');
  assert.equal(agent.confidenceFor(3, 0, [false, false, true]), 'medium');
  assert.equal(agent.confidenceFor(2, 0, [true, true]), 'low');
  const root = makeFixture();
  const target = candidate('refresh_renders', 'docs/renders', 0.38);
  for (let index = 0; index < 8; index += 1) {
    agent.learn(target, { ok: true, detail: `win ${index}` }, { root });
  }
  assert.equal(agent.status({ root }).per_kind.refresh_renders.confidence, 'high');
  agent.learn(target, { ok: false, detail: 'fail 1' }, { root });
  agent.learn(target, { ok: false, detail: 'fail 2' }, { root });
  agent.learn(target, { ok: true, detail: 'win again' }, { root });
  agent.learn(target, { ok: false, detail: 'fail 3' }, { root });
  const status = agent.status({ root });
  assert.equal(status.per_kind.refresh_renders.streak, 1);
  assert.equal(status.per_kind.refresh_renders.confidence, 'low');
  assert.equal(status.per_kind.refresh_renders.contexts['docs/renders'].confidence, 'low');
  const text = runCli(['status', '--root', root]);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /kind: refresh_renders · 9\/12 · rate 57% · confidence low · streak 1 · recent 43%/);
});

test('readme truth catches a missing node tool file', () => {
  const root = makeFixture();
  const ok = agent.observe({ root, lint: false, ci: false }).checks.find((check) => check.name === 'readme_truth');
  assert.equal(ok.ok, true);
  const readme = read(root, 'README.md');
  write(root, 'README.md', `${readme}\nRun \`node tools/missing-tool.mjs\` to check the copy.\n`);
  const broken = agent.observe({ root, lint: false, ci: false });
  const truth = broken.checks.find((check) => check.name === 'readme_truth');
  assert.equal(truth.ok, false);
  assert.match(truth.detail, /README names missing files: tools\/missing-tool\.mjs/);
  assert.deepEqual(agent.decide(broken, { root }), []);
  write(root, 'tools/missing-tool.mjs', 'export {};\n');
  const fixed = agent.observe({ root, lint: false, ci: false }).checks.find((check) => check.name === 'readme_truth');
  assert.equal(fixed.ok, true);
  assert.match(fixed.detail, /flags, npm scripts and data folder agree/);
});

test('deps lock and README history checks report real gaps', () => {
  const root = makeFixture({ dependencies: { leftpad: '1.0.0' } });
  const broken = agent.observe({ root, lint: false, ci: false });
  const depsCheck = broken.checks.find((check) => check.name === 'deps_locked');
  assert.equal(depsCheck.ok, false);
  assert.equal(depsCheck.detail, 'missing from package-lock.json: leftpad');
  assert.deepEqual(agent.decide(broken, { root }), []);
  const lock = JSON.parse(read(root, 'package-lock.json'));
  lock.packages['node_modules/leftpad'] = { version: '1.0.0' };
  write(root, 'package-lock.json', `${JSON.stringify(lock, null, 2)}\n`);
  const locked = agent.observe({ root, lint: false, ci: false }).checks.find((check) => check.name === 'deps_locked');
  assert.equal(locked.ok, true);
  assert.equal(locked.detail, '1 dependency(ies) locked in package-lock.json');

  const readme = read(root, 'README.md');
  write(root, 'README.md', `${readme}\nOld build 1.2.3 was a good one.\n`);
  const historyBroken = agent.observe({ root, lint: false, ci: false });
  const historyCheck = historyBroken.checks.find((check) => check.name === 'readme_history');
  assert.equal(historyCheck.ok, false);
  assert.equal(historyCheck.detail, 'README names version(s) not in CHANGELOG.md: 1.2.3');
  assert.deepEqual(agent.decide(historyBroken, { root }), []);
  write(root, 'CHANGELOG.md', `${read(root, 'CHANGELOG.md')}\n## 1.2.3 - 2026-01-01\n\n- **Older build**: a line.\n`);
  const historyOk = agent.observe({ root, lint: false, ci: false }).checks.find((check) => check.name === 'readme_history');
  assert.equal(historyOk.ok, true);
  assert.equal(historyOk.detail, '2 README version(s) match CHANGELOG.md');
});

test('recent outcomes expire after seven days in the recent rate', () => {
  assert.equal(agent.RECENT_WINDOW_MS, 7 * 24 * 60 * 60 * 1000);
  const root = makeFixture();
  const target = candidate('refresh_test_cache', 'npm test', 0.5);
  const now = Date.parse('2026-12-30T12:00:00.000Z');
  const old = now - 10 * 24 * 60 * 60 * 1000;
  for (let index = 0; index < 5; index += 1) {
    agent.learn(target, { ok: true, detail: `old win ${index}` }, { root, now: old });
  }
  let memory = JSON.parse(read(root, '.agent/memory.json'));
  let entry = memory.stats.refresh_test_cache;
  assert.deepEqual(entry.recent, [true, true, true, true, true]);
  assert.equal(entry.recent_at.length, 5);
  assert.equal(agent.recentRateFor(entry, old + 1000), 6 / 7);

  agent.learn(target, { ok: false, detail: 'fresh loss' }, { root, now });
  memory = JSON.parse(read(root, '.agent/memory.json'));
  entry = memory.stats.refresh_test_cache;
  assert.deepEqual(entry.recent, [true, true, true, true, false]);
  assert.equal(agent.recentRateFor(entry, old + 1000), 5 / 7, 'all five outcomes count while they are fresh');
  assert.equal(agent.recentRateFor(entry, now), 1 / 3, 'old wins drop out of the recent rate');

  const status = agent.status({ root, now });
  assert.equal(status.per_kind.refresh_test_cache.recent_rate, 0.3333);
  assert.equal(status.per_kind.refresh_test_cache.laplace_rate, 0.75);
  assert.equal(status.per_kind.refresh_test_cache.rate, 0.5417);

  const observation = checkObservation({
    checks: [{ name: 'tests', ok: false, detail: 'no saved test result yet' }],
  });
  const ranked = agent.decide(observation, { root, now });
  assert.equal(ranked[0].kind, 'refresh_test_cache');
  assert.equal(ranked[0].score, 0.3281);

  const legacy = { wins: 2, losses: 1, tries: 3, streak: 0, recent: [true, false, true] };
  assert.equal(agent.recentRateFor(legacy, now), 0.6, 'outcomes without a timestamp keep counting');
  const normalized = agent.normalizeMemory({
    version: 1,
    stats: { refresh_test_cache: legacy },
    blocked: [],
    history: [],
  });
  assert.deepEqual(normalized.stats.refresh_test_cache.recent_at, [null, null, null]);
});

test('workflow permissions check and action add a top-level block', () => {
  const root = makeFixture();
  const observe = () => {
    freshCache(root);
    return agent.observe({ root, lint: false, ci: false });
  };
  write(root, '.github/workflows/ci.yml', [
    'name: CI',
    'on:',
    '  push:',
    'concurrency:',
    '  group: ci',
    '',
    'jobs:',
    '  test:',
    '    timeout-minutes: 10',
    '    steps:',
    '      - run: npm test',
    '',
  ].join('\n'));
  const broken = observe();
  const check = broken.checks.find((entry) => entry.name === 'workflow_permissions');
  assert.equal(check.ok, false);
  assert.equal(check.detail, '.github/workflows/ci.yml has no top-level permissions');
  const candidates = agent.decide(broken, { root });
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].kind, 'fix_workflow_permissions');
  assert.equal(candidates[0].context, '.github/workflows');
  assert.equal(candidates[0].base, 0.58);
  assert.equal(candidates[0].title, 'add workflow permissions');

  const dry = agent.run_cycle({ root, dryRun: true, lint: false, ci: false });
  assert.equal(dry.chosen.kind, 'fix_workflow_permissions');
  assert.equal(dry.result.detail, 'would add top-level permissions to 1 workflow file(s)');
  assert.equal(read(root, '.github/workflows/ci.yml').includes('permissions:'), false);

  const real = agent.run_cycle({ root, lint: false, ci: false });
  assert.equal(real.chosen.kind, 'fix_workflow_permissions');
  assert.equal(real.result.ok, true);
  assert.equal(real.result.changed, true);
  assert.equal(real.result.detail, 'added top-level permissions to 1 workflow file(s)');
  const fixed = read(root, '.github/workflows/ci.yml');
  assert.match(fixed, /permissions:\n {2}contents: read\n\njobs:/);
  assert.equal(agent.KIND_LABELS.fix_workflow_permissions, 'add workflow permissions');
  const after = observe();
  const okCheck = after.checks.find((entry) => entry.name === 'workflow_permissions');
  assert.equal(okCheck.ok, true);
  assert.equal(okCheck.detail, '1 workflow file(s) declare top-level permissions');
  assert.deepEqual(agent.decide(after, { root }), []);
  const again = agent.act(candidate('fix_workflow_permissions', '.github/workflows', 0.58), { root });
  assert.deepEqual(again, { ok: true, changed: false, detail: 'every workflow already declares top-level permissions' });

  write(root, '.github/workflows/broad.yml', 'name: Broad\npermissions: write-all\nconcurrency:\n  group: broad\njobs:\n  test:\n    timeout-minutes: 5\n    steps:\n      - run: npm test\n');
  const broad = observe();
  const broadCheck = broad.checks.find((entry) => entry.name === 'workflow_permissions');
  assert.equal(broadCheck.ok, false);
  assert.equal(broadCheck.detail, '.github/workflows/broad.yml grants write-all at the top level');
  assert.deepEqual(agent.decide(broad, { root }), [], 'write-all needs a human');
  const refused = agent.act(candidate('fix_workflow_permissions', '.github/workflows', 0.58), { root });
  assert.equal(refused.ok, false);
  assert.equal(refused.changed, false);
  assert.match(refused.detail, /broad\.yml needs a hand edit/);

  write(root, '.github/workflows/broad.yml', 'name: Broad\npermissions:\n  contents: read\nconcurrency:\n  group: broad\njobs:\n  test:\n    timeout-minutes: 5\n    steps:\n      - run: npm test\n');
  write(root, '.github/workflows/empty.yml', 'name: Empty\npermissions:\nconcurrency:\n  group: empty\njobs:\n  test:\n    timeout-minutes: 5\n    steps:\n      - run: npm test\n');
  const empty = observe();
  const emptyCheck = empty.checks.find((entry) => entry.name === 'workflow_permissions');
  assert.equal(emptyCheck.ok, false);
  assert.equal(emptyCheck.detail, '.github/workflows/empty.yml has an empty top-level permissions block');
  assert.deepEqual(agent.decide(empty, { root }), [], 'an empty block needs a human');

  write(root, '.github/workflows/empty.yml', 'name: Empty\npermissions: read-all\nconcurrency:\n  group: empty\njobs:\n  test:\n    timeout-minutes: 5\n    steps:\n      - run: npm test\n');
  write(root, '.github/workflows/write.yml', 'name: Write\npermissions:\n  contents: write\nconcurrency:\n  group: write\njobs:\n  test:\n    timeout-minutes: 5\n    steps:\n      - run: npm test\n');
  const writeCheck = observe().checks.find((entry) => entry.name === 'workflow_permissions');
  assert.equal(writeCheck.ok, false);
  assert.equal(writeCheck.detail, '.github/workflows/write.yml grants contents: write without a push');
  assert.deepEqual(agent.decide(observe(), { root }), [], 'contents: write without a push needs a human');
  const writeRefused = agent.act(candidate('fix_workflow_permissions', '.github/workflows', 0.58), { root });
  assert.equal(writeRefused.ok, false);
  assert.match(writeRefused.detail, /write\.yml needs a hand edit/);
  write(root, '.github/workflows/write.yml', 'name: Write\npermissions:\n  contents: write\nconcurrency:\n  group: write\njobs:\n  test:\n    timeout-minutes: 5\n    steps:\n      - run: git push origin main\n');
  const allOk = observe();
  const allOkCheck = allOk.checks.find((entry) => entry.name === 'workflow_permissions');
  assert.equal(allOkCheck.ok, true);
  assert.equal(allOkCheck.detail, '4 workflow file(s) declare top-level permissions');
});

test('workflow hygiene checks the actionlint pin when the pin gate runs', () => {
  const root = makeFixture();
  const observe = () => {
    freshCache(root);
    return agent.observe({ root, lint: false, ci: false });
  };
  const base = [
    'name: CI',
    'permissions:',
    '  contents: read',
    'jobs:',
    '  pins:',
    '    timeout-minutes: 20',
    '    steps:',
    '      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
    '        with:',
    '          persist-credentials: false',
    '      - run: python3 tools/check_action_pins.py',
    '',
  ].join('\n');
  write(root, '.github/workflows/ci.yml', base);
  let hygiene = observe().checks.find((check) => check.name === 'workflow_hygiene');
  assert.equal(hygiene.ok, false);
  assert.match(hygiene.detail, /ci\.yml has no actionlint step/);

  write(root, '.github/workflows/ci.yml', base.replace('      - run: python3 tools/check_action_pins.py', [
    '      - uses: raven-actions/actionlint@b2c081142d48083ced1b35912160cab58b91b816 # v2',
    '        with:',
    '          version: latest',
    '      - run: python3 tools/check_action_pins.py',
  ].join('\n')));
  hygiene = observe().checks.find((check) => check.name === 'workflow_hygiene');
  assert.equal(hygiene.ok, false);
  assert.match(hygiene.detail, /ci\.yml actionlint version is not pinned/);

  write(root, '.github/workflows/ci.yml', base.replace('      - run: python3 tools/check_action_pins.py', [
    '      - uses: raven-actions/actionlint@b2c081142d48083ced1b35912160cab58b91b816 # v2',
    '      - run: python3 tools/check_action_pins.py',
  ].join('\n')));
  hygiene = observe().checks.find((check) => check.name === 'workflow_hygiene');
  assert.equal(hygiene.ok, false);
  assert.match(hygiene.detail, /ci\.yml actionlint step has no pinned version/);

  write(root, '.github/workflows/ci.yml', base.replace('      - run: python3 tools/check_action_pins.py', [
    '      - uses: raven-actions/actionlint@b2c081142d48083ced1b35912160cab58b91b816 # v2',
    '        with:',
    '          version: 1.7.12',
    '      - run: python3 tools/check_action_pins.py',
  ].join('\n')));
  hygiene = observe().checks.find((check) => check.name === 'workflow_hygiene');
  assert.equal(hygiene.ok, true);
  assert.equal(hygiene.detail, '1 job(s) set timeout-minutes · 1 checkout(s) drop the token · 1 actionlint pin(s) hold');

  write(root, '.github/workflows/ci.yml', [
    'name: CI',
    'permissions:',
    '  contents: read',
    'jobs:',
    '  test:',
    '    timeout-minutes: 10',
    '    steps:',
    '      - run: npm test',
    '',
  ].join('\n'));
  hygiene = observe().checks.find((check) => check.name === 'workflow_hygiene');
  assert.equal(hygiene.ok, true);
  assert.equal(hygiene.detail, '1 job(s) set timeout-minutes');
});

test('trend shows whether a kind is getting better or worse', () => {
  const now = Date.parse('2026-12-30T12:00:00.000Z');
  assert.equal(agent.trendFor(null, now), 'flat');
  assert.equal(agent.trendFor({ wins: 0, losses: 0, tries: 0, recent: [], recent_at: [] }, now), 'flat');
  const rising = { wins: 2, losses: 8, tries: 10, recent: [true, true, true], recent_at: ['2026-12-30T11:00:00.000Z', '2026-12-30T11:30:00.000Z', '2026-12-30T11:45:00.000Z'] };
  assert.equal(agent.trendFor(rising, now), 'up');
  const falling = { wins: 8, losses: 2, tries: 10, recent: [false, false, false], recent_at: ['2026-12-30T11:00:00.000Z', '2026-12-30T11:30:00.000Z', '2026-12-30T11:45:00.000Z'] };
  assert.equal(agent.trendFor(falling, now), 'down');
  const steady = { wins: 5, losses: 0, tries: 5, recent: [true, true, true], recent_at: ['2026-12-30T11:00:00.000Z', '2026-12-30T11:30:00.000Z', '2026-12-30T11:45:00.000Z'] };
  assert.equal(agent.trendFor(steady, now), 'flat');
  const oneFresh = { wins: 0, losses: 5, tries: 5, recent: [true], recent_at: ['2026-12-30T11:00:00.000Z'] };
  assert.equal(agent.trendFor(oneFresh, now), 'flat', 'one fresh outcome is not a trend');
  const oldWins = { wins: 2, losses: 8, tries: 10, recent: [true, true, true], recent_at: ['2026-12-20T11:00:00.000Z', '2026-12-20T11:30:00.000Z', '2026-12-20T11:45:00.000Z'] };
  assert.equal(agent.trendFor(oldWins, now), 'flat', 'expired wins do not make a trend');

  const root = makeFixture();
  const target = candidate('refresh_test_cache', 'npm test', 0.5);
  const t0 = Date.parse('2026-12-30T10:00:00.000Z');
  for (let index = 0; index < 8; index += 1) {
    agent.learn(target, { ok: false, detail: `fail ${index}` }, { root, now: t0 + index * 1000 });
  }
  for (let index = 0; index < 3; index += 1) {
    agent.learn(target, { ok: true, detail: `win ${index}` }, { root, now: t0 + 10000 + index * 1000 });
  }
  const status = agent.status({ root, now: t0 + 20000 });
  assert.equal(status.per_kind.refresh_test_cache.trend, 'up');
  assert.equal(status.per_kind.refresh_test_cache.contexts['npm test'].trend, 'up');
  const text = runCli(['status', '--root', root]);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /kind: refresh_test_cache · 3\/11 · rate \d+% · confidence \w+ · streak 0 · recent \d+% · trend up/);
  assert.match(text.stdout, /context npm test · 3\/11 · rate \d+% · confidence \w+ · trend up/);
});

test('three fresh wins in a row earn high confidence early', () => {
  assert.equal(agent.confidenceFor(4, 0, [true, true, true, true]), 'high');
  assert.equal(agent.confidenceFor(4, 0, [false, true, true, true]), 'high');
  assert.equal(agent.confidenceFor(4, 1, [false, true, true, true]), 'high');
  assert.equal(agent.confidenceFor(4, 0, [true, true, false, true]), 'medium');
  assert.equal(agent.confidenceFor(3, 0, [true, true, true]), 'medium');
  const root = makeFixture();
  const target = candidate('refresh_test_cache', 'npm test', 0.5);
  for (let index = 0; index < 4; index += 1) {
    agent.learn(target, { ok: true, detail: `win ${index}` }, { root });
  }
  let status = agent.status({ root });
  assert.equal(status.per_kind.refresh_test_cache.tries, 4);
  assert.equal(status.per_kind.refresh_test_cache.confidence, 'high');
  agent.learn(target, { ok: false, detail: 'fail' }, { root });
  status = agent.status({ root });
  assert.equal(status.per_kind.refresh_test_cache.confidence, 'medium');
  assert.equal(status.per_kind.refresh_test_cache.streak, 1);
});

test('renderer ids check flags a missing element lookup', () => {
  const root = makeFixture();
  const observe = () => {
    freshCache(root);
    return agent.observe({ root, lint: false, ci: false });
  };
  write(root, 'renderer/index.html', '<!doctype html>\n<button id="runBtn"></button>\n<div id="status"></div>\n');
  write(root, 'renderer/app.js', [
    'const CURRENT_CHANGELOG = [',
    "  'first thing: the first bullet.',",
    "  'second thing: the second bullet.',",
    "  'version 2.0.0.',",
    '];',
    "const run = $('#runBtn');",
    "const status = document.getElementById('status');",
    "const gone = $('#goneBtn');",
    '',
  ].join('\n'));
  const broken = observe();
  const check = broken.checks.find((entry) => entry.name === 'renderer_ids');
  assert.equal(check.ok, false);
  assert.equal(check.detail, 'missing element id(s): app.js:goneBtn');
  assert.deepEqual(agent.decide(broken, { root }), [], 'a missing element id needs a human');
  write(root, 'renderer/app.js', read(root, 'renderer/app.js').replace("const gone = $('#goneBtn');\n", ''));
  const fixed = observe().checks.find((entry) => entry.name === 'renderer_ids');
  assert.equal(fixed.ok, true);
  assert.equal(fixed.detail, '2 element reference(s) match renderer/index.html');
  write(root, 'renderer/app.js', [
    'const CURRENT_CHANGELOG = [',
    "  'first thing: the first bullet.',",
    "  'second thing: the second bullet.',",
    "  'version 2.0.0.',",
    '];',
    '',
  ].join('\n'));
  const noRefs = observe().checks.find((entry) => entry.name === 'renderer_ids');
  assert.equal(noRefs.ok, true);
  assert.equal(noRefs.detail, '0 element reference(s) match renderer/index.html');
  fs.rmSync(path.join(root, 'renderer', 'index.html'));
  const missingHtml = observe().checks.find((entry) => entry.name === 'renderer_ids');
  assert.equal(missingHtml.ok, false);
  assert.equal(missingHtml.detail, 'renderer/index.html is missing');
});

test('workflow node check flags missing and mixed node versions', () => {
  const root = makeFixture();
  const observe = () => {
    freshCache(root);
    return agent.observe({ root, lint: false, ci: false });
  };
  const workflow = (version) => [
    'name: CI',
    'permissions:',
    '  contents: read',
    'concurrency:',
    '  group: ci',
    'jobs:',
    '  test:',
    '    timeout-minutes: 10',
    '    steps:',
    '      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0',
    version === null ? '      - run: npm test' : `        with:\n          node-version: ${version}`,
    '      - run: npm test',
    '',
  ].join('\n');
  write(root, '.github/workflows/ci.yml', workflow(null));
  let check = observe().checks.find((entry) => entry.name === 'workflow_node');
  assert.equal(check.ok, false);
  assert.equal(check.detail, '.github/workflows/ci.yml setup-node step has no node-version');
  assert.deepEqual(agent.decide(observe(), { root }), []);
  write(root, '.github/workflows/ci.yml', workflow('22'));
  check = observe().checks.find((entry) => entry.name === 'workflow_node');
  assert.equal(check.ok, true);
  assert.equal(check.detail, '1 setup-node step(s) agree on Node 22');
  write(root, '.github/workflows/release.yml', workflow('20'));
  check = observe().checks.find((entry) => entry.name === 'workflow_node');
  assert.equal(check.ok, false);
  assert.match(check.detail, /release\.yml uses Node 20 instead of 22/);
  assert.deepEqual(agent.decide(observe(), { root }), []);
  write(root, '.github/workflows/ci.yml', [
    'name: CI',
    'permissions:',
    '  contents: read',
    'concurrency:',
    '  group: ci',
    'jobs:',
    '  test:',
    '    timeout-minutes: 10',
    '    steps:',
    '      - name: Set up Node',
    '        uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0',
    '        with:',
    '          node-version: 22',
    '          cache: npm',
    '      - run: npm test',
    '',
  ].join('\n'));
  write(root, '.github/workflows/release.yml', 'name: Release\npermissions:\n  contents: read\nconcurrency:\n  group: release\njobs:\n  release:\n    timeout-minutes: 10\n    steps:\n      - run: npm test\n');
  check = observe().checks.find((entry) => entry.name === 'workflow_node');
  assert.equal(check.ok, true);
  assert.equal(check.detail, '1 setup-node step(s) agree on Node 22');
  write(root, '.github/workflows/ci.yml', 'name: CI\npermissions:\n  contents: read\nconcurrency:\n  group: ci\njobs:\n  test:\n    timeout-minutes: 10\n    steps:\n      - run: npm test\n');
  write(root, '.github/workflows/release.yml', 'name: Release\npermissions:\n  contents: read\nconcurrency:\n  group: release\njobs:\n  release:\n    timeout-minutes: 10\n    steps:\n      - run: npm test\n');
  check = observe().checks.find((entry) => entry.name === 'workflow_node');
  assert.equal(check.ok, true);
  assert.equal(check.detail, 'no setup-node steps to check');
});

test('recent outcomes weigh less as they age', () => {
  const now = Date.parse('2026-12-31T12:00:00.000Z');
  const day = 24 * 60 * 60 * 1000;
  assert.equal(agent.RECENT_HALF_LIFE_MS, day);
  assert.equal(agent.recentWeight(0), 1);
  assert.equal(agent.recentWeight(day - 1), 1);
  assert.equal(agent.recentWeight(day), 0.5);
  assert.equal(agent.recentWeight(2 * day), 0.25);
  assert.equal(agent.recentWeight(3 * day), 0.125);
  assert.equal(agent.recentWeight(-5000), 1);
  const entry = {
    wins: 1,
    losses: 1,
    tries: 2,
    recent: [false, true],
    recent_at: [new Date(now - 2 * day).toISOString(), new Date(now).toISOString()],
  };
  assert.equal(agent.recentRateFor(entry, now), 2 / 3.25, 'a two day old loss weighs a quarter');
  assert.equal(agent.recentRateFor(entry, now - 2 * day + 1000), 1 / 2, 'both outcomes weigh the same when they are new');

  const root = makeFixture();
  const target = candidate('refresh_test_cache', 'npm test', 0.5);
  agent.learn(target, { ok: false, detail: 'old loss' }, { root, now: now - 2 * day });
  agent.learn(target, { ok: true, detail: 'fresh win' }, { root, now });
  const memory = JSON.parse(read(root, '.agent/memory.json'));
  const saved = memory.stats.refresh_test_cache;
  assert.deepEqual(saved.recent, [false, true]);
  assert.equal(agent.recentRateFor(saved, now), 2 / 3.25);
  const status = agent.status({ root, now });
  assert.equal(status.per_kind.refresh_test_cache.recent_rate, 0.6154);
  assert.equal(status.per_kind.refresh_test_cache.rate, 0.5577);
});

test('workflow concurrency check flags missing and empty blocks', () => {
  const root = makeFixture();
  const observe = () => {
    freshCache(root);
    return agent.observe({ root, lint: false, ci: false });
  };
  const workflow = (block) => [
    'name: CI',
    'on:',
    '  push:',
    block,
    'permissions:',
    '  contents: read',
    'jobs:',
    '  test:',
    '    timeout-minutes: 10',
    '    steps:',
    '      - run: npm test',
    '',
  ].join('\n');
  write(root, '.github/workflows/ci.yml', workflow(''));
  let check = observe().checks.find((entry) => entry.name === 'workflow_concurrency');
  assert.equal(check.ok, false);
  assert.equal(check.detail, '.github/workflows/ci.yml has no top-level concurrency');
  const ranked = agent.decide(observe(), { root });
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].kind, 'fix_workflow_concurrency');
  assert.equal(ranked[0].context, '.github/workflows');
  assert.equal(ranked[0].base, 0.55);
  assert.equal(ranked[0].title, 'add workflow concurrency');
  write(root, '.github/workflows/ci.yml', workflow('concurrency:'));
  check = observe().checks.find((entry) => entry.name === 'workflow_concurrency');
  assert.equal(check.ok, false);
  assert.equal(check.detail, '.github/workflows/ci.yml has an empty top-level concurrency block');
  assert.deepEqual(agent.decide(observe(), { root }), [], 'an empty concurrency block needs a human');
  const emptyRefused = agent.act(candidate('fix_workflow_concurrency', '.github/workflows', 0.55), { root });
  assert.equal(emptyRefused.ok, false);
  assert.equal(emptyRefused.changed, false);
  assert.match(emptyRefused.detail, /ci\.yml needs a hand edit for its concurrency block/);
  write(root, '.github/workflows/ci.yml', workflow('concurrency:\n  group: ci-${{ github.ref }}\n  cancel-in-progress: true'));
  check = observe().checks.find((entry) => entry.name === 'workflow_concurrency');
  assert.equal(check.ok, true);
  assert.equal(check.detail, '1 workflow file(s) declare concurrency');
  write(root, '.github/workflows/release.yml', 'name: Release\nconcurrency: release\npermissions:\n  contents: read\njobs:\n  release:\n    timeout-minutes: 10\n    steps:\n      - run: npm test\n');
  check = observe().checks.find((entry) => entry.name === 'workflow_concurrency');
  assert.equal(check.ok, true);
  assert.equal(check.detail, '2 workflow file(s) declare concurrency');
});

test('workflow concurrency action adds a safe top-level block', () => {
  const root = makeFixture();
  const observe = () => {
    freshCache(root);
    return agent.observe({ root, lint: false, ci: false });
  };
  write(root, '.github/workflows/ci.yml', [
    'name: CI',
    'on:',
    '  push:',
    'permissions:',
    '  contents: read',
    'jobs:',
    '  test:',
    '    timeout-minutes: 10',
    '    steps:',
    '      - run: npm test',
    '',
  ].join('\n'));
  const broken = observe();
  const check = broken.checks.find((entry) => entry.name === 'workflow_concurrency');
  assert.equal(check.ok, false);
  assert.equal(check.detail, '.github/workflows/ci.yml has no top-level concurrency');
  const ranked = agent.decide(broken, { root });
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].kind, 'fix_workflow_concurrency');
  assert.equal(ranked[0].base, 0.55);
  assert.equal(agent.KIND_LABELS.fix_workflow_concurrency, 'add workflow concurrency');

  const dry = agent.run_cycle({ root, dryRun: true, lint: false, ci: false });
  assert.equal(dry.chosen.kind, 'fix_workflow_concurrency');
  assert.equal(dry.result.detail, 'would add top-level concurrency to 1 workflow file(s)');
  assert.equal(read(root, '.github/workflows/ci.yml').includes('concurrency:'), false);

  const real = agent.run_cycle({ root, lint: false, ci: false });
  assert.equal(real.chosen.kind, 'fix_workflow_concurrency');
  assert.equal(real.result.ok, true);
  assert.equal(real.result.changed, true);
  assert.equal(real.result.detail, 'added top-level concurrency to 1 workflow file(s)');
  const fixed = read(root, '.github/workflows/ci.yml');
  assert.match(fixed, /permissions:\n {2}contents: read\n\nconcurrency:\n {2}group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.ref \}\}\n {2}cancel-in-progress: false\n\njobs:/);
  const after = observe();
  const okCheck = after.checks.find((entry) => entry.name === 'workflow_concurrency');
  assert.equal(okCheck.ok, true);
  assert.equal(okCheck.detail, '1 workflow file(s) declare concurrency');
  assert.deepEqual(agent.decide(after, { root }), []);
  const again = agent.act(candidate('fix_workflow_concurrency', '.github/workflows', 0.55), { root });
  assert.deepEqual(again, { ok: true, changed: false, detail: 'every workflow already declares top-level concurrency' });

  write(root, '.github/workflows/bare.yml', 'name: Bare\npermissions:\n  contents: read\n');
  const bare = observe();
  assert.equal(bare.checks.find((entry) => entry.name === 'workflow_concurrency').detail, '.github/workflows/bare.yml has no top-level concurrency');
  const bareFixed = agent.act(candidate('fix_workflow_concurrency', '.github/workflows', 0.55), { root });
  assert.equal(bareFixed.ok, true);
  assert.equal(bareFixed.changed, true);
  assert.match(read(root, '.github/workflows/bare.yml'), /permissions:\n {2}contents: read\n\nconcurrency:\n {2}group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.ref \}\}\n {2}cancel-in-progress: false\n$/);
});

test('workflow permissions flags pull_request_target and leaves it for a human', () => {
  const root = makeFixture();
  const observe = () => {
    freshCache(root);
    return agent.observe({ root, lint: false, ci: false });
  };
  write(root, '.github/workflows/target.yml', [
    'name: Target',
    'on:',
    '  pull_request_target:',
    'permissions:',
    '  contents: read',
    'concurrency:',
    '  group: target',
    'jobs:',
    '  test:',
    '    timeout-minutes: 5',
    '    steps:',
    '      - run: npm test',
    '',
  ].join('\n'));
  let check = observe().checks.find((entry) => entry.name === 'workflow_permissions');
  assert.equal(check.ok, false);
  assert.equal(check.detail, '.github/workflows/target.yml uses pull_request_target');
  assert.deepEqual(agent.decide(observe(), { root }), []);
  const refused = agent.act(candidate('fix_workflow_permissions', '.github/workflows', 0.58), { root });
  assert.equal(refused.ok, false);
  assert.equal(refused.changed, false);
  assert.match(refused.detail, /target\.yml needs a hand edit/);

  write(root, '.github/workflows/target.yml', 'name: Target\non:\n  pull_request_target:\nconcurrency:\n  group: target\njobs:\n  test:\n    timeout-minutes: 5\n    steps:\n      - run: npm test\n');
  check = observe().checks.find((entry) => entry.name === 'workflow_permissions');
  assert.equal(check.ok, false);
  assert.equal(check.detail, '.github/workflows/target.yml uses pull_request_target');
  assert.deepEqual(agent.decide(observe(), { root }), [], 'a pull_request_target workflow is never patched automatically');
  assert.match(read(root, '.github/workflows/target.yml'), /^name: Target\non:\n {2}pull_request_target:\nconcurrency:\n {2}group: target\njobs:/);
});

test('icon check requires a square PNG at least 256x256', () => {
  const root = makeFixture();
  const observe = () => agent.observe({ root, lint: false, ci: false });
  write(root, 'assets/icon.png', pngStub(128, 128));
  let check = observe().checks.find((entry) => entry.name === 'icon_assets');
  assert.equal(check.ok, false);
  assert.equal(check.detail, 'assets/icon.png is 128x128; it must be square and at least 256x256');
  write(root, 'assets/icon.png', pngStub(256, 128));
  check = observe().checks.find((entry) => entry.name === 'icon_assets');
  assert.equal(check.ok, false);
  assert.equal(check.detail, 'assets/icon.png is 256x128; it must be square and at least 256x256');
  write(root, 'assets/icon.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]));
  check = observe().checks.find((entry) => entry.name === 'icon_assets');
  assert.equal(check.ok, false);
  assert.equal(check.detail, 'assets/icon.png has no IHDR header');
  const ranked = agent.decide(observe(), { root });
  assert.equal(ranked[0].kind, 'rebuild_icon');
  const rebuilt = agent.act(ranked[0], { root });
  assert.equal(rebuilt.ok, true);
  assert.equal(rebuilt.changed, true);
  check = observe().checks.find((entry) => entry.name === 'icon_assets');
  assert.equal(check.ok, true);
  assert.equal(check.detail, 'assets/icon.png (256x256) and assets/icon.ico match scripts/make-icon.js');
  write(root, 'assets/icon.png', pngStub(512, 512));
  check = observe().checks.find((entry) => entry.name === 'icon_assets');
  assert.equal(check.ok, true);
  assert.equal(check.detail, 'assets/icon.png (512x512) and assets/icon.ico match scripts/make-icon.js');
});

test('status remembers the last failure for each kind and context', () => {
  const root = makeFixture();
  const target = candidate('refresh_test_cache', 'npm test', 0.5);
  const failAt = Date.parse('2026-12-30T10:00:00.000Z');
  const okAt = Date.parse('2026-12-30T11:00:00.000Z');
  agent.learn(target, { ok: false, detail: 'fail' }, { root, now: failAt });
  let summary = agent.status({ root, now: failAt });
  assert.equal(summary.per_kind.refresh_test_cache.last_failure, '2026-12-30T10:00:00.000Z');
  assert.equal(summary.per_kind.refresh_test_cache.contexts['npm test'].last_failure, '2026-12-30T10:00:00.000Z');
  agent.learn(target, { ok: true, detail: 'win' }, { root, now: okAt });
  const saved = JSON.parse(read(root, '.agent/memory.json'));
  assert.equal(saved.stats.refresh_test_cache.last_failure, '2026-12-30T10:00:00.000Z');
  assert.equal(saved.stats.refresh_test_cache.contexts['npm test'].last_failure, '2026-12-30T10:00:00.000Z');
  summary = agent.status({ root, now: okAt });
  assert.equal(summary.per_kind.refresh_test_cache.last_failure, '2026-12-30T10:00:00.000Z');
  const text = runCli(['status', '--root', root]);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /kind: refresh_test_cache · 1\/2 · rate 50% · confidence low · streak 0 · recent 50% · trend flat · last failure 2026-12-30T10:00:00\.000Z/);
  assert.match(text.stdout, /context npm test · 1\/2 · rate 50% · confidence low · trend flat · last failure 2026-12-30T10:00:00\.000Z/);
  agent.learn(target, { ok: false, detail: 'fail again' }, { root, now: okAt + 60000 });
  summary = agent.status({ root, now: okAt + 60000 });
  assert.equal(summary.per_kind.refresh_test_cache.last_failure, '2026-12-30T11:01:00.000Z');
  assert.equal(summary.per_kind.refresh_test_cache.contexts['npm test'].last_failure, '2026-12-30T11:01:00.000Z');
});

test('renderer files check flags files no page loads', () => {
  const root = makeFixture();
  const observe = () => {
    freshCache(root);
    return agent.observe({ root, lint: false, ci: false });
  };
  let check = observe().checks.find((entry) => entry.name === 'renderer_files');
  assert.equal(check.ok, true);
  assert.equal(check.detail, '1 renderer file(s) are used by the page');
  write(root, 'renderer/dead.js', "'use strict';\n");
  write(root, 'renderer/dead.css', 'body { color: #111; }\n');
  check = observe().checks.find((entry) => entry.name === 'renderer_files');
  assert.equal(check.ok, false);
  assert.equal(check.detail, 'unused renderer file(s): dead.css, dead.js');
  assert.deepEqual(agent.decide(observe(), { root }), [], 'an unused renderer file needs a human');
  write(root, 'renderer/app.js', `${read(root, 'renderer/app.js')}const chunk = document.createElement('script');\nchunk.src = 'dead.js';\n`);
  check = observe().checks.find((entry) => entry.name === 'renderer_files');
  assert.equal(check.ok, false);
  assert.equal(check.detail, 'unused renderer file(s): dead.css');
  write(root, 'renderer/index.html', `${read(root, 'renderer/index.html')}<link rel="stylesheet" href="dead.css">\n`);
  check = observe().checks.find((entry) => entry.name === 'renderer_files');
  assert.equal(check.ok, true);
  assert.equal(check.detail, '3 renderer file(s) are used by the page');
  write(root, 'renderer/app.js', read(root, 'renderer/app.js').replace("chunk.src = 'dead.js';", "chunk.src = 'missing-chunk.js';"));
  const assets = observe().checks.find((entry) => entry.name === 'renderer_assets');
  assert.equal(assets.ok, false);
  assert.equal(assets.detail, 'missing renderer file(s): missing-chunk.js');
  check = observe().checks.find((entry) => entry.name === 'renderer_files');
  assert.equal(check.ok, false);
  assert.equal(check.detail, 'unused renderer file(s): dead.js');
  write(root, 'renderer/missing-chunk.js', "'use strict';\n");
  write(root, 'renderer/app.js', read(root, 'renderer/app.js').replace("chunk.src = 'missing-chunk.js';", "chunk.src = 'dead.js';\nchunk.src = 'missing-chunk.js';"));
  const fixed = observe();
  assert.equal(fixed.checks.find((entry) => entry.name === 'renderer_assets').detail, '4 renderer script(s) and style(s) resolve');
  assert.equal(fixed.checks.find((entry) => entry.name === 'renderer_files').detail, '4 renderer file(s) are used by the page');
});

test('a context rate counts more as the context gets more tries', () => {
  assert.equal(agent.CONTEXT_PRIOR, 2);
  const memory = agent.emptyMemory();
  memory.stats.refresh_test_cache = {
    wins: 1,
    losses: 3,
    tries: 4,
    streak: 0,
    recent: [true, false, false, false],
    contexts: {
      'one try': { wins: 1, losses: 0, tries: 1, streak: 0, recent: [true] },
      'two tries': { wins: 2, losses: 0, tries: 2, streak: 0, recent: [true, true] },
      'four tries': { wins: 4, losses: 0, tries: 4, streak: 0, recent: [true, true, true, true] },
      'no tries': { wins: 0, losses: 0, tries: 0, streak: 0, recent: [] },
    },
  };
  const kind = agent.rate('refresh_test_cache', memory);
  assert.ok(Math.abs(kind - 1 / 3) < 1e-9);
  const one = agent.rate('refresh_test_cache', memory, 'one try');
  const two = agent.rate('refresh_test_cache', memory, 'two tries');
  const four = agent.rate('refresh_test_cache', memory, 'four tries');
  const none = agent.rate('refresh_test_cache', memory, 'no tries');
  assert.ok(Math.abs(one - (1 / 3 + (1 / 3) * (2 / 3 - 1 / 3))) < 1e-9, 'one try pulls a third');
  assert.ok(Math.abs(two - (1 / 3 + 0.5 * (0.75 - 1 / 3))) < 1e-9, 'two tries keep half weight');
  assert.ok(Math.abs(four - (1 / 3 + (2 / 3) * (5 / 6 - 1 / 3))) < 1e-9, 'four tries pull two thirds');
  assert.equal(none, kind, 'a context with no tries leaves the kind rate alone');
  assert.ok(kind < one && one < two && two < four, 'more context evidence pulls the rate higher');
});
