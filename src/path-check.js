'use strict';

// Read-only PATH check. It reads the user and machine PATH from the registry,
// expands %VAR% references, and lists missing folders, duplicates, quoted
// entries, relative entries and the merged length. Nothing is written, no
// admin rights are needed and no window is shown.

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const { parseRegValue, REG_TIMEOUT_MS } = require('./pending-restart');

const PATH_TIMEOUT_MS = REG_TIMEOUT_MS;
const PATH_SOFT_LIMIT = 2047;
const PATH_HARD_LIMIT = 4095;
const USER_PATH_KEY = 'HKCU\\Environment';
const MACHINE_PATH_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment';
const MAX_LIST = 4;

function runRegQuery(key, value, timeoutMs = PATH_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'reg',
      ['query', key, '/v', value],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 256 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'reg query failed.'));
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

function formatCount(value) {
  return String(Math.max(0, Math.floor(Number(value) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function expandVars(text, env = process.env) {
  const source = String(text || '');
  const lookup = new Map();
  for (const [key, value] of Object.entries(env || {})) lookup.set(key.toLowerCase(), String(value));
  return source.replace(/%([^%]+)%/g, (whole, name) => {
    const hit = lookup.get(String(name).toLowerCase());
    return hit === undefined ? whole : hit;
  });
}

function splitPath(value) {
  return String(value || '').split(';').map((part) => part.trim()).filter(Boolean);
}

function stripQuotes(entry) {
  const text = String(entry || '').trim();
  const quoted = text.length >= 2 && text.startsWith('"') && text.endsWith('"');
  return { text: quoted ? text.slice(1, -1).trim() : text, quoted };
}

function isAbsoluteEntry(text) {
  return /^[a-zA-Z]:([\\/]|$)/.test(text) || /^\\\\[^\\]+\\[^\\]+/.test(text);
}

function entryKey(text) {
  return String(text || '').replace(/[\\/]+$/, '').toLowerCase();
}

function folderExists(folder) {
  try {
    return fs.statSync(folder).isDirectory();
  } catch {
    return false;
  }
}

function listText(items) {
  if (!items.length) return '';
  const shown = items.slice(0, MAX_LIST).join('; ');
  return items.length > MAX_LIST ? `${shown}; +${items.length - MAX_LIST} more` : shown;
}

function buildPathReport({ user = '', machine = '', env = process.env, exists = folderExists } = {}) {
  const userRaw = String(user || '');
  const machineRaw = String(machine || '');
  const scopes = [
    { id: 'user', raw: userRaw },
    { id: 'machine', raw: machineRaw },
  ];
  const entries = [];
  for (const scope of scopes) {
    for (const part of splitPath(scope.raw)) {
      const { text, quoted } = stripQuotes(part);
      const expanded = expandVars(text, env);
      const unknownVar = /%[^%]+%/.test(expanded);
      const absolute = isAbsoluteEntry(expanded);
      const missing = !unknownVar && absolute && !exists(expanded);
      entries.push({ scope: scope.id, text: expanded, quoted, unknownVar, absolute, missing, key: entryKey(expanded) });
    }
  }
  const userEntries = entries.filter((entry) => entry.scope === 'user');
  const machineEntries = entries.filter((entry) => entry.scope === 'machine');
  const userMissing = userEntries.filter((entry) => entry.missing).length;
  const machineMissing = machineEntries.filter((entry) => entry.missing).length;
  const missing = [];
  const seenMissing = new Set();
  for (const entry of entries) {
    if (!entry.missing || seenMissing.has(entry.key)) continue;
    seenMissing.add(entry.key);
    missing.push(entry.text);
  }
  const counts = new Map();
  for (const entry of entries) {
    if (!entry.key) continue;
    const row = counts.get(entry.key) || { text: entry.text, count: 0 };
    row.count += 1;
    counts.set(entry.key, row);
  }
  const duplicates = [];
  for (const row of counts.values()) {
    if (row.count > 1) duplicates.push(`${row.text} (${row.count}\u00d7)`);
  }
  const quoted = entries.filter((entry) => entry.quoted).map((entry) => `"${entry.text}"`);
  const relative = entries.filter((entry) => !entry.absolute && !entry.unknownVar).map((entry) => entry.text);
  const unknown = entries.filter((entry) => entry.unknownVar).map((entry) => entry.text);
  const merged = [expandVars(machineRaw, env), expandVars(userRaw, env)].filter(Boolean).join(';');
  const mergedLength = merged.length;
  const overSoft = mergedLength > PATH_SOFT_LIMIT;
  const overHard = userRaw.length > PATH_HARD_LIMIT || machineRaw.length > PATH_HARD_LIMIT;
  const userWarn = userMissing > 0 || userRaw.length > PATH_HARD_LIMIT;
  const machineWarn = machineMissing > 0 || machineRaw.length > PATH_HARD_LIMIT;
  const rows = [
    {
      id: 'user',
      label: 'user path',
      detail: `${userEntries.length} ${userEntries.length === 1 ? 'entry' : 'entries'} \u00b7 ${userMissing} missing.`,
      state: userWarn ? 'check' : 'ok',
      warn: userWarn,
    },
    {
      id: 'machine',
      label: 'machine path',
      detail: `${machineEntries.length} ${machineEntries.length === 1 ? 'entry' : 'entries'} \u00b7 ${machineMissing} missing.`,
      state: machineWarn ? 'check' : 'ok',
      warn: machineWarn,
    },
    {
      id: 'missing',
      label: 'missing folders',
      detail: missing.length ? listText(missing) : 'none \u2014 every folder exists.',
      state: missing.length ? 'missing' : 'ok',
      warn: missing.length > 0,
    },
    {
      id: 'duplicates',
      label: 'duplicates',
      detail: duplicates.length ? listText(duplicates) : 'none \u2014 every entry is unique.',
      state: duplicates.length ? 'duplicate' : 'ok',
      warn: duplicates.length > 0,
    },
    {
      id: 'quoted',
      label: 'quoted entries',
      detail: quoted.length ? listText(quoted) : 'none \u2014 no quotes around entries.',
      state: quoted.length ? 'quoted' : 'ok',
      warn: quoted.length > 0,
    },
    {
      id: 'relative',
      label: 'relative entries',
      detail: relative.length ? listText(relative) : 'none \u2014 every entry is a full path.',
      state: relative.length ? 'relative' : 'ok',
      warn: relative.length > 0,
    },
    {
      id: 'unknown',
      label: 'unknown variables',
      detail: unknown.length ? listText(unknown) : 'none \u2014 every variable is known.',
      state: unknown.length ? 'unknown' : 'ok',
      warn: unknown.length > 0,
    },
    {
      id: 'length',
      label: 'path length',
      detail: overHard
        ? `${formatCount(Math.max(userRaw.length, machineRaw.length))} chars \u00b7 over the 4,095 limit.`
        : overSoft
          ? `${formatCount(mergedLength)} chars \u00b7 over the 2,047 limit.`
          : `${formatCount(mergedLength)} chars \u00b7 under the 2,047 limit.`,
      state: overHard || overSoft ? 'long' : 'ok',
      warn: overHard || overSoft,
    },
  ];
  const warn = rows.some((row) => row.warn);
  const parts = [];
  if (missing.length) parts.push(`${missing.length} missing`);
  if (duplicates.length) parts.push(`${duplicates.length} duplicate${duplicates.length === 1 ? '' : 's'}`);
  if (quoted.length) parts.push(`${quoted.length} quoted`);
  if (relative.length) parts.push(`${relative.length} relative`);
  if (unknown.length) parts.push(`${unknown.length} unknown variable${unknown.length === 1 ? '' : 's'}`);
  if (overHard) parts.push(`over the 4,095 limit`);
  else if (overSoft) parts.push(`path ${formatCount(mergedLength)} chars`);
  const report = {
    rows: rows.map(({ id, label, detail, state, warn: rowWarn }) => ({ id, label, detail, state, warn: rowWarn })),
    tone: warn ? 'warn' : 'ok',
    stats: {
      user: String(userEntries.length),
      machine: String(machineEntries.length),
      missing: String(missing.length),
      duplicates: String(duplicates.length),
      status: warn ? 'check' : 'clean',
    },
    summary: `${userEntries.length} user ${userEntries.length === 1 ? 'entry' : 'entries'} \u00b7 ${machineEntries.length} machine ${machineEntries.length === 1 ? 'entry' : 'entries'} \u00b7 ${parts.length ? parts.join(' \u00b7 ') : 'all folders found'}.`,
    detail: 'read from the user and machine PATH \u00b7 read-only. nothing is changed.',
  };
  report.text = pathText(report);
  return report;
}

function pathText(report) {
  const lines = ['Ezuryseth path', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} \u00b7 ${row.detail} \u00b7 ${row.state}`);
  return lines.join('\n');
}

async function readPathCheck({
  platform = process.platform,
  runQuery = runRegQuery,
  env = process.env,
  exists = folderExists,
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
      stats: { user: '\u2014', machine: '\u2014', missing: '\u2014', duplicates: '\u2014', status: '\u2014' },
    };
  }
  const [userRes, machineRes] = await Promise.allSettled([
    runQuery(USER_PATH_KEY, 'Path'),
    runQuery(MACHINE_PATH_KEY, 'Path'),
  ]);
  if (userRes.status === 'rejected' && machineRes.status === 'rejected') {
    throw new Error('Windows did not return the PATH values.');
  }
  const user = userRes.status === 'fulfilled' ? parseRegValue(userRes.value, 'Path') : '';
  const machine = machineRes.status === 'fulfilled' ? parseRegValue(machineRes.value, 'Path') : '';
  return {
    available: true,
    readable: true,
    ...buildPathReport({ user, machine, env, exists }),
  };
}

module.exports = {
  PATH_TIMEOUT_MS,
  PATH_SOFT_LIMIT,
  PATH_HARD_LIMIT,
  USER_PATH_KEY,
  MACHINE_PATH_KEY,
  parseRegValue,
  expandVars,
  splitPath,
  stripQuotes,
  isAbsoluteEntry,
  entryKey,
  buildPathReport,
  pathText,
  readPathCheck,
};
