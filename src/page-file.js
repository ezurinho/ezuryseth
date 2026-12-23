'use strict';

// Read-only page file check. It reads the page file size, the current use,
// the peak use and the size setting from Windows. Nothing is written, no
// admin rights are needed and no network call is made.

const { execFile } = require('node:child_process');

const QUERY_TIMEOUT_MS = 12000;
const HIGH_USE = 80;

const PAGE_FILE_QUERY = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  '$auto = (Get-CimInstance -ClassName Win32_ComputerSystem).AutomaticManagedPagefile',
  '$usage = @(Get-CimInstance -ClassName Win32_PageFileUsage | Select-Object Name, AllocatedBaseSize, CurrentUsage, PeakUsage)',
  '$settings = @(Get-CimInstance -ClassName Win32_PageFileSetting | Select-Object Name, InitialSize, MaximumSize)',
  '[ordered]@{',
  '  automatic = [bool]$auto',
  '  usage = $usage',
  '  settings = $settings',
  '} | ConvertTo-Json -Depth 5 -Compress',
].join('\r\n');

function runPowerShell(script = PAGE_FILE_QUERY, timeoutMs = QUERY_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 1024 * 1024 },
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

function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function formatMb(mb) {
  const number = Number(mb);
  if (!Number.isFinite(number) || number <= 0) return '';
  if (number >= 1024) return `${Math.round((number / 1024) * 10) / 10} GB`;
  if (number >= 100) return `${Math.round(number)} MB`;
  return `${Math.round(number * 10) / 10} MB`;
}

function parsePageFile(stdout) {
  const content = String(stdout || '').replace(/^\uFEFF/, '').trim();
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start === -1 || end <= start) return { available: false, automatic: false, usage: [], settings: [] };
  let parsed;
  try {
    parsed = JSON.parse(content.slice(start, end + 1));
  } catch {
    return { available: false, automatic: false, usage: [], settings: [] };
  }
  if (!parsed || typeof parsed !== 'object') return { available: false, automatic: false, usage: [], settings: [] };
  const rawUsage = Array.isArray(parsed.usage) ? parsed.usage : (parsed.usage ? [parsed.usage] : []);
  const rawSettings = Array.isArray(parsed.settings) ? parsed.settings : (parsed.settings ? [parsed.settings] : []);
  const usage = rawUsage
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      name: cleanText(item.Name).slice(0, 80),
      allocatedMb: toNumber(item.AllocatedBaseSize),
      currentMb: toNumber(item.CurrentUsage),
      peakMb: toNumber(item.PeakUsage),
    }))
    .filter((item) => item.name && item.allocatedMb > 0);
  const settings = rawSettings
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      name: cleanText(item.Name).slice(0, 80),
      initialMb: toNumber(item.InitialSize),
      maximumMb: toNumber(item.MaximumSize),
    }));
  return {
    available: true,
    automatic: parsed.automatic === true || /^true$/i.test(String(parsed.automatic)),
    usage,
    settings,
  };
}

function pageFileDetail() {
  return 'read from the Windows page file settings · read-only. nothing is changed.';
}

function pageFileText(report) {
  const lines = ['Ezuryseth page file', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} · ${row.detail} · ${row.state}`);
  return lines.join('\n');
}

function buildPageFileReport(info) {
  const detail = pageFileDetail();
  const usage = info && Array.isArray(info.usage) ? info.usage : [];
  if (!info || info.available !== true || usage.length === 0) {
    const report = {
      rows: [{ id: 'pagefile', label: 'page file', detail: 'windows has no page file on this pc. some apps and crash dumps need one.', state: 'off', warn: true }],
      tone: 'warn',
      stats: { size: '—', inUse: '—', peak: '—', managed: 'off' },
      summary: 'no page file is set.',
      detail,
    };
    report.text = pageFileText(report);
    return report;
  }
  const main = usage[0];
  const settings = Array.isArray(info.settings) ? info.settings : [];
  const setting = settings.find((item) => item.name.toLowerCase() === main.name.toLowerCase()) || settings[0] || null;
  const initialMb = setting ? setting.initialMb : 0;
  const maximumMb = setting ? setting.maximumMb : 0;
  const automatic = info.automatic === true;
  const custom = !automatic && (initialMb > 0 || maximumMb > 0);
  const sizeText = formatMb(main.allocatedMb);
  const inUseText = formatMb(main.currentMb) || '0 MB';
  const peakText = formatMb(main.peakMb) || '0 MB';
  const percent = main.allocatedMb > 0 ? Math.round((main.currentMb / main.allocatedMb) * 100) : 0;
  const high = percent >= HIGH_USE;
  const extra = usage.length - 1;
  const fileDetail = extra > 0
    ? `${main.name} · and ${extra} more page file${extra > 1 ? 's' : ''}.`
    : `${main.name} · the hidden file windows uses when ram is full.`;
  let managedDetail = 'windows sets the size.';
  let managedState = 'windows';
  let managedSummary = 'windows manages the size.';
  if (custom) {
    managedState = 'custom';
    if (initialMb > 0 && maximumMb > 0) {
      managedDetail = `a custom size is set in windows: ${formatMb(initialMb)} to ${formatMb(maximumMb)}.`;
      managedSummary = `custom size from ${formatMb(initialMb)} to ${formatMb(maximumMb)}.`;
    } else if (initialMb > 0) {
      managedDetail = `a custom size is set in windows: ${formatMb(initialMb)}.`;
      managedSummary = `custom size from ${formatMb(initialMb)}.`;
    } else {
      managedDetail = `a custom size is set in windows: up to ${formatMb(maximumMb)}.`;
      managedSummary = `custom size up to ${formatMb(maximumMb)}.`;
    }
  }
  const rows = [
    { id: 'pagefile', label: 'page file', detail: fileDetail, state: sizeText, warn: false },
    { id: 'inuse', label: 'in use', detail: `${inUseText} of ${sizeText} in use right now.`, state: `${percent}%`, warn: high },
    { id: 'peak', label: 'peak', detail: 'the most the page file has used since the last start.', state: peakText, warn: false },
    { id: 'managed', label: 'managed by', detail: managedDetail, state: managedState, warn: false },
  ];
  const parts = [`page file ${sizeText}`, `${inUseText} in use`, `peak ${peakText}`, managedSummary.replace(/\.$/, '')];
  if (high) parts.push('almost full');
  const report = {
    rows,
    tone: high ? 'warn' : 'ok',
    stats: { size: sizeText, inUse: inUseText, peak: peakText, managed: managedState },
    summary: `${parts.join(' · ')}.`,
    detail,
  };
  report.text = pageFileText(report);
  return report;
}

async function readPageFile({ platform = process.platform, run = runPowerShell } = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      rows: [],
      tone: 'ok',
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
      stats: { size: '—', inUse: '—', peak: '—', managed: '—' },
    };
  }
  let stdout = '';
  try {
    stdout = await run();
  } catch {
    throw new Error('Windows did not return the page file settings.');
  }
  return { available: true, readable: true, ...buildPageFileReport(parsePageFile(stdout)) };
}

module.exports = {
  QUERY_TIMEOUT_MS,
  HIGH_USE,
  PAGE_FILE_QUERY,
  formatMb,
  parsePageFile,
  buildPageFileReport,
  pageFileText,
  readPageFile,
};
