'use strict';

// The version the packaged app runs must be the version this repo says it is.
// Electron reads `package.json` from inside `app.asar`, so a build made before a
// version bump keeps the old number even when the source tree is current.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function asarModule() {
  try {
    return require('@electron/asar');
  } catch (error) {
    throw new Error(
      `@electron/asar is not installed, so the packaged version cannot be read. Run "npm ci". (${error.message})`
    );
  }
}

function readPackagedVersion(asarPath) {
  if (!asarPath || !fs.existsSync(asarPath)) {
    throw new Error(`No packaged app at ${asarPath || '(empty path)'}. Run "npm run pack" first.`);
  }
  const raw = asarModule().extractFile(asarPath, 'package.json');
  let parsed;
  try {
    parsed = JSON.parse(raw.toString('utf8'));
  } catch (error) {
    throw new Error(`The packaged package.json is not valid JSON: ${error.message}`);
  }
  const version = typeof parsed.version === 'string' ? parsed.version.trim() : '';
  if (!version) {
    throw new Error(`The packaged package.json at ${asarPath} has no version.`);
  }
  return version;
}

function assertPackagedVersion(asarPath, expected) {
  const found = readPackagedVersion(asarPath);
  if (found !== expected) {
    throw new Error(
      `The packaged app carries version ${found} but package.json says ${expected}. Run "npm run pack" again.`
    );
  }
  return found;
}

function packagedAsarPath(platform = process.platform) {
  const folder = platform === 'win32' ? 'win-unpacked' : 'linux-unpacked';
  return path.join(ROOT, 'dist', folder, 'resources', 'app.asar');
}

module.exports = { ROOT, readPackagedVersion, assertPackagedVersion, packagedAsarPath };
