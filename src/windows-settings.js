'use strict';

// Read-only Windows settings snapshot. It reads six settings: Fast Startup,
// hibernation, Storage Sense, reserved storage, the Windows Update pause and
// Windows activation. Nothing is written, no admin rights are needed and no
// network call is made.

const { execFile } = require('node:child_process');
const { isMissingRegistryValue } = require('./registry-result');

const REG_TIMEOUT_MS = 2500;
const ACTIVATION_TIMEOUT_MS = 12000;

const QUERIES = Object.freeze({
  fastStartup: { key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power', name: 'HiberbootEnabled' },
  hibernation: { key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power', name: 'HibernateEnabled' },
  storageSense: { key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\StorageSense\\Parameters\\StoragePolicy', name: '01' },
  reservedStorage: { key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\ReserveManager', name: 'ShippedWithReserves' },
  updatePause: { key: 'HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings', name: 'PauseUpdatesExpiryTime' },
});

const CHECK_ORDER = Object.freeze([
  'fast-startup',
  'hibernation',
  'storage-sense',
  'reserved-storage',
  'update-pause',
  'activation',
]);

const ACTIVATION_QUERY = [
  "$ErrorActionPreference = 'Stop'",
  "$items = @(Get-CimInstance -ClassName SoftwareLicensingProduct -Filter \"PartialProductKey IS NOT NULL AND ApplicationId='55c92734-d682-4d71-983e-d6ec3f16059f'\" | Select-Object Name, LicenseStatus)",
  'ConvertTo-Json -InputObject $items -Compress -Depth 3',
].join('\r\n');

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function runCommand(command, args) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      {
        windowsHide: true,
        timeout: command === 'reg' ? REG_TIMEOUT_MS : ACTIVATION_TIMEOUT_MS,
        maxBuffer: 128 * 1024,
      },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          stdout: String(stdout || ''),
          stderr: String(stderr || (error ? error.message : '')),
        });
      }
    );
  });
}

function parseRegValue(stdout, name) {
  const pattern = new RegExp(`^${escapeRegExp(name)}\\s+REG_[A-Z0-9_]+\\s*(.*)$`, 'i');
  for (const rawLine of String(stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.toLowerCase().startsWith(String(name).toLowerCase())) continue;
    const match = line.match(pattern);
    if (!match) continue;
    const data = match[1].trim();
    if (/^0x[0-9a-f]+$/i.test(data)) return Number.parseInt(data, 16);
    if (/^-?\d+$/.test(data)) return Number(data);
    return data;
  }
  return null;
}

async function queryValue(runner, { key, name }) {
  let result;
  try {
    result = await runner('reg', ['query', key, '/v', name]);
  } catch {
    return undefined;
  }
  if (result && result.ok) {
    const value = parseRegValue(result.stdout, name);
    return value === null ? undefined : value;
  }
  if (isMissingRegistryValue(result)) return null;
  return undefined;
}

function parseActivation(stdout) {
  const text = String(stdout || '').replace(/^\uFEFF/, '').trim();
  if (!text) return null;
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? [parsed] : [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const status = Number(item.LicenseStatus);
    if (Number.isInteger(status)) return status;
  }
  return null;
}

async function queryActivation(runner) {
  let result;
  try {
    result = await runner('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ACTIVATION_QUERY]);
  } catch {
    return undefined;
  }
  if (!result || !result.ok) return undefined;
  return parseActivation(result.stdout);
}

function onOffState(value, texts) {
  if (value === 1) return { state: 'on', stateText: 'on', guidance: texts.on };
  if (value === 0) return { state: 'off', stateText: 'off', guidance: texts.off };
  return { state: 'unknown', stateText: 'unknown', guidance: texts.unknown };
}

function fastStartupState(value) {
  return onOffState(value, {
    on: 'Fast Startup is on. Windows saves part of the startup state to start faster.',
    off: 'Fast Startup is off. Windows does a full start every time. Turn it on in Control Panel > Power Options > Choose what the power buttons do.',
    unknown: 'Fast Startup state could not be read. Open Control Panel > Power Options to check it.',
  });
}

function hibernationState(value) {
  return onOffState(value, {
    on: 'Hibernation is on. Windows can save open apps to the disk.',
    off: 'Hibernation is off. The hibernation file is not on the disk. Turn it on with powercfg /h on in an admin terminal.',
    unknown: 'Hibernation state could not be read. Open Control Panel > Power Options to check it.',
  });
}

function storageSenseState(value) {
  return onOffState(value, {
    on: 'Storage Sense is on. Windows can free space on its own.',
    off: 'Storage Sense is off. Turn it on in Settings > System > Storage > Storage Sense.',
    unknown: 'Storage Sense state could not be read. Open Settings > System > Storage to check it.',
  });
}

function reservedStorageState(value) {
  return onOffState(value, {
    on: 'Reserved storage is on. Windows keeps space for updates and system files.',
    off: 'Reserved storage is off. Updates need free space on the drive.',
    unknown: 'Reserved storage state could not be read. Open Settings > System > Storage to check it.',
  });
}

function pauseDate(value) {
  const text = String(value || '').trim();
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const time = Date.parse(text);
  if (!Number.isFinite(time)) return '';
  return new Date(time).toISOString().slice(0, 10);
}

function updatePauseState(value, now) {
  if (value === undefined) {
    return {
      state: 'unknown',
      stateText: 'unknown',
      guidance: 'Windows update pause could not be read. Open Settings > Windows Update to check it.',
    };
  }
  if (value === null) {
    return {
      state: 'on',
      stateText: 'on',
      guidance: 'Windows updates are on. Windows checks for updates as usual.',
    };
  }
  const date = pauseDate(value);
  const time = Date.parse(String(value));
  if (date && Number.isFinite(time) && time > now) {
    return {
      state: 'paused',
      stateText: `paused until ${date}`,
      guidance: `Windows updates are paused until ${date}. Resume them in Settings > Windows Update.`,
    };
  }
  return {
    state: 'on',
    stateText: 'on',
    guidance: 'Windows updates are on. Windows checks for updates as usual.',
  };
}

function activationState(value) {
  if (value === 1) {
    return { state: 'on', stateText: 'activated', guidance: 'Windows is activated.' };
  }
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
    return {
      state: 'off',
      stateText: 'not activated',
      guidance: 'Windows is not activated. Open Settings > System > Activation to fix it.',
    };
  }
  return {
    state: 'unknown',
    stateText: 'unknown',
    guidance: 'Windows activation state could not be read. Open Settings > System > Activation to check it.',
  };
}

