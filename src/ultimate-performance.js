'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { runProcess } = require('./system-tweaks');

const BACKUP_VERSION = 1;
const STATE_FILE_NAME = 'ultimate-performance-backup.json';
const ULTIMATE_TEMPLATE_GUID = 'e9a42b02-d5df-448d-aa00-03f14749eb61';
const GUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function isValidGuid(value) {
  return GUID_PATTERN.test(String(value || ''));
}

function isValidScheme(value) {
  return Boolean(
    value &&
      isValidGuid(value.guid) &&
      typeof value.name === 'string'
  );
}

function parseSchemes(stdout) {
  const schemes = [];
  const seen = new Set();
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const guidMatch = line.match(GUID_PATTERN);
    if (!guidMatch) continue;
    const guid = guidMatch[0].toLowerCase();
    if (seen.has(guid)) continue;
    seen.add(guid);
    const nameMatch = line.match(/\(([^)]*)\)/);
    schemes.push({
      guid,
      name: (nameMatch ? nameMatch[1] : '').trim(),
    });
  }
  return schemes;
}

function parseActiveScheme(stdout) {
  const scheme = parseSchemes(stdout)[0];
  if (!scheme) {
    throw new Error('Windows did not return a readable active power plan.');
  }
  return scheme;
}

function isValidBackup(value) {
  return Boolean(
    value &&
      value.version === BACKUP_VERSION &&
      typeof value.createdAt === 'string' &&
      isValidScheme(value.previous) &&
      (value.created === null || isValidScheme(value.created)) &&
      typeof value.templateExisted === 'boolean'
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

function readUltimatePerformanceBackup(filePath) {
  if (!filePath) return { available: false };
  const backup = readBackupFile(filePath);
  if (!backup) return { available: false };
  return {
    available: true,
    createdAt: backup.createdAt,
    previous: backup.previous,
    created: backup.created,
    templateExisted: backup.templateExisted,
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

async function readSchemes(runner) {
  const [activeResult, listResult] = await Promise.all([
    runner('powercfg', ['/getactivescheme']),
    runner('powercfg', ['/list']),
  ]);
  if (!activeResult.ok) {
    throw new Error(
      `Windows could not read the active power plan. ${
        String(activeResult.stderr || '').trim() || 'Run powercfg /getactivescheme and try again.'
      }`
    );
  }
  if (!listResult.ok) {
    throw new Error(
      `Windows could not list the installed power plans. ${
        String(listResult.stderr || '').trim() || 'Run powercfg /list and try again.'
      }`
    );
  }
  const active = parseActiveScheme(activeResult.stdout);
  const schemes = parseSchemes(listResult.stdout);
  if (!schemes.length) {
    throw new Error('Windows returned an empty power-plan list.');
  }
  return { active, schemes };
}

async function readUltimatePerformanceState({
  statePath = null,
  runner = runProcess,
  now = new Date(),
} = {}) {
  const { active, schemes } = await readSchemes(runner);
  const backup = readBackupFile(statePath);
  const template = schemes.find((scheme) => scheme.guid === ULTIMATE_TEMPLATE_GUID) || null;
  const created = backup?.created
    ? schemes.find((scheme) => scheme.guid === backup.created.guid) || null
    : null;
  const ultimate = template || created || null;

  return {
    available: true,
    active,
    ultimate,
    isActive: Boolean(ultimate && ultimate.guid === active.guid),
    templateGuid: ULTIMATE_TEMPLATE_GUID,
    backup: readUltimatePerformanceBackup(statePath),
    checkedAt: new Date(now).toISOString(),
  };
}

async function applyUltimatePerformance({
  statePath,
  isAdmin = false,
  runner = runProcess,
  now = new Date(),
} = {}) {
  if (!statePath) throw new Error('An Ultimate Performance backup path is required.');
  if (!isAdmin) {
    throw new Error(
      'Administrator rights are required to change the power plan. Click Elevate and try again.'
    );
  }
  if (readBackupFile(statePath)) {
    throw new Error(
      'A saved Ultimate Performance backup already exists. Restore it before applying again.'
    );
  }

  const { active, schemes } = await readSchemes(runner);
  const template = schemes.find((scheme) => scheme.guid === ULTIMATE_TEMPLATE_GUID) || null;
  if (template && active.guid === template.guid) {
    return {
      ...(await readUltimatePerformanceState({ statePath, runner, now })),
      applied: false,
      already: true,
      created: false,
    };
  }

  let ultimate = template;
  let createdScheme = null;
  if (!ultimate) {
    const duplicated = await runner('powercfg', [
      '-duplicatescheme',
      ULTIMATE_TEMPLATE_GUID,
    ]);
    if (!duplicated.ok) {
      throw new Error(
        `Windows could not add the Ultimate Performance plan. ${
          String(duplicated.stderr || '').trim() || 'This edition may not expose the template.'
        }`
      );
    }
    createdScheme = parseSchemes(duplicated.stdout)[0] || null;
    if (!createdScheme) {
      throw new Error('Windows added a plan but did not return its GUID.');
    }
    ultimate = createdScheme;
  }

  const backup = {
    version: BACKUP_VERSION,
    createdAt: new Date(now).toISOString(),
    previous: { guid: active.guid, name: active.name },
    created: createdScheme
      ? { guid: createdScheme.guid, name: createdScheme.name }
      : null,
    templateExisted: Boolean(template),
  };

  try {
    writeBackupFile(statePath, backup);
  } catch (error) {
    if (createdScheme) {
      await runner('powercfg', ['/delete', createdScheme.guid]);
    }
    throw error;
  }

  const activated = await runner('powercfg', ['/setactive', ultimate.guid]);
  if (!activated.ok) {
    if (createdScheme) {
      await runner('powercfg', ['/delete', createdScheme.guid]);
    }
    clearBackupFile(statePath);
    throw new Error(
      `Windows could not activate Ultimate Performance. ${
        String(activated.stderr || '').trim() || 'Run as administrator and try again.'
      }`
    );
  }

  return {
    ...(await readUltimatePerformanceState({ statePath, runner, now })),
    applied: true,
    already: false,
    created: Boolean(createdScheme),
  };
}

async function restoreUltimatePerformance({
  statePath,
  isAdmin = false,
  runner = runProcess,
  now = new Date(),
} = {}) {
  if (!statePath) throw new Error('An Ultimate Performance backup path is required.');
  if (!isAdmin) {
    throw new Error(
      'Administrator rights are required to restore the power plan. Click Elevate and try again.'
    );
  }

  const backup = readBackupFile(statePath);
  if (!backup) throw new Error('No saved Ultimate Performance backup is available.');

  const activated = await runner('powercfg', ['/setactive', backup.previous.guid]);
  if (!activated.ok) {
    throw new Error(
      `Windows could not restore the previous power plan. ${
        String(activated.stderr || '').trim() || 'Run as administrator and try again.'
      }`
    );
  }

  let deleted = false;
  let deleteError = '';
  if (backup.created && !backup.templateExisted) {
    const removed = await runner('powercfg', ['/delete', backup.created.guid]);
    if (removed.ok) {
      deleted = true;
    } else {
      deleteError =
        String(removed.stderr || '').trim() ||
        'The previous plan was restored, but Windows did not delete the plan Ezuryseth created.';
    }
  }

  if (!deleteError) clearBackupFile(statePath);

  return {
    restored: true,
    deleted,
    deleteError,
    ...(await readUltimatePerformanceState({ statePath, runner, now })),
  };
}

module.exports = {
  BACKUP_VERSION,
  STATE_FILE_NAME,
  ULTIMATE_TEMPLATE_GUID,
  applyUltimatePerformance,
  parseActiveScheme,
  parseSchemes,
  readUltimatePerformanceBackup,
  readUltimatePerformanceState,
  restoreUltimatePerformance,
};
