'use strict';

// Read-only firmware check. It asks Windows for the board, the BIOS and the
// PC type, keeps the maker, model, version and BIOS date and turns them into
// plain lines. Nothing is written, no admin rights are needed and no network
// call is made.

const { execFile } = require('node:child_process');
const { parseDriverDate } = require('./driver-dates');

const QUERY_TIMEOUT_MS = 20000;
const OLD_YEARS = 3;
const YEAR_MS = 365.25 * 24 * 60 * 60 * 1000;

// One PowerShell call reads the BIOS, the board and the computer system, then
// prints one small JSON object. The window stays hidden and the timeout caps
// the read.
const FIRMWARE_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  '$bios = @(Get-CimInstance Win32_BIOS | Select-Object Manufacturer, SMBIOSBIOSVersion, ReleaseDate, Version)',
  '$board = @(Get-CimInstance Win32_BaseBoard | Select-Object Manufacturer, Product, Version)',
  '$system = @(Get-CimInstance Win32_ComputerSystem | Select-Object Manufacturer, Model, SystemFamily, PCSystemType, PCSystemTypeEx)',
  '@{ bios = $bios; board = $board; system = $system } | ConvertTo-Json -Compress -Depth 4',
].join('\r\n');

// PCSystemType and PCSystemTypeEx values from Win32_ComputerSystem.
const PC_TYPES = Object.freeze({
  1: 'desktop',
  2: 'laptop',
  3: 'workstation',
  4: 'server',
  5: 'server',
  6: 'appliance',
  7: 'server',
  8: 'tablet',
});

// Words that only pad a maker name, so the short name stays plain.
const MAKER_SUFFIXES = new Set([
  'co', 'ltd', 'llc', 'inc', 'corp', 'corporation', 'limited', 'international',
  'technology', 'technologies', 'computer', 'computers', 'gmbh', 'ag', 'sa', 'group',
]);

function runPowerShell(script = FIRMWARE_SCRIPT, timeoutMs = QUERY_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 256 * 1024 },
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

function shortMaker(value) {
  const words = cleanText(value).split(' ').filter(Boolean);
  while (words.length > 1) {
    const last = words[words.length - 1].toLowerCase().replace(/[^a-z]/g, '');
    if (!MAKER_SUFFIXES.has(last)) break;
    words.pop();
  }
  return words.join(' ').slice(0, 40);
}

function parseFirmwareJson(stdout) {
  const text = String(stdout || '').replace(/^\uFEFF/, '').trim();
  if (!text) return { bios: null, board: null, system: null };
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Windows returned an invalid firmware list.');
  }
  if (!parsed || typeof parsed !== 'object') return { bios: null, board: null, system: null };
  const first = (value) => {
    const item = Array.isArray(value) ? value[0] : value;
    return item && typeof item === 'object' ? item : null;
  };
  return { bios: first(parsed.bios), board: first(parsed.board), system: first(parsed.system) };
}

function parseFirmware(stdout) {
  const { bios, board, system } = parseFirmwareJson(stdout);
  const biosMaker = cleanText(bios && bios.Manufacturer).slice(0, 60);
  const biosVersion = (cleanText(bios && bios.SMBIOSBIOSVersion) || cleanText(bios && bios.Version)).slice(0, 40);
  const biosDate = parseDriverDate(bios && bios.ReleaseDate);
  const boardMaker = cleanText(board && board.Manufacturer).slice(0, 60);
  const boardModel = cleanText(board && board.Product).slice(0, 60);
  const boardVersion = cleanText(board && board.Version).slice(0, 20);
  const sysMaker = cleanText(system && system.Manufacturer).slice(0, 60);
  const sysModel = cleanText(system && system.Model).slice(0, 60);
  const family = cleanText(system && system.SystemFamily).slice(0, 40);
  const typeCode = toNumber(system && system.PCSystemTypeEx) || toNumber(system && system.PCSystemType);
  return {
    bios: { maker: biosMaker, makerShort: shortMaker(biosMaker), version: biosVersion, date: biosDate },
    board: { maker: boardMaker, makerShort: shortMaker(boardMaker), model: boardModel, version: boardVersion },
    system: { maker: sysMaker, makerShort: shortMaker(sysMaker), model: sysModel, family, type: PC_TYPES[typeCode] || '' },
  };
}

function ageYears(date, now) {
  const time = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(time)) return 0;
  return Math.max(0, Math.floor((now - time) / YEAR_MS));
}