function settingsSummary(report) {
  const total = report.rows.length;
  if (!total) return 'no Windows settings were read.';
  if (report.on === total) return `${total} settings · all on.`;
  const parts = [`${total} settings`];
  if (report.on) parts.push(`${report.on} on`);
  if (report.off) parts.push(`${report.off} off`);
  if (report.paused) parts.push(`${report.paused} paused`);
  if (report.notActivated) parts.push(`${report.notActivated} not activated`);
  if (report.unknown) parts.push(`${report.unknown} unknown`);
  return `${parts.join(' · ')}.`;
}

function settingsDetail(report) {
  const total = report.rows.length;
  return `read ${total} Windows ${total === 1 ? 'setting' : 'settings'} · read-only. nothing is changed.`;
}

function settingsText(report) {
  const lines = ['Ezuryseth Windows settings', report.summary, report.detail];
  for (const row of report.rows) {
    lines.push(`${row.label}: ${row.stateText} · ${row.guidance}`);
  }
  return lines.join('\n');
}

function buildSettingsReport(values = {}, { now = Date.now() } = {}) {
  const states = {
    'fast-startup': fastStartupState(values.fastStartup),
    hibernation: hibernationState(values.hibernation),
    'storage-sense': storageSenseState(values.storageSense),
    'reserved-storage': reservedStorageState(values.reservedStorage),
    'update-pause': updatePauseState(values.updatePause, now),
    activation: activationState(values.activation),
  };
  const labels = {
    'fast-startup': 'fast startup',
    hibernation: 'hibernation',
    'storage-sense': 'storage sense',
    'reserved-storage': 'reserved storage',
    'update-pause': 'windows updates',
    activation: 'windows activation',
  };
  const rows = CHECK_ORDER.map((id) => ({
    id,
    label: labels[id],
    state: states[id].state,
    stateText: states[id].stateText,
    guidance: states[id].guidance,
  }));
  const on = rows.filter((row) => row.state === 'on').length;
  const off = rows.filter((row) => row.state === 'off' && row.id !== 'activation').length;
  const notActivated = rows.filter((row) => row.id === 'activation' && row.state === 'off').length;
  const paused = rows.filter((row) => row.state === 'paused').length;
  const unknown = rows.filter((row) => row.state === 'unknown').length;
  const report = {
    rows,
    total: rows.length,
    on,
    off,
    paused,
    notActivated,
    unknown,
    tone: paused > 0 || notActivated > 0 ? 'warn' : 'ok',
  };
  report.summary = settingsSummary(report);
  report.detail = settingsDetail(report);
  report.text = settingsText(report);
  return report;
}

async function readWindowsSettings({ platform = process.platform, runner = runCommand, now = Date.now() } = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      rows: [],
      total: 0,
      on: 0,
      off: 0,
      paused: 0,
      notActivated: 0,
      unknown: 0,
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
      tone: 'ok',
    };
  }
  const [entries, activation] = await Promise.all([
    Promise.all(Object.entries(QUERIES).map(async ([id, query]) => [id, await queryValue(runner, query)])),
    queryActivation(runner),
  ]);
  const values = Object.fromEntries(entries);
  values.activation = activation;
  return { available: true, readable: true, ...buildSettingsReport(values, { now }) };
}

module.exports = {
  QUERIES,
  CHECK_ORDER,
  ACTIVATION_QUERY,
  parseRegValue,
  parseActivation,
  buildSettingsReport,
  settingsText,
  readWindowsSettings,
};
