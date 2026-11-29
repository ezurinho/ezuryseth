'use strict';

const { execFile } = require('node:child_process');

const PING_COUNT = 5;
const PING_TIMEOUT_MS = 900;
const INTERNET_TARGET = '1.1.1.1';

const CONNECTION_SCRIPT = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  "$route = Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric | Select-Object -First 1",
  'if (-not $route) { Write-Output "{}"; exit 0 }',
  '$adapter = Get-NetAdapter -InterfaceIndex $route.ifIndex',
  '$physical = [string]$adapter.PhysicalMediaType',
  '$media = [string]$adapter.MediaType',
  '$result = [ordered]@{',
  '  gateway = [string]$route.NextHop',
  '  interfaceIndex = [int]$route.ifIndex',
  '  adapter = [string]$adapter.Name',
  '  description = [string]$adapter.InterfaceDescription',
  '  linkSpeed = [string]$adapter.LinkSpeed',
  '  mediaType = $media',
  '  wireless = [bool]($physical -match "802.11|Wireless" -or $media -match "802.11|Wireless")',
  '}',
  '$result | ConvertTo-Json -Compress',
].join('\r\n');

function runProcess(command, args, timeout = 15000) {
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

function firstLine(value) {
  return String(value || '').split(/\r?\n/).find(Boolean)?.trim() || '';
}

function roundOne(value) {
  return Math.round(value * 10) / 10;
}

function parseConnectionOutput(stdout) {
  const lines = String(stdout || '').split(/\r?\n/);
  const jsonLine = [...lines].reverse().find((line) => line.trim().startsWith('{'));
  if (!jsonLine) return { gateway: null };

  try {
    const parsed = JSON.parse(jsonLine.trim());
    if (!parsed || typeof parsed !== 'object') return { gateway: null };
    const gateway = typeof parsed.gateway === 'string' ? parsed.gateway.trim() : '';
    if (!gateway || gateway === '0.0.0.0') return { gateway: null };
    return {
      gateway,
      adapter: String(parsed.adapter || '').trim(),
      description: String(parsed.description || '').trim(),
      linkSpeed: String(parsed.linkSpeed || '').trim(),
      mediaType: String(parsed.mediaType || '').trim(),
      wireless: parsed.wireless === true,
    };
  } catch {
    return { gateway: null };
  }
}

function classifyQuality({ received = 0, avg = null, jitter = null, lossPercent = 0, lossCount = 0 }) {
  if (!received || avg === null) return 'unknown';
  if (lossCount >= 2 || lossPercent >= 50 || (jitter !== null && jitter > 20) || avg > 100) return 'poor';
  if (lossCount > 0 || (jitter !== null && jitter > 8) || avg > 50) return 'fair';
  return 'good';
}

/**
 * Windows ping is localized, so only the machine-readable TTL line is used.
 * The millisecond value before TTL is the reply time in every locale Windows
 * ships with; `<1ms` is recorded as 1 ms.
 */
function parsePingOutput(stdout, sent = PING_COUNT) {
  const samples = [];
  for (const line of String(stdout || '').split(/\r?\n/)) {
    if (!/\bTTL\s*=/i.test(line)) continue;
    const match = line.match(/([<>]?)\s*(\d+(?:[.,]\d+)?)\s*ms/i);
    if (!match) continue;
    const value = Number(match[2].replace(',', '.'));
    if (Number.isFinite(value) && value >= 0) samples.push(value);
  }

  const count = Math.max(1, Number(sent) || PING_COUNT);
  const received = samples.length;
  const avg = received ? roundOne(samples.reduce((sum, value) => sum + value, 0) / received) : null;
  const jitter =
    received > 1
      ? roundOne(
          samples.reduce((sum, value, index) => (index ? sum + Math.abs(value - samples[index - 1]) : sum), 0) /
            (received - 1)
        )
      : received === 1
        ? 0
        : null;
  const lossCount = Math.max(0, count - received);
  const lossPercent = roundOne((lossCount / count) * 100);

  return {
    sent: count,
    received,
    lossCount,
    lossPercent,
    min: received ? roundOne(Math.min(...samples)) : null,
    max: received ? roundOne(Math.max(...samples)) : null,
    avg,
    jitter,
    quality: classifyQuality({ received, avg, jitter, lossPercent, lossCount }),
  };
}

async function measurePing(target, { runner = runProcess, count = PING_COUNT } = {}) {
  const result = await runner('ping.exe', ['-n', String(count), '-w', String(PING_TIMEOUT_MS), target]);
  const stats = parsePingOutput(result.stdout, count);
  return {
    target,
    ...stats,
    ok: stats.received > 0,
    error: stats.received ? null : firstLine(result.stderr) || 'No ICMP replies.',
  };
}

async function measureConnection({
  runner = runProcess,
  powershellRunner = runProcess,
  count = PING_COUNT,
  now = Date.now(),
} = {}) {
  let connection = { gateway: null };
  try {
    const result = await powershellRunner(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', CONNECTION_SCRIPT],
      8000
    );
    connection = parseConnectionOutput(result.stdout);
  } catch {
    connection = { gateway: null };
  }

  const jobs = [{ id: 'internet', label: 'Internet', target: INTERNET_TARGET }];
  if (connection.gateway) {
    jobs.unshift({ id: 'gateway', label: 'Gateway', target: connection.gateway });
  }

  const targets = await Promise.all(
    jobs.map(async (job) => {
      try {
        return { ...job, ...(await measurePing(job.target, { runner, count })) };
      } catch (error) {
        return {
          ...job,
          ok: false,
          received: 0,
          sent: count,
          lossCount: count,
          lossPercent: 100,
          avg: null,
          jitter: null,
          error: error.message,
        };
      }
    })
  );

  const internet = targets.find((target) => target.id === 'internet');
  return {
    connection,
    targets,
    quality: internet?.quality || 'unknown',
    measuredAt: new Date(now).toISOString(),
    durationMs: Math.max(0, Date.now() - now),
  };
}

module.exports = {
  CONNECTION_SCRIPT,
  INTERNET_TARGET,
  PING_COUNT,
  classifyQuality,
  measureConnection,
  parseConnectionOutput,
  parsePingOutput,
};
