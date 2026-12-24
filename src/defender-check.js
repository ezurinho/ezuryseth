'use strict';

// Read-only Defender check. It reads the Windows Defender status: the
// real-time protection, the signatures and their age, the last quick and
// full scans, the exclusions, the PUA protection and the tamper protection.
// Nothing is written, no admin rights are needed and no window is shown.

const { execFile } = require('node:child_process');
const { formatAge } = require('./crash-dump-check');

const DEFENDER_TIMEOUT_MS = 20000;
const STALE_DAYS = 7;

const DEFENDER_SCRIPT = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  '$s = Get-MpComputerStatus',
  '$p = Get-MpPreference',
  '$out = [ordered]@{',
  '  realTime = $s.RealTimeProtectionEnabled',
  '  tamper = $s.IsTamperProtected',
  '  sigVersion = $s.AntivirusSignatureVersion',
  '  sigUpdated = $s.AntivirusSignatureLastUpdated',
  '  quickScanEnd = $s.QuickScanEndTime',
  '  fullScanEnd = $s.FullScanEndTime',
  '  pua = $p.PUAProtection',
  '  exPaths = @($p.ExclusionPath).Count',
  '  exExt = @($p.ExclusionExtension).Count',
  '  exProc = @($p.ExclusionProcess).Count',
  '  exIp = @($p.ExclusionIpAddress).Count',
  '}',
  '$out | ConvertTo-Json -Compress',
].join('\n');

