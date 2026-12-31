'use strict';

// Repo agent: a small autonomous loop for this repository. It has no LLM and
// it is not a chatbot. OBSERVE reads the real repo checks, DECIDE ranks the
// safe actions with rules and the learned success rate, ACT applies the best
// one, and LEARN saves the outcome in .agent/memory.json so the next choice is
// better. The rate blends the Laplace prior with the last few outcomes and
// with the rate for the exact action context. A failure streak resets on
// success, two failures in a row block the action, and each failed retry
// doubles the cooldown up to six hours. The next candidate runs while the top
// one is blocked. A retry penalty grows with the failure count, a failure
// streak of two or three failed tries in the last five drops the confidence to
// low, while four tries with three fresh wins in a row earn high confidence
// early. Outcomes older than a week drop out of the recent rate and the fresh
// outcomes weigh less as they age (the weight halves every day), so the rate
// reacts faster to new results. The status shows a trend per kind (up, down or
// flat) from the fresh rate against the long-run rate. Every real cycle keeps
// a small copy of the last observation, including the slowest check and its
// time, and records how long the action took, so equal scores go to the faster
// action. Each kind and context also remembers when it last failed. A context
// rate pulls harder on the score as the context gets more tries, so one lucky
// result in a new context does not swing the choice. Every workflow must
// declare a top-level concurrency block (the agent can add one), the
// permission check flags pull_request_target, the icon check requires a square
// PNG of at least 256x256, and every renderer file must be loaded by the page.
// The English, lint and CI results are cached for a short time.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const MEMORY_REL = path.join('.agent', 'memory.json');
const TEST_CACHE_REL = path.join('.agent', 'test-cache.json');
const LINT_CACHE_REL = path.join('.agent', 'lint-cache.json');
const CI_CACHE_REL = path.join('.agent', 'ci-cache.json');
const ENGLISH_CACHE_REL = path.join('.agent', 'english-cache.json');
const MEMORY_VERSION = 1;
const HISTORY_CAP = 200;
const RECENT_WINDOW = 5;
const RECENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const RECENT_HALF_LIFE_MS = 24 * 60 * 60 * 1000;
const BLOCK_COOLDOWN_MS = 30 * 60 * 1000;
const MAX_BLOCK_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const STALE_BLOCK_MS = 24 * 60 * 60 * 1000;
const RETRY_PENALTY = 0.85;
const RETRY_PENALTY_FLOOR = 0.4;
const CONFIDENCE_MEDIUM_TRIES = 3;
const CONFIDENCE_FAST_TRIES = 4;
const CONFIDENCE_FAST_WINS = 3;
const CONFIDENCE_HIGH_TRIES = 8;
const TREND_STEP = 0.1;
const CONTEXT_PRIOR = 2;
const TEST_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CI_CACHE_TTL_MS = 2 * 60 * 1000;
const ENGLISH_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const RENDER_TOLERANCE_MS = 60 * 1000;
const ICON_TIMEOUT_MS = 60 * 1000;
const TEST_TIMEOUT_MS = 10 * 60 * 1000;
const RENDER_TIMEOUT_MS = 45 * 60 * 1000;
const LINT_TIMEOUT_MS = 2 * 60 * 1000;
const CHANGELOG_NOTE_LIMIT = 3;

