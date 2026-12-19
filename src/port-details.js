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
const CHAIN_MAX = 5;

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
  $chain = @()
  $seen = @{}
  $walkPid = $parentPid
  $walkName = $parentName
  if ($walkPid -gt 0) {
    $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$walkPid" | Select-Object -First 1
    if ($parent) { $walkName = [string]$parent.Name }
    $parentName = $walkName
  }
  for ($i = 0; $i -lt ${CHAIN_MAX} -and $walkPid -gt 0 -and -not $seen.ContainsKey($walkPid); $i++) {
    $seen[$walkPid] = $true
    $chain += [ordered]@{ name = [string]$walkName; pid = [int]$walkPid }
    $anc = Get-CimInstance Win32_Process -Filter "ProcessId=$walkPid" | Select-Object -First 1
    if ($null -eq $anc) { break }
    $nextPid = 0
    if ($null -ne $anc.ParentProcessId) { $nextPid = [int]$anc.ParentProcessId }
    $walkPid = $nextPid
    $walkName = [string]$anc.Name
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
    chain = $chain
    user = $user
    startedAt = $started
  } | ConvertTo-Json -Compress -Depth 5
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

// Ancestors walked from the CIM parent chain, nearest first. A single item
// comes back as an object, not an array, so both shapes are accepted. Loops
// and repeated pids are cut, and the list is capped so a hand-edited or
// broken document can never grow it forever.
function ancestorChain(raw) {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? [raw] : [];
  const chain = [];
  const seen = new Set();
  for (const item of list) {
    if (chain.length >= CHAIN_MAX) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const pid = validPid(item.pid);
    if (!pid || seen.has(pid)) continue;
    seen.add(pid);
    chain.push({ pid, name: clipped(item.name, 80) || 'process' });
  }
  return chain;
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
    chain: ancestorChain(parsed.chain),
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
  CHAIN_MAX,
  CMD_LIMIT,
  PATH_LIMIT,
  detailsScript,
  parsePortDetails,
  readPortDetails,
};