function runDefenderScript(timeoutMs = DEFENDER_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', DEFENDER_SCRIPT],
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

// ConvertTo-Json prints a DateTime as /Date(1797981759000)/ on Windows
// PowerShell 5.1 and as an ISO string on newer versions.
function parseWmiDate(value) {
  if (value === null || value === undefined) return null;
  const text = cleanText(String(value));
  if (!text) return null;
  const wmi = text.match(/^\/Date\((-?\d+)\)\/$/);
  if (wmi) {
    const time = Number(wmi[1]);
    return Number.isFinite(time) ? new Date(time).toISOString() : null;
  }
  const time = Date.parse(text);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function ageDays(iso, now = Date.now()) {
  if (!iso) return null;
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return null;
  return Math.max(0, Math.floor((now - time) / 86400000));
}

function parseDefenderJson(stdout) {
  const text = cleanText(stdout);
  if (!text) return null;
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    return data;
  } catch {
    return null;
  }
}

function count(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function exclusionParts({ exPaths = 0, exExt = 0, exProc = 0, exIp = 0 }) {
  const parts = [];
  if (exPaths > 0) parts.push(`${exPaths} ${exPaths === 1 ? 'folder' : 'folders'}`);
  if (exExt > 0) parts.push(`${exExt} ${exExt === 1 ? 'extension' : 'extensions'}`);
  if (exProc > 0) parts.push(`${exProc} ${exProc === 1 ? 'process' : 'processes'}`);
  if (exIp > 0) parts.push(`${exIp} ${exIp === 1 ? 'address' : 'addresses'}`);
  return parts;
}

function joinParts(parts) {
  if (parts.length <= 1) return parts.join('');
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function defenderDetail() {
  return 'read from the Windows Defender status · read-only. nothing is changed.';
}

function defenderText(report) {
  const lines = ['Ezuryseth defender', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} · ${row.detail} · ${row.state}`);
  return lines.join('\n');
}

function buildDefenderReport({
  realTime = null,
  tamper = null,
  sigVersion = '',
  sigUpdated = null,
  quickScanEnd = null,
  fullScanEnd = null,
  pua = null,
  exPaths = 0,
  exExt = 0,
  exProc = 0,
  exIp = 0,
  now = Date.now(),
} = {}) {
  const detail = defenderDetail();
  const realState = realTime === true ? 'on' : realTime === false ? 'off' : 'unknown';
  const tamperState = tamper === true ? 'on' : tamper === false ? 'off' : 'unknown';
  const puaState = pua === 1 ? 'on' : pua === 0 ? 'off' : 'unknown';
  const version = cleanText(sigVersion);
  const sigIso = parseWmiDate(sigUpdated);
  const sigDays = ageDays(sigIso, now);
  const sigAge = sigDays === null ? '' : formatAge(sigIso, now);
  const quickIso = parseWmiDate(quickScanEnd);
  const quickAge = quickIso ? formatAge(quickIso, now) : '';
  const fullIso = parseWmiDate(fullScanEnd);
  const fullAge = fullIso ? formatAge(fullIso, now) : '';
  const counts = { exPaths: count(exPaths), exExt: count(exExt), exProc: count(exProc), exIp: count(exIp) };
  const total = counts.exPaths + counts.exExt + counts.exProc + counts.exIp;
  const parts = exclusionParts(counts);

  const realRow = realState === 'on'
    ? { id: 'realtime', label: 'real-time protection', detail: 'real-time protection is on · windows checks files as they open.', state: 'on', warn: false }
    : realState === 'off'
      ? { id: 'realtime', label: 'real-time protection', detail: 'real-time protection is off · windows is not checking files as they open.', state: 'off', warn: true }
      : { id: 'realtime', label: 'real-time protection', detail: 'the real-time protection state could not be read.', state: 'unknown', warn: false };

  let sigRow;
  if (!version) {
    sigRow = { id: 'signatures', label: 'signatures', detail: 'the signature version could not be read.', state: 'unknown', warn: false };
  } else if (!sigAge) {
    sigRow = { id: 'signatures', label: 'signatures', detail: `signatures ${version} · the update date could not be read.`, state: 'unknown', warn: false };
  } else {
    sigRow = {
      id: 'signatures',
      label: 'signatures',
      detail: `signatures ${version} · updated ${sigAge}.`,
      state: sigAge,
      warn: sigDays > STALE_DAYS,
    };
  }

  const quickRow = quickAge
    ? { id: 'quickscan', label: 'last quick scan', detail: `the last quick scan ended ${quickAge}.`, state: quickAge, warn: false }
    : { id: 'quickscan', label: 'last quick scan', detail: 'no quick scan is on record.', state: 'never', warn: false };

  const fullRow = fullAge
    ? { id: 'fullscan', label: 'last full scan', detail: `the last full scan ended ${fullAge}.`, state: fullAge, warn: false }
    : { id: 'fullscan', label: 'last full scan', detail: 'no full scan is on record.', state: 'never', warn: false };

  let exRow;
  if (total === 0) {
    exRow = { id: 'exclusions', label: 'exclusions', detail: 'nothing is excluded from Defender.', state: '0', warn: false };
  } else if (parts.length === 1) {
    exRow = { id: 'exclusions', label: 'exclusions', detail: `${parts[0]} ${total === 1 ? 'is' : 'are'} excluded from Defender.`, state: String(total), warn: true };
  } else {
    exRow = { id: 'exclusions', label: 'exclusions', detail: `${total} items are excluded from Defender: ${joinParts(parts)}.`, state: String(total), warn: true };
  }

  const puaRow = puaState === 'on'
    ? { id: 'pua', label: 'pua protection', detail: 'pua protection is on · windows blocks potentially unwanted apps.', state: 'on', warn: false }
    : puaState === 'off'
      ? { id: 'pua', label: 'pua protection', detail: 'pua protection is off · windows does not block potentially unwanted apps.', state: 'off', warn: true }
      : { id: 'pua', label: 'pua protection', detail: 'the pua protection setting could not be read.', state: 'unknown', warn: false };

  const tamperRow = tamperState === 'on'
    ? { id: 'tamper', label: 'tamper protection', detail: 'tamper protection is on · apps cannot change the Defender settings.', state: 'on', warn: false }
    : tamperState === 'off'
      ? { id: 'tamper', label: 'tamper protection', detail: 'tamper protection is off · apps can change the Defender settings.', state: 'off', warn: true }
      : { id: 'tamper', label: 'tamper protection', detail: 'the tamper protection state could not be read.', state: 'unknown', warn: false };

  const rows = [realRow, sigRow, quickRow, fullRow, exRow, puaRow, tamperRow];
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
  const warn = rows.some((row) => row.warn);
  const exclusionsPart = byId.exclusions.state === 'unknown' ? 'exclusions unknown' : `${byId.exclusions.state} exclusions`;
  const report = {
    rows,
    tone: warn ? 'warn' : 'ok',
    stats: {
      realTime: byId.realtime.state,
      signatures: byId.signatures.state,
      exclusions: byId.exclusions.state,
      lastScan: byId.quickscan.state,
      status: warn ? 'check' : 'clean',
    },
    summary: `real-time ${byId.realtime.state} · signatures ${byId.signatures.state} · ${exclusionsPart} · last scan ${byId.quickscan.state}.`,
    detail,
  };
  report.text = defenderText(report);
  return report;
}

async function readDefenderCheck({
  platform = process.platform,
  runScript = runDefenderScript,
  now = Date.now(),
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
      stats: { realTime: '—', signatures: '—', exclusions: '—', lastScan: '—', status: '—' },
    };
  }
  let stdout = '';
  try {
    stdout = await runScript();
  } catch {
    throw new Error('Windows did not return the Defender status.');
  }
  const data = parseDefenderJson(stdout);
  if (!data) throw new Error('Windows did not return the Defender status.');
  return {
    available: true,
    readable: true,
    ...buildDefenderReport({
      realTime: data.realTime === true ? true : data.realTime === false ? false : null,
      tamper: data.tamper === true ? true : data.tamper === false ? false : null,
      sigVersion: data.sigVersion || '',
      sigUpdated: data.sigUpdated || null,
      quickScanEnd: data.quickScanEnd || null,
      fullScanEnd: data.fullScanEnd || null,
      pua: data.pua === 1 || data.pua === 0 ? data.pua : null,
      exPaths: data.exPaths,
      exExt: data.exExt,
      exProc: data.exProc,
      exIp: data.exIp,
      now,
    }),
  };
}

module.exports = {
  DEFENDER_TIMEOUT_MS,
  STALE_DAYS,
  DEFENDER_SCRIPT,
  parseWmiDate,
  ageDays,
  parseDefenderJson,
  buildDefenderReport,
  defenderText,
  readDefenderCheck,
};
