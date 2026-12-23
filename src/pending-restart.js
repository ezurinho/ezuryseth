'use strict';

// Read-only pending restart check. It reads the flags Windows sets when it
// wants a restart: a Windows update, a servicing package, file changes queued
// for the next start and a computer rename. Nothing is written and no admin
// rights are needed.

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const REG_TIMEOUT_MS = 2500;
const RENAME_TIMEOUT_MS = 12000;

const RESTART_KEYS = Object.freeze({
  update: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\WindowsUpdate\\Auto Update\\RebootRequired',
  servicing: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Component Based Servicing\\RebootPending',
  packages: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Component Based Servicing\\PackagesPending',
});

const NAME_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\ComputerName\\ComputerName';
const ACTIVE_NAME_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\ComputerName\\ActiveComputerName';
const NAME_VALUE = 'ComputerName';
const PENDING_FILE = 'pending.xml';

// The file rename list can be megabytes long, so PowerShell reads the value
// once and returns only the count and a few file names.
const RENAME_SCRIPT = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  "$v = (Get-ItemProperty -LiteralPath 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager' -Name PendingFileRenameOperations).PendingFileRenameOperations",
  "if ($null -eq $v) { '{\"present\":false,\"count\":0,\"samples\":[]}' } else {",
  '  $list = @($v)',
  '  $count = [int][math]::Ceiling($list.Count / 2)',
  '  $samples = @()',
  '  for ($i = 0; $i -lt $list.Count -and $samples.Count -lt 3; $i += 2) {',
  '    $item = [string]$list[$i]',
  '    if (-not $item) { continue }',
  "    $file = $item -replace '^\\*?\\d*\\\\\\?\\?\\\\', ''",
  "    $leaf = ($file -split '\\\\')[-1]",
  '    if ($leaf -and ($samples -notcontains $leaf)) { $samples += $leaf }',
  '  }',
  '  @{ present = $true; count = $count; samples = $samples } | ConvertTo-Json -Compress',
  '}',
].join('\r\n');

const ROW_LABELS = Object.freeze({
  update: 'windows update',
  servicing: 'windows servicing',
  files: 'file changes',
  name: 'computer name',
});

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function runCommand(command, args) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      {
        windowsHide: true,
        timeout: command === 'reg' ? REG_TIMEOUT_MS : RENAME_TIMEOUT_MS,
        maxBuffer: 128 * 1024,
      },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          stdout: String(stdout || ''),
          stderr: String(stderr || (error ? error.message : '')),
        });
      }
    );
  });
}

function parseRegValue(stdout, name) {
  const pattern = new RegExp(`^${escapeRegExp(name)}\\s+REG_[A-Z0-9_]+\\s*(.*)$`, 'i');
  for (const rawLine of String(stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.toLowerCase().startsWith(String(name).toLowerCase())) continue;
    const match = line.match(pattern);
    if (!match) continue;
    const data = match[1].trim();
    if (data) return data;
  }
  return '';
}

