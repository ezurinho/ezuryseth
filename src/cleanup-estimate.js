'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { getCleanTargetGroups } = require('./optimizer');
const { isKept, normalizeKeepList } = require('./keep-list');

// Read-only size estimate for the folders the cleanup pass would clear. It
// walks the same targets with the same keep rules as the pass, bounded by a
// time budget and an entry cap, and writes nothing.
const DEFAULT_TIME_BUDGET_MS = 1500;
const DEFAULT_MAX_ENTRIES = 20000;
const MAX_DEPTH = 64;

async function measureTarget(rootDir, rules, state, minAgeMs = 0) {
  const cutoff = Number(minAgeMs) > 0 ? Date.now() - Number(minAgeMs) : 0;
  const stack = [{ dir: rootDir, depth: 0 }];
  let files = 0;
  let bytes = 0;
  let truncated = false;
  while (stack.length) {
    if (Date.now() >= state.deadline || state.entries >= state.maxEntries) {
      truncated = true;
      break;
    }
    const current = stack.pop();
    let entries;
    try {
      entries = await fs.promises.readdir(current.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (Date.now() >= state.deadline || state.entries >= state.maxEntries) {
        truncated = true;
        break;
      }
      state.entries += 1;
      const full = path.join(current.dir, entry.name);
      const relative = path.relative(rootDir, full);
      if (rules.length && isKept(relative, entry.name, rules)) {
        state.kept += 1;
        continue;
      }
      try {
        if (entry.isSymbolicLink()) {
          if (cutoff) {
            const info = await fs.promises.lstat(full).catch(() => null);
            if (!info) continue;
            if (info.mtimeMs > cutoff) {
              state.recent += 1;
              continue;
            }
          }
          files += 1;
          continue;
        }
        if (entry.isDirectory()) {
          if (cutoff) {
            const info = await fs.promises.lstat(full).catch(() => null);
            if (!info) continue;
            if (info.mtimeMs > cutoff) {
              state.recent += 1;
              continue;
            }
          }
          if (current.depth < MAX_DEPTH) stack.push({ dir: full, depth: current.depth + 1 });
          continue;
        }
        if (!entry.isFile()) continue;
        let size = 0;
        let mtimeMs = 0;
        try {
          const info = await fs.promises.lstat(full);
          size = info.size;
          mtimeMs = info.mtimeMs;
        } catch {
          // The file vanished while the folder was measured.
        }
        if (cutoff && mtimeMs > cutoff) {
          state.recent += 1;
          continue;
        }
        files += 1;
        bytes += size;
      } catch {
        // A locked or vanished entry stays out of the estimate.
      }
    }
  }
  return { files, bytes, truncated };
}

async function measureCleanTargets({
  groups = [],
  keepList = [],
  timeBudgetMs = DEFAULT_TIME_BUDGET_MS,
  maxEntries = DEFAULT_MAX_ENTRIES,
} = {}) {
  const startedAt = Date.now();
  const deadline = startedAt + Math.max(50, Number(timeBudgetMs) || DEFAULT_TIME_BUDGET_MS);
  const entryCap = Math.max(1, Number(maxEntries) || DEFAULT_MAX_ENTRIES);
  const rules = normalizeKeepList(keepList);
  const state = { deadline, entries: 0, maxEntries: entryCap, kept: 0, recent: 0 };
  const result = {
    bytes: 0,
    files: 0,
    kept: 0,
    recent: 0,
    groups: [],
    truncated: false,
    timedOut: false,
    durationMs: 0,
  };

  for (const group of Array.isArray(groups) ? groups : []) {
    if (!group || !Array.isArray(group.targets)) continue;
    let groupFiles = 0;
    let groupBytes = 0;
    let targets = 0;
    const keptBefore = state.kept;
    const recentBefore = state.recent;
    for (const target of group.targets) {
      if (!target || typeof target.dir !== 'string' || !target.dir) continue;
      if (Date.now() >= deadline || state.entries >= entryCap) {
        result.truncated = true;
        break;
      }
      let isDirectory = false;
      try {
        isDirectory = (await fs.promises.lstat(target.dir)).isDirectory();
      } catch {
        isDirectory = false;
      }
      if (!isDirectory) continue;
      targets += 1;
      const measured = await measureTarget(target.dir, rules, state, target.minAgeMs || 0);
      groupFiles += measured.files;
      groupBytes += measured.bytes;
      if (measured.truncated) result.truncated = true;
    }
    const groupKept = state.kept - keptBefore;
    const groupRecent = state.recent - recentBefore;
    result.groups.push({
      id: group.id || '',
      title: group.title || '',
      bytes: groupBytes,
      files: groupFiles,
      kept: groupKept,
      recent: groupRecent,
      targets,
    });
    result.files += groupFiles;
    result.bytes += groupBytes;
    result.kept += groupKept;
    result.recent += groupRecent;
  }

  result.timedOut = Date.now() >= deadline;
  result.truncated = result.truncated || state.entries >= entryCap;
  result.durationMs = Date.now() - startedAt;
  return result;
}

async function estimateCleanup({
  cachePicks = null,
  tempPick = true,
  keepList = [],
  groups = null,
  ...options
} = {}) {
  const targets = Array.isArray(groups)
    ? groups
    : getCleanTargetGroups({ cachePicks, tempPick });
  return measureCleanTargets({ groups: targets, keepList, ...options });
}

module.exports = {
  DEFAULT_TIME_BUDGET_MS,
  DEFAULT_MAX_ENTRIES,
  measureCleanTargets,
  estimateCleanup,
};
