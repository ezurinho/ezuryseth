'use strict';

// Read-only process details for one listening port row: name, pid, exe path,
// command line, owner and parent process, straight from the Windows CIM store.
// Nothing is stopped, started or changed. ExecutablePath and CommandLine are
// empty for processes owned by another user or a protected service; those
// rows keep the name, pid, owner and parent that Windows does return.
const { execFile } = require('node:child_process');

const QUERY_TIMEOUT_MS = 12000;
const CMD_LIMIT = 400;
const PATH_LIMIT = 320;

function validPid(value) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 1 && number <= 4294967295 ? number : 0;
}

function detailsScript(pid) {
  const id = validPid(pid);
  if (!id) throw new Error('A process id is needed to read the details.');
  return String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$procId = ${id}
$p = Get-CimInstance Win32_Process -Filter "ProcessId=$procId" | Select-Object -First 1
if ($null -eq $p) { Write-Output '{}' } else {
  $parentName = ''
  $parentPid = 0
  if ($null -ne $p.ParentProcessId) { $parentPid = [int]$p.ParentProcessId }
  if ($parentPid -gt 0) {
    $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$parentPid" | Select-Object -First 1
    if ($parent) { $parentName = [string]$parent.Name }
  }
  $user = ''
  $owner = Invoke-CimMethod -InputObject $p -MethodName GetOwner -ErrorAction SilentlyContinue
  if ($owner -and $owner.User) { $user = [string]$owner.User }
  $started = ''
  if ($p.CreationDate) {
    try { $started = ([datetime]$p.CreationDate).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') } catch { $started = '' }
  }
  [ordered]@{
    pid = [int]$p.ProcessId
    name = [string]$p.Name
    path = [string]$p.ExecutablePath
    commandLine = [string]$p.CommandLine
    parentPid = $parentPid
    parentName = $parentName
    user = $user
    startedAt = $started
  } | ConvertTo-Json -Compress
}
`;
}

function text(value) {
  if (typeof value === 'string') return value.trim();
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return '';
  if (typeof value === 'object') return '';
  return String(value).trim();
}

function clipped(value, limit) {
  const clean = text(value).replace(/\s+/g, ' ');
  if (clean.length <= limit) return clean;
  return `${clean.slice(0, limit - 1)}…`;
}

function parsePortDetails(stdout) {
  const content = String(stdout || '').replace(/^\uFEFF/, '').trim();
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Windows did not return readable process details.');
  let parsed;
  try {
    parsed = JSON.parse(content.slice(start, end + 1));
  } catch {
    throw new Error('Windows returned invalid process details.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Windows returned invalid process details.');
  }
  const pid = validPid(parsed.pid);
  if (!pid) throw new Error('That process is no longer running.');
  const parentPid = validPid(parsed.parentPid) || 0;
  const startedRaw = text(parsed.startedAt);
  const startedAt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(startedRaw) ? startedRaw : '';
  return {
    pid,
    name: clipped(parsed.name, 80) || 'unknown',
    path: clipped(parsed.path, PATH_LIMIT),
    commandLine: clipped(parsed.commandLine, CMD_LIMIT),
    parentPid,
    parentName: clipped(parsed.parentName, 80),
    user: clipped(parsed.user, 80),
    startedAt,
  };
}

function runProcess(command, args, timeout = QUERY_TIMEOUT_MS) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { windowsHide: true, timeout, maxBuffer: 1024 * 1024 },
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

async function readPortDetails(pid, { platform = process.platform, runner = runProcess } = {}) {
  const id = validPid(pid);
  if (!id) {
    return { available: true, readable: false, detail: 'A process id is needed to read the details.' };
  }
  if (platform !== 'win32' || typeof runner !== 'function') {
    return { available: false, readable: false, pid: id, detail: 'Only available on Windows.' };
  }
  let result;
  try {
    result = await runner('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', detailsScript(id)]);
  } catch {
    return { available: true, readable: false, pid: id, detail: 'Could not read the process details.' };
  }
  if (!result || !String(result.stdout || '').trim()) {
    return { available: true, readable: false, pid: id, detail: 'Could not read the process details.' };
  }
  try {
    const details = parsePortDetails(result.stdout);
    return { available: true, readable: true, detail: '', ...details };
  } catch (error) {
    return { available: true, readable: false, pid: id, detail: error.message };
  }
}

module.exports = {
  CMD_LIMIT,
  PATH_LIMIT,
  detailsScript,
  parsePortDetails,
  readPortDetails,
};