const KIND_LABELS = {
  sync_version_consistency: 'sync version consistency',
  sync_short_changelog: 'sync the short changelog',
  repair_memory_file: 'repair the agent memory',
  fix_lint_issues: 'auto-fix lint findings',
  rebuild_icon: 'rebuild the app icon',
  refresh_test_cache: 'refresh the test cache',
  refresh_renders: 'rebuild the page renders',
  prune_memory: 'prune the agent memory',
  sort_changelog_sections: 'sort the changelog sections',
  fix_workflow_permissions: 'add workflow permissions',
  fix_workflow_concurrency: 'add workflow concurrency',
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

const LINT_SOURCES = [
  'main.js',
  'preload.js',
  'package.json',
  'package-lock.json',
  'eslint.config.js',
  'src',
  'renderer',
  'scripts',
  'test',
  'tools',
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

function lintCachePathFor(root) {
  return path.join(root, LINT_CACHE_REL);
}

function ciCachePathFor(root) {
  return path.join(root, CI_CACHE_REL);
}

function englishCachePathFor(root) {
  return path.join(root, ENGLISH_CACHE_REL);
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function readBinary(file) {
  try {
    return fs.readFileSync(file);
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

function toMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.getTime();
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

function isoFromMs(ms) {
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function normalizeRecent(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => item === true).slice(-RECENT_WINDOW);
}

function normalizeRecentAt(value, length) {
  if (!length) return [];
  const list = Array.isArray(value) ? value.slice(-RECENT_WINDOW) : [];
  const clean = list.map((item) => (typeof item === 'string' && Number.isFinite(Date.parse(item)) ? item : null));
  const tail = clean.slice(-length);
  return [...Array(Math.max(0, length - tail.length)).fill(null), ...tail];
}

function normalizeCounts(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const wins = Number(value.wins);
  const losses = Number(value.losses);
  const tries = Number(value.tries);
  if (!Number.isFinite(wins) || !Number.isFinite(losses) || !Number.isFinite(tries)) return null;
  if (wins < 0 || losses < 0 || tries < 0) return null;
  const streak = Number(value.streak);
  const avgRaw = value.avg_ms;
  const avg = avgRaw === undefined || avgRaw === null || avgRaw === '' ? null : Number(avgRaw);
  const recent = normalizeRecent(value.recent);
  return {
    wins,
    losses,
    tries,
    streak: Number.isFinite(streak) && streak >= 0 ? Math.floor(streak) : 0,
    recent,
    recent_at: normalizeRecentAt(value.recent_at, recent.length),
    last: typeof value.last === 'string' ? value.last : null,
    last_failure: typeof value.last_failure === 'string' ? value.last_failure : null,
    avg_ms: Number.isFinite(avg) && avg >= 0 ? Math.round(avg) : null,
  };
}

function nonNegativeNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number) : null;
}

function normalizeObservation(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const tests = value.tests && typeof value.tests === 'object' ? value.tests : {};
  return {
    timestamp: typeof value.timestamp === 'string' ? value.timestamp : null,
    version: typeof value.version === 'string' ? value.version : '',
    checks_total: Number(value.checks_total) || 0,
    checks_ok: Number(value.checks_ok) || 0,
    failed: Array.isArray(value.failed) ? value.failed.filter((name) => typeof name === 'string') : [],
    tests: {
      total: Number(tests.total) || 0,
      passed: Number(tests.passed) || 0,
      failed: Number(tests.failed) || 0,
    },
    ci: typeof value.ci === 'string' ? value.ci : 'unknown',
    errors: Number(value.errors) || 0,
    slowest_check: typeof value.slowest_check === 'string' ? value.slowest_check : null,
    slowest_ms: nonNegativeNumber(value.slowest_ms),
    observe_ms: nonNegativeNumber(value.observe_ms),
  };
}

function normalizeMemory(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.version !== MEMORY_VERSION) return null;
  if (!raw.stats || typeof raw.stats !== 'object' || Array.isArray(raw.stats)) return null;
  const stats = {};
  for (const [kind, value] of Object.entries(raw.stats)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const counts = normalizeCounts(value);
    if (!counts) return null;
    const contexts = {};
    if (value.contexts !== undefined) {
      if (!value.contexts || typeof value.contexts !== 'object' || Array.isArray(value.contexts)) return null;
      for (const [context, contextValue] of Object.entries(value.contexts)) {
        const contextCounts = normalizeCounts(contextValue);
        if (!contextCounts) return null;
        contexts[context] = contextCounts;
      }
    }
    stats[kind] = {
      wins: counts.wins,
      losses: counts.losses,
      tries: counts.tries,
      last: counts.last,
      last_failure: counts.last_failure,
      streak: counts.streak,
      recent: counts.recent,
      recent_at: counts.recent_at,
      avg_ms: counts.avg_ms,
      contexts,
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
      until: typeof item.until === 'string' ? item.until : null,
    });
  }
  if (!Array.isArray(raw.history)) return null;
  const history = [];
  for (const item of raw.history) {
    if (!item || typeof item !== 'object') return null;
    if (typeof item.kind !== 'string' || typeof item.ts !== 'string') return null;
    const entry = {
      ts: item.ts,
      kind: item.kind,
      context: typeof item.context === 'string' ? item.context : '',
      score: Number(item.score) || 0,
      ok: item.ok === true,
      detail: typeof item.detail === 'string' ? item.detail : '',
    };
    const duration = Number(item.duration_ms);
    if (item.duration_ms !== undefined && item.duration_ms !== null && Number.isFinite(duration) && duration >= 0) {
      entry.duration_ms = Math.round(duration);
    }
    history.push(entry);
  }
  const capped = history.slice(-HISTORY_CAP);
  // Old memory files only kept the totals. Fill the recent window, the failure
  // streak and the per-context counts from the saved history.
  for (const [kind, stat] of Object.entries(stats)) {
    const own = capped.filter((entry) => entry.kind === kind);
    if (!stat.recent.length && own.length) {
      stat.recent = normalizeRecent(own.map((entry) => entry.ok));
      stat.recent_at = normalizeRecentAt(own.map((entry) => entry.ts), stat.recent.length);
    }
    if (!stat.streak) {
      let streak = 0;
      for (let index = own.length - 1; index >= 0 && !own[index].ok; index -= 1) streak += 1;
      stat.streak = streak;
    }
    if (!stat.last_failure) {
      for (let index = own.length - 1; index >= 0; index -= 1) {
        if (!own[index].ok) {
          stat.last_failure = own[index].ts;
          break;
        }
      }
    }
    if (!Object.keys(stat.contexts).length && own.length) {
      for (const entry of own) {
        const context = entry.context || '';
        const contextCounts = stat.contexts[context]
          || { wins: 0, losses: 0, tries: 0, streak: 0, recent: [], recent_at: [], last: null, last_failure: null, avg_ms: null };
        contextCounts.tries += 1;
        if (entry.ok) {
          contextCounts.wins += 1;
          contextCounts.streak = 0;
        } else {
          contextCounts.losses += 1;
          contextCounts.streak += 1;
          contextCounts.last_failure = entry.ts;
        }
        contextCounts.recent = [...contextCounts.recent, entry.ok].slice(-RECENT_WINDOW);
        contextCounts.recent_at = [...(contextCounts.recent_at || []), entry.ts].slice(-RECENT_WINDOW);
        contextCounts.last = entry.ts;
        stat.contexts[context] = contextCounts;
      }
    }
    for (const [context, contextCounts] of Object.entries(stat.contexts)) {
      if (contextCounts.last_failure) continue;
      for (let index = own.length - 1; index >= 0; index -= 1) {
        if ((own[index].context || '') === context && !own[index].ok) {
          contextCounts.last_failure = own[index].ts;
          break;
        }
      }
    }
  }
  let lastObservation = null;
  if (raw.last_observation !== undefined && raw.last_observation !== null) {
    lastObservation = normalizeObservation(raw.last_observation);
    if (!lastObservation) return null;
  }
  const memory = { version: MEMORY_VERSION, stats, blocked, history: capped };
  if (lastObservation) memory.last_observation = lastObservation;
  return memory;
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

function laplaceRate(entry) {
  const wins = Number(entry && entry.wins) || 0;
  const losses = Number(entry && entry.losses) || 0;
  return (wins + 1) / (wins + losses + 2);
}

function freshRecent(entry, nowMs = Date.now()) {
  const recent = entry && Array.isArray(entry.recent) ? entry.recent : [];
  if (!recent.length) return [];
  const at = normalizeRecentAt(entry.recent_at, recent.length);
  const kept = [];
  for (let index = 0; index < recent.length; index += 1) {
    const ts = Date.parse(at[index] || '');
    if (Number.isFinite(ts) && nowMs - ts > RECENT_WINDOW_MS) continue;
    kept.push(recent[index] === true);
  }
  return kept;
}

function recentWeight(ageMs) {
  if (!Number.isFinite(ageMs) || ageMs <= 0) return 1;
  return 0.5 ** Math.floor(ageMs / RECENT_HALF_LIFE_MS);
}

function recentRateFor(entry, nowMs = Date.now()) {
  const recent = entry && Array.isArray(entry.recent) ? entry.recent : [];
  if (!recent.length) return laplaceRate(entry);
  const at = normalizeRecentAt(entry.recent_at, recent.length);
  let wins = 0;
  let total = 0;
  for (let index = 0; index < recent.length; index += 1) {
    const ts = Date.parse(at[index] || '');
    if (Number.isFinite(ts) && nowMs - ts > RECENT_WINDOW_MS) continue;
    const weight = Number.isFinite(ts) ? recentWeight(nowMs - ts) : 1;
    total += weight;
    if (recent[index] === true) wins += weight;
  }
  if (!total) return laplaceRate(entry);
  return (wins + 1) / (total + 2);
}

function entryRate(entry, nowMs = Date.now()) {
  if (!entry) return 0.5;
  return (laplaceRate(entry) + recentRateFor(entry, nowMs)) / 2;
}

function rateFor(stats, kind) {
  return laplaceRate(stats && stats[kind]);
}

function effectiveRate(memory, kind, context, nowMs = Date.now()) {
  const stats = (memory && memory.stats) || {};
  const entry = stats[kind];
  const kindRate = entryRate(entry, nowMs);
  if (!entry || !context || !entry.contexts) return kindRate;
  const contextEntry = entry.contexts[context];
  if (!contextEntry) return kindRate;
  const contextRate = entryRate(contextEntry, nowMs);
  const tries = Number(contextEntry.tries) || 0;
  const weight = tries / (tries + CONTEXT_PRIOR);
  return kindRate + weight * (contextRate - kindRate);
}

function scoreFor(base, rate) {
  return round4(base * (0.25 + 0.75 * rate));
}

function memoryFrom(memoryOrOptions) {
  if (memoryOrOptions && typeof memoryOrOptions === 'object' && memoryOrOptions.stats) {
    return normalizeMemory(memoryOrOptions) || emptyMemory();
  }
  return loadMemory(memoryOrOptions || {});
}

function rate(kind, memoryOrOptions, context, nowMs = Date.now()) {
  return effectiveRate(memoryFrom(memoryOrOptions), kind, context, nowMs);
}

function hit_rate(memoryOrOptions) {
  const memory = memoryFrom(memoryOrOptions);
  let wins = 0;
  let tries = 0;
  for (const entry of Object.values(memory.stats)) {
    wins += entry.wins;
    tries += entry.tries;
  }
  return tries > 0 ? round4(wins / tries) : 0;
}

function confidenceFor(tries, streak = 0, recent = []) {
  const list = Array.isArray(recent) ? recent : [];
  const recentLosses = list.filter((item) => item === false).length;
  if (Number(streak) >= 2 || recentLosses >= 3) return 'low';
  let trailingWins = 0;
  for (let index = list.length - 1; index >= 0 && list[index] === true; index -= 1) trailingWins += 1;
  if (tries >= CONFIDENCE_FAST_TRIES && trailingWins >= CONFIDENCE_FAST_WINS) return 'high';
  if (tries >= CONFIDENCE_HIGH_TRIES) return 'high';
  if (tries >= CONFIDENCE_MEDIUM_TRIES) return 'medium';
  return 'low';
}

function trendFor(entry, nowMs = Date.now()) {
  if (!entry) return 'flat';
  const fresh = freshRecent(entry, nowMs);
  if (fresh.length < 2) return 'flat';
  const delta = recentRateFor(entry, nowMs) - laplaceRate(entry);
  if (delta >= TREND_STEP) return 'up';
  if (delta <= -TREND_STEP) return 'down';
  return 'flat';
}

function cooldownForFailures(failures) {
  const count = Math.max(2, Math.floor(Number(failures) || 2));
  const factor = 2 ** Math.min(count - 2, 4);
  return Math.min(BLOCK_COOLDOWN_MS * factor, MAX_BLOCK_COOLDOWN_MS);
}

function retryPenaltyFor(failures) {
  const count = Math.max(2, Math.floor(Number(failures) || 2));
  return Math.max(RETRY_PENALTY_FLOOR, round4(RETRY_PENALTY ** (count - 1)));
}

function cooldownUntilMs(entry) {
  if (!entry) return 0;
  if (typeof entry.until === 'string') {
    const parsed = Date.parse(entry.until);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (typeof entry.since === 'string') {
    const parsed = Date.parse(entry.since);
    if (Number.isFinite(parsed)) return parsed + cooldownForFailures(entry.failures);
  }
  return Infinity;
}

function isBlockedAt(entry, nowMs = Date.now()) {
  if (!entry) return false;
  return nowMs < cooldownUntilMs(entry);
}

function findBlock(memory, kind, context) {
  return memory.blocked.find((entry) => entry.kind === kind && entry.context === context) || null;
}

function summarizeCounts(entry, nowMs = Date.now()) {
  const avg = entry.avg_ms;
  return {
    wins: entry.wins,
    losses: entry.losses,
    tries: entry.tries,
    rate: round4(entryRate(entry, nowMs)),
    laplace_rate: round4(laplaceRate(entry)),
    recent_rate: round4(recentRateFor(entry, nowMs)),
    trend: trendFor(entry, nowMs),
    streak: entry.streak || 0,
    confidence: confidenceFor(entry.tries, entry.streak || 0, freshRecent(entry, nowMs)),
    avg_ms: typeof avg === 'number' && Number.isFinite(avg) && avg >= 0 ? Math.round(avg) : null,
    last: entry.last || null,
    last_failure: entry.last_failure || null,
  };
}

function averageMsFor(memory, kind) {
  const entry = memory && memory.stats ? memory.stats[kind] : null;
  const value = entry && entry.avg_ms;
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function nextAverageMs(previous, durationMs, tries) {
  const prior = typeof previous === 'number' && Number.isFinite(previous) && previous >= 0 ? previous : 0;
  return Math.round(((prior * (tries - 1)) + durationMs) / tries);
}

function rankCandidates(candidates, memory) {
  const speedOf = (entry) => {
    const value = averageMsFor(memory, entry.kind);
    return value === null ? Infinity : value;
  };
  return [...candidates].sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;
    if (right.base !== left.base) return right.base - left.base;
    const leftSpeed = speedOf(left);
    const rightSpeed = speedOf(right);
    if (leftSpeed !== rightSpeed) return leftSpeed - rightSpeed;
    return left.kind.localeCompare(right.kind) || left.context.localeCompare(right.context);
  });
}

function summarizeMemory(memory, nowMs = Date.now()) {
  let wins = 0;
  let tries = 0;
  const perKind = {};
  for (const [kind, entry] of Object.entries(memory.stats)) {
    wins += entry.wins;
    tries += entry.tries;
    const contexts = {};
    for (const [context, contextEntry] of Object.entries(entry.contexts || {})) {
      contexts[context] = summarizeCounts(contextEntry, nowMs);
    }
    perKind[kind] = { ...summarizeCounts(entry, nowMs), contexts };
  }
  const lastEntry = memory.history.length ? memory.history[memory.history.length - 1] : null;
  const blocked = memory.blocked.map((entry) => ({
    ...entry,
    active: isBlockedAt(entry, nowMs),
  }));
  return {
    hit_rate: tries > 0 ? round4(wins / tries) : 0,
    wins,
    tries,
    per_kind: perKind,
    blocked,
    blocked_active: blocked.filter((entry) => entry.active).length,
    last: lastEntry ? { ...lastEntry } : null,
    last_observation: memory.last_observation ? { ...memory.last_observation } : null,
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

function englishSignature(root, gate) {
  const files = [...gate.targets(root)];
  const testFolder = path.join(root, 'test');
  try {
    for (const name of fs.readdirSync(testFolder)) {
      if (name.endsWith('.js') && name !== 'english-gate.test.js') files.push(path.join('test', name));
    }
  } catch { /* a repo without tests has nothing extra to watch */ }
  let newest = 0;
  let size = 0;
  let count = 0;
  for (const relative of files) {
    try {
      const stat = fs.statSync(path.join(root, relative));
      if (!stat.isFile()) continue;
      count += 1;
      size += stat.size;
      if (stat.mtimeMs > newest) newest = stat.mtimeMs;
    } catch { /* a missing file changes the count on the next run */ }
  }
  return { sig: `${count}:${Math.round(newest)}:${size}`, count };
}

function parseChangelogSections(changelog) {
  const lines = String(changelog || '').replace(/\r\n/g, '\n').split('\n');
  const sections = [];
  let preamble = '';
  let current = null;
  for (const line of lines) {
    if (/^##\s+/.test(line)) {
      if (current) sections.push(current);
      const version = line.match(/^##\s+(\d+)\.(\d+)\.(\d+)(?:\s|$)/);
      current = {
        heading: line,
        raw: version ? `${version[1]}.${version[2]}.${version[3]}` : null,
        parts: version ? [Number(version[1]), Number(version[2]), Number(version[3])] : null,
        lines: [line],
      };
    } else if (current) {
      current.lines.push(line);
    } else {
      preamble += `${line}\n`;
    }
  }
  if (current) sections.push(current);
  return { preamble, sections };
}

function checkChangelogOrder(root) {
  const changelog = readText(path.join(root, 'CHANGELOG.md'));
  if (changelog === null) {
    return { name: 'changelog_order', ok: false, detail: 'CHANGELOG.md is missing' };
  }
  const versions = parseChangelogSections(changelog).sections.filter((section) => section.parts);
  if (!versions.length) {
    return { name: 'changelog_order', ok: false, detail: 'CHANGELOG.md has no version headings' };
  }
  const problems = [];
  const seen = new Set();
  for (let index = 0; index < versions.length; index += 1) {
    const current = versions[index];
    if (seen.has(current.raw)) problems.push(`${current.raw} appears more than once`);
    seen.add(current.raw);
    if (index > 0) {
      const previous = versions[index - 1];
      const order = current.parts[0] - previous.parts[0]
        || current.parts[1] - previous.parts[1]
        || current.parts[2] - previous.parts[2];
      if (order > 0) problems.push(`${current.raw} is newer than ${previous.raw} above it`);
    }
  }
  if (problems.length) {
    return { name: 'changelog_order', ok: false, detail: problems.slice(0, 3).join('; ') };
  }
  return { name: 'changelog_order', ok: true, detail: `${versions.length} version(s) in descending order` };
}

function checkEnglish(root) {
  let gate;
  try {
    gate = require('../tools/check-english.js');
  } catch (error) {
    return { name: 'english', ok: false, detail: `english check failed: ${error.message}` };
  }
  const cachePath = englishCachePathFor(root);
  const signature = englishSignature(root, gate);
  const cache = readJson(cachePath, null);
  if (cache && cache.version === 1 && cache.ok === true && cache.sig === signature.sig && typeof cache.detail === 'string') {
    const ts = Date.parse(cache.ts);
    if (Number.isFinite(ts) && (Date.now() - ts) <= ENGLISH_CACHE_TTL_MS) {
      return { name: 'english', ok: true, detail: `${cache.detail} (cached)` };
    }
  }
  let findings;
  try {
    findings = gate.check(root);
  } catch (error) {
    return { name: 'english', ok: false, detail: `english check failed: ${error.message}` };
  }
  if (findings.length === 0) {
    const detail = 'all copy files are clean English';
    writeFileAtomic(cachePath, `${JSON.stringify({
      version: 1,
      ts: new Date().toISOString(),
      ok: true,
      sig: signature.sig,
      files: signature.count,
      detail,
    }, null, 2)}\n`);
    return { name: 'english', ok: true, detail };
  }
  try { fs.rmSync(cachePath, { force: true }); } catch { /* best effort */ }
  return {
    name: 'english',
    ok: false,
    detail: `${findings.length} finding(s): ${findings[0]}`,
  };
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

  const nodeFiles = [...readme.matchAll(/\bnode\s+(?:--?[\w-]+\s+)*([A-Za-z0-9_./-]+\.(?:js|mjs|cjs))/g)]
    .map((match) => match[1]);
  const missingFiles = [...new Set(nodeFiles)].filter((file) => !fs.existsSync(path.join(root, file)));
  if (missingFiles.length) failures.push(`README names missing files: ${missingFiles.join(', ')}`);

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

function checkReadmeLinks(root) {
  const readme = readText(path.join(root, 'README.md'));
  if (readme === null) {
    return { name: 'readme_links', ok: false, detail: 'README.md is missing' };
  }
  const links = [...readme.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((match) => match[1]);
  const local = links.filter((target) => !/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(target));
  const seen = new Set();
  const broken = [];
  for (const target of local) {
    const clean = target.split('#')[0].split('?')[0];
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    let full;
    try {
      full = path.join(root, decodeURIComponent(clean));
    } catch {
      broken.push(clean);
      continue;
    }
    if (!fs.existsSync(full)) broken.push(clean);
  }
  if (broken.length) {
    return {
      name: 'readme_links',
      ok: false,
      detail: `broken local link(s): ${broken.slice(0, 3).join(', ')}`,
    };
  }
  return { name: 'readme_links', ok: true, detail: `${seen.size} local link(s) resolve` };
}

function checkReadmeHistory(root) {
  const readme = readText(path.join(root, 'README.md'));
  if (readme === null) {
    return { name: 'readme_history', ok: false, detail: 'README.md is missing' };
  }
  const changelog = readText(path.join(root, 'CHANGELOG.md'));
  if (changelog === null) {
    return { name: 'readme_history', ok: false, detail: 'CHANGELOG.md is missing' };
  }
  const known = new Set([...changelog.matchAll(/^##\s+(\d+\.\d+\.\d+)/gm)].map((match) => match[1]));
  const named = [...new Set([...readme.matchAll(/\b(\d+\.\d+\.\d+)\b/g)].map((match) => match[1]))];
  const unknown = named.filter((version) => !known.has(version));
  if (unknown.length) {
    return {
      name: 'readme_history',
      ok: false,
      detail: `README names version(s) not in CHANGELOG.md: ${unknown.slice(0, 3).join(', ')}`,
    };
  }
  return { name: 'readme_history', ok: true, detail: `${named.length} README version(s) match CHANGELOG.md` };
}

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function checkIconAssets(root) {
  const pngPath = path.join(root, 'assets', 'icon.png');
  const icoPath = path.join(root, 'assets', 'icon.ico');
  const png = readBinary(pngPath);
  const ico = readBinary(icoPath);
  const problems = [];
  let size = null;
  if (!png || png.length < PNG_MAGIC.length) {
    problems.push('assets/icon.png is missing');
  } else if (!png.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC)) {
    problems.push('assets/icon.png is not a PNG');
  } else if (png.length < 24 || png.subarray(12, 16).toString('ascii') !== 'IHDR') {
    problems.push('assets/icon.png has no IHDR header');
  } else {
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    if (width !== height || width < 256) {
      problems.push(`assets/icon.png is ${width}x${height}; it must be square and at least 256x256`);
    } else {
      size = { width, height };
    }
  }
  if (!ico || ico.length < 6) {
    problems.push('assets/icon.ico is missing');
  } else if (ico.readUInt16LE(0) !== 0 || ico.readUInt16LE(2) !== 1 || ico.readUInt16LE(4) < 1) {
    problems.push('assets/icon.ico is not an ICO');
  }
  if (png && ico) {
    try {
      const generator = fs.statSync(path.join(root, 'scripts', 'make-icon.js')).mtimeMs;
      const pngMtime = fs.statSync(pngPath).mtimeMs;
      const icoMtime = fs.statSync(icoPath).mtimeMs;
      if (Math.min(pngMtime, icoMtime) + RENDER_TOLERANCE_MS < generator) {
        problems.push('the icon files are older than scripts/make-icon.js');
      }
    } catch { /* a missing generator is reported by the action */ }
  }
  if (!problems.length && size) {
    return {
      name: 'icon_assets',
      ok: true,
      detail: `assets/icon.png (${size.width}x${size.height}) and assets/icon.ico match scripts/make-icon.js`,
    };
  }
  return { name: 'icon_assets', ok: false, detail: problems.join('; ') };
}

function isKnownKind(kind) {
  return Object.prototype.hasOwnProperty.call(KIND_LABELS, kind);
}

function checkDocsFreshness(root, version) {
  if (!version) {
    return { name: 'docs_freshness', ok: false, detail: 'package.json has no version to look up' };
  }
  const problems = [];
  const note = `docs/research/round-${version}.md`;
  const noteText = readText(path.join(root, 'docs', 'research', `round-${version}.md`));
  if (noteText === null) problems.push(`${note} is missing`);
  else if (!noteText.trim()) problems.push(`${note} is empty`);
  const verify = readText(path.join(root, 'docs', 'VERIFY.md'));
  const escaped = version.replace(/\./g, '\\.');
  const hasSection = verify !== null && new RegExp(`^##\\s+.*\\(${escaped}\\)\\s*$`, 'm').test(verify);
  if (verify === null) problems.push('docs/VERIFY.md is missing');
  else if (!hasSection) problems.push(`docs/VERIFY.md has no section for ${version}`);
  if (!problems.length) {
    return { name: 'docs_freshness', ok: true, detail: `research note and VERIFY section exist for ${version}` };
  }
  return { name: 'docs_freshness', ok: false, detail: problems.join('; ') };
}

function scriptTargets(pkg) {
  const targets = [];
  for (const [name, command] of Object.entries((pkg && pkg.scripts) || {})) {
    for (const part of String(command || '').split(/&&|;|\|\|/)) {
      const words = part.trim().split(/\s+/);
      if (words[0] !== 'node') continue;
      const file = words.slice(1).find((word) => /\.(js|mjs|cjs)$/.test(word) && !word.startsWith('-'));
      if (file) targets.push({ name, file });
    }
  }
  return targets;
}

function checkPackageFiles(root, pkg) {
  const problems = [];
  const main = typeof pkg.main === 'string' ? pkg.main : '';
  if (main && !fs.existsSync(path.join(root, main))) problems.push(`main entry ${main} is missing`);
  const files = Array.isArray(pkg.build && pkg.build.files) ? pkg.build.files : [];
  for (const entry of files) {
    const pattern = String(entry || '');
    if (!pattern) continue;
    const clean = pattern.replace(/\\/g, '/').replace(/\/\*\*?\/?\*?$/, '');
    if (!fs.existsSync(path.join(root, clean))) problems.push(`build file ${pattern} is missing`);
  }
  const targets = scriptTargets(pkg);
  for (const target of targets) {
    if (!fs.existsSync(path.join(root, target.file))) {
      problems.push(`script ${target.name} points to missing ${target.file}`);
    }
  }
  if (!problems.length) {
    const parts = [];
    if (main) parts.push('main entry');
    parts.push(`${files.length} build file(s)`, `${targets.length} script target(s)`);
    return { name: 'package_files', ok: true, detail: `${parts.join(', ')} exist` };
  }
  return { name: 'package_files', ok: false, detail: problems.join('; ') };
}

function checkDepsLocked(root, pkg) {
  const declared = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  const names = Object.keys(declared).sort();
  if (!names.length) {
    return { name: 'deps_locked', ok: true, detail: 'no dependencies declared' };
  }
  const lock = readJson(path.join(root, 'package-lock.json'), null);
  if (!lock || !lock.packages || typeof lock.packages !== 'object') {
    return { name: 'deps_locked', ok: false, detail: 'package-lock.json is missing or has no packages' };
  }
  const missing = names.filter((name) => !lock.packages[`node_modules/${name}`]);
  if (missing.length) {
    return { name: 'deps_locked', ok: false, detail: `missing from package-lock.json: ${missing.slice(0, 3).join(', ')}` };
  }
  return { name: 'deps_locked', ok: true, detail: `${names.length} dependency(ies) locked in package-lock.json` };
}

function rendererFiles(root) {
  try {
    return fs.readdirSync(path.join(root, 'renderer')).filter((name) => /\.(js|css)$/.test(name)).sort();
  } catch {
    return [];
  }
}

function localRendererRefs(root, html) {
  const refs = [...html.matchAll(/<(?:script[^>]*\ssrc|link[^>]*\shref)="([^"]+)"/g)].map((match) => match[1]);
  for (const name of rendererFiles(root)) {
    if (!name.endsWith('.js')) continue;
    const source = readText(path.join(root, 'renderer', name));
    if (source === null) continue;
    for (const match of source.matchAll(/\.src\s*=\s*['"]([^'"]+\.(?:js|css))['"]/g)) refs.push(match[1]);
  }
  return refs
    .filter((ref) => !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref))
    .map((ref) => ref.split('#')[0].split('?')[0])
    .filter(Boolean);
}

function checkRendererAssets(root) {
  const html = readText(path.join(root, 'renderer', 'index.html'));
  if (html === null) {
    return { name: 'renderer_assets', ok: false, detail: 'renderer/index.html is missing' };
  }
  const seen = new Set();
  const missing = [];
  for (const clean of localRendererRefs(root, html)) {
    if (seen.has(clean)) continue;
    seen.add(clean);
    if (!fs.existsSync(path.join(root, 'renderer', clean))) missing.push(clean);
  }
  if (missing.length) {
    return { name: 'renderer_assets', ok: false, detail: `missing renderer file(s): ${missing.slice(0, 3).join(', ')}` };
  }
  return { name: 'renderer_assets', ok: true, detail: `${seen.size} renderer script(s) and style(s) resolve` };
}

function checkRendererFiles(root) {
  const html = readText(path.join(root, 'renderer', 'index.html'));
  if (html === null) {
    return { name: 'renderer_files', ok: false, detail: 'renderer/index.html is missing' };
  }
  const used = new Set(localRendererRefs(root, html));
  const files = rendererFiles(root);
  const unused = files.filter((name) => !used.has(name));
  if (unused.length) {
    return { name: 'renderer_files', ok: false, detail: `unused renderer file(s): ${unused.slice(0, 3).join(', ')}` };
  }
  return { name: 'renderer_files', ok: true, detail: `${files.length} renderer file(s) are used by the page` };
}

function checkRendererIds(root) {
  const html = readText(path.join(root, 'renderer', 'index.html'));
  if (html === null) {
    return { name: 'renderer_ids', ok: false, detail: 'renderer/index.html is missing' };
  }
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]));
  const folder = path.join(root, 'renderer');
  let files = [];
  try {
    files = fs.readdirSync(folder).filter((name) => name.endsWith('.js')).sort();
  } catch {
    files = [];
  }
  const missing = [];
  const seen = new Set();
  let refs = 0;
  for (const name of files) {
    const source = readText(path.join(folder, name));
    if (source === null) continue;
    for (const match of source.matchAll(/\$\('#([A-Za-z0-9_-]+)'\)/g)) {
      refs += 1;
      if (!ids.has(match[1]) && !seen.has(`${name}:${match[1]}`)) {
        seen.add(`${name}:${match[1]}`);
        missing.push(`${name}:${match[1]}`);
      }
    }
    for (const match of source.matchAll(/getElementById\('([A-Za-z0-9_-]+)'\)/g)) {
      refs += 1;
      if (!ids.has(match[1]) && !seen.has(`${name}:${match[1]}`)) {
        seen.add(`${name}:${match[1]}`);
        missing.push(`${name}:${match[1]}`);
      }
    }
  }
  if (missing.length) {
    return { name: 'renderer_ids', ok: false, detail: `missing element id(s): ${missing.slice(0, 3).join(', ')}` };
  }
  return { name: 'renderer_ids', ok: true, detail: `${refs} element reference(s) match renderer/index.html` };
}

function checkWorkflowTargets(root, pkg) {
  const folder = path.join(root, '.github', 'workflows');
  let names = [];
  try {
    names = fs.readdirSync(folder).filter((name) => /\.ya?ml$/.test(name)).sort();
  } catch {
    names = [];
  }
  if (!names.length) {
    return { name: 'workflow_targets', ok: true, detail: 'no workflow files to check' };
  }
  const scripts = (pkg && pkg.scripts) || {};
  const missing = [];
  const checked = new Set();
  for (const name of names) {
    const text = readText(path.join(folder, name));
    if (text === null) continue;
    const relative = `.github/workflows/${name}`;
    for (const match of text.matchAll(/\bnpm run ([a-z][a-z0-9:-]*)/g)) {
      const script = match[1];
      const key = `npm:${script}`;
      if (checked.has(key)) continue;
      checked.add(key);
      if (!scripts[script]) missing.push(`${relative} names missing npm script ${script}`);
    }
    for (const match of text.matchAll(/\b(?:node|python3?)\s+(?:--?[\w-]+\s+)*([A-Za-z0-9_./-]+\.(?:js|mjs|cjs|py))/g)) {
      const file = match[1];
      const key = `file:${file}`;
      if (checked.has(key)) continue;
      checked.add(key);
      if (!fs.existsSync(path.join(root, file))) missing.push(`${relative} runs missing file ${file}`);
    }
  }
  if (missing.length) {
    return { name: 'workflow_targets', ok: false, detail: missing.slice(0, 3).join('; ') };
  }
  return {
    name: 'workflow_targets',
    ok: true,
    detail: `${checked.size} workflow command(s) point to real scripts and files`,
  };
}

function workflowActionUses(text) {
  const uses = [];
  let blockIndent = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    const indent = line.match(/^\s*/)[0].length;
    if (blockIndent !== null) {
      if (!trimmed) continue;
      if (indent > blockIndent) continue;
      blockIndent = null;
    }
    if (/:\s*[|>][+-]?\s*$/.test(line) && !/^\s*#/.test(line)) {
      blockIndent = indent;
      continue;
    }
    if (/^\s*#/.test(line)) continue;
    const match = line.match(/^\s*(?:-\s+)?uses:\s*['"]?([^\s'"#]+)['"]?/);
    if (match) uses.push(match[1]);
  }
  return uses;
}

function checkWorkflowPins(root) {
  const folder = path.join(root, '.github', 'workflows');
  let names = [];
  try {
    names = fs.readdirSync(folder).filter((name) => /\.ya?ml$/.test(name)).sort();
  } catch {
    names = [];
  }
  if (!names.length) {
    return { name: 'workflow_pins', ok: true, detail: 'no workflow files to check' };
  }
  const pinned = /^[\w.-]+\/[\w.-]+(?:\/[^@\s]*)?@[0-9a-fA-F]{40}$/;
  const problems = [];
  const seen = new Set();
  let uses = 0;
  for (const name of names) {
    const text = readText(path.join(folder, name));
    if (text === null) continue;
    const relative = `.github/workflows/${name}`;
    for (const ref of workflowActionUses(text)) {
      if (seen.has(ref)) continue;
      seen.add(ref);
      uses += 1;
      if (ref.startsWith('./') || ref.startsWith('../')) {
        if (!fs.existsSync(path.join(root, ref))) problems.push(`${relative} uses missing local action ${ref}`);
      } else if (ref.startsWith('docker://')) {
        problems.push(`${relative} uses docker action ${ref} without a commit pin`);
      } else if (!pinned.test(ref)) {
        problems.push(`${relative} uses ${ref} without a full commit SHA`);
      }
    }
  }
  if (problems.length) {
    return { name: 'workflow_pins', ok: false, detail: problems.slice(0, 3).join('; ') };
  }
  return { name: 'workflow_pins', ok: true, detail: `${uses} action use(s) pinned to commit SHAs` };
}

function workflowJobs(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((line) => line.trim() === 'jobs:');
  if (start === -1) return [];
  const heads = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const match = lines[index].match(/^ {2}([^\s:#][^:#]*?):\s*$/);
    if (match) heads.push({ name: match[1].trim(), head: index });
  }
  return heads.map((job, position) => ({
    name: job.name,
    lines: lines.slice(job.head, position + 1 < heads.length ? heads[position + 1].head : lines.length),
  }));
}

function workflowPushes(text) {
  return String(text || '').split(/\r?\n/).some((line) => (
    !/^\s*#/.test(line) && /git push|gh release create|gh release upload|npm publish|git tag /i.test(line)
  ));
}

function stepBlockLines(lines, index) {
  const indent = lines[index].match(/^\s*/)[0].length;
  const block = [];
  for (let next = index + 1; next < lines.length; next += 1) {
    const follower = lines[next];
    if (!follower.trim() || /^\s*#/.test(follower)) continue;
    const followerIndent = follower.match(/^\s*/)[0].length;
    if (followerIndent < indent) break;
    if (followerIndent === indent && /^\s*-\s/.test(follower)) break;
    block.push(follower);
  }
  return block;
}

function actionlintPin(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^\s*#/.test(line) || !/^\s*(?:-\s+)?uses:\s*raven-actions\/actionlint@/.test(line)) continue;
    let version = null;
    for (const follower of stepBlockLines(lines, index)) {
      const match = follower.match(/^\s+version:\s*(\S+)\s*$/);
      if (match) version = match[1].replace(/^['"]|['"]$/g, '');
    }
    return { present: true, version };
  }
  return { present: false, version: null };
}

function checkWorkflowHygiene(root) {
  const folder = path.join(root, '.github', 'workflows');
  let names = [];
  try {
    names = fs.readdirSync(folder).filter((name) => /\.ya?ml$/.test(name)).sort();
  } catch {
    names = [];
  }
  if (!names.length) {
    return { name: 'workflow_hygiene', ok: true, detail: 'no workflow files to check' };
  }
  const problems = [];
  let jobs = 0;
  let checkouts = 0;
  let lintPins = 0;
  for (const name of names) {
    const text = readText(path.join(folder, name));
    if (text === null) continue;
    const relative = `.github/workflows/${name}`;
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    for (const job of workflowJobs(text)) {
      jobs += 1;
      const hasTimeout = job.lines.some((line) => /^ {4}timeout-minutes:\s*[1-9]\d*\s*$/.test(line));
      if (!hasTimeout) problems.push(`${relative} job ${job.name} has no timeout-minutes`);
    }
    if (text.includes('check_action_pins.py')) {
      const lint = actionlintPin(text);
      if (!lint.present) problems.push(`${relative} has no actionlint step`);
      else if (!lint.version) problems.push(`${relative} actionlint step has no pinned version`);
      else if (lint.version === 'latest') problems.push(`${relative} actionlint version is not pinned`);
      else lintPins += 1;
    }
    if (workflowPushes(text)) continue;
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (/^\s*#/.test(line) || !/^\s*(?:-\s+)?uses:\s*actions\/checkout@/.test(line)) continue;
      checkouts += 1;
      const window = lines.slice(index + 1, index + 9).filter((item) => !/^\s*#/.test(item));
      if (!window.some((item) => item.includes('persist-credentials:'))) {
        problems.push(`${relative} checkout on line ${index + 1} keeps the token`);
      }
    }
  }
  if (problems.length) {
    return { name: 'workflow_hygiene', ok: false, detail: problems.slice(0, 3).join('; ') };
  }
  const parts = [`${jobs} job(s) set timeout-minutes`];
  if (checkouts) parts.push(`${checkouts} checkout(s) drop the token`);
  if (lintPins) parts.push(`${lintPins} actionlint pin(s) hold`);
  return { name: 'workflow_hygiene', ok: true, detail: parts.join(' · ') };
}

function topLevelPermissions(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^permissions:\s*(.*)$/);
    if (!match) continue;
    const inline = match[1].replace(/\s+#.*$/, '').trim();
    if (inline === 'write-all') return { present: true, writeAll: true, empty: false, contentsWrite: false };
    if (inline) {
      return { present: true, writeAll: false, empty: false, contentsWrite: /contents:\s*write/.test(inline) };
    }
    let scopes = 0;
    let contentsWrite = false;
    for (let next = index + 1; next < lines.length; next += 1) {
      const line = lines[next];
      if (!line.trim() || /^\s*#/.test(line)) continue;
      if (!/^\s/.test(line)) break;
      if (/^\s+[\w-]+:\s*(?:read|write|none)\s*(?:#.*)?$/.test(line)) {
        scopes += 1;
        if (/^\s+contents:\s*write\s*(?:#.*)?$/.test(line)) contentsWrite = true;
      }
    }
    return { present: true, writeAll: false, empty: scopes === 0, contentsWrite };
  }
  return { present: false, writeAll: false, empty: false, contentsWrite: false };
}

function topLevelConcurrency(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^concurrency:\s*(.*)$/);
    if (!match) continue;
    const inline = match[1].replace(/\s+#.*$/, '').trim();
    if (inline) return { present: true, empty: false };
    let scopes = 0;
    for (let next = index + 1; next < lines.length; next += 1) {
      const line = lines[next];
      if (!line.trim() || /^\s*#/.test(line)) continue;
      if (!/^\s/.test(line)) break;
      if (/^\s+[\w-]+:\s*\S+/.test(line)) scopes += 1;
    }
    return { present: true, empty: scopes === 0 };
  }
  return { present: false, empty: false };
}

function workflowFiles(root) {
  const folder = path.join(root, '.github', 'workflows');
  try {
    return fs.readdirSync(folder).filter((name) => /\.ya?ml$/.test(name)).sort();
  } catch {
    return [];
  }
}

function checkWorkflowPermissions(root) {
  const names = workflowFiles(root);
  if (!names.length) {
    return { name: 'workflow_permissions', ok: true, detail: 'no workflow files to check' };
  }
  const folder = path.join(root, '.github', 'workflows');
  const problems = [];
  let declared = 0;
  for (const name of names) {
    const text = readText(path.join(folder, name));
    if (text === null) continue;
    const relative = `.github/workflows/${name}`;
    const perms = topLevelPermissions(text);
    if (/^\s*pull_request_target:/m.test(text)) problems.push(`${relative} uses pull_request_target`);
    else if (!perms.present) problems.push(`${relative} has no top-level permissions`);
    else if (perms.writeAll) problems.push(`${relative} grants write-all at the top level`);
    else if (perms.empty) problems.push(`${relative} has an empty top-level permissions block`);
    else if (perms.contentsWrite && !workflowPushes(text)) {
      problems.push(`${relative} grants contents: write without a push`);
    } else declared += 1;
  }
  if (problems.length) {
    return { name: 'workflow_permissions', ok: false, detail: problems.slice(0, 3).join('; ') };
  }
  return {
    name: 'workflow_permissions',
    ok: true,
    detail: `${declared} workflow file(s) declare top-level permissions`,
  };
}

function setupNodeVersions(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const versions = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^\s*#/.test(line) || !/^\s*(?:-\s+)?uses:\s*actions\/setup-node@/.test(line)) continue;
    let version = null;
    for (const follower of stepBlockLines(lines, index)) {
      const match = follower.match(/^\s+node-version:\s*(.+?)\s*(?:#.*)?$/);
      if (match) version = match[1].trim().replace(/^['"]|['"]$/g, '');
    }
    versions.push(version);
  }
  return versions;
}

function checkWorkflowNode(root) {
  const names = workflowFiles(root);
  if (!names.length) {
    return { name: 'workflow_node', ok: true, detail: 'no workflow files to check' };
  }
  const folder = path.join(root, '.github', 'workflows');
  const problems = [];
  let steps = 0;
  let version = null;
  for (const name of names) {
    const text = readText(path.join(folder, name));
    if (text === null) continue;
    const relative = `.github/workflows/${name}`;
    for (const value of setupNodeVersions(text)) {
      steps += 1;
      if (!value) {
        problems.push(`${relative} setup-node step has no node-version`);
        continue;
      }
      if (version === null) version = value;
      else if (value !== version) problems.push(`${relative} uses Node ${value} instead of ${version}`);
    }
  }
  if (problems.length) {
    return { name: 'workflow_node', ok: false, detail: problems.slice(0, 3).join('; ') };
  }
  if (!steps) {
    return { name: 'workflow_node', ok: true, detail: 'no setup-node steps to check' };
  }
  return { name: 'workflow_node', ok: true, detail: `${steps} setup-node step(s) agree on Node ${version}` };
}

function checkWorkflowConcurrency(root) {
  const names = workflowFiles(root);
  if (!names.length) {
    return { name: 'workflow_concurrency', ok: true, detail: 'no workflow files to check' };
  }
  const folder = path.join(root, '.github', 'workflows');
  const problems = [];
  let declared = 0;
  for (const name of names) {
    const text = readText(path.join(folder, name));
    if (text === null) continue;
    const relative = `.github/workflows/${name}`;
    const concurrency = topLevelConcurrency(text);
    if (!concurrency.present) problems.push(`${relative} has no top-level concurrency`);
    else if (concurrency.empty) problems.push(`${relative} has an empty top-level concurrency block`);
    else declared += 1;
  }
  if (problems.length) {
    return { name: 'workflow_concurrency', ok: false, detail: problems.slice(0, 3).join('; ') };
  }
  return {
    name: 'workflow_concurrency',
    ok: true,
    detail: `${declared} workflow file(s) declare concurrency`,
  };
}

function memoryIssues(memory, nowMs = Date.now()) {
  const staleBlocks = [];
  const unknownBlocks = [];
  for (const entry of (memory && memory.blocked) || []) {
    if (!isKnownKind(entry.kind)) {
      unknownBlocks.push(entry);
    } else if (!isBlockedAt(entry, nowMs) && nowMs - cooldownUntilMs(entry) > STALE_BLOCK_MS) {
      staleBlocks.push(entry);
    }
  }
  const unknownStats = Object.keys((memory && memory.stats) || {}).filter((kind) => !isKnownKind(kind));
  const unknownHistory = ((memory && memory.history) || []).filter((entry) => !isKnownKind(entry.kind)).length;
  return { staleBlocks, unknownBlocks, unknownStats, unknownHistory };
}

function checkMemoryHealth(memoryState, nowMs = Date.now()) {
  if (!memoryState.valid) {
    return { name: 'memory_health', ok: false, detail: 'memory file is not valid' };
  }
  const memory = memoryState.memory;
  const issues = memoryIssues(memory, nowMs);
  const parts = [];
  if (issues.staleBlocks.length) parts.push(`${issues.staleBlocks.length} stale block(s)`);
  const unknownCount = issues.unknownBlocks.length + issues.unknownStats.length + issues.unknownHistory;
  if (unknownCount) parts.push(`${unknownCount} record(s) for unknown kind(s)`);
  if (!parts.length) {
    const kinds = Object.keys(memory.stats).length;
    return {
      name: 'memory_health',
      ok: true,
      detail: `memory is tidy (${kinds} kind(s), ${memory.blocked.length} block(s))`,
    };
  }
  return { name: 'memory_health', ok: false, detail: `memory needs pruning: ${parts.join(', ')}` };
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
  const cachePath = lintCachePathFor(root);
  const source = newestMtime(root, LINT_SOURCES, (file) => /\.(js|mjs|cjs|json)$/.test(file));
  const cache = readJson(cachePath, null);
  if (cache && cache.version === 1 && cache.ok === true && typeof cache.detail === 'string') {
    const ts = Date.parse(cache.ts);
    const freshBySource = Number.isFinite(Number(cache.newest))
      && source.newest <= Number(cache.newest)
      && source.count === Number(cache.files);
    const freshByAge = Number.isFinite(ts) && (Date.now() - ts) <= TEST_CACHE_TTL_MS;
    if (freshBySource && freshByAge) {
      return { name: 'lint', ok: true, detail: `${cache.detail} (cached)` };
    }
  }
  const run = runEslint(root, ['--cache', '--cache-location', eslintCachePath(root)]);
  if (!run.ok) {
    return { name: 'lint', ok: false, detail: run.detail };
  }
  const summary = lintSummary(run.results);
  if (summary.errors === 0) {
    const warningNote = summary.warnings ? ` · ${summary.warnings} warning(s)` : '';
    const detail = `eslint is clean${warningNote}`;
    writeFileAtomic(cachePath, `${JSON.stringify({
      version: 1,
      ts: new Date().toISOString(),
      ok: true,
      newest: source.newest,
      files: source.count,
      newest_file: source.newestFile || '',
      detail,
    }, null, 2)}\n`);
    return { name: 'lint', ok: true, detail };
  }
  try { fs.rmSync(cachePath, { force: true }); } catch { /* best effort */ }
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
  let count = 0;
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
        count += 1;
        if (mtime > newest) {
          newest = mtime;
          newestFile = path.relative(root, file).split(path.sep).join('/');
        }
      } catch { /* skip unreadable file */ }
    }
  }
  return { newest, newestFile, count };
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
  const source = newestMtime(root, RENDER_SOURCES, (file) => /\.(js|html|css)$/.test(file));
  if (!renders.length) {
    return { check: { name: 'renders_fresh', ok: false, detail: 'no renders in docs/renders' }, count: 0 };
  }
  let oldest = Infinity;
  for (const name of renders) {
    try {
      const mtime = fs.statSync(path.join(renderFolder, name)).mtimeMs;
      if (mtime < oldest) oldest = mtime;
    } catch { /* skip unreadable render */ }
  }
  const stale = !Number.isFinite(oldest) || source.newest > oldest + RENDER_TOLERANCE_MS;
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
  if (!enabled) return { state, workflows, last, detail };

  const cachePath = ciCachePathFor(root);
  const cache = readJson(cachePath, null);
  if (cache && cache.version === 1 && cache.slug === slug && cache.last && typeof cache.last === 'object') {
    const ts = Date.parse(cache.ts);
    if (Number.isFinite(ts) && (Date.now() - ts) <= CI_CACHE_TTL_MS) {
      return {
        state: typeof cache.state === 'string' ? cache.state : 'unknown',
        workflows,
        last: { ...cache.last },
        detail: `${cache.detail || 'cached result'} (cached)`,
      };
    }
  }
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
        writeFileAtomic(cachePath, `${JSON.stringify({
          version: 1,
          ts: new Date().toISOString(),
          slug,
          state,
          last,
          detail,
        }, null, 2)}\n`);
      }
    }
  } catch {
    state = 'unknown';
  }
  return { state, workflows, last, detail };
}

function timedCheck(run) {
  const started = Date.now();
  const check = run();
  return { ...check, duration_ms: Date.now() - started };
}

function slowestCheck(checks) {
  let slowest = null;
  for (const check of checks) {
    if (typeof check.duration_ms !== 'number') continue;
    if (!slowest || check.duration_ms > slowest.duration_ms) {
      slowest = { name: check.name, duration_ms: check.duration_ms };
    }
  }
  return slowest;
}

function observe(options = {}) {
  const started = Date.now();
  const root = resolveRoot(options);
  const pkg = readJson(path.join(root, 'package.json'), {}) || {};
  const version = typeof pkg.version === 'string' ? pkg.version : '';
  const memoryFile = memoryPathFor(root);
  const memoryState = inspectMemory(memoryFile);
  const testsState = readTests(root);
  const renders = readRenders(root);
  const ci = readCi(root, pkg, options);
  const nowMs = options.now !== undefined ? toMs(options.now) : Date.now();

  const checks = [
    timedCheck(() => checkVersionConsistency(root, pkg)),
    timedCheck(() => checkShortChangelog(root)),
    timedCheck(() => checkChangelogOrder(root)),
    timedCheck(() => checkEnglish(root)),
    timedCheck(() => checkReadmeTruth(root, pkg)),
    timedCheck(() => checkReadmeLinks(root)),
    timedCheck(() => checkReadmeHistory(root)),
    timedCheck(() => checkIconAssets(root)),
    timedCheck(() => checkDocsFreshness(root, version)),
    timedCheck(() => checkPackageFiles(root, pkg)),
    timedCheck(() => checkDepsLocked(root, pkg)),
    timedCheck(() => checkRendererAssets(root)),
    timedCheck(() => checkRendererIds(root)),
    timedCheck(() => checkRendererFiles(root)),
    timedCheck(() => checkWorkflowTargets(root, pkg)),
    timedCheck(() => checkWorkflowPins(root)),
    timedCheck(() => checkWorkflowHygiene(root)),
    timedCheck(() => checkWorkflowPermissions(root)),
    timedCheck(() => checkWorkflowNode(root)),
    timedCheck(() => checkWorkflowConcurrency(root)),
    timedCheck(() => checkLint(root, options)),
    timedCheck(() => testsState.check),
    timedCheck(() => renders.check),
    timedCheck(() => ({
      name: 'memory_valid',
      ok: memoryState.valid,
      detail: memoryState.detail,
    })),
    timedCheck(() => checkMemoryHealth(memoryState, nowMs)),
  ];

  const errors = [];
  for (const entry of memoryState.memory.history) {
    if (!entry.ok) errors.push(`${entry.kind} (${entry.context}): ${entry.detail}`);
  }
  if (testsState.cache && Array.isArray(testsState.cache.failedTests)) {
    for (const name of testsState.cache.failedTests) errors.push(`test failed: ${name}`);
  }
  if (ci.state === 'failure' && ci.last) {
    errors.push(`ci: ${ci.last.workflow} failed`);
  }

  return {
    version,
    tests: testsState.tests,
    checks,
    slowest: slowestCheck(checks),
    ci,
    errors: errors.slice(-10),
    deps: readDeps(root, pkg),
    timestamp: new Date().toISOString(),
    duration_ms: Date.now() - started,
  };
}

function decide(observation, options = {}) {
  const memory = options.memory
    ? (normalizeMemory(options.memory) || emptyMemory())
    : loadMemory(options);
  const nowMs = options.now !== undefined ? toMs(options.now) : Date.now();
  const checks = new Map((observation && observation.checks ? observation.checks : []).map((check) => [check.name, check]));
  const version = (observation && observation.version) || '';
  const candidates = [];

  const add = (kind, context, title, reason, base, expected) => {
    const block = findBlock(memory, kind, context);
    const retrying = Boolean(block) && !isBlockedAt(block, nowMs);
    let score = scoreFor(base, effectiveRate(memory, kind, context, nowMs));
    const penalty = retrying ? retryPenaltyFor(block.failures) : 1;
    if (retrying) score = round4(score * penalty);
    const candidate = {
      id: `${kind}:${context}`,
      kind,
      context,
      title,
      reason,
      base,
      score,
      expected,
    };
    if (retrying) {
      candidate.retrying = true;
      candidate.retry_penalty = penalty;
    }
    candidates.push(candidate);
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

  const orderCheck = checks.get('changelog_order');
  if (orderCheck && !orderCheck.ok) {
    const detail = String(orderCheck.detail || '');
    if (detail.includes('newer than') && !detail.includes('appears more than once')) {
      add(
        'sort_changelog_sections',
        'CHANGELOG.md',
        'sort the changelog sections',
        detail,
        0.42,
        'CHANGELOG.md lists versions in descending order'
      );
    }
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

  const iconCheck = checks.get('icon_assets');
  if (iconCheck && !iconCheck.ok) {
    add(
      'rebuild_icon',
      'assets/icon.ico',
      'rebuild the app icon',
      String(iconCheck.detail || 'the app icon files are missing or out of date'),
      0.6,
      'assets/icon.png and assets/icon.ico match scripts/make-icon.js'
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

  const healthCheck = checks.get('memory_health');
  if (healthCheck && !healthCheck.ok) {
    const detail = String(healthCheck.detail || '');
    if (detail.includes('stale block') || detail.includes('unknown kind')) {
      add(
        'prune_memory',
        '.agent/memory.json',
        'prune the agent memory',
        detail,
        0.3,
        '.agent/memory.json has no stale blocks or unknown kinds'
      );
    }
  }

  const permissionsCheck = checks.get('workflow_permissions');
  if (permissionsCheck && !permissionsCheck.ok) {
    const detail = String(permissionsCheck.detail || '');
    if (detail.includes('has no top-level permissions')) {
      add(
        'fix_workflow_permissions',
        '.github/workflows',
        'add workflow permissions',
        detail,
        0.58,
        'every workflow declares top-level permissions'
      );
    }
  }

  const concurrencyCheck = checks.get('workflow_concurrency');
  if (concurrencyCheck && !concurrencyCheck.ok) {
    const detail = String(concurrencyCheck.detail || '');
    if (detail.includes('has no top-level concurrency')) {
      add(
        'fix_workflow_concurrency',
        '.github/workflows',
        'add workflow concurrency',
        detail,
        0.55,
        'every workflow declares top-level concurrency'
      );
    }
  }

  return rankCandidates(candidates, memory);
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

function actSortChangelog(root, dryRun) {
  const file = path.join(root, 'CHANGELOG.md');
  const text = readText(file);
  if (text === null) return { ok: false, changed: false, detail: 'CHANGELOG.md is missing' };
  const { preamble, sections } = parseChangelogSections(text);
  if (!sections.length) return { ok: false, changed: false, detail: 'CHANGELOG.md has no version sections' };
  const nonVersion = sections.find((section) => !section.parts);
  if (nonVersion) {
    return {
      ok: false,
      changed: false,
      detail: `CHANGELOG.md has a section that is not a version heading: ${nonVersion.heading.trim()}`,
    };
  }
  const seen = new Set();
  for (const section of sections) {
    if (seen.has(section.raw)) return { ok: false, changed: false, detail: `duplicate version ${section.raw} needs a manual fix` };
    seen.add(section.raw);
  }
  const sorted = [...sections].sort((left, right) => (
    right.parts[0] - left.parts[0]
    || right.parts[1] - left.parts[1]
    || right.parts[2] - left.parts[2]
  ));
  const order = sorted.map((section) => section.raw).join(',');
  if (order === sections.map((section) => section.raw).join(',')) {
    return { ok: true, changed: false, detail: 'CHANGELOG.md is already in descending order' };
  }
  const body = sorted.map((section) => section.lines.join('\n').replace(/\n+$/, '')).join('\n\n');
  const head = preamble.replace(/\n+$/, '');
  const next = `${head ? `${head}\n\n` : ''}${body}\n`;
  if (!dryRun) writeFileAtomic(file, next);
  return {
    ok: true,
    changed: true,
    detail: `${dryRun ? 'would sort' : 'sorted'} ${sections.length} CHANGELOG section(s) into descending order`,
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

function actRebuildIcon(root, dryRun) {
  const script = path.join(root, 'scripts', 'make-icon.js');
  if (!fs.existsSync(script)) return { ok: false, changed: false, detail: 'scripts/make-icon.js is missing' };
  if (dryRun) {
    return { ok: true, changed: true, detail: 'would rebuild assets/icon.png and assets/icon.ico with node scripts/make-icon.js' };
  }
  const beforePng = readBinary(path.join(root, 'assets', 'icon.png'));
  const beforeIco = readBinary(path.join(root, 'assets', 'icon.ico'));
  const { command, env } = nodeCommand();
  const result = spawnSync(command, ['scripts/make-icon.js'], {
    cwd: root,
    env,
    encoding: 'utf8',
    windowsHide: true,
    timeout: ICON_TIMEOUT_MS,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error) return { ok: false, changed: false, detail: `make-icon did not run: ${result.error.message}` };
  if (result.status !== 0) {
    const tail = String(result.stderr || result.stdout || '').trim().split('\n').slice(-2).join(' ');
    return { ok: false, changed: false, detail: `make-icon failed (exit ${result.status}): ${tail || 'no output'}` };
  }
  const check = checkIconAssets(root);
  const afterPng = readBinary(path.join(root, 'assets', 'icon.png'));
  const afterIco = readBinary(path.join(root, 'assets', 'icon.ico'));
  const changed = !beforePng || !beforeIco || !afterPng || !afterIco
    || !beforePng.equals(afterPng)
    || !beforeIco.equals(afterIco);
  if (!check.ok) return { ok: false, changed, detail: check.detail };
  return {
    ok: true,
    changed,
    detail: changed
      ? 'rebuilt assets/icon.png and assets/icon.ico'
      : 'assets/icon.png and assets/icon.ico were already up to date',
  };
}

function actFixWorkflowPermissions(root, dryRun) {
  const folder = path.join(root, '.github', 'workflows');
  const missing = [];
  const manual = [];
  for (const name of workflowFiles(root)) {
    const text = readText(path.join(folder, name));
    if (text === null) continue;
    const perms = topLevelPermissions(text);
    if (/^\s*pull_request_target:/m.test(text)) manual.push(`.github/workflows/${name}`);
    else if (!perms.present) missing.push(name);
    else if (perms.writeAll || perms.empty || (perms.contentsWrite && !workflowPushes(text))) {
      manual.push(`.github/workflows/${name}`);
    }
  }
  if (!missing.length) {
    if (manual.length) {
      return { ok: false, changed: false, detail: `${manual[0]} needs a hand edit for its top-level permissions` };
    }
    return { ok: true, changed: false, detail: 'every workflow already declares top-level permissions' };
  }
  if (dryRun) {
    return {
      ok: true,
      changed: true,
      detail: `would add top-level permissions to ${missing.length} workflow file(s)`,
    };
  }
  for (const name of missing) {
    const file = path.join(folder, name);
    const text = readText(file);
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const jobsIndex = lines.findIndex((line) => /^jobs:\s*$/.test(line));
    let next;
    if (jobsIndex === -1) {
      next = `${text.replace(/\r\n/g, '\n').replace(/\n+$/, '')}\n\npermissions:\n  contents: read\n`;
    } else {
      const before = lines.slice(0, jobsIndex);
      while (before.length && !before[before.length - 1].trim()) before.pop();
      const after = lines.slice(jobsIndex);
      const head = before.length ? `${before.join('\n')}\n\n` : '';
      next = `${head}permissions:\n  contents: read\n\n${after.join('\n')}`;
      if (!next.endsWith('\n')) next += '\n';
    }
    writeFileAtomic(file, next);
  }
  return {
    ok: true,
    changed: true,
    detail: `added top-level permissions to ${missing.length} workflow file(s)`,
  };
}

function actFixWorkflowConcurrency(root, dryRun) {
  const folder = path.join(root, '.github', 'workflows');
  const missing = [];
  const manual = [];
  for (const name of workflowFiles(root)) {
    const text = readText(path.join(folder, name));
    if (text === null) continue;
    const concurrency = topLevelConcurrency(text);
    if (!concurrency.present) missing.push(name);
    else if (concurrency.empty) manual.push(`.github/workflows/${name}`);
  }
  if (!missing.length) {
    if (manual.length) {
      return { ok: false, changed: false, detail: `${manual[0]} needs a hand edit for its concurrency block` };
    }
    return { ok: true, changed: false, detail: 'every workflow already declares top-level concurrency' };
  }
  if (dryRun) {
    return {
      ok: true,
      changed: true,
      detail: `would add top-level concurrency to ${missing.length} workflow file(s)`,
    };
  }
  const block = 'concurrency:\n  group: ${{ github.workflow }}-${{ github.ref }}\n  cancel-in-progress: false\n';
  for (const name of missing) {
    const file = path.join(folder, name);
    const text = readText(file);
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const jobsIndex = lines.findIndex((line) => /^jobs:\s*$/.test(line));
    let next;
    if (jobsIndex === -1) {
      next = `${text.replace(/\r\n/g, '\n').replace(/\n+$/, '')}\n\n${block}`;
    } else {
      const before = lines.slice(0, jobsIndex);
      while (before.length && !before[before.length - 1].trim()) before.pop();
      const after = lines.slice(jobsIndex);
      const head = before.length ? `${before.join('\n')}\n\n` : '';
      next = `${head}${block}\n${after.join('\n')}`;
      if (!next.endsWith('\n')) next += '\n';
    }
    writeFileAtomic(file, next);
  }
  return {
    ok: true,
    changed: true,
    detail: `added top-level concurrency to ${missing.length} workflow file(s)`,
  };
}

function actPruneMemory(root, dryRun, nowMs = Date.now()) {
  const file = memoryPathFor(root);
  const state = inspectMemory(file);
  if (!state.valid) {
    return { ok: false, changed: false, detail: 'the memory file is not valid; repair it first' };
  }
  const memory = state.memory;
  const issues = memoryIssues(memory, nowMs);
  const staleKeys = new Set(issues.staleBlocks.map((entry) => `${entry.kind}\u0000${entry.context}`));
  const unknownCount = issues.unknownBlocks.length + issues.unknownStats.length + issues.unknownHistory;
  if (!issues.staleBlocks.length && !unknownCount) {
    return { ok: true, changed: false, detail: 'memory is already tidy' };
  }
  const parts = [];
  if (issues.staleBlocks.length) parts.push(`${issues.staleBlocks.length} stale block(s)`);
  if (unknownCount) parts.push(`${unknownCount} record(s) for unknown kind(s)`);
  const summaryText = parts.join(' and ');
  if (dryRun) {
    return { ok: true, changed: true, detail: `would prune ${summaryText}` };
  }
  const stats = {};
  for (const [kind, entry] of Object.entries(memory.stats)) {
    if (isKnownKind(kind)) stats[kind] = entry;
  }
  const blocked = memory.blocked.filter((entry) => (
    isKnownKind(entry.kind) && !staleKeys.has(`${entry.kind}\u0000${entry.context}`)
  ));
  const history = memory.history.filter((entry) => isKnownKind(entry.kind));
  const next = { ...memory, stats, blocked, history };
  writeFileAtomic(file, `${JSON.stringify(next, null, 2)}\n`);
  return { ok: true, changed: true, detail: `pruned ${summaryText}` };
}

function act(candidate, options = {}) {
  const root = resolveRoot(options);
  const dryRun = options.dryRun === true;
  const nowMs = options.now !== undefined ? toMs(options.now) : Date.now();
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
    case 'rebuild_icon':
      return actRebuildIcon(root, dryRun);
    case 'refresh_test_cache':
      return actRefreshTestCache(root, dryRun);
    case 'refresh_renders':
      return actRefreshRenders(root, dryRun);
    case 'prune_memory':
      return actPruneMemory(root, dryRun, nowMs);
    case 'sort_changelog_sections':
      return actSortChangelog(root, dryRun);
    case 'fix_workflow_permissions':
      return actFixWorkflowPermissions(root, dryRun);
    case 'fix_workflow_concurrency':
      return actFixWorkflowConcurrency(root, dryRun);
    default:
      return { ok: false, changed: false, detail: `unknown action kind: ${kind || '(none)'}` };
  }
}

function learn(candidate, result, options = {}) {
  const root = resolveRoot(options);
  const file = options.memoryPath ? path.resolve(options.memoryPath) : memoryPathFor(root);
  const memory = loadValidMemory(file) || normalizeMemory(options.memory) || emptyMemory();
  const ts = options.now !== undefined ? new Date(toMs(options.now)).toISOString() : new Date().toISOString();
  const ok = Boolean(result && result.ok === true);
  const kind = String((candidate && candidate.kind) || 'unknown');
  const context = String((candidate && candidate.context) || '');
  const detail = String((result && result.detail) || '').slice(0, 500);
  const score = candidate && Number.isFinite(candidate.score) ? candidate.score : 0;
  const rawDuration = options.durationMs;
  const durationMs = rawDuration !== undefined && rawDuration !== null
    && Number.isFinite(Number(rawDuration)) && Number(rawDuration) >= 0
    ? Math.round(Number(rawDuration))
    : null;

  const stat = memory.stats[kind]
    || { wins: 0, losses: 0, tries: 0, last: null, last_failure: null, streak: 0, recent: [], recent_at: [], contexts: {} };
  stat.tries += 1;
  if (ok) {
    stat.wins += 1;
    stat.streak = 0;
  } else {
    stat.losses += 1;
    stat.streak = (stat.streak || 0) + 1;
    stat.last_failure = ts;
  }
  stat.last = ts;
  stat.recent = [...(stat.recent || []), ok].slice(-RECENT_WINDOW);
  stat.recent_at = [...normalizeRecentAt(stat.recent_at, Math.min((stat.recent || []).length, RECENT_WINDOW) - 1), ts].slice(-RECENT_WINDOW);
  if (durationMs !== null) stat.avg_ms = nextAverageMs(stat.avg_ms, durationMs, stat.tries);
  if (!stat.contexts) stat.contexts = {};
  const contextEntry = stat.contexts[context]
    || { wins: 0, losses: 0, tries: 0, streak: 0, recent: [], recent_at: [], last: null, last_failure: null };
  contextEntry.tries += 1;
  if (ok) {
    contextEntry.wins += 1;
    contextEntry.streak = 0;
  } else {
    contextEntry.losses += 1;
    contextEntry.streak = (contextEntry.streak || 0) + 1;
    contextEntry.last_failure = ts;
  }
  contextEntry.last = ts;
  contextEntry.recent = [...(contextEntry.recent || []), ok].slice(-RECENT_WINDOW);
  contextEntry.recent_at = [...normalizeRecentAt(contextEntry.recent_at, Math.min((contextEntry.recent || []).length, RECENT_WINDOW) - 1), ts].slice(-RECENT_WINDOW);
  if (durationMs !== null) contextEntry.avg_ms = nextAverageMs(contextEntry.avg_ms, durationMs, contextEntry.tries);
  stat.contexts[context] = contextEntry;
  memory.stats[kind] = stat;

  const record = { ts, kind, context, score, ok, detail };
  if (durationMs !== null) record.duration_ms = durationMs;
  memory.history.push(record);
  if (memory.history.length > HISTORY_CAP) {
    memory.history = memory.history.slice(memory.history.length - HISTORY_CAP);
  }

  const blockedIndex = memory.blocked.findIndex((entry) => entry.kind === kind && entry.context === context);
  if (ok) {
    if (blockedIndex !== -1) memory.blocked.splice(blockedIndex, 1);
  } else if (contextEntry.streak >= 2 || blockedIndex !== -1) {
    const previous = blockedIndex === -1 ? null : memory.blocked[blockedIndex];
    const failures = previous ? Math.max(contextEntry.streak, previous.failures + 1) : contextEntry.streak;
    const until = isoFromMs(toMs(ts) + cooldownForFailures(failures));
    if (!previous) {
      memory.blocked.push({ kind, context, failures, since: ts, until });
    } else {
      memory.blocked[blockedIndex] = {
        kind,
        context,
        failures,
        since: previous.since || ts,
        until,
      };
    }
  }

  writeFileAtomic(file, `${JSON.stringify(memory, null, 2)}\n`);
  return summarizeMemory(memory, toMs(ts));
}

function status(options = {}) {
  const root = resolveRoot(options);
  const file = options.memoryPath ? path.resolve(options.memoryPath) : memoryPathFor(root);
  const state = inspectMemory(file);
  const nowMs = options.now !== undefined ? toMs(options.now) : Date.now();
  const summary = summarizeMemory(state.memory, nowMs);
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

function observationSummary(observation) {
  const checks = Array.isArray(observation && observation.checks) ? observation.checks : [];
  const failed = checks.filter((check) => !check.ok).map((check) => check.name);
  const tests = (observation && observation.tests) || {};
  const slowest = slowestCheck(checks);
  return {
    version: String((observation && observation.version) || ''),
    checks_total: checks.length,
    checks_ok: checks.length - failed.length,
    failed,
    tests: {
      total: Number(tests.total) || 0,
      passed: Number(tests.passed) || 0,
      failed: Number(tests.failed) || 0,
    },
    ci: String((observation && observation.ci && observation.ci.state) || 'unknown'),
    errors: Array.isArray(observation && observation.errors) ? observation.errors.length : 0,
    slowest_check: slowest ? slowest.name : null,
    slowest_ms: slowest ? slowest.duration_ms : null,
    observe_ms: nonNegativeNumber(observation && observation.duration_ms) || 0,
  };
}

function observationSignature(summary) {
  return JSON.stringify([
    summary.version,
    summary.checks_total,
    summary.checks_ok,
    summary.failed,
    summary.tests,
    summary.ci,
    summary.errors,
  ]);
}

function recordObservation(file, memory, observation) {
  const summary = observationSummary(observation);
  const existing = memory.last_observation;
  if (existing && observationSignature(existing) === observationSignature(summary)) {
    return memory;
  }
  const next = {
    ...memory,
    last_observation: {
      timestamp: String((observation && observation.timestamp) || new Date().toISOString()),
      ...summary,
    },
  };
  writeFileAtomic(file, `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

function run_cycle(options = {}) {
  const root = resolveRoot(options);
  const dryRun = options.dryRun === true;
  const nowMs = options.now !== undefined ? toMs(options.now) : Date.now();
  const observation = observe(options);
  const file = options.memoryPath ? path.resolve(options.memoryPath) : memoryPathFor(root);
  const memoryBefore = inspectMemory(file).memory;
  const all = decide(observation, { memory: memoryBefore, now: nowMs });
  const skipped = [];
  const available = [];
  for (const candidate of all) {
    const block = findBlock(memoryBefore, candidate.kind, candidate.context);
    if (block && isBlockedAt(block, nowMs)) {
      skipped.push({
        kind: candidate.kind,
        context: candidate.context,
        reason: 'blocked',
        failures: block.failures,
        until: block.until || isoFromMs(cooldownUntilMs(block)),
      });
    } else {
      available.push(candidate);
    }
  }
  const chosen = available[0] || null;
  const explored = Boolean(chosen && all.length && chosen.id !== all[0].id);
  let result = null;
  let memoryAfter = memoryBefore;
  let summary = summarizeMemory(memoryBefore, nowMs);
  if (chosen) {
    const startedAct = Date.now();
    result = act(chosen, { dryRun, root, now: nowMs });
    const durationMs = Date.now() - startedAct;
    if (!dryRun) {
      learn(chosen, result, { root, memoryPath: file, now: nowMs, durationMs });
    }
  }
  if (!dryRun) {
    const current = loadValidMemory(file) || memoryBefore;
    memoryAfter = recordObservation(file, current, observation);
    summary = summarizeMemory(memoryAfter, nowMs);
  }
  const label = chosen ? chosen.title : 'nothing to do';
  const updated = dryRun ? memoryBefore : memoryAfter;
  return {
    observation,
    candidates: available,
    skipped,
    explored,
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
  effectiveRate,
  laplaceRate,
  recentRateFor,
  recentWeight,
  scoreFor,
  confidenceFor,
  trendFor,
  slowestCheck,
  cooldownForFailures,
  cooldownUntilMs,
  retryPenaltyFor,
  averageMsFor,
  rankCandidates,
  isBlockedAt,
  memoryIssues,
  observationSummary,
  emptyMemory,
  normalizeMemory,
  summarizeMemory,
  resetMemory,
  memoryPathFor,
  testCachePathFor,
  lintCachePathFor,
  ciCachePathFor,
  englishCachePathFor,
  MEMORY_REL,
  TEST_CACHE_REL,
  LINT_CACHE_REL,
  CI_CACHE_REL,
  ENGLISH_CACHE_REL,
  HISTORY_CAP,
  RECENT_WINDOW,
  RECENT_WINDOW_MS,
  RECENT_HALF_LIFE_MS,
  BLOCK_COOLDOWN_MS,
  MAX_BLOCK_COOLDOWN_MS,
  STALE_BLOCK_MS,
  RETRY_PENALTY,
  RETRY_PENALTY_FLOOR,
  CONFIDENCE_FAST_TRIES,
  CONFIDENCE_FAST_WINS,
  TREND_STEP,
  CONTEXT_PRIOR,
  CI_CACHE_TTL_MS,
  ENGLISH_CACHE_TTL_MS,
  KIND_LABELS,
};
