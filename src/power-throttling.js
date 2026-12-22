'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { REGISTRY_TWEAKS, runProcess } = require('./system-tweaks');
const { isMissingRegistryValue } = require('./registry-result');

const BACKUP_VERSION = 1;
const POWER_THROTTLING = REGISTRY_TWEAKS.find((tweak) => tweak.id === 'power-throttling');
if (!POWER_THROTTLING) {
  throw new Error('The power-throttling registry definition is missing.');
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseRegistryValue(stdout, name) {
  const pattern = new RegExp(
    `^\\s*${escapeRegExp(name)}\\s+(REG_[A-Z0-9_]+)\\s+(.*)$`,
    'mi'
  );
  const match = String(stdout || '').match(pattern);
  if (!match) return null;
  return { type: match[1].toUpperCase(), data: match[2].trim() };
}

function isValidBackup(value) {
  return Boolean(
    value &&
      value.version === BACKUP_VERSION &&
      typeof value.createdAt === 'string' &&
      value.key === POWER_THROTTLING.key &&
      value.name === POWER_THROTTLING.name &&
      typeof value.type === 'string' &&
      typeof value.exists === 'boolean' &&
      (value.exists ? typeof value.data === 'string' : value.data === null)
  );
}

function readBackupFile(filePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return isValidBackup(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readPowerThrottlingBackup(filePath) {
  if (!filePath) return { available: false };
  const backup = readBackupFile(filePath);
  if (!backup) return { available: false };
  return {
    available: true,
    createdAt: backup.createdAt,
    exists: backup.exists,
    type: backup.type,
    data: backup.data,
  };
}

function writeBackupFile(filePath, backup) {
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

function clearBackupFile(filePath) {
  try {
    fs.unlinkSync(filePath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function readCurrent(runner) {
  const result = await runner('reg', [
    'query',
    POWER_THROTTLING.key,
    '/v',
    POWER_THROTTLING.name,
  ]);
  const parsed = result.ok ? parseRegistryValue(result.stdout, POWER_THROTTLING.name) : null;
  return {
    exists: Boolean(parsed),
    type: parsed ? parsed.type : POWER_THROTTLING.type,
    data: parsed ? parsed.data : null,
    active: parsed ? Number(parsed.data) !== 0 : false,
  };
}

async function readPowerThrottlingState({
  statePath = null,
  runner = runProcess,
  now = new Date(),
} = {}) {
  const current = await readCurrent(runner);
  return {
    available: true,
    target: {
      key: POWER_THROTTLING.key,
      name: POWER_THROTTLING.name,
    },
    current,
    backup: readPowerThrottlingBackup(statePath),
    checkedAt: new Date(now).toISOString(),
  };
}

async function applyPowerThrottling({
  statePath,
  isAdmin = false,
  runner = runProcess,
  now = new Date(),
} = {}) {
  if (!statePath) throw new Error('A power-throttling backup path is required.');
  if (!isAdmin) {
    throw new Error(
      'Administrator rights are required to change power throttling. Click Elevate and try again.'
    );
  }
  if (readBackupFile(statePath)) {
    throw new Error(
      'A saved power-throttling backup already exists. Restore it before applying again.'
    );
  }

  const current = await readCurrent(runner);
  if (current.active) {
    throw new Error('Power throttling is already disabled system-wide.');
  }

  writeBackupFile(statePath, {
    version: BACKUP_VERSION,
    createdAt: new Date(now).toISOString(),
    key: POWER_THROTTLING.key,
    name: POWER_THROTTLING.name,
    type: current.type,
    exists: current.exists,
    data: current.data,
  });

  const result = await runner('reg', [
    'add',
    POWER_THROTTLING.key,
    '/v',
    POWER_THROTTLING.name,
    '/t',
    'REG_DWORD',
    '/d',
    '1',
    '/f',
  ]);
  if (!result.ok) {
    clearBackupFile(statePath);
    throw new Error(
      `Windows could not disable power throttling. ${
        String(result.stderr || '').trim() || 'Run as administrator and try again.'
      }`
    );
  }

  return {
    applied: true,
    current: await readCurrent(runner),
    backup: readPowerThrottlingBackup(statePath),
  };
}

async function restorePowerThrottling({
  statePath,
  isAdmin = false,
  runner = runProcess,
} = {}) {
  if (!statePath) throw new Error('A power-throttling backup path is required.');
  if (!isAdmin) {
    throw new Error(
      'Administrator rights are required to restore power throttling. Click Elevate and try again.'
    );
  }

  const backup = readBackupFile(statePath);
  if (!backup) throw new Error('No saved power-throttling backup is available.');

  const result = backup.exists
    ? await runner('reg', [
        'add',
        backup.key,
        '/v',
        backup.name,
        '/t',
        backup.type,
        '/d',
        backup.data,
        '/f',
      ])
    : await runner('reg', ['delete', backup.key, '/v', backup.name, '/f']);
  if (!result.ok && !isMissingRegistryValue(result)) {
    throw new Error(
      `Windows could not restore power throttling. ${
        String(result.stderr || '').trim() || 'Run as administrator and try again.'
      }`
    );
  }

  clearBackupFile(statePath);

  return {
    restored: true,
    removed: !backup.exists,
    current: await readCurrent(runner),
    backup: readPowerThrottlingBackup(statePath),
  };
}

module.exports = {
  BACKUP_VERSION,
  POWER_THROTTLING,
  applyPowerThrottling,
  readPowerThrottlingBackup,
  readPowerThrottlingState,
  restorePowerThrottling,
};