function parseRenameJson(stdout) {
  const text = String(stdout || '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  let data;
  try {
    data = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const present = data.present === true;
  const count = Number.isFinite(Number(data.count)) ? Math.max(0, Math.floor(Number(data.count))) : 0;
  const samples = Array.isArray(data.samples)
    ? data.samples.filter((item) => typeof item === 'string' && item).slice(0, 3)
    : [];
  return { present, count: present ? count : 0, samples: present ? samples : [] };
}

function formatCount(value) {
  const number = Math.max(0, Math.floor(Number(value) || 0));
  return String(number).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function joinNames(names) {
  const list = Array.isArray(names) ? names.filter(Boolean) : [];
  if (list.length <= 1) return list[0] || '';
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

function stateText(state) {
  if (state === 'waiting') return 'waiting';
  if (state === 'unknown') return 'could not read';
  return 'clear';
}

function updateDetail(state) {
  if (state === 'waiting') return 'an update is waiting for a restart.';
  if (state === 'unknown') return 'the update restart flag could not be read.';
  return 'no update is waiting for a restart.';
}

function servicingDetail(state, { servicing, packages }) {
  if (state === 'waiting') {
    if (servicing === true || packages === true) return 'windows servicing is waiting for a restart.';
    return 'a servicing file (pending.xml) is still waiting for the next start.';
  }
  if (state === 'unknown') return 'the servicing restart flags could not be read.';
  return 'no servicing change is waiting for a restart.';
}

function filesDetail(state, rename) {
  if (state === 'unknown') return 'the file change list could not be read.';
  if (state === 'clear') return 'no file change waits for the next start.';
  const count = formatCount(rename.count);
  const verb = rename.count === 1 ? 'file change waits' : 'file changes wait';
  const samples = Array.isArray(rename.samples) ? rename.samples.slice(0, 2) : [];
  const like = samples.length ? `, like ${joinNames(samples)}` : '';
  return `${count} ${verb} for the next start${like}.`;
}

function nameDetail(state, next, active) {
  if (state === 'unknown') return 'the computer name flags could not be read.';
  if (state === 'waiting') return `the pc will be named ${next} at the next start (now ${active}).`;
  return `the computer name is ${active} and no rename waits for the next start.`;
}

function restartText(report) {
  const lines = ['Ezuryseth pending restart', report.summary, report.detail];
  for (const row of report.rows) {
    lines.push(`${row.label} · ${row.stateText} · ${row.detail}`);
  }
  return lines.join('\n');
}

function buildRestartReport({
  update = null,
  servicing = null,
  packages = null,
  pendingFile = false,
  rename = null,
  nextName = '',
  activeName = '',
} = {}) {
  const updateState = update === true ? 'waiting' : update === null ? 'unknown' : 'clear';
  const servicingWaiting = servicing === true || packages === true || pendingFile === true;
  const servicingState = servicingWaiting ? 'waiting' : (servicing === null || packages === null ? 'unknown' : 'clear');
  const renameState = rename === null ? 'unknown' : (rename.present && rename.count > 0 ? 'waiting' : 'clear');
  const next = String(nextName || '').trim();
  const active = String(activeName || '').trim();
  const nameState = !next || !active ? 'unknown' : (next.toLowerCase() !== active.toLowerCase() ? 'waiting' : 'clear');

  const rows = [
    { id: 'update', label: ROW_LABELS.update, state: updateState, stateText: stateText(updateState), detail: updateDetail(updateState) },
    { id: 'servicing', label: ROW_LABELS.servicing, state: servicingState, stateText: stateText(servicingState), detail: servicingDetail(servicingState, { servicing, packages, pendingFile }) },
    { id: 'files', label: ROW_LABELS.files, state: renameState, stateText: stateText(renameState), detail: filesDetail(renameState, rename) },
    { id: 'name', label: ROW_LABELS.name, state: nameState, stateText: stateText(nameState), detail: nameDetail(nameState, next, active) },
  ];
  const rank = { waiting: 0, unknown: 1, clear: 2 };
  rows.sort((left, right) => rank[left.state] - rank[right.state]);
  const waiting = rows.filter((row) => row.state === 'waiting');
  const unknown = rows.filter((row) => row.state === 'unknown').length;
  const report = {
    tone: waiting.length > 0 ? 'warn' : 'ok',
    rows,
    total: waiting.length,
    unknown,
    summary: '',
    detail: '',
    text: '',
  };
  if (waiting.length) {
    report.summary = `${waiting.length} restart ${waiting.length === 1 ? 'flag is' : 'flags are'} set: ${joinNames(waiting.map((row) => row.label))}.`;
  } else if (unknown === rows.length) {
    report.summary = 'the restart flags could not be read.';
  } else {
    report.summary = 'no restart flag is set right now.';
  }
  if (waiting.length === 0 && unknown === rows.length) {
    report.detail = 'the restart flags could not be read · read-only. nothing is changed.';
  } else {
    report.detail = `read from the Windows restart flags${unknown ? ` · ${unknown} could not be read` : ''} · read-only. nothing is changed.`;
  }
  report.text = restartText(report);
  return report;
}

async function queryKey(runner, key) {
  try {
    const result = await runner('reg', ['query', key]);
    return Boolean(result && result.ok);
  } catch {
    return null;
  }
}

async function queryValue(runner, key, name) {
  try {
    const result = await runner('reg', ['query', key, '/v', name]);
    if (!result || !result.ok) return '';
    return parseRegValue(result.stdout, name);
  } catch {
    return '';
  }
}

async function queryRename(runner) {
  try {
    const result = await runner('powershell', ['-NoProfile', '-NonInteractive', '-Command', RENAME_SCRIPT]);
    if (!result || !result.ok) return null;
    return parseRenameJson(result.stdout);
  } catch {
    return null;
  }
}

async function readPendingRestart({
  platform = process.platform,
  runner = runCommand,
  exists = (file) => fs.existsSync(file),
  systemRoot = process.env.SystemRoot || 'C:\\Windows',
} = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      tone: 'ok',
      rows: [],
      total: 0,
      unknown: 0,
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
    };
  }
  let pendingFile = false;
  try {
    pendingFile = Boolean(exists(path.join(systemRoot, 'WinSxS', PENDING_FILE)));
  } catch {
    pendingFile = false;
  }
  const [update, servicing, packages, nextName, activeName, rename] = await Promise.all([
    queryKey(runner, RESTART_KEYS.update),
    queryKey(runner, RESTART_KEYS.servicing),
    queryKey(runner, RESTART_KEYS.packages),
    queryValue(runner, NAME_KEY, NAME_VALUE),
    queryValue(runner, ACTIVE_NAME_KEY, NAME_VALUE),
    queryRename(runner),
  ]);
  return {
    available: true,
    readable: true,
    ...buildRestartReport({ update, servicing, packages, pendingFile, rename, nextName, activeName }),
  };
}

module.exports = {
  REG_TIMEOUT_MS,
  RENAME_TIMEOUT_MS,
  RESTART_KEYS,
  NAME_KEY,
  ACTIVE_NAME_KEY,
  NAME_VALUE,
  PENDING_FILE,
  RENAME_SCRIPT,
  ROW_LABELS,
  parseRegValue,
  parseRenameJson,
  formatCount,
  joinNames,
  buildRestartReport,
  restartText,
  readPendingRestart,
};
