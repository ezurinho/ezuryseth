'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { normalizeScanSkip, pathSkipped } = require('./scan-skip');

// Read-only disk usage by file type across the same user folders as the large
// file scan. Every loop is bounded by time, depth and entry count, like the
// analyzers that list file-type statistics (WinDirStat, WizTree), but nothing
// here deletes or moves a file.
const CATEGORY_ORDER = ['videos', 'images', 'audio', 'documents', 'archives', 'installers', 'other'];

const EXTENSIONS = {
  videos: ['mp4', 'mkv', 'avi', 'mov', 'wmv', 'webm', 'm4v', 'flv', 'mpg', 'mpeg'],
  images: ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'heic', 'svg', 'tif', 'tiff', 'raw'],
  audio: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'wma', 'opus'],
  documents: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'csv', 'rtf', 'odt', 'ods'],
  archives: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso', 'cab'],
  installers: ['exe', 'msi', 'msix', 'appx', 'msu'],
};

const BY_EXTENSION = new Map();
for (const [category, list] of Object.entries(EXTENSIONS)) {
  for (const extension of list) BY_EXTENSION.set(extension, category);
}

function categoryFor(name) {
  const base = String(name || '').replace(/\\/g, '/').split('/').pop() || '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return 'other';
  const extension = base.slice(dot + 1).toLowerCase();
  return BY_EXTENSION.get(extension) || 'other';
}

async function scanBreakdown({
  roots = [],
  skip = [],
  maxDepth = 5,
  timeBudgetMs = 1500,
  maxEntries = 20000,
} = {}) {
  const startedAt = Date.now();
  const deadline = startedAt + Math.max(50, Number(timeBudgetMs) || 1500);
  const entryCap = Math.max(1, Number(maxEntries) || 20000);
  const depthCap = Math.max(0, Number(maxDepth) || 0);
  const rules = normalizeScanSkip(skip);
  const totals = {};
  for (const category of CATEGORY_ORDER) totals[category] = { files: 0, bytes: 0 };
  const stack = [];
  for (const root of Array.isArray(roots) ? roots : []) {
    if (typeof root === 'string' && root) stack.push({ dir: root, depth: 0 });
  }

  let scanned = 0;
  let skipped = 0;
  let truncated = false;
  let totalFiles = 0;
  let totalBytes = 0;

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
        const size = Math.max(0, Number(stat.size) || 0);
        const category = categoryFor(entry.name);
        totals[category].files += 1;
        totals[category].bytes += size;
        totalFiles += 1;
        totalBytes += size;
      } catch {
        // A file that vanished or is locked is simply not counted.
      }
    }
  }

  return {
    categories: CATEGORY_ORDER.map((category) => ({
      category,
      files: totals[category].files,
      bytes: totals[category].bytes,
    })),
    totalFiles,
    totalBytes,
    scanned,
    skipped,
    truncated,
    timedOut: Date.now() >= deadline,
    durationMs: Date.now() - startedAt,
  };
}

function breakdownRows(result) {
  const categories = Array.isArray(result?.categories) ? result.categories : [];
  const total = Math.max(0, Number(result?.totalBytes) || 0);
  return categories
    .map((row) => {
      const bytes = Math.max(0, Number(row?.bytes) || 0);
      const files = Math.max(0, Number(row?.files) || 0);
      return {
        category: CATEGORY_ORDER.includes(row?.category) ? row.category : 'other',
        files,
        bytes,
        share: total > 0 ? Math.round((bytes / total) * 1000) / 10 : 0,
      };
    })
    .filter((row) => row.files > 0)
    .sort((a, b) => b.bytes - a.bytes || CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category));
}

function csvCell(value) {
  const text = String(value ?? '');
  const needsQuotes = /[",\r\n]/.test(text);
  return needsQuotes ? `"${text.replace(/"/g, '""')}"` : text;
}

function breakdownCsv(result) {
  const rows = [['category', 'files', 'bytes', 'share_percent']];
  for (const row of breakdownRows(result)) {
    rows.push([row.category, row.files, row.bytes, row.share]);
  }
  const eol = String.fromCharCode(13, 10);
  return `${rows.map((row) => row.map(csvCell).join(',')).join(eol)}${eol}`;
}

// Compares two saved breakdown snapshots by category. A category that was not
// in the earlier scan counts from zero; a missing current row keeps its old
// reading in the comparison instead of inventing a drop to nothing.
function compareBreakdown(previous, current) {
  const before = new Map();
  for (const row of Array.isArray(previous?.categories) ? previous.categories : []) {
    const category = CATEGORY_ORDER.includes(row?.category) ? row.category : 'other';
    before.set(category, (before.get(category) || 0) + Math.max(0, Number(row?.bytes) || 0));
  }
  const now = new Map();
  for (const row of Array.isArray(current?.categories) ? current.categories : []) {
    const category = CATEGORY_ORDER.includes(row?.category) ? row.category : 'other';
    now.set(category, (now.get(category) || 0) + Math.max(0, Number(row?.bytes) || 0));
  }
  const categories = [...new Set([...before.keys(), ...now.keys()])]
    .map((category) => {
      const bytes = now.get(category) || 0;
      const prior = before.get(category) || 0;
      return { category, bytes, previous: prior, delta: bytes - prior };
    })
    .filter((row) => row.delta !== 0);
  const prevTotal = Math.max(0, Number(previous?.totalBytes) || [...before.values()].reduce((a, b) => a + b, 0));
  const nextTotal = Math.max(0, Number(current?.totalBytes) || [...now.values()].reduce((a, b) => a + b, 0));
  return {
    categories: categories.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)),
    delta: nextTotal - prevTotal,
    previousTotal: prevTotal,
    currentTotal: nextTotal,
  };
}

module.exports = { CATEGORY_ORDER, categoryFor, scanBreakdown, breakdownRows, breakdownCsv, compareBreakdown };
