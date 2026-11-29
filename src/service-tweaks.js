'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const STATE_VERSION = 1;
const STATE_FILE_NAME = 'service-backup.json';

/*
 * Only optional services that do not own printing, Bluetooth, audio, search,
 * networking or Windows Update are eligible. Every change stores the original
 * start type first and Restore writes it back.
 */
const SERVICES = Object.freeze([
  {
    name: 'DiagTrack',
    label: 'Connected User Experiences and Telemetry',
    target: 'disabled',
    note: 'Stops telemetry collection. Windows Update and Defender still work.',
  },
  {
    name: 'dmwappushservice',
    label: 'WAP Push Message Routing',
    target: 'disabled',
    note: 'Device-management push routing is not used on a personal desktop.',
  },
  {
    name: 'DoSvc',
    label: 'Delivery Optimization',
    target: 'demand',
    note: 'Stops peer-to-peer uploads; Windows Update downloads directly.',
  },
  {
    name: 'Fax',
    label: 'Fax',
    target: 'demand',
    note: 'Starts only if you actually use the fax feature.',
  },
  {
    name: 'MapsBroker',
    label: 'Downloaded Maps Manager',
    target: 'demand',
    note: 'Starts only when the Maps app needs offline maps.',
  },
  {
    name: 'RetailDemo',
    label: 'Retail Demo Service',
    target: 'disabled',
    note: 'Store demo mode has no use on a personal PC.',
  },
]);

const START_TYPES = Object.freeze({
  0: 'boot',
  1: 'system',
  2: 'auto',
  3: 'demand',
  4: 'disabled',
});

const TARGET_START = Object.freeze({ auto: 2, demand: 3, disabled: 4 });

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

function serviceDefinition(name) {
  return SERVICES.find((service) => service.name === name) || null;
}

function parseServiceQuery(stdout) {
  const text = String(stdout || '');
  const nameMatch = text.match(/SERVICE_NAME\s*:\s*(\S+)/i);
  const startMatch = text.match(/START_TYPE\s*:\s*(\d)/i);
  if (!nameMatch || !startMatch) return { installed: false, startType: null };
  const startType = Number(startMatch[1]);
  return {
    installed: true,
    startType: Number.isInteger(startType) ? startType : null,
  };
}

function isValidBackup(value) {
  return Boolean(
    value &&
      value.version === STATE_VERSION &&
      typeof value.createdAt === 'string' &&
      Array.isArray(value.entries) &&
      value.entries.every(
        (entry) =>
          entry &&
          serviceDefinition(entry.name) &&
          Number.isInteger(entry.startType) &&
          entry.startType >= 0 &&
          entry.startType <= 4
      )
  );
}

function readServiceBackup(filePath) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('The service backup is unreadable. Remove service-backup.json and try again.');
  }
  if (!isValidBackup(parsed)) {
    throw new Error('The service backup is invalid. Remove service-backup.json and try again.');
  }
  return parsed;
}

function writeServiceBackup(filePath, backup) {
  if (!isValidBackup(backup)) throw new Error('Invalid service backup.');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(backup, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(temporary, filePath);
}

function clearServiceBackup(filePath) {
  try {
    fs.unlinkSync(filePath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function queryService(definition, runner) {
  const result = await runner('sc.exe', ['qc', definition.name]);
  return result.ok ? parseServiceQuery(result.stdout) : { installed: false, startType: null };
}

async function getServiceState({ statePath, runner = runProcess } = {}) {
  if (!statePath) throw new Error('Service tweaks need a state path.');
  const backup = readServiceBackup(statePath);
  const services = [];

  for (const definition of SERVICES) {
    const current = await queryService(definition, runner);
    const targetStart = TARGET_START[definition.target];
    services.push({
      name: definition.name,
      label: definition.label,
      note: definition.note,
      target: definition.target,
      installed: current.installed,
      startType: current.startType,
      startLabel: current.startType === null ? 'Unknown' : START_TYPES[current.startType],
      changed: current.installed && current.startType !== targetStart,
    });
  }

  return {
    services,
    backup: backup
      ? { available: true, createdAt: backup.createdAt, count: backup.entries.length }
      : { available: false, createdAt: null, count: 0 },
    requiresAdmin: true,
  };
}

async function applyServiceTweaks({
  statePath,
  isAdmin = false,
  runner = runProcess,
  now = () => new Date(),
} = {}) {
  if (!statePath) throw new Error('Service tweaks need a state path.');
  if (!isAdmin) {
    throw new Error('Administrator rights are required to change Windows services. Click Elevate and try again.');
  }

  let backup = readServiceBackup(statePath);
  if (!backup) {
    const entries = [];
    for (const definition of SERVICES) {
      const current = await queryService(definition, runner);
      if (!current.installed || current.startType === null) continue;
      entries.push({ name: definition.name, startType: current.startType });
    }
    if (entries.length) {
      backup = { version: STATE_VERSION, createdAt: now().toISOString(), entries };
      writeServiceBackup(statePath, backup);
    }
  }

  const changed = [];
  const already = [];
  const failed = [];

  for (const definition of SERVICES) {
    const current = await queryService(definition, runner);
    if (!current.installed || current.startType === null) continue;
    if (current.startType === TARGET_START[definition.target]) {
      already.push(definition.name);
      continue;
    }

    const result = await runner('sc.exe', [
      'config',
      definition.name,
      'start=',
      definition.target,
    ]);
    if (result.ok) changed.push(definition.name);
    else failed.push({ name: definition.name, error: result.stderr || 'Windows rejected the change.' });
  }

  return {
    ...(await getServiceState({ statePath, runner })),
    changed,
    already,
    failed,
  };
}

async function restoreServiceBackup({
  statePath,
  isAdmin = false,
  runner = runProcess,
} = {}) {
  if (!statePath) throw new Error('Service tweaks need a state path.');
  if (!isAdmin) {
    throw new Error('Administrator rights are required to restore Windows services. Click Elevate and try again.');
  }

  const backup = readServiceBackup(statePath);
  if (!backup) {
    return {
      ...(await getServiceState({ statePath, runner })),
      restored: 0,
      failed: [],
    };
  }

  let restored = 0;
  const failed = [];
  for (const entry of backup.entries) {
    const definition = serviceDefinition(entry.name);
    if (!definition) continue;
    const result = await runner('sc.exe', [
      'config',
      definition.name,
      'start=',
      START_TYPES[entry.startType],
    ]);
    if (result.ok) restored += 1;
    else failed.push({ name: entry.name, error: result.stderr || 'Windows rejected the change.' });
  }

  if (!failed.length) clearServiceBackup(statePath);

  return {
    ...(await getServiceState({ statePath, runner })),
    restored,
    failed,
  };
}

module.exports = {
  SERVICES,
  STATE_FILE_NAME,
  STATE_VERSION,
  applyServiceTweaks,
  clearServiceBackup,
  getServiceState,
  parseServiceQuery,
  readServiceBackup,
  restoreServiceBackup,
  writeServiceBackup,
};
