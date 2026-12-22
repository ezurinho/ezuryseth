'use strict';

const fs = require('node:fs');
const path = require('node:path');

// A staged record names a file the updater may later run. Only the two names
// the release builder makes are accepted, so a hand-edited state file cannot
// point the installer at some other executable.
const NAME_PATTERN = /^Ezuryseth-(Setup|Portable)-(\d+\.\d+\.\d+)\.exe$/;
const DIGEST_PATTERN = /^[0-9a-f]{64}$/;

function stagedName(version, portable) {
  return `Ezuryseth-${portable ? 'Portable' : 'Setup'}-${version}.exe`;
}

function isValidStagedUpdate(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (typeof value.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(value.version)) {
    return false;
  }
  if (typeof value.digest !== 'string' || !DIGEST_PATTERN.test(value.digest)) return false;
  if (value.bytes !== undefined && (!Number.isInteger(value.bytes) || value.bytes <= 0)) return false;
  if (typeof value.portable !== 'boolean') return false;
  if (typeof value.name !== 'string') return false;
  const match = value.name.match(NAME_PATTERN);
  if (!match) return false;
  if (match[2] !== value.version) return false;
  return (match[1] === 'Portable') === value.portable;
}

function stagedUpdatePath(value, { tempDirectory, portableExe } = {}) {
  if (!isValidStagedUpdate(value)) return null;
  if (value.portable) {
    return typeof portableExe === 'string' && portableExe ? `${portableExe}.new` : null;
  }
  if (typeof tempDirectory !== 'string' || !tempDirectory) return null;
  return path.join(tempDirectory, value.name);
}

function readStagedUpdate(filePath) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    return isValidStagedUpdate(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStagedUpdate(filePath, value) {
  if (!isValidStagedUpdate(value)) throw new Error('Invalid staged update record.');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(value, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(temporary, filePath);
  } catch (error) {
    try {
      fs.rmSync(temporary, { force: true });
    } catch {
      // The old record is still readable; nothing else to clean up.
    }
    throw error;
  }
  return true;
}

function clearStagedUpdate(filePath) {
  try {
    fs.rmSync(filePath, { force: true });
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  clearStagedUpdate,
  isValidStagedUpdate,
  readStagedUpdate,
  stagedName,
  stagedUpdatePath,
  writeStagedUpdate,
};
