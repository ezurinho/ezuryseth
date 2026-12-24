'use strict';

// Read-only services check. It reads the state and the start type of
// twelve key Windows services: windows update, background transfers,
// delivery optimization, print spooler, windows search, sysmain, windows
// audio, windows time, dns client, windows firewall, windows event log
// and telemetry. Nothing is written, no admin rights are needed and no
// window is shown.

const { execFile } = require('node:child_process');

const SERVICES_TIMEOUT_MS = 15000;

const SERVICES = Object.freeze([
  { id: 'update', name: 'wuauserv', label: 'windows update', kind: 'ondemand', detail: 'keeps windows and defender up to date.' },
  { id: 'bits', name: 'BITS', label: 'background transfers', kind: 'ondemand', detail: 'downloads updates in the background.' },
  { id: 'delivery', name: 'DoSvc', label: 'delivery optimization', kind: 'optional', detail: 'shares update files with other pcs.' },
  { id: 'spooler', name: 'Spooler', label: 'print spooler', kind: 'ondemand', detail: 'sends print jobs to your printers.' },
  { id: 'search', name: 'WSearch', label: 'windows search', kind: 'optional', detail: 'indexes files for search.' },
  { id: 'sysmain', name: 'SysMain', label: 'sysmain', kind: 'optional', detail: 'preloads apps into memory.' },
  { id: 'audio', name: 'Audiosrv', label: 'windows audio', kind: 'always', detail: 'plays sound on this pc.' },
  { id: 'time', name: 'W32Time', label: 'windows time', kind: 'ondemand', detail: 'keeps the clock in sync.' },
  { id: 'dns', name: 'Dnscache', label: 'dns client', kind: 'always', detail: 'looks up web addresses.' },
  { id: 'firewall', name: 'mpssvc', label: 'windows firewall', kind: 'always', detail: 'blocks unwanted network traffic.' },
  { id: 'eventlog', name: 'EventLog', label: 'windows event log', kind: 'always', detail: 'records system events.' },
  { id: 'telemetry', name: 'DiagTrack', label: 'telemetry', kind: 'optional', detail: 'sends usage data to microsoft.' },
]);

const SERVICES_SCRIPT = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  "$names = 'wuauserv','BITS','DoSvc','Spooler','WSearch','SysMain','Audiosrv','W32Time','Dnscache','mpssvc','EventLog','DiagTrack'",
  '$out = foreach ($n in $names) {',
  '  $s = Get-Service -Name $n -ErrorAction SilentlyContinue',
  "  if ($s) { [pscustomobject]@{ name = $n; status = [string]$s.Status; start = [string]$s.StartType } }",
  "  else { [pscustomobject]@{ name = $n; status = 'missing'; start = '' } }",
  '}',
  '$out | ConvertTo-Json -Compress',
].join('\n');

const START_TEXT = Object.freeze({
  automatic: 'starts automatically',
  manual: 'starts on demand',
  disabled: 'does not start',
  unknown: 'start type unknown',
});

const STATUS_TEXT = Object.freeze({
  running: 'running',
  stopped: 'stopped',
  paused: 'paused',
  pending: 'changing state',
  unknown: 'state unknown',
});

