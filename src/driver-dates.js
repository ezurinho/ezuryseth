'use strict';

// Read-only driver date check. It asks Windows for the signed Plug and Play
// drivers that do not come from Microsoft, keeps the date, version and maker
// of each one and lists the oldest first. Nothing is installed, updated or
// changed, and no admin rights are needed.

const { execFile } = require('node:child_process');

const QUERY_TIMEOUT_MS = 15000;
const ROW_LIMIT = 12;
const OLD_YEARS = 5;
const YEAR_MS = 365.25 * 24 * 60 * 60 * 1000;

const DRIVER_QUERY = [
  "$ErrorActionPreference = 'Stop'",
  "$items = @(Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DriverProviderName -and $_.DriverProviderName -notmatch 'Microsoft' -and $_.DriverDate } | Select-Object DeviceName, DriverVersion, DriverDate, DriverProviderName)",
  'ConvertTo-Json -InputObject $items -Compress -Depth 3',
].join('\r\n');

function runPowerShell(script = DRIVER_QUERY, timeoutMs = QUERY_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 256 * 1024 },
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

function parseDriverDate(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value).toISOString().slice(0, 10);
  }
  const text = cleanText(value);
  const ms = text.match(/^\/Date\((-?\d+)\)\/$/);
  if (ms) {
    const time = Number(ms[1]);
    if (Number.isFinite(time)) return new Date(time).toISOString().slice(0, 10);
  }
  const iso = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  return '';
}

function parseDrivers(stdout) {
  const text = String(stdout || '').replace(/^\uFEFF/, '').trim();
  if (!text) return [];
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Windows returned an invalid driver list.');
  }
  const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? [parsed] : [];
  const seen = new Set();
  const rows = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const provider = cleanText(item.DriverProviderName) || 'Unknown maker';
    if (/^microsoft/i.test(provider)) continue;
    const date = parseDriverDate(item.DriverDate);
    if (!date) continue;
    const name = (cleanText(item.DeviceName) || cleanText(item.Description) || 'Unknown device').slice(0, 80);
    const version = (cleanText(item.DriverVersion) || 'unknown version').slice(0, 40);
    const key = `${name}|${version}|${date}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ name, provider: provider.slice(0, 60), version, date });
  }
  rows.sort((left, right) => left.date.localeCompare(right.date) || left.name.localeCompare(right.name));
  return rows;
}

function isOld(date, now) {
  const time = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(time)) return false;
  return now - time >= OLD_YEARS * YEAR_MS;
}

function driverSummary(report) {
  if (!report.total) return 'no third-party drivers were found.';
  const count = `${report.total} third-party ${report.total === 1 ? 'driver' : 'drivers'}`;
  const parts = [count];
  if (report.old) parts.push(`${report.old} older than ${OLD_YEARS} years`);
  parts.push(`oldest ${report.oldest.date} (${report.oldest.name})`);
  return `${parts.join(' · ')}.`;
}

function driverDetail(report) {
  if (!report.total) return 'read-only. nothing is changed.';
  const count = `${report.total} third-party ${report.total === 1 ? 'driver' : 'drivers'}`;
  const shown = report.total > report.rows.length ? ` · the ${report.rows.length} oldest are shown` : '';
  return `read ${count}${shown} · read-only. nothing is changed.`;
}

function driverText(report) {
  const lines = ['Ezuryseth driver dates', report.summary, report.detail];
  for (const row of report.rows) {
    lines.push(`${row.name} · ${row.provider} · ${row.version} · ${row.date}`);
  }
  return lines.join('\n');
}

function buildDriverReport(rows = [], { now = Date.now(), limit = ROW_LIMIT } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const rowLimit = Math.max(1, Number(limit) || ROW_LIMIT);
  const shown = list.slice(0, rowLimit).map((row) => ({ ...row, old: isOld(row.date, now) }));
  const report = {
    rows: shown,
    total: list.length,
    old: list.filter((row) => isOld(row.date, now)).length,
    oldest: list[0] || null,
    tone: 'ok',
  };
  report.summary = driverSummary(report);
  report.detail = driverDetail(report);
  report.text = driverText(report);
  return report;
}

async function readDriverDates({ platform = process.platform, runner = runPowerShell, now = Date.now() } = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      rows: [],
      total: 0,
      old: 0,
      oldest: null,
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
      tone: 'ok',
    };
  }
  const stdout = await runner();
  const rows = parseDrivers(stdout);
  return { available: true, readable: true, ...buildDriverReport(rows, { now }) };
}

module.exports = {
  DRIVER_QUERY,
  OLD_YEARS,
  parseDriverDate,
  parseDrivers,
  buildDriverReport,
  driverText,
  readDriverDates,
};
