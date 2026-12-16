'use strict';

// Read-only inventory of the programs registered in the standard Windows
// uninstall keys. Nothing is uninstalled, no value is written and no
// administrator rights are needed: the three well-known keys are readable by
// the current user. EstimatedSize is the value Windows writes in KB; it is
// named as an estimate everywhere because an installer may not write it.
const { execFile } = require('node:child_process');

const QUERY_TIMEOUT_MS = 15000;
const LIST_LIMIT = 60;

const INSTALLED_APPS_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$paths = @(
  'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$items = @()
foreach ($path in $paths) {
  foreach ($key in @(Get-ItemProperty -Path $path -ErrorAction SilentlyContinue)) {
    $name = [string]$key.DisplayName
    if (-not $name) { continue }
    if ($key.SystemComponent -eq 1) { continue }
    if ($key.ParentKeyName) { continue }
    if ($name -match '^(KB\d+|Update for |Security Update for |Hotfix for )') { continue }
    $size = 0
    if ($null -ne $key.EstimatedSize -and [int64]$key.EstimatedSize -gt 0) {
      $size = [int64]$key.EstimatedSize * 1024
    }
    $items += [ordered]@{
      name = $name
      version = [string]$key.DisplayVersion
      publisher = [string]$key.Publisher
      installDate = [string]$key.InstallDate
      size = $size
    }
  }
}
if ($items.Count -eq 0) { Write-Output '[]' }
else { $items | ConvertTo-Json -Depth 3 -Compress }
`;

function runProcess(command, args, timeout = QUERY_TIMEOUT_MS) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { windowsHide: true, timeout, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          stdout: String(stdout || ''),
          stderr: String(stderr || '').trim(),
        });
      }
    );
  });
}

function text(value) {
  return typeof value === 'string' ? value.trim() : value === null || value === undefined ? '' : String(value).trim();
}

function bytes(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
}

// InstallDate is written as YYYYMMDD by most installers and left out by the
// rest; anything that is not eight digits becomes an empty string.
function isoDate(value) {
  const raw = text(value);
  if (!/^\d{8}$/.test(raw)) return '';
  return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
}

function extractJson(stdout) {
  const content = String(stdout || '').replace(/^\uFEFF/, '').trim();
  if (!content) return [];
  const arrayStart = content.indexOf('[');
  const arrayEnd = content.lastIndexOf(']');
  const objectStart = content.indexOf('{');
  const objectEnd = content.lastIndexOf('}');
  const raw = arrayStart !== -1 && arrayEnd > arrayStart
    ? content.slice(arrayStart, arrayEnd + 1)
    : objectStart !== -1 && objectEnd > objectStart
      ? content.slice(objectStart, objectEnd + 1)
      : '';
  if (!raw) throw new Error('Windows did not return a readable program list.');
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('Windows returned an invalid program list.');
  }
}

// The same program can be registered in both the 64-bit and the 32-bit key.
// Keeping one row per name and version stops the count and the total from
// doubling; the biggest size wins when the two copies disagree.
function parseInstalledApps(stdout) {
  const parsed = extractJson(stdout);
  const list = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  const rows = new Map();
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const name = text(entry.name);
    if (!name) continue;
    const version = text(entry.version);
    const row = {
      name,
      version,
      publisher: text(entry.publisher),
      installDate: isoDate(entry.installDate),
      size: bytes(entry.size),
    };
    const key = `${name.toLowerCase()}|${version.toLowerCase()}`;
    const existing = rows.get(key);
    if (!existing || row.size > existing.size) rows.set(key, row);
  }
  return [...rows.values()].sort((left, right) => right.size - left.size || left.name.localeCompare(right.name));
}

function formatBytes(value) {
  const number = Number(value) || 0;
  if (number < 1024) return `${Math.round(number)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let scaled = number / 1024;
  let index = 0;
  while (scaled >= 1023.5 && index < units.length - 1) {
    scaled /= 1024;
    index += 1;
  }
  return `${scaled.toLocaleString('en-US', { maximumFractionDigits: 0 })} ${units[index]}`;
}

// One summary for the card and the badge: the real count, the estimated total
// of the rows that carry a size and the largest rows, already sorted.
function summarizeInstalledApps(apps, { limit = LIST_LIMIT } = {}) {
  const list = Array.isArray(apps) ? apps.filter((app) => app && typeof app.name === 'string' && app.name) : [];
  const cap = Math.max(1, Number(limit) || LIST_LIMIT);
  const sized = list.filter((app) => Number(app.size) > 0);
  const totalSize = sized.reduce((sum, app) => sum + Number(app.size), 0);
  const sorted = list.slice().sort((left, right) => (Number(right.size) || 0) - (Number(left.size) || 0) || left.name.localeCompare(right.name));
  return {
    available: true,
    readable: true,
    count: list.length,
    sized: sized.length,
    totalSize,
    apps: sorted.slice(0, cap),
    truncated: sorted.length > cap,
    detail: list.length
      ? `${list.length} ${list.length === 1 ? 'program' : 'programs'}, about ${formatBytes(totalSize)} estimated.`
      : 'No installed programs found in the uninstall keys.',
  };
}

async function readInstalledApps({
  platform = process.platform,
  runner = runProcess,
  limit = LIST_LIMIT,
} = {}) {
  if (platform !== 'win32') {
    return { available: false, readable: false, count: 0, sized: 0, totalSize: 0, apps: [], truncated: false, detail: 'Only available on Windows.' };
  }
  if (typeof runner !== 'function') {
    return { available: false, readable: false, count: 0, sized: 0, totalSize: 0, apps: [], truncated: false, detail: 'The program list reader is not available.' };
  }
  let result;
  try {
    result = await runner('powershell.exe', [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-Command', INSTALLED_APPS_SCRIPT,
    ]);
  } catch {
    result = null;
  }
  if (!result || (!result.ok && !String(result.stdout || '').trim())) {
    return { available: true, readable: false, count: 0, sized: 0, totalSize: 0, apps: [], truncated: false, detail: 'Could not read the installed programs.' };
  }
  try {
    const apps = parseInstalledApps(result.stdout);
    return summarizeInstalledApps(apps, { limit });
  } catch {
    return { available: true, readable: false, count: 0, sized: 0, totalSize: 0, apps: [], truncated: false, detail: 'Could not read the installed programs.' };
  }
}

module.exports = {
  LIST_LIMIT,
  INSTALLED_APPS_SCRIPT,
  isoDate,
  parseInstalledApps,
  summarizeInstalledApps,
  readInstalledApps,
  formatBytes,
};
