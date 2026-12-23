'use strict';

// Read-only memory check. It asks Windows for the memory sticks and the
// memory slots, keeps the size, type, speed, channel and slot of each stick
// and turns them into plain lines. Nothing is written, no admin rights are
// needed and no network call is made.

const { execFile } = require('node:child_process');

const QUERY_TIMEOUT_MS = 20000;
const ROW_LIMIT = 8;
const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

// One PowerShell call reads the sticks and the slot array, then prints one
// small JSON object. The window stays hidden and the timeout caps the read.
const MEMORY_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  '$modules = @(Get-CimInstance Win32_PhysicalMemory | Select-Object Capacity, Speed, ConfiguredClockSpeed, SMBIOSMemoryType, MemoryType, FormFactor, DeviceLocator, BankLabel, Manufacturer, PartNumber)',
  '$array = @(Get-CimInstance Win32_PhysicalMemoryArray | Select-Object MemoryDevices, MaxCapacityEx)',
  '@{ modules = $modules; array = $array } | ConvertTo-Json -Compress -Depth 4',
].join('\r\n');

// SMBIOS type 17 memory type values. Windows reports DDR4 and newer in
// SMBIOSMemoryType, so that field is read first and MemoryType is the fallback.
const TYPE_NAMES = Object.freeze({
  20: 'DDR',
  21: 'DDR2',
  22: 'DDR2 FB-DIMM',
  24: 'DDR3',
  25: 'FBD2',
  26: 'DDR4',
  27: 'LPDDR',
  28: 'LPDDR2',
  29: 'LPDDR3',
  30: 'LPDDR4',
  34: 'DDR5',
  35: 'LPDDR5',
});

const FORM_NAMES = Object.freeze({
  8: 'DIMM',
  12: 'SODIMM',
  13: 'SRIMM',
  24: 'FBDIMM',
});

function runPowerShell(script = MEMORY_SCRIPT, timeoutMs = QUERY_TIMEOUT_MS) {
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

function formatSize(bytes) {
  const number = Number(bytes);
  if (!Number.isFinite(number) || number <= 0) return '';
  if (number >= GB) return `${Math.round((number / GB) * 10) / 10} GB`;
  return `${Math.round(number / MB)} MB`;
}

function formatSpeed(mhz) {
  const number = toNumber(mhz);
  return number > 0 ? `${Math.round(number)} MT/s` : '';
}

function typeName(item) {
  const smbios = toNumber(item.SMBIOSMemoryType);
  if (TYPE_NAMES[smbios]) return TYPE_NAMES[smbios];
  const cim = toNumber(item.MemoryType);
  if (TYPE_NAMES[cim]) return TYPE_NAMES[cim];
  return '';
}

function formName(item) {
  return FORM_NAMES[toNumber(item.FormFactor)] || '';
}

function channelKey(bankLabel) {
  const match = cleanText(bankLabel).match(/channel\s*([a-z0-9]+)/i);
  return match ? match[1].toUpperCase() : '';
}

function makerPart(maker, part) {
  return [maker, part].filter(Boolean).join(' ').trim();
}

function parseMemoryJson(stdout) {
  const text = String(stdout || '').replace(/^\uFEFF/, '').trim();
  if (!text) return { modules: [], array: null };
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Windows returned an invalid memory list.');
  }
  if (!parsed || typeof parsed !== 'object') return { modules: [], array: null };
  const modules = Array.isArray(parsed.modules) ? parsed.modules : parsed.modules ? [parsed.modules] : [];
  const array = Array.isArray(parsed.array) ? parsed.array[0] : parsed.array;
  return { modules, array: array && typeof array === 'object' ? array : null };
}

function parseModules(stdout) {
  const { modules, array } = parseMemoryJson(stdout);
  const rows = [];
  for (const item of modules) {
    if (!item || typeof item !== 'object') continue;
    const capacityBytes = toNumber(item.Capacity);
    if (!capacityBytes) continue;
    const ratedSpeed = toNumber(item.Speed);
    const configuredSpeed = toNumber(item.ConfiguredClockSpeed);
    const channel = cleanText(item.BankLabel).slice(0, 40);
    const slot = cleanText(item.DeviceLocator).slice(0, 40);
    const maker = cleanText(item.Manufacturer);
    const part = cleanText(item.PartNumber).slice(0, 60);
    rows.push({
      capacityBytes,
      sizeText: formatSize(capacityBytes),
      type: typeName(item),
      form: formName(item),
      ratedSpeed,
      configuredSpeed,
      speed: configuredSpeed || ratedSpeed,
      channel,
      channelKey: channelKey(channel),
      slot,
      maker: /^unknown$/i.test(maker) ? '' : maker.slice(0, 40),
      part,
    });
  }
  rows.sort((left, right) => (
    left.channel.localeCompare(right.channel)
    || left.slot.localeCompare(right.slot)
    || right.capacityBytes - left.capacityBytes
  ));
  const slotsTotal = array ? Math.floor(toNumber(array.MemoryDevices)) : 0;
  const maxBytes = array ? toNumber(array.MaxCapacityEx) * 1024 : 0;
  return { rows, slotsTotal, maxBytes };
}

