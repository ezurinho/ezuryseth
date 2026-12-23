'use strict';

// Read-only system space scan. It measures the big Windows files and folders
// on the system drive that Windows Storage hides under "System & reserved":
// hiberfil.sys, pagefile.sys, swapfile.sys, Windows.old, the update and
// Delivery Optimization caches, the Installer cache, crash dumps and Windows
// temp. Nothing is written, deleted or moved. Every folder walk is bounded by
// time, depth and entry count so the card can never hang the app.

const fs = require('node:fs');
const path = require('node:path');
const { formatBytes } = require('./format-bytes');

const DEFAULT_TIME_BUDGET_MS = 3000;
const DEFAULT_MAX_ENTRIES = 12000;
const MAX_DEPTH = 8;

const ITEMS = Object.freeze([
  {
    id: 'hiberfil',
    label: 'hibernation file',
    kind: 'file',
    paths: ['hiberfil.sys'],
    action: 'admin command',
    guidance: 'Memory image for hibernate and fast startup. Turn hibernation off with powercfg /h off in an admin terminal to remove it.',
  },
  {
    id: 'pagefile',
    label: 'page file',
    kind: 'file',
    paths: ['pagefile.sys'],
    action: 'leave on',
    guidance: 'Extra memory Windows uses when RAM is full. Leave it on; Windows manages the size.',
  },
  {
    id: 'swapfile',
    label: 'swap file',
    kind: 'file',
    paths: ['swapfile.sys'],
    action: 'leave on',
    guidance: 'Small file Windows uses for some apps. Leave it on.',
  },
  {
    id: 'windows-old',
    label: 'previous Windows install',
    kind: 'folder',
    paths: ['Windows.old'],
    action: 'disk cleanup',
    guidance: 'Kept for 10 days after an upgrade so you can go back. Disk Cleanup > Previous Windows installation(s) removes it.',
    budgetMs: 900,
    maxEntries: 12000,
  },
  {
    id: 'update-cache',
    label: 'Windows Update cache',
    kind: 'folder',
    paths: ['Windows\\SoftwareDistribution\\Download'],
    action: 'disk cleanup',
    guidance: 'Downloaded update files. Disk Cleanup > Windows Update Cleanup clears them; Windows downloads them again when needed.',
    budgetMs: 500,
    maxEntries: 8000,
  },
  {
    id: 'delivery-optimization',
    label: 'Delivery Optimization cache',
    kind: 'folder',
    paths: ['Windows\\ServiceProfiles\\NetworkService\\AppData\\Local\\Microsoft\\Windows\\DeliveryOptimization\\Cache'],
    action: 'settings',
    guidance: 'Update pieces shared with other PCs. Settings > Storage > Temporary files > Delivery Optimization Files clears them.',
    budgetMs: 400,
    maxEntries: 6000,
  },
  {
    id: 'installer',
    label: 'Windows Installer cache',
    kind: 'folder',
    paths: ['Windows\\Installer'],
    action: 'leave on',
    guidance: 'Used to repair and uninstall apps. Do not delete it.',
    budgetMs: 500,
    maxEntries: 8000,
  },
  {
    id: 'crash-dumps',
    label: 'crash dumps',
    kind: 'mixed',
    paths: ['Windows\\Minidump', 'Windows\\MEMORY.DMP'],
    action: 'safe to clear',
    guidance: 'Blue screen records. Safe to delete after you read them; Windows writes new ones.',
    budgetMs: 300,
    maxEntries: 4000,
  },
  {
    id: 'windows-temp',
    label: 'Windows temp',
    kind: 'folder',
    paths: ['Windows\\Temp'],
    action: 'cleanup pass',
    guidance: 'Temporary files from Windows and installers. The cleanup pass clears old files here.',
    budgetMs: 400,
    maxEntries: 6000,
  },
  {
    id: 'winsxs',
    label: 'component store (WinSxS)',
    kind: 'not-counted',
    paths: ['Windows\\WinSxS'],
    action: 'leave on',
    guidance: 'Windows system files for updates and repairs. Do not delete. An admin can shrink old versions with DISM /Online /Cleanup-Image /StartComponentCleanup.',
  },
  {
    id: 'restore-points',
    label: 'System Restore points',
    kind: 'not-counted',
    paths: ['System Volume Information'],
    action: 'settings',
    guidance: 'Snapshots kept by System Protection. Check the space limit in System Protection in Control Panel.',
  },
]);

