'use strict';

// Recycle Bin helpers. Reading the bin goes through the shell namespace so the
// count and size match what Explorer shows. Emptying is a separate, explicit
// call: the main process measures first and clears only when something is
// there, and the renderer asks for a second click before it calls it.

const path = require('node:path');
const { execFile } = require('node:child_process');

const POWERSHELL_TIMEOUT_MS = 20000;
const LIST_LIMIT = 3;
const NAME_LIMIT = 36;

const MEASURE_SCRIPT = [
  '$ErrorActionPreference = "Stop"',
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
  '$sh = New-Object -ComObject Shell.Application',
  '$ns = $sh.NameSpace(10)',
  '$rows = @()',
  'if ($null -ne $ns) { foreach ($it in @($ns.Items())) { $rows += [pscustomobject]@{ name = [string]$it.Name; bytes = [int64]$it.Size } } }',
  '$top = @($rows | Sort-Object bytes -Descending | Select-Object -First ' + LIST_LIMIT + ')',
  '$sum = ($rows | Measure-Object -Property bytes -Sum).Sum',
  '[pscustomobject]@{ count = $rows.Count; bytes = [int64]$sum; largest = @($top) } | ConvertTo-Json -Compress -Depth 4',
].join('; ');

const EMPTY_SCRIPT = 'try { Clear-RecycleBin -Force -Confirm:$false -ErrorAction Stop; exit 0 } catch { if ($_.Exception.Message -match "empty|cannot find the path") { exit 0 }; Write-Output $_.Exception.Message; exit 1 }';

function formatBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = value / 1024;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  const digits = size >= 100 ? 0 : size >= 10 ? 1 : 2;
  return `${String(parseFloat(size.toFixed(digits)))} ${units[index]}`;
}

function clipName(name) {
  const text = String(name === undefined || name === null ? '' : name).replace(/\s+/g, ' ').trim();
  if (!text) return 'unnamed';
  return text.length > NAME_LIMIT ? `${text.slice(0, NAME_LIMIT - 1)}…` : text;
}

function normalizeLargest(raw) {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? [raw] : [];
  return list
    .map((item) => ({
      name: clipName(item && item.name),
      bytes: Math.max(0, Math.round(Number(item && item.bytes) || 0)),
    }))
    .filter((item) => item.name !== 'unnamed' || item.bytes > 0)
    .slice(0, LIST_LIMIT);
}

function parseRecycleSummary(text) {
  const trimmed = String(text === undefined || text === null ? '' : text).trim();
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('The Recycle Bin summary was not readable.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('The Recycle Bin summary was not readable.');
  }
  const count = Math.max(0, Math.round(Number(parsed.count) || 0));
  const rawBytes = Number(parsed.bytes);
  const bytes = count > 0 ? Math.max(0, Math.round(Number.isFinite(rawBytes) ? rawBytes : 0)) : 0;
  return { count, bytes, largest: count > 0 ? normalizeLargest(parsed.largest) : [] };
}

function recycleSummaryText(model) {
  const count = Math.max(0, Math.round(Number(model && model.count) || 0));
  if (count === 0) return 'the Recycle Bin is empty.';
  const bytes = Math.max(0, Math.round(Number(model && model.bytes) || 0));
  const largest = normalizeLargest(model && model.largest);
  const tail = largest.length ? ` · largest: ${largest[0].name} (${formatBytes(largest[0].bytes)})` : '';
  return `${count} ${count === 1 ? 'item' : 'items'} · ${formatBytes(bytes)} in the Recycle Bin${tail}`;
}

function recycleConfirmText(model) {
  const count = Math.max(0, Math.round(Number(model && model.count) || 0));
  if (count === 0) return 'the Recycle Bin is empty.';
  const bytes = Math.max(0, Math.round(Number(model && model.bytes) || 0));
  return `this permanently deletes ${count} ${count === 1 ? 'item' : 'items'} (${formatBytes(bytes)}) from the Recycle Bin. it cannot be undone.`;
}

function powershellPath() {
  return path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

function defaultRun(script, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      powershellPath(),
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: options.timeoutMs || POWERSHELL_TIMEOUT_MS, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || stdout || error.message || '').trim();
          reject(new Error(detail || 'powershell failed'));
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

async function measureRecycleBin({ run = defaultRun } = {}) {
  let output;
  try {
    output = await run(MEASURE_SCRIPT);
  } catch {
    throw new Error('The Recycle Bin could not be read.');
  }
  try {
    return parseRecycleSummary(output);
  } catch {
    throw new Error('The Recycle Bin could not be read.');
  }
}

async function emptyRecycleBin({ run = defaultRun } = {}) {
  try {
    await run(EMPTY_SCRIPT);
  } catch (error) {
    const message = String(error && error.message ? error.message : error || '');
    if (!/empty|cannot find the path/i.test(message)) {
      throw new Error('The Recycle Bin could not be emptied.');
    }
  }
  return { emptied: true };
}

module.exports = {
  MEASURE_SCRIPT,
  EMPTY_SCRIPT,
  formatBytes,
  clipName,
  parseRecycleSummary,
  recycleSummaryText,
  recycleConfirmText,
  measureRecycleBin,
  emptyRecycleBin,
};
