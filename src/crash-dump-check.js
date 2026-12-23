'use strict';

// Read-only crash dump check. It reads what Windows does when the PC blue
// screens: the dump type, the auto restart switch, the overwrite switch, the
// minidump folder and the dump file. Nothing is written, no admin rights are
// needed and no window is shown.

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { parseRegValue } = require('./pending-restart');
const { formatBytes } = require('./format-bytes');

const CRASH_CONTROL_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\CrashControl';
const CRASH_TIMEOUT_MS = 5000;
const DUMP_TYPES = Object.freeze({ 0: 'none', 1: 'complete', 2: 'kernel', 3: 'small', 7: 'automatic' });

function runRegQuery(key = CRASH_CONTROL_KEY, timeoutMs = CRASH_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'reg',
      ['query', key],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 128 * 1024 },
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

function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function parseRegNumber(stdout, name) {
  const raw = cleanText(parseRegValue(stdout, name));
  if (!raw) return null;
  if (/^0x[0-9a-f]+$/i.test(raw)) return Number.parseInt(raw.slice(2), 16);
  if (/^\d+$/.test(raw)) return Number.parseInt(raw, 10);
  return null;
}

function expandPath(value, root = process.env.SystemRoot || 'C:\\Windows') {
  const raw = cleanText(value);
  if (!raw) return null;
  const drive = root.slice(0, 2) || 'C:';
  return raw
    .replace(/%systemroot%/gi, root)
    .replace(/%windir%/gi, root)
    .replace(/%systemdrive%/gi, drive)
    .replace(/\\+/g, '\\');
}

function parseCrashControl(stdout, root) {
  const typeValue = parseRegNumber(stdout, 'CrashDumpEnabled');
  const dumpType = typeValue !== null && Object.prototype.hasOwnProperty.call(DUMP_TYPES, typeValue) ? DUMP_TYPES[typeValue] : 'unknown';
  const autoValue = parseRegNumber(stdout, 'AutoReboot');
  const autoRestart = autoValue === 1 ? 'on' : autoValue === 0 ? 'off' : 'unknown';
  const overwriteValue = parseRegNumber(stdout, 'Overwrite');
  const overwrite = overwriteValue === 1 ? 'on' : overwriteValue === 0 ? 'off' : 'unknown';
  return {
    dumpType,
    autoRestart,
    overwrite,
    dumpFile: expandPath(parseRegValue(stdout, 'DumpFile'), root),
    minidumpDir: expandPath(parseRegValue(stdout, 'MinidumpDir'), root),
  };
}

function readDumpFolder(dir) {
  if (!dir) return null;
  try {
    const names = fs.readdirSync(dir).filter((name) => /\.dmp$/i.test(name));
    let newest = null;
    for (const name of names) {
      try {
        const stat = fs.statSync(path.join(dir, name));
        if (!newest || stat.mtimeMs > newest) newest = stat.mtimeMs;
      } catch {
        // A file that vanished between the list and the stat is skipped.
      }
    }
    return { exists: true, count: names.length, newest: newest === null ? null : new Date(newest).toISOString() };
  } catch (error) {
    if (error && error.code === 'ENOENT') return { exists: false, count: 0, newest: null };
    return null;
  }
}

function readDumpFile(file) {
  if (!file) return null;
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile()) return { exists: false, size: 0, modified: null };
    return { exists: true, size: stat.size, modified: new Date(stat.mtimeMs).toISOString() };
  } catch (error) {
    if (error && error.code === 'ENOENT') return { exists: false, size: 0, modified: null };
    return null;
  }
}

function formatAge(iso, now = Date.now()) {
  if (!iso) return '';
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return '';
  const days = Math.max(0, Math.floor((now - time) / 86400000));
  if (days === 0) return 'today';
  if (days === 1) return '1 day ago';
  return `${days} days ago`;
}

function crashDumpDetail() {
  return 'read from the Windows crash dump settings · read-only. nothing is changed.';
}

