'use strict';

// The Linux gate must catch a packaged build that does not match the source.
// `dist/linux-unpacked` can be older than a version bump, and the app would
// then show a version that this repo does not claim.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const packageInfo = require('../package.json');
const {
  readPackagedVersion,
  assertPackagedVersion,
  packagedAsarPath,
} = require('../scripts/packaged-version');

const LINUX_ASAR = packagedAsarPath('linux');
const WINDOWS_ASAR = packagedAsarPath('win32');
const MISSING = !fs.existsSync(LINUX_ASAR)
  ? 'no dist/linux-unpacked build: run "npm run pack" to check it'
  : false;

async function makeAsar(version) {
  const asar = require('@electron/asar');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-asar-'));
  const folder = path.join(root, 'src');
  fs.mkdirSync(folder);
  fs.writeFileSync(
    path.join(folder, 'package.json'),
    JSON.stringify({ name: 'ezuryseth', version, main: 'main.js' })
  );
  fs.writeFileSync(path.join(folder, 'main.js'), '// fixture\n');
  // The output must stay outside the folder asar walks. Writing app.asar
  // inside it can make the archive include itself while it is still zeroed.
  const out = path.join(root, 'app.asar');
  await asar.createPackage(folder, out);
  return { out, folder: root };
}

test('the packaged build carries the version in package.json', { skip: MISSING }, () => {
  assert.equal(
    assertPackagedVersion(LINUX_ASAR, packageInfo.version),
    packageInfo.version,
    'the packaged build is older than the source'
  );
});

test('the Windows build carries the same version when it exists', {
  skip: !fs.existsSync(WINDOWS_ASAR) ? 'no dist/win-unpacked build on this machine' : false,
}, () => {
  assert.equal(readPackagedVersion(WINDOWS_ASAR), packageInfo.version);
});

test('a packaged build with another version fails with both versions', async () => {
  const { out, folder } = await makeAsar('0.0.1');
  try {
    assert.throws(
      () => assertPackagedVersion(out, packageInfo.version),
      (error) => {
        assert.match(error.message, /0\.0\.1/);
        assert.ok(error.message.includes(packageInfo.version), error.message);
        assert.match(error.message, /npm run pack/);
        return true;
      }
    );
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('a missing package.json inside the asar is named, not swallowed', async () => {
  const asar = require('@electron/asar');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-empty-'));
  const folder = path.join(root, 'src');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'main.js'), '// fixture\n');
  const out = path.join(root, 'app.asar');
  await asar.createPackage(folder, out);
  try {
    assert.throws(() => readPackagedVersion(out), /package\.json|version|JSON/i);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
