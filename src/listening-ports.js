'use strict';

// Read-only inventory of the TCP ports Windows is listening on. The script
// only calls Get-NetTCPConnection and Get-Process; nothing is stopped, bound
// or changed and no administrator rights are required for the listener list.
const { execFile } = require('node:child_process');

const QUERY_TIMEOUT_MS = 12000;
const LIST_LIMIT = 80;

const LISTENING_PORTS_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$rows = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Select-Object LocalAddress, LocalPort, OwningProcess)
$items = @()
foreach ($row in $rows) {
  if ($null -eq $row.LocalPort) { continue }
  $procId = 0
  if ($null -ne $row.OwningProcess) { $procId = [int]$row.OwningProcess }
  $processName = ''
  if ($procId -gt 0) {
    $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($proc) { $processName = [string]$proc.ProcessName }
  }
  if (-not $processName) {
    if ($procId -eq 4) { $processName = 'System' }
    elseif ($procId -eq 0) { $processName = 'System Idle Process' }
  }
  $items += [ordered]@{
    address = [string]$row.LocalAddress
    port = [int]$row.LocalPort
    pid = $procId
    process = $processName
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

function portNumber(value) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 1 && number <= 65535 ? number : 0;
}

function processId(value) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= 4294967295 ? number : 0;
}

function isLoopbackAddress(address) {
  const raw = text(address).toLowerCase().replace(/^\[|\]$/g, '');
  if (!raw) return false;
  if (raw === 'localhost' || raw === '::1' || raw === '0:0:0:0:0:0:0:1') return true;
  if (raw.startsWith('::ffff:')) return isLoopbackAddress(raw.slice(7));
  return /^127(?:\.\d{1,3}){3}$/.test(raw);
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
  if (!raw) throw new Error('Windows did not return a readable port list.');
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('Windows returned an invalid port list.');
  }
}

// Get-NetTCPConnection can report the same socket once per protocol family or
// adapter. One row per address, port and process keeps the list honest.
function parseListeningPorts(stdout) {
  const parsed = extractJson(stdout);
  const list = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  const rows = new Map();
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const port = portNumber(entry.port);
    if (!port) continue;
    const address = text(entry.address) || '*';
    const pid = processId(entry.pid);
    const name = text(entry.process) || (pid === 4 ? 'System' : 'unknown');
    const exposed = !isLoopbackAddress(address);
    const row = {
      address,
      port,
      pid,
      process: name,
      exposed,
      scope: exposed ? 'exposed' : 'loopback',
    };
    const key = `${address.toLowerCase()}|${port}|${pid}`;
    if (!rows.has(key)) rows.set(key, row);
  }
  return [...rows.values()].sort(
    (left, right) => left.port - right.port
      || left.process.localeCompare(right.process)
      || left.address.localeCompare(right.address)
  );
}

function summarizeListeningPorts(ports, { limit = LIST_LIMIT } = {}) {
  const list = Array.isArray(ports)
    ? ports.filter((port) => port && typeof port === 'object' && portNumber(port.port))
    : [];
  const cap = Math.max(1, Number(limit) || LIST_LIMIT);
  const exposed = list.filter((port) => port.exposed === true || port.scope === 'exposed').length;
  const loopback = list.length - exposed;
  const processes = new Set(
    list.map((port) => text(port.process)).filter((name) => name && name !== 'unknown')
  ).size;
  return {
    available: true,
    readable: true,
    count: list.length,
    exposed,
    loopback,
    processes,
    ports: list.slice(0, cap),
    truncated: list.length > cap,
    detail: list.length
      ? `${list.length} listening ${list.length === 1 ? 'port' : 'ports'} · ${exposed} reachable from the network · ${loopback} loopback.`
      : 'No TCP listening ports found.',
  };
}

async function readListeningPorts({
  platform = process.platform,
  runner = runProcess,
  limit = LIST_LIMIT,
} = {}) {
  if (platform !== 'win32') {
    return {
      available: false, readable: false, count: 0, exposed: 0, loopback: 0, processes: 0,
      ports: [], truncated: false, detail: 'Only available on Windows.',
    };
  }
  if (typeof runner !== 'function') {
    return {
      available: false, readable: false, count: 0, exposed: 0, loopback: 0, processes: 0,
      ports: [], truncated: false, detail: 'Only available on Windows.',
    };
  }
  let result;
  try {
    result = await runner('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', LISTENING_PORTS_SCRIPT]);
  } catch {
    return {
      available: true, readable: false, count: 0, exposed: 0, loopback: 0, processes: 0,
      ports: [], truncated: false, detail: 'Could not read the listening ports.',
    };
  }
  if (!result || (!result.ok && !String(result.stdout || '').trim())) {
    return {
      available: true, readable: false, count: 0, exposed: 0, loopback: 0, processes: 0,
      ports: [], truncated: false, detail: 'Could not read the listening ports.',
    };
  }
  try {
    const ports = parseListeningPorts(result.stdout);
    return summarizeListeningPorts(ports, { limit });
  } catch {
    return {
      available: true, readable: false, count: 0, exposed: 0, loopback: 0, processes: 0,
      ports: [], truncated: false, detail: 'Could not read the listening ports.',
    };
  }
}

module.exports = {
  LIST_LIMIT,
  LISTENING_PORTS_SCRIPT,
  isLoopbackAddress,
  parseListeningPorts,
  summarizeListeningPorts,
  readListeningPorts,
};
