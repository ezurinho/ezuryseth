'use strict';

// Read-only Windows update history: installed updates from
// Win32_QuickFixEngineering and the restart flags Windows sets after an
// update. Nothing is written, no shell is opened and no network call is made.

const { execFile } = require('node:child_process');
const { readRebootPending } = require('./reboot-pending');

const QUERY_TIMEOUT_MS = 20000;
const MAX_ROWS = 6;

const UPDATE_QUERY = [
  "$ErrorActionPreference = 'Stop'",
  '$items = @(Get-CimInstance -ClassName Win32_QuickFixEngineering | Select-Object HotFixID, Description, InstalledOn)',
  'ConvertTo-Json -InputObject $items -Compress -Depth 3',
].join('\r\n');

function runPowerShell(script = UPDATE_QUERY, timeoutMs = QUERY_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 },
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

// Win32_QuickFixEngineering.InstalledOn arrives as a /Date(ms)/ string, a
// CIM date object with value and DateTime, a plain date string or null,
// depending on the Windows build. Every form maps to milliseconds or null.
function parseInstalledOn(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  }
  if (typeof value === 'string') {
    const match = value.match(/\/Date\((-?\d+)\)\//);
    if (match) {
      const ms = Number(match[1]);
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
    const ms = Date.parse(value);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  if (typeof value === 'object') {
    if (value.value !== undefined) {
      const fromValue = parseInstalledOn(value.value);
      if (fromValue !== null) return fromValue;
    }
    if (typeof value.DateTime === 'string') {
      const ms = Date.parse(value.DateTime);
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
  }
  return null;
}

function parseUpdateHistory(stdout) {
  const text = String(stdout || '').replace(/^\uFEFF/, '').trim();
  if (!text) return [];
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Windows returned an invalid update list.');
  }
  const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? [parsed] : [];
  const byId = new Map();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const id = cleanText(item.HotFixID).toUpperCase();
    if (!/^KB\d+$/.test(id)) continue;
    const description = (cleanText(item.Description) || 'Update').slice(0, 80);
    const installedMs = parseInstalledOn(item.InstalledOn);
    const existing = byId.get(id);
    if (existing && (existing.installedMs || 0) >= (installedMs || 0)) continue;
    byId.set(id, {
      id,
      description,
      installedMs,
      installedAt: installedMs ? new Date(installedMs).toISOString() : '',
    });
  }
  return [...byId.values()].sort((a, b) => {
    const left = a.installedMs || 0;
    const right = b.installedMs || 0;
    if (right !== left) return right - left;
    return a.id.localeCompare(b.id);
  });
}

function formatUpdateDay(iso, options = {}) {
  const ms = typeof iso === 'number' ? iso : Date.parse(String(iso || ''));
  if (!Number.isFinite(ms)) return 'unknown date';
  const settings = { year: 'numeric', month: 'short', day: 'numeric' };
  if (options.timeZone) settings.timeZone = options.timeZone;
  return new Date(ms).toLocaleDateString('en-US', settings);
}

function updateHistorySummary(model, options = {}) {
  const updates = Array.isArray(model && model.updates) ? model.updates : [];
  const pending = Boolean(model && model.pendingRestart);
  const tail = pending ? ' · restart pending' : '';
  if (!updates.length) return `no installed updates found${tail}.`;
  const last = updates[0];
  return `last update: ${last.id} on ${formatUpdateDay(last.installedAt, options)}${tail}.`;
}

function updateHistoryDetail(model) {
  const updates = Array.isArray(model && model.updates) ? model.updates : [];
  const pending = Boolean(model && model.pendingRestart);
  const reasons = Array.isArray(model && model.reasons)
    ? model.reasons.filter((item) => typeof item === 'string' && item)
    : [];
  const rebootKnown = !(model && model.rebootKnown === false);
  const parts = [];
  if (!updates.length) {
    parts.push('no updates listed');
  } else {
    parts.push(`${updates.length} ${updates.length === 1 ? 'update' : 'updates'} listed`);
    const security = updates.filter((item) => /security/i.test(item.description)).length;
    if (security) parts.push(`${security} ${security === 1 ? 'security update' : 'security updates'}`);
  }
  if (!rebootKnown) parts.push('restart state not read');
  else if (pending) parts.push(`restart pending: ${reasons.length ? reasons.join(', ') : 'Windows asked for a restart'}`);
  else parts.push('no restart pending');
  return `${parts.join(' · ')}.`;
}

function updateHistoryRows(model, options = {}) {
  const updates = Array.isArray(model && model.updates) ? model.updates : [];
  return updates.slice(0, MAX_ROWS).map((item) => ({
    id: item.id,
    description: item.description,
    when: formatUpdateDay(item.installedAt, options),
    label: `${item.id} · ${item.description}`,
  }));
}

function updateHistoryText(model, options = {}) {
  const lines = [
    'Ezuryseth Windows update check',
    updateHistorySummary(model, options),
    updateHistoryDetail(model),
  ];
  for (const row of updateHistoryRows(model, options)) {
    lines.push(`${row.when} · ${row.id} · ${row.description}`);
  }
  return lines.join('\n');
}

function buildUpdateHistoryReport({ xml = '', reboot = null } = {}, options = {}) {
  const updates = parseUpdateHistory(xml);
  const pendingRestart = Boolean(reboot && reboot.pending === true);
  const reasons = Array.isArray(reboot && reboot.reasons)
    ? reboot.reasons.filter((item) => typeof item === 'string' && item)
    : [];
  const model = {
    updates,
    pendingRestart,
    reasons,
    rebootKnown: Boolean(reboot && reboot.available !== false),
  };
  return {
    updates,
    pendingRestart,
    reasons,
    summary: updateHistorySummary(model, options),
    detail: updateHistoryDetail(model),
    rows: updateHistoryRows(model, options),
    text: updateHistoryText(model, options),
    tone: pendingRestart ? 'warn' : 'ok',
  };
}

async function readUpdateHistory({
  platform = process.platform,
  runner = runPowerShell,
  rebootReader = readRebootPending,
} = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      detail: 'Not available on this system.',
      updates: [],
      rows: [],
      summary: '',
      text: '',
      tone: 'ok',
    };
  }
  let xml = '';
  let reboot = null;
  try {
    const [query, rebootResult] = await Promise.all([
      runner(),
      Promise.resolve().then(() => rebootReader({ platform })).catch(() => null),
    ]);
    xml = query;
    reboot = rebootResult;
  } catch {
    throw new Error('Windows did not return the update history.');
  }
  return { available: true, readable: true, ...buildUpdateHistoryReport({ xml, reboot }) };
}

module.exports = {
  UPDATE_QUERY,
  MAX_ROWS,
  parseInstalledOn,
  parseUpdateHistory,
  formatUpdateDay,
  updateHistorySummary,
  updateHistoryDetail,
  updateHistoryRows,
  updateHistoryText,
  buildUpdateHistoryReport,
  readUpdateHistory,
};
