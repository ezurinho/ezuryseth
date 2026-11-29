'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const BACKUP_VERSION = 1;
const USB_SUBGROUP = '2a737441-1930-4402-8d77-b2bebba308a3';
const USB_SELECTIVE_SUSPEND = '48e6b7a6-50f5-4782-a5d4-53bb8f07e226';
const PCIE_SUBGROUP = '501a4d13-42af-4429-9fd1-a8218c268e20';
const PCIE_LINK_STATE = 'ee12f906-d277-404b-b6da-e5fa1a576df5';

const POWER_TARGETS = Object.freeze([
  Object.freeze({
    id: 'usb-selective-suspend',
    title: 'USB selective suspend',
    subgroup: USB_SUBGROUP,
    setting: USB_SELECTIVE_SUSPEND,
    labels: Object.freeze({ 0: 'Disabled', 1: 'Enabled' }),
    detail:
      'Windows suspends idle USB devices when this is enabled. Disabling it applies to both AC and DC power.',
  }),
  Object.freeze({
    id: 'pcie-link-state',
    title: 'PCIe link state power management',
    subgroup: PCIE_SUBGROUP,
    setting: PCIE_LINK_STATE,
    labels: Object.freeze({ 0: 'Off', 1: 'Moderate', 2: 'Maximum' }),
    detail:
      'Off disables PCIe link-state power saving. It may increase idle power and heat; it does not change the GPU driver.',
  }),
]);

function runProcess(command, args) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 },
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

function parseActiveScheme(stdout) {
  const match = String(stdout || '').match(
    /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s*(?:\((.*)\))?/i
  );
  if (!match) {
    throw new Error('Windows did not return a readable active power plan.');
  }
  return {
    guid: match[1].toLowerCase(),
    name: (match[2] || '').trim(),
  };
}

function parsePowerQuery(stdout) {
  // powercfg output is localized, so read the two final hex indices instead of
  // relying on English labels. The AC and DC current values are always last.
  const values = [...String(stdout || '').matchAll(/0x([0-9a-f]{1,8})/gi)].map((match) =>
    Number.parseInt(match[1], 16)
  );
  if (values.length < 2 || values.some((value) => !Number.isInteger(value))) {
    throw new Error('Windows did not return readable AC/DC power indices.');
  }
  return {
    ac: values[values.length - 2],
    dc: values[values.length - 1],
  };
}

function labelFor(target, value) {
  return target.labels[value] || `Value ${value}`;
}

function buildPowerItems(data = {}) {
  const settings = Array.isArray(data.settings) ? data.settings : [];
  return settings.map((setting) => {
    const target = POWER_TARGETS.find((entry) => entry.id === setting.id);
    return {
      id: setting.id,
      title: setting.title,
      value: `AC ${setting.acLabel} · DC ${setting.dcLabel}`,
      state: setting.ac === 0 && setting.dc === 0 ? 'ok' : 'info',
      detail: target?.detail || '',
    };
  });
}

function isValidGuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    String(value || '')
  );
}

function isValidPowerIndex(value) {
  return Number.isInteger(value) && value >= 0 && value <= 0xffff;
}

function isValidBackup(value) {
  if (
    !value ||
    value.version !== BACKUP_VERSION ||
    typeof value.createdAt !== 'string' ||
    !value.scheme ||
    !isValidGuid(value.scheme.guid) ||
    typeof value.scheme.name !== 'string' ||
    !Array.isArray(value.entries)
  ) {
    return false;
  }

  const ids = new Set();
  for (const entry of value.entries) {
    if (
      !entry ||
      !POWER_TARGETS.some((target) => target.id === entry.id) ||
      !isValidPowerIndex(entry.ac) ||
      !isValidPowerIndex(entry.dc)
    ) {
      return false;
    }
    ids.add(entry.id);
  }
  return ids.size === POWER_TARGETS.length;
}