function runServicesScript(timeoutMs = SERVICES_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', SERVICES_SCRIPT],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'powershell failed.'));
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

function parseServicesJson(stdout) {
  const text = cleanText(stdout);
  if (!text) return null;
  try {
    const data = JSON.parse(text);
    if (Array.isArray(data)) {
      const items = data.filter((item) => item && typeof item === 'object' && !Array.isArray(item));
      return items.length ? items : null;
    }
    if (data && typeof data === 'object') return [data];
    return null;
  } catch {
    return null;
  }
}

function normalizeStatus(value) {
  const text = cleanText(String(value || '')).toLowerCase();
  if (text === 'running') return 'running';
  if (text === 'stopped') return 'stopped';
  if (text === 'paused') return 'paused';
  if (text === 'missing') return 'missing';
  if (text === 'startpending' || text === 'stoppending' || text === 'continuepending' || text === 'pausepending') return 'pending';
  return 'unknown';
}

function normalizeStart(value) {
  const text = cleanText(String(value || '')).toLowerCase();
  if (text === 'automatic') return 'automatic';
  if (text === 'manual') return 'manual';
  if (text === 'disabled') return 'disabled';
  if (text === 'boot' || text === 'system') return 'automatic';
  return 'unknown';
}

function buildRow(definition, entry) {
  const status = normalizeStatus(entry?.status);
  const start = normalizeStart(entry?.start);
  if (!entry || status === 'missing') {
    return { id: definition.id, label: definition.label, detail: 'this service was not found on this pc.', state: 'not found', warn: false, start: 'missing', status: 'missing' };
  }
  const state = start === 'disabled'
    ? 'disabled'
    : status === 'running'
      ? 'running'
      : status === 'stopped'
        ? 'stopped'
        : status === 'paused'
          ? 'paused'
          : status === 'pending'
            ? 'pending'
            : 'unknown';
  const startText = START_TEXT[start] || START_TEXT.unknown;
  const statusText = STATUS_TEXT[status] || STATUS_TEXT.unknown;
  const detail = start === 'disabled'
    ? `disabled · does not start. ${definition.detail}`
    : `${statusText} · ${startText}. ${definition.detail}`;
  let warn = false;
  if (definition.kind === 'always') warn = status === 'stopped' || status === 'paused' || status === 'pending' || start === 'disabled';
  else if (definition.kind === 'ondemand') warn = start === 'disabled';
  return { id: definition.id, label: definition.label, detail, state, warn, start, status };
}

function servicesDetail() {
  return 'read from the Windows services · read-only. nothing is changed.';
}

function servicesText(report) {
  const lines = ['Ezuryseth services', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} · ${row.detail} · ${row.state}`);
  return lines.join('\n');
}

function buildServicesReport({ services = [] } = {}) {
  const list = Array.isArray(services) ? services : services && typeof services === 'object' ? [services] : [];
  const map = new Map();
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const name = cleanText(String(entry.name || '')).toLowerCase();
    if (name) map.set(name, entry);
  }
  const built = SERVICES.map((definition) => buildRow(definition, map.get(definition.name.toLowerCase())));
  const countState = (state) => built.filter((row) => row.state === state).length;
  const running = countState('running');
  const stopped = built.filter((row) => row.state === 'stopped' || row.state === 'paused' || row.state === 'pending').length;
  const disabled = countState('disabled');
  const missing = countState('not found');
  const unknown = countState('unknown');
  const automatic = built.filter((row) => row.start === 'automatic').length;
  const warn = built.some((row) => row.warn);
  const parts = [`${running} running`, `${stopped} stopped`, `${disabled} disabled`];
  if (missing > 0) parts.push(`${missing} not found`);
  if (unknown > 0) parts.push(`${unknown} unknown`);
  const report = {
    rows: built.map(({ id, label, detail, state, warn: rowWarn }) => ({ id, label, detail, state, warn: rowWarn })),
    tone: warn ? 'warn' : 'ok',
    stats: {
      running: String(running),
      stopped: String(stopped),
      disabled: String(disabled),
      automatic: String(automatic),
      status: warn ? 'check' : 'clean',
    },
    summary: `${parts.join(' · ')}.`,
    detail: servicesDetail(),
  };
  report.text = servicesText(report);
  return report;
}

async function readServicesCheck({
  platform = process.platform,
  runScript = runServicesScript,
} = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      rows: [],
      tone: 'ok',
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
      stats: { running: '—', stopped: '—', disabled: '—', automatic: '—', status: '—' },
    };
  }
  let stdout = '';
  try {
    stdout = await runScript();
  } catch {
    throw new Error('Windows did not return the service status.');
  }
  const data = parseServicesJson(stdout);
  if (!data) throw new Error('Windows did not return the service status.');
  return {
    available: true,
    readable: true,
    ...buildServicesReport({ services: data }),
  };
}

module.exports = {
  SERVICES_TIMEOUT_MS,
  SERVICES,
  SERVICES_SCRIPT,
  parseServicesJson,
  normalizeStatus,
  normalizeStart,
  buildServicesReport,
  servicesText,
  readServicesCheck,
};