function normalizeRoot(root) {
  const raw = String(root === undefined || root === null || root === '' ? 'C:' : root).trim();
  const drive = raw.replace(/[\\/]+$/, '');
  if (/^[A-Za-z]:$/.test(drive)) return `${drive}${path.sep}`;
  return path.resolve(raw);
}

async function scanFolder(fsImpl, dir, { deadline, maxEntries }) {
  let bytes = 0;
  let scanned = 0;
  let truncated = false;
  let unreadable = false;
  const stack = [{ dir, depth: 0 }];
  while (stack.length) {
    if (Date.now() >= deadline || scanned >= maxEntries) {
      truncated = true;
      break;
    }
    const current = stack.pop();
    let entries;
    try {
      entries = await fsImpl.promises.readdir(current.dir, { withFileTypes: true });
    } catch {
      unreadable = true;
      continue;
    }
    for (const entry of entries) {
      if (Date.now() >= deadline || scanned >= maxEntries) {
        truncated = true;
        break;
      }
      scanned += 1;
      if (entry.isSymbolicLink()) continue;
      const full = path.join(current.dir, entry.name);
      if (entry.isDirectory()) {
        if (current.depth < MAX_DEPTH) stack.push({ dir: full, depth: current.depth + 1 });
        continue;
      }
      if (!entry.isFile()) continue;
      try {
        const stat = await fsImpl.promises.stat(full);
        bytes += Math.max(0, Number(stat.size) || 0);
      } catch {
        // A file that vanished or is locked is not counted.
      }
    }
  }
  return { bytes, scanned, truncated, unreadable };
}

function stateText(row) {
  if (row.state === 'missing') return 'not present';
  if (row.state === 'not-counted') return 'not counted';
  if (row.state === 'unreadable') return 'could not read';
  if (row.state === 'partial') return `${formatBytes(row.bytes)} partial`;
  return formatBytes(row.bytes);
}

function sortRows(rows) {
  const rank = (row) => {
    if ((row.state === 'present' || row.state === 'partial') && row.bytes > 0) return 0;
    if (row.state === 'present') return 1;
    if (row.state === 'unreadable') return 2;
    if (row.state === 'missing') return 3;
    return 4;
  };
  return rows
    .map((row, index) => ({ row, index }))
    .sort((left, right) => {
      const diff = rank(left.row) - rank(right.row);
      if (diff !== 0) return diff;
      if (rank(left.row) === 0) return right.row.bytes - left.row.bytes || left.index - right.index;
      return left.index - right.index;
    })
    .map((entry) => entry.row);
}

function systemSpaceText(result) {
  const rows = Array.isArray(result?.rows) ? result.rows : [];
  const lines = ['Ezuryseth system space', `Drive: ${result?.root || 'C:'}`];
  for (const row of rows) {
    lines.push(`${row.label}: ${stateText(row)} · ${row.action}`);
  }
  lines.push(`Total counted: ${formatBytes(result?.totalBytes || 0)}`);
  return lines.join('\n');
}

