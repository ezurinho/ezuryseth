'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { normalizeScanSkip, pathSkipped } = require('./scan-skip');

// Read-only scan for the biggest files under a few user folders. Every loop is
// bounded by time, depth and entry count so the card can never hang the app.
async function scanLargeFiles({
  roots = [],
  limit = 5,
  maxDepth = 5,
  timeBudgetMs = 1500,
  maxEntries = 20000,
  skip = [],
  now = Date.now(),
} = {}) {
  const startedAt = Date.now();
  const deadline = startedAt + Math.max(50, Number(timeBudgetMs) || 1500);
  const entryCap = Math.max(1, Number(maxEntries) || 20000);
  const maxFiles = Math.max(1, Number(limit) || 5);
  const rules = normalizeScanSkip(skip);
  const files = [];
  const stack = [];
  for (const root of Array.isArray(roots) ? roots : []) {
    if (typeof root === 'string' && root) stack.push({ dir: root, depth: 0 });
  }

  let scanned = 0;
  let skipped = 0;
  let truncated = false;
  while (stack.length) {
    if (Date.now() >= deadline || scanned >= entryCap) {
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
      if (Date.now() >= deadline || scanned >= entryCap) {
        truncated = true;
        break;
      }
      const fullPath = path.join(current.dir, entry.name);
      if (pathSkipped(fullPath, rules)) {
        skipped += 1;
        continue;
      }
      scanned += 1;
      try {
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
          if (current.depth < maxDepth) stack.push({ dir: fullPath, depth: current.depth + 1 });
          continue;
        }
        if (!entry.isFile()) continue;
        const stat = await fs.promises.stat(fullPath);
        const mtimeMs = Number(stat.mtimeMs) || now;
        files.push({
          path: fullPath,
          name: entry.name,
          size: stat.size,
          modifiedAt: new Date(mtimeMs).toISOString(),
          ageDays: Math.max(0, Math.floor((now - mtimeMs) / 86400000)),
        });
      } catch {
        // A file that vanished or is locked is simply not listed.
      }
    }
  }

  files.sort((a, b) => b.size - a.size || a.path.localeCompare(b.path));
  return {
    files: files.slice(0, maxFiles),
    scanned,
    skipped,
    truncated,
    timedOut: Date.now() >= deadline,
    durationMs: Date.now() - startedAt,
  };
}

module.exports = { scanLargeFiles };
