'use strict';

// Read-only list of System Restore points. It asks Windows for the restore
// points on this PC with Get-ComputerRestorePoint. Nothing is created,
// changed or deleted, and no admin rights are needed.

const { execFile } = require('node:child_process');

const QUERY_TIMEOUT_MS = 15000;
const ROW_LIMIT = 20;

const RESTORE_POINTS_QUERY = [
  "$ErrorActionPreference = 'Stop'",
  '$items = @(Get-ComputerRestorePoint | Select-Object SequenceNumber, Description, CreationTime, RestorePointType)',
  'ConvertTo-Json -InputObject $items -Compress -Depth 3',
].join('\r\n');

// RestorePointType values from the Microsoft Learn SystemRestore class page.
// 17 is what Windows Update writes on Windows 10 and 11.
const TYPE_LABELS = Object.freeze({
  0: 'application install',
  1: 'application uninstall',
  10: 'driver install',
  12: 'settings change',
  13: 'cancelled operation',
  17: 'windows update',
});

function runPowerShell(script = RESTORE_POINTS_QUERY, timeoutMs = QUERY_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 128 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'PowerShell failed.'));
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function parseWmiDate(value) {
  const text = cleanText(value);
  const match = text.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/);
  if (!match) return text.slice(0, 24);
  return `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}`;
}

function typeLabel(value) {
  const type = Number(value);
  if (!Number.isInteger(type)) return '';
  return TYPE_LABELS[type] || `type ${type}`;
}

function parseRestorePoints(stdout) {
  const text = String(stdout || '').replace(/^\uFEFF/, '').trim();
  if (!text) return [];
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Windows returned an invalid restore point list.');
  }
  const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? [parsed] : [];
  const entries = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const sequence = Number(item.SequenceNumber);
    const date = parseWmiDate(item.CreationTime);
    const description = cleanText(item.Description) || 'restore point';
    entries.push({
      sortKey: cleanText(item.CreationTime),
      row: {
        sequence: Number.isInteger(sequence) ? sequence : 0,
        description: description.slice(0, 80),
        date,
        type: Number.isInteger(Number(item.RestorePointType)) ? Number(item.RestorePointType) : -1,
        typeLabel: typeLabel(item.RestorePointType),
      },
    });
  }
  entries.sort((left, right) => right.sortKey.localeCompare(left.sortKey) || right.row.sequence - left.row.sequence);
  return entries.map((entry) => entry.row);
}

function restoreSummary(report) {
  if (!report.total) return 'no restore points found.';
  const latest = report.latest;
  const count = `${report.total} ${report.total === 1 ? 'restore point' : 'restore points'}`;
  return `${count} · latest ${latest.date} (${latest.description}).`;
}

function restoreDetail(report) {
  if (!report.total) {
    return 'read-only. System Protection may be off. Open Control Panel > System > System Protection to check it.';
  }
  return `read ${report.total} ${report.total === 1 ? 'restore point' : 'restore points'} · read-only. nothing is changed.`;
}

function restoreText(report) {
  const lines = ['Ezuryseth restore points', report.summary, report.detail];
  for (const row of report.rows) {
    const type = row.typeLabel ? ` · ${row.typeLabel}` : '';
    lines.push(`${row.date} · ${row.description}${type}`);
  }
  return lines.join('\n');
}

function buildRestoreReport(rows = []) {
  const list = Array.isArray(rows) ? rows : [];
  const report = {
    rows: list.slice(0, ROW_LIMIT),
    total: list.length,
    latest: list[0] || null,
    tone: list.length ? 'ok' : 'warn',
  };
  report.summary = restoreSummary(report);
  report.detail = restoreDetail(report);
  report.text = restoreText(report);
  return report;
}

async function readRestorePoints({ platform = process.platform, runner = runPowerShell } = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      rows: [],
      total: 0,
      latest: null,
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
      tone: 'ok',
    };
  }
  let stdout;
  try {
    stdout = await runner();
  } catch (error) {
    const message = String(error && error.message ? error.message : error || '');
    if (/not enabled|not turned on|disabled|no restore point/i.test(message)) {
      return { available: true, readable: true, ...buildRestoreReport([]) };
    }
    throw error;
  }
  const rows = parseRestorePoints(stdout);
  return { available: true, readable: true, ...buildRestoreReport(rows) };
}

module.exports = {
  RESTORE_POINTS_QUERY,
  TYPE_LABELS,
  parseWmiDate,
  parseRestorePoints,
  buildRestoreReport,
  restoreText,
  readRestorePoints,
};