function firmwareSummary(report) {
  const boardName = [report.board.makerShort, report.board.model].filter(Boolean).join(' ');
  const hasBios = Boolean(report.bios.version || report.bios.date);
  if (!boardName && !hasBios && !report.system.type) return 'no firmware records were found.';
  const parts = [];
  if (boardName) parts.push(`board ${boardName}`);
  if (hasBios) {
    const biosParts = [];
    if (report.bios.version) biosParts.push(`bios ${report.bios.version}`);
    if (report.bios.date) {
      const age = report.bios.old
        ? ` (${report.bios.ageYears} ${report.bios.ageYears === 1 ? 'year' : 'years'} old)`
        : '';
      const from = `from ${report.bios.date}${age}`;
      biosParts.push(report.bios.version ? from : `bios ${from}`);
    }
    parts.push(biosParts.join(' '));
  }
  if (report.system.type) parts.push(report.system.type);
  return `${parts.join(' · ')}.`;
}

function firmwareDetail(report) {
  const parts = ['read from the Windows firmware records'];
  if (report.bios.makerShort) parts.push(`bios by ${report.bios.makerShort}`);
  parts.push('read-only. nothing is changed.');
  return parts.join(' · ');
}

function firmwareRows(report) {
  const rows = [];
  const boardMeta = [report.board.maker, report.board.version ? `version ${report.board.version}` : ''].filter(Boolean).join(' · ');
  if (report.board.model || boardMeta) {
    rows.push({
      id: 'board',
      label: 'board',
      detail: boardMeta || 'the board maker is not named.',
      state: report.board.model || '—',
      old: false,
    });
  }
  const biosMeta = [report.bios.maker, report.bios.version ? `version ${report.bios.version}` : ''].filter(Boolean).join(' · ');
  if (report.bios.version || report.bios.date || biosMeta) {
    rows.push({
      id: 'bios',
      label: 'bios',
      detail: biosMeta || 'the bios maker is not named.',
      state: report.bios.date || '—',
      old: report.bios.old,
    });
  }
  const typeMeta = report.system.family
    ? `system family ${report.system.family}`
    : (report.system.model ? `model ${report.system.model}` : '');
  if (report.system.type || typeMeta) {
    rows.push({
      id: 'type',
      label: 'pc type',
      detail: typeMeta || 'the pc type is not named.',
      state: report.system.type || '—',
      old: false,
    });
  }
  return rows;
}

function firmwareText(report) {
  const lines = ['Ezuryseth firmware', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} · ${row.detail} · ${row.state}`);
  return lines.join('\n');
}

function buildFirmwareReport(stdout, { now = Date.now() } = {}) {
  const parsed = parseFirmware(stdout);
  const age = parsed.bios.date ? ageYears(parsed.bios.date, now) : 0;
  const old = Boolean(parsed.bios.date) && age >= OLD_YEARS;
  const report = {
    board: parsed.board,
    bios: { ...parsed.bios, ageYears: age, old },
    system: parsed.system,
    rows: [],
    tone: old ? 'warn' : 'ok',
    stats: {
      bios: parsed.bios.version || '—',
      biosDate: parsed.bios.date || '—',
      board: parsed.board.model || '—',
      type: parsed.system.type || '—',
    },
  };
  report.rows = firmwareRows(report);
  report.summary = firmwareSummary(report);
  report.detail = firmwareDetail(report);
  report.text = firmwareText(report);
  return report;
}

async function readFirmwareInfo({ platform = process.platform, runner = runPowerShell, now = Date.now() } = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      board: { maker: '', makerShort: '', model: '', version: '' },
      bios: { maker: '', makerShort: '', version: '', date: '', ageYears: 0, old: false },
      system: { maker: '', makerShort: '', model: '', family: '', type: '' },
      rows: [],
      tone: 'ok',
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
      stats: { bios: '—', biosDate: '—', board: '—', type: '—' },
    };
  }
  const stdout = await runner();
  return { available: true, readable: true, ...buildFirmwareReport(stdout, { now }) };
}

module.exports = {
  FIRMWARE_SCRIPT,
  QUERY_TIMEOUT_MS,
  OLD_YEARS,
  PC_TYPES,
  shortMaker,
  parseFirmwareJson,
  parseFirmware,
  buildFirmwareReport,
  firmwareText,
  readFirmwareInfo,
};