function channelText(count) {
  if (count === 1) return 'single channel';
  if (count === 2) return 'dual channel';
  if (count === 3) return 'triple channel';
  if (count === 4) return 'quad channel';
  if (count > 4) return `${count} channels`;
  return '';
}

function moduleRow(row) {
  const name = makerPart(row.maker, row.part);
  const kind = [row.type, row.form].filter(Boolean).join(' ');
  const speedText = formatSpeed(row.speed);
  const slow = row.configuredSpeed > 0 && row.ratedSpeed > 0 && row.configuredSpeed < row.ratedSpeed;
  return {
    title: [row.sizeText, kind].filter(Boolean).join(' · '),
    meta: [row.channel, row.slot, name].filter(Boolean).join(' · '),
    state: speedText || '—',
    speedText,
    slow,
    text: [row.sizeText, kind, speedText, row.channel, row.slot, name].filter(Boolean).join(' · '),
  };
}

function memorySummary(report) {
  if (!report.total) return 'no memory sticks were found.';
  const parts = [`${report.totalText} of memory`, `${report.total} ${report.total === 1 ? 'stick' : 'sticks'}`];
  if (report.speedText) {
    if (report.slow) parts.push(`running at ${report.speedText} (rated ${report.ratedText})`);
    else parts.push(report.speedText);
  }
  if (report.channelText) parts.push(report.channelText);
  if (report.slotsText) parts.push(`${report.slotsText} slots used`);
  return `${parts.join(' · ')}.`;
}

function memoryDetail(report) {
  const parts = ['read from the Windows memory records'];
  if (report.slow) parts.push('running below the rated speed');
  if (report.sharedChannel) parts.push(`${report.total} sticks share one channel`);
  if (report.slotsText) parts.push(`${report.slotsText} slots used`);
  if (report.maxText) parts.push(`max ${report.maxText}`);
  parts.push('read-only. nothing is changed.');
  return parts.join(' · ');
}

function memoryText(report) {
  const lines = ['Ezuryseth memory', report.summary, report.detail];
  for (const row of report.rows) lines.push(row.text);
  return lines.join('\n');
}

function buildMemoryReport(stdout, { limit = ROW_LIMIT } = {}) {
  const { rows: modules, slotsTotal, maxBytes } = parseModules(stdout);
  const rowLimit = Math.max(1, Number(limit) || ROW_LIMIT);
  const total = modules.length;
  const totalBytes = modules.reduce((sum, row) => sum + row.capacityBytes, 0);
  const totalText = formatSize(totalBytes);
  const configured = modules.map((row) => row.configuredSpeed).filter((value) => value > 0);
  const rated = modules.map((row) => row.ratedSpeed).filter((value) => value > 0);
  const speed = configured.length ? Math.min(...configured) : (rated.length ? Math.min(...rated) : 0);
  const ratedSpeed = rated.length ? Math.max(...rated) : 0;
  const speedText = formatSpeed(speed);
  const ratedText = formatSpeed(ratedSpeed);
  const slow = modules.some((row) => row.configuredSpeed > 0 && row.ratedSpeed > 0 && row.configuredSpeed < row.ratedSpeed);
  const channels = new Set(modules.map((row) => row.channelKey).filter(Boolean));
  const channelCount = channels.size;
  const sharedChannel = total >= 2 && channelCount === 1;
  const slotsText = slotsTotal >= total && slotsTotal > 0 ? `${total} of ${slotsTotal}` : '';
  const maxText = maxBytes > 0 ? formatSize(maxBytes) : '';
  const report = {
    rows: modules.slice(0, rowLimit).map(moduleRow),
    total,
    totalBytes,
    totalText,
    speed,
    speedText,
    ratedSpeed,
    ratedText,
    slow,
    channels: channelCount,
    channelText: channelText(channelCount),
    sharedChannel,
    slotsUsed: total,
    slotsTotal,
    slotsText,
    maxText,
    tone: slow || sharedChannel ? 'warn' : 'ok',
    stats: {
      total: total ? totalText : '—',
      sticks: total ? String(total) : '—',
      speed: total ? (speedText || '—') : '—',
      slots: total && slotsText ? slotsText : '—',
    },
  };
  report.summary = memorySummary(report);
  report.detail = memoryDetail(report);
  report.text = memoryText(report);
  return report;
}

async function readMemoryInfo({ platform = process.platform, runner = runPowerShell } = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      rows: [],
      total: 0,
      totalBytes: 0,
      totalText: '',
      speed: 0,
      speedText: '',
      ratedSpeed: 0,
      ratedText: '',
      slow: false,
      channels: 0,
      channelText: '',
      sharedChannel: false,
      slotsUsed: 0,
      slotsTotal: 0,
      slotsText: '',
      maxText: '',
      tone: 'ok',
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
      stats: { total: '—', sticks: '—', speed: '—', slots: '—' },
    };
  }
  const stdout = await runner();
  return { available: true, readable: true, ...buildMemoryReport(stdout) };
}

module.exports = {
  MEMORY_SCRIPT,
  QUERY_TIMEOUT_MS,
  ROW_LIMIT,
  TYPE_NAMES,
  FORM_NAMES,
  formatSize,
  formatSpeed,
  parseMemoryJson,
  parseModules,
  buildMemoryReport,
  memoryText,
  readMemoryInfo,
};