function readPowerBackupFile(filePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return isValidBackup(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readPowerBackup(filePath) {
  if (!filePath) return { available: false };
  const backup = readPowerBackupFile(filePath);
  if (!backup) return { available: false };
  return {
    available: true,
    createdAt: backup.createdAt,
    scheme: backup.scheme,
    count: backup.entries.length,
  };
}

function writePowerBackup(filePath, backup) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(backup, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  try {
    fs.renameSync(temporary, filePath);
  } catch (error) {
    try {
      fs.unlinkSync(temporary);
    } catch {
      // Best effort cleanup of the temporary backup.
    }
    throw error;
  }
}

function clearPowerBackup(filePath) {
  try {
    fs.unlinkSync(filePath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function readActiveScheme(runner) {
  const result = await runner('powercfg', ['/getactivescheme']);
  if (!result.ok) {
    throw new Error(
      `Windows could not read the active power plan. ${
        firstLine(result.stderr) || 'Run as administrator and try again.'
      }`
    );
  }
  return parseActiveScheme(result.stdout);
}

async function readPowerTweaksState({
  runner = runProcess,
  statePath = null,
  now = new Date(),
} = {}) {
  const scheme = await readActiveScheme(runner);
  const settings = [];

  for (const target of POWER_TARGETS) {
    const result = await runner('powercfg', [
      '/query',
      scheme.guid,
      target.subgroup,
      target.setting,
    ]);
    if (!result.ok) {
      throw new Error(
        `Windows could not read ${target.title}. ${
          firstLine(result.stderr) || 'Run as administrator and try again.'
        }`
      );
    }
    const indices = parsePowerQuery(result.stdout);
    settings.push({
      id: target.id,
      title: target.title,
      ac: indices.ac,
      dc: indices.dc,
      acLabel: labelFor(target, indices.ac),
      dcLabel: labelFor(target, indices.dc),
    });
  }

  return {
    available: true,
    scheme,
    settings,
    items: buildPowerItems({ settings }),
    backup: readPowerBackup(statePath),
    checkedAt: new Date(now).toISOString(),
  };
}

async function applyPowerTweaks({
  isAdmin = false,
  statePath,
  runner = runProcess,
  now = new Date(),
} = {}) {
  if (!statePath) throw new Error('A power backup path is required.');
  if (!isAdmin) {
    throw new Error(
      'Administrator rights are required to change USB/PCIe power settings. Click Elevate and try again.'
    );
  }
  if (readPowerBackupFile(statePath)) {
    throw new Error(
      'A saved USB/PCIe power backup already exists. Restore it before applying again.'
    );
  }

  const current = await readPowerTweaksState({ runner, now });
  const entries = current.settings.map((setting) => {
    const target = POWER_TARGETS.find((entry) => entry.id === setting.id);
    return {
      id: setting.id,
      ac: setting.ac,
      dc: setting.dc,
      subgroup: target.subgroup,
      setting: target.setting,
    };
  });

  writePowerBackup(statePath, {
    version: BACKUP_VERSION,
    createdAt: new Date(now).toISOString(),
    scheme: current.scheme,
    entries: entries.map(({ subgroup: _subgroup, setting: _setting, ...entry }) => entry),
  });

  const changed = [];
  const failed = [];
  for (const entry of entries) {
    const ac = await runner('powercfg', [
      '/setacvalueindex',
      current.scheme.guid,
      entry.subgroup,
      entry.setting,
      '0',
    ]);
    const dc = await runner('powercfg', [
      '/setdcvalueindex',
      current.scheme.guid,
      entry.subgroup,
      entry.setting,
      '0',
    ]);
    if (ac.ok || dc.ok) changed.push(entry.id);
    if (!ac.ok || !dc.ok) failed.push(entry.id);
  }

  if (changed.length) {
    const refresh = await runner('powercfg', ['/setactive', current.scheme.guid]);
    if (!refresh.ok) failed.push('active-plan');
  }

  return {
    changed,
    failed,
    scheme: current.scheme,
    backup: readPowerBackup(statePath),
  };
}

async function restorePowerTweaks({
  isAdmin = false,
  statePath,
  runner = runProcess,
} = {}) {
  if (!statePath) throw new Error('A power backup path is required.');
  if (!isAdmin) {
    throw new Error(
      'Administrator rights are required to restore USB/PCIe power settings. Click Elevate and try again.'
    );
  }

  const backup = readPowerBackupFile(statePath);
  if (!backup) throw new Error('No saved USB/PCIe power backup is available.');

  const active = await readActiveScheme(runner);
  const restored = [];
  const failed = [];
  for (const entry of backup.entries) {
    const target = POWER_TARGETS.find((candidate) => candidate.id === entry.id);
    const ac = await runner('powercfg', [
      '/setacvalueindex',
      active.guid,
      target.subgroup,
      target.setting,
      String(entry.ac),
    ]);
    const dc = await runner('powercfg', [
      '/setdcvalueindex',
      active.guid,
      target.subgroup,
      target.setting,
      String(entry.dc),
    ]);
    if (ac.ok && dc.ok) restored.push(entry.id);
    else failed.push(entry.id);
  }

  if (restored.length) {
    const refresh = await runner('powercfg', ['/setactive', active.guid]);
    if (!refresh.ok) failed.push('active-plan');
  }

  if (!failed.length && restored.length) clearPowerBackup(statePath);

  return {
    restored: restored.length,
    failed,
    scheme: active,
    schemeChanged: active.guid !== backup.scheme.guid,
    backup: readPowerBackup(statePath),
  };
}

module.exports = {
  BACKUP_VERSION,
  PCIE_LINK_STATE,
  PCIE_SUBGROUP,
  POWER_TARGETS,
  USB_SELECTIVE_SUSPEND,
  USB_SUBGROUP,
  applyPowerTweaks,
  buildPowerItems,
  parseActiveScheme,
  parsePowerQuery,
  readPowerBackup,
  readPowerTweaksState,
  restorePowerTweaks,
};