function crashDumpText(report) {
  const lines = ['Ezuryseth crash dump', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} · ${row.detail} · ${row.state}`);
  return lines.join('\n');
}

function buildCrashDumpReport({
  dumpType = 'unknown',
  autoRestart = 'unknown',
  overwrite = 'unknown',
  dumpFile = null,
  minidumpDir = null,
  folder = null,
  file = null,
  now = Date.now(),
} = {}) {
  const detail = crashDumpDetail();
  const typeState = ['none', 'complete', 'kernel', 'small', 'automatic'].includes(dumpType) ? dumpType : 'unknown';
  const restartState = ['on', 'off'].includes(autoRestart) ? autoRestart : 'unknown';
  const overwriteState = ['on', 'off'].includes(overwrite) ? overwrite : 'unknown';
  const dumpPath = (dumpFile || 'C:\\Windows\\MEMORY.DMP').toLowerCase();
  const minidumpPath = (minidumpDir || 'C:\\Windows\\Minidump').toLowerCase();
  const folderInfo = folder && typeof folder === 'object' ? folder : null;
  const fileInfo = file && typeof file === 'object' ? file : null;

  const typeRow = typeState === 'none'
    ? { id: 'type', label: 'dump type', detail: 'windows does not save a dump when the pc blue screens.', state: 'none', warn: true }
    : typeState === 'small'
      ? { id: 'type', label: 'dump type', detail: 'windows saves a small memory dump when the pc blue screens.', state: 'small', warn: false }
      : typeState === 'automatic'
        ? { id: 'type', label: 'dump type', detail: 'windows saves an automatic memory dump when the pc blue screens.', state: 'automatic', warn: false }
        : typeState === 'kernel'
          ? { id: 'type', label: 'dump type', detail: 'windows saves a kernel memory dump when the pc blue screens.', state: 'kernel', warn: false }
          : typeState === 'complete'
            ? { id: 'type', label: 'dump type', detail: 'windows saves a complete memory dump when the pc blue screens.', state: 'complete', warn: false }
            : { id: 'type', label: 'dump type', detail: 'the dump type could not be read.', state: 'unknown', warn: false };

  const restartRow = restartState === 'on'
    ? { id: 'restart', label: 'auto restart', detail: 'the pc restarts by itself after a blue screen.', state: 'on', warn: false }
    : restartState === 'off'
      ? { id: 'restart', label: 'auto restart', detail: 'the pc stays on the blue screen until you restart it.', state: 'off', warn: false }
      : { id: 'restart', label: 'auto restart', detail: 'the auto restart setting could not be read.', state: 'unknown', warn: false };

  let minidumpsRow;
  if (!folderInfo) {
    minidumpsRow = { id: 'minidumps', label: 'minidumps', detail: 'the minidump folder could not be read.', state: 'unknown', warn: false };
  } else if (!folderInfo.exists) {
    minidumpsRow = { id: 'minidumps', label: 'minidumps', detail: 'the minidump folder does not exist yet.', state: 'none', warn: false };
  } else if (folderInfo.count === 0) {
    minidumpsRow = { id: 'minidumps', label: 'minidumps', detail: `no minidump is saved in ${minidumpPath} yet.`, state: '0', warn: false };
  } else {
    const age = formatAge(folderInfo.newest, now);
    minidumpsRow = {
      id: 'minidumps',
      label: 'minidumps',
      detail: `${folderInfo.count} ${folderInfo.count === 1 ? 'minidump is' : 'minidumps are'} saved in ${minidumpPath}${age ? ` · newest ${age}` : ''}.`,
      state: String(folderInfo.count),
      warn: false,
    };
  }

  let fileRow;
  if (!fileInfo) {
    fileRow = { id: 'dumpfile', label: 'dump file', detail: 'the dump file could not be read.', state: 'unknown', warn: false };
  } else if (!fileInfo.exists) {
    fileRow = { id: 'dumpfile', label: 'dump file', detail: `the full dump goes to ${dumpPath} · not there yet.`, state: 'none', warn: false };
  } else {
    const size = formatBytes(fileInfo.size);
    const age = formatAge(fileInfo.modified, now);
    fileRow = { id: 'dumpfile', label: 'dump file', detail: `the full dump is at ${dumpPath} · ${size}${age ? ` from ${age}` : ''}.`, state: size, warn: false };
  }

  const overwriteRow = overwriteState === 'on'
    ? { id: 'overwrite', label: 'overwrite', detail: 'a new dump replaces the old one.', state: 'on', warn: false }
    : overwriteState === 'off'
      ? { id: 'overwrite', label: 'overwrite', detail: 'windows keeps the old dump.', state: 'off', warn: false }
      : { id: 'overwrite', label: 'overwrite', detail: 'the overwrite setting could not be read.', state: 'unknown', warn: false };

  const warn = typeState === 'none';
  const minidumpsPart = !folderInfo ? 'minidumps unknown' : `${folderInfo.count} ${folderInfo.count === 1 ? 'minidump' : 'minidumps'}`;
  const filePart = !fileInfo ? 'dump file unknown' : fileInfo.exists ? `dump file ${formatBytes(fileInfo.size)}` : 'dump file none';
  const report = {
    rows: [typeRow, restartRow, minidumpsRow, fileRow, overwriteRow],
    tone: warn ? 'warn' : 'ok',
    stats: {
      dumpType: typeState,
      autoRestart: restartState,
      minidumps: !folderInfo ? 'unknown' : String(folderInfo.count),
      dumpFile: !fileInfo ? 'unknown' : fileInfo.exists ? formatBytes(fileInfo.size) : 'none',
      status: warn ? 'check' : 'clean',
    },
    summary: `crash dump ${typeState} · auto restart ${restartState} · ${minidumpsPart} · ${filePart}.`,
    detail,
  };
  report.text = crashDumpText(report);
  return report;
}

async function readCrashDumpCheck({
  platform = process.platform,
  runReg = runRegQuery,
  readFolder = readDumpFolder,
  readFile = readDumpFile,
  root = process.env.SystemRoot || 'C:\\Windows',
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
      stats: { dumpType: '—', autoRestart: '—', minidumps: '—', dumpFile: '—', status: '—' },
    };
  }
  let parsed = null;
  try {
    parsed = parseCrashControl(await runReg(), root);
  } catch {
    parsed = null;
  }
  if (!parsed) throw new Error('Windows did not return the crash dump settings.');
  const folder = readFolder(parsed.minidumpDir);
  const file = readFile(parsed.dumpFile);
  return {
    available: true,
    readable: true,
    ...buildCrashDumpReport({
      dumpType: parsed.dumpType,
      autoRestart: parsed.autoRestart,
      overwrite: parsed.overwrite,
      dumpFile: parsed.dumpFile,
      minidumpDir: parsed.minidumpDir,
      folder,
      file,
      now,
    }),
  };
}

module.exports = {
  CRASH_CONTROL_KEY,
  CRASH_TIMEOUT_MS,
  DUMP_TYPES,
  parseRegNumber,
  expandPath,
  parseCrashControl,
  readDumpFolder,
  readDumpFile,
  formatAge,
  buildCrashDumpReport,
  crashDumpText,
  readCrashDumpCheck,
};
