'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { normalizeScanSkip, pathSkipped } = require('./scan-skip');

// Read-only duplicate finder for the same user folders as the other storage
// scans. Files are first grouped by exact byte size; only groups with two or
// more candidates are hashed, with a cap on files and time, so the card stays
// bounded like WizTree/TreeSize duplicate views. Nothing here deletes a file.
const DEFAULT_MIN_BYTES = 1024 * 1024;

function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function scanDuplicates({
  roots = [],
  skip = [],
  minBytes = DEFAULT_MIN_BYTES,
  maxDepth = 5,
  timeBudgetMs = 1800,
  maxEntries = 20000,
  maxHashed = 160,
  maxGroups = 12,
} = {}) {
  const startedAt = Date.now();
  const deadline = startedAt + Math.max(50, Number(timeBudgetMs) || 1800);
  const entryCap = Math.max(1, Number(maxEntries) || 20000);
  const depthCap = Math.max(0, Number(maxDepth) || 0);
  const hashCap = Math.max(2, Number(maxHashed) || 160);
  const groupCap = Math.max(1, Number(maxGroups) || 12);
  const floor = Math.max(1, Number(minBytes) || DEFAULT_MIN_BYTES);
  const rules = normalizeScanSkip(skip);
  const bySize = new Map();
  const stack = [];
  for (const root of Array.isArray(roots) ? roots : []) {
    if (typeof root === 'string' && root) stack.push({ dir: root, depth: 0 });
  }

  let scanned = 0;
  let skipped = 0;
  let candidates = 0;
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
          if (current.depth < depthCap) stack.push({ dir: fullPath, depth: current.depth + 1 });
          continue;
        }
        if (!entry.isFile()) continue;
        const stat = await fs.promises.stat(fullPath);
        const size = Number(stat.size) || 0;
        if (size < floor) continue;
        candidates += 1;
        const list = bySize.get(size) || [];
        list.push({
          path: fullPath,
          name: entry.name,
          size,
          modifiedAt: new Date(Number(stat.mtimeMs) || startedAt).toISOString(),
        });
        bySize.set(size, list);
      } catch {
        // A file that vanished or is locked is simply not counted.
      }
    }
  }

  let hashed = 0;
  let hashTruncated = false;
  const groups = [];
  for (const [size, files] of bySize) {
    if (files.length < 2) continue;
    if (Date.now() >= deadline || hashed >= hashCap) {
      hashTruncated = true;
      break;
    }
    const byHash = new Map();
    for (const file of files) {
      if (Date.now() >= deadline || hashed >= hashCap) {
        hashTruncated = true;
        break;
      }
      hashed += 1;
      try {
        const digest = await hashFile(file.path);
        const list = byHash.get(digest) || [];
        list.push(file);
        byHash.set(digest, list);
      } catch {
        // A file that cannot be read is left out instead of guessed equal.
      }
    }
    for (const [hash, same] of byHash) {
      if (same.length < 2) continue;
      same.sort((a, b) => a.path.localeCompare(b.path));
      groups.push({ size, hash, wasted: size * (same.length - 1), files: same });
    }
  }
  groups.sort((a, b) => b.wasted - a.wasted || a.files[0].name.localeCompare(b.files[0].name));
  const kept = groups.slice(0, groupCap);
  return {
    groups: kept,
    totalGroups: groups.length,
    totalWasted: groups.reduce((total, group) => total + group.wasted, 0),
    scanned,
    candidates,
    hashed,
    skipped,
    truncated: truncated || hashTruncated,
    timedOut: Date.now() >= deadline,
    durationMs: Date.now() - startedAt,
  };
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function duplicatesCsv(result) {
  const rows = [['group', 'size_bytes', 'copies', 'wasted_bytes', 'file_name', 'file_path']];
  const groups = Array.isArray(result?.groups) ? result.groups : [];
  groups.forEach((group, index) => {
    const files = Array.isArray(group?.files) ? group.files : [];
    for (const file of files) {
      rows.push([
        index + 1,
        Math.max(0, Number(group?.size) || 0),
        files.length,
        Math.max(0, Number(group?.wasted) || 0),
        String(file?.name || 'file'),
        String(file?.path || ''),
      ]);
    }
  });
  const eol = String.fromCharCode(13, 10);
  return `${rows.map((row) => row.map(csvCell).join(',')).join(eol)}${eol}`;
}

module.exports = { DEFAULT_MIN_BYTES, scanDuplicates, duplicatesCsv };