async function measureSystemSpace({
  root = process.env.SystemDrive || 'C:',
  timeBudgetMs = DEFAULT_TIME_BUDGET_MS,
  maxEntries = DEFAULT_MAX_ENTRIES,
  fsImpl = fs,
} = {}) {
  const startedAt = Date.now();
  const base = normalizeRoot(root);
  const scale = Math.max(0.1, Math.min(4, (Number(timeBudgetMs) || DEFAULT_TIME_BUDGET_MS) / DEFAULT_TIME_BUDGET_MS));
  const entryCap = Math.max(1, Number(maxEntries) || DEFAULT_MAX_ENTRIES);
  const rows = [];
  let scanned = 0;
  let truncated = false;

  for (const item of ITEMS) {
    const firstPath = item.paths[0] || '';
    if (item.kind === 'not-counted') {
      rows.push({
        id: item.id,
        label: item.label,
        kind: item.kind,
        action: item.action,
        guidance: item.guidance,
        path: firstPath,
        bytes: null,
        state: 'not-counted',
        partial: false,
      });
      continue;
    }

    let bytes = 0;
    let found = false;
    let unreadable = false;
    let partial = false;
    const budget = Math.max(50, Math.round((Number(item.budgetMs) || 300) * scale));
    const itemCap = Math.max(1, Math.min(entryCap, Number(item.maxEntries) || entryCap));

    for (const rel of item.paths) {
      const full = path.join(base, rel);
      let stat;
      try {
        stat = await fsImpl.promises.stat(full);
      } catch {
        continue;
      }
      found = true;
      if (stat.isFile()) {
        bytes += Math.max(0, Number(stat.size) || 0);
        continue;
      }
      if (!stat.isDirectory()) continue;
      const result = await scanFolder(fsImpl, full, {
        deadline: Date.now() + budget,
        maxEntries: itemCap,
      });
      bytes += result.bytes;
      scanned += result.scanned;
      if (result.truncated) {
        partial = true;
        truncated = true;
      }
      if (result.unreadable && result.bytes === 0) unreadable = true;
    }

    let state = 'present';
    if (!found) state = 'missing';
    else if (unreadable && bytes === 0) state = 'unreadable';
    else if (partial) state = 'partial';

    rows.push({
      id: item.id,
      label: item.label,
      kind: item.kind,
      action: item.action,
      guidance: item.guidance,
      path: firstPath,
      bytes: state === 'missing' || state === 'unreadable' ? 0 : bytes,
      state,
      partial,
    });
  }

  const sorted = sortRows(rows);
  const counted = sorted.filter((row) => row.state === 'present' || row.state === 'partial');
  const totalBytes = counted.reduce((sum, row) => sum + Math.max(0, Number(row.bytes) || 0), 0);
  const countedItems = counted.filter((row) => row.bytes > 0).length;
  const partialItems = sorted.filter((row) => row.state === 'partial').length;
  const missingItems = sorted.filter((row) => row.state === 'missing').length;
  const notCountedItems = sorted.filter((row) => row.state === 'not-counted').length;
  const unreadableItems = sorted.filter((row) => row.state === 'unreadable').length;
  const tails = [];
  if (partialItems) tails.push(`${partialItems} partial`);
  if (missingItems) tails.push(`${missingItems} not present`);
  if (unreadableItems) tails.push(`${unreadableItems} could not read`);
  if (notCountedItems) tails.push(`${notCountedItems} not counted`);
  const summary = `${formatBytes(totalBytes)} counted · ${countedItems} item${countedItems === 1 ? '' : 's'}${tails.length ? ` · ${tails.join(' · ')}` : ''}`;

  const result = {
    root: base.replace(/[\\/]+$/, ''),
    rows: sorted,
    totalBytes,
    countedItems,
    partialItems,
    missingItems,
    notCountedItems,
    unreadableItems,
    scanned,
    truncated,
    durationMs: Date.now() - startedAt,
    summary,
    detail: 'read-only. sizes of the big Windows files and folders on the system drive. nothing is deleted.',
  };
  result.text = systemSpaceText(result);
  return result;
}

module.exports = {
  ITEMS,
  measureSystemSpace,
  systemSpaceText,
  stateText,
  normalizeRoot,
};
