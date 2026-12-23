'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  ITEMS,
  measureSystemSpace,
  systemSpaceText,
  stateText,
  normalizeRoot,
} = require('../src/system-space');

function makeFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-space-'));
  const write = (rel, bytes) => {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, Buffer.alloc(bytes, 1));
  };
  write('hiberfil.sys', 1000);
  write('pagefile.sys', 2000);
  write('Windows.old/Users/old/file.bin', 3000);
  write('Windows/SoftwareDistribution/Download/update.cab', 4000);
  write('Windows/ServiceProfiles/NetworkService/AppData/Local/Microsoft/Windows/DeliveryOptimization/Cache/chunk.bin', 500);
  write('Windows/Installer/patch.msp', 600);
  write('Windows/Minidump/1222.dmp', 700);
  write('Windows/MEMORY.DMP', 800);
  write('Windows/Temp/setup.tmp', 900);
  return root;
}

test('the system space scan measures the big Windows files and folders', async () => {
  const root = makeFixture();
  try {
    const result = await measureSystemSpace({ root });
    assert.equal(result.totalBytes, 13500);
    assert.equal(result.countedItems, 8);
    assert.equal(result.missingItems, 1);
    assert.equal(result.notCountedItems, 2);
    assert.equal(result.partialItems, 0);
    assert.equal(result.truncated, false);

    const byId = Object.fromEntries(result.rows.map((row) => [row.id, row]));
    assert.equal(byId.hiberfil.bytes, 1000);
    assert.equal(byId.hiberfil.state, 'present');
    assert.equal(byId.pagefile.bytes, 2000);
    assert.equal(byId.swapfile.state, 'missing');
    assert.equal(byId['windows-old'].bytes, 3000);
    assert.equal(byId['update-cache'].bytes, 4000);
    assert.equal(byId['delivery-optimization'].bytes, 500);
    assert.equal(byId.installer.bytes, 600);
    assert.equal(byId['crash-dumps'].bytes, 1500);
    assert.equal(byId['windows-temp'].bytes, 900);
    assert.equal(byId.winsxs.state, 'not-counted');
    assert.equal(byId.winsxs.bytes, null);
    assert.equal(byId['restore-points'].state, 'not-counted');

    // Biggest counted item first, then missing and not counted at the end.
    assert.deepEqual(result.rows.slice(0, 4).map((row) => row.id), [
      'update-cache', 'windows-old', 'pagefile', 'crash-dumps',
    ]);
    assert.equal(result.rows[result.rows.length - 1].id, 'restore-points');

    assert.equal(result.summary, '13.2 KB counted · 8 items · 1 not present · 2 not counted');
    assert.equal(result.detail, 'read-only. sizes of the big Windows files and folders on the system drive. nothing is deleted.');
    assert.match(result.text, /^Ezuryseth system space\nDrive: /);
    assert.match(result.text, /hibernation file: 1000 B · admin command/);
    assert.match(result.text, /swap file: not present · leave on/);
    assert.match(result.text, /component store \(WinSxS\): not counted · leave on/);
    assert.match(result.text, /Total counted: 13\.2 KB$/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a missing drive reports every item as not present and keeps the not counted rows', async () => {
  const root = path.join(os.tmpdir(), `ezuryseth-space-missing-${Date.now()}`);
  const result = await measureSystemSpace({ root });
  assert.equal(result.totalBytes, 0);
  assert.equal(result.countedItems, 0);
  assert.equal(result.missingItems, 9);
  assert.equal(result.notCountedItems, 2);
  assert.equal(result.summary, '0 B counted · 0 items · 9 not present · 2 not counted');
  assert.equal(result.rows.filter((row) => row.state === 'not-counted').length, 2);
  assert.equal(result.rows.filter((row) => row.state === 'missing').length, 9);
});

test('a folder walk stops at the entry cap and marks the row partial', async () => {
  const root = makeFixture();
  try {
    const result = await measureSystemSpace({ root, maxEntries: 1 });
    assert.equal(result.truncated, true);
    assert.ok(result.partialItems >= 1);
    const windowsOld = result.rows.find((row) => row.id === 'windows-old');
    assert.equal(windowsOld.state, 'partial');
    assert.equal(windowsOld.partial, true);
    assert.match(result.summary, /partial/);
    assert.match(stateText(windowsOld), /partial$/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a folder that cannot be read is named unreadable and not counted as zero', async () => {
  const root = makeFixture();
  try {
    const installer = path.join(root, 'Windows', 'Installer');
    const fakeFs = {
      promises: {
        stat: (...args) => fs.promises.stat(...args),
        readdir: (dir, options) => {
          if (path.resolve(dir) === path.resolve(installer)) {
            const error = new Error('Access denied');
            error.code = 'EACCES';
            return Promise.reject(error);
          }
          return fs.promises.readdir(dir, options);
        },
      },
    };
    const result = await measureSystemSpace({ root, fsImpl: fakeFs });
    const row = result.rows.find((item) => item.id === 'installer');
    assert.equal(row.state, 'unreadable');
    assert.equal(row.bytes, 0);
    assert.equal(stateText(row), 'could not read');
    assert.equal(result.unreadableItems, 1);
    assert.match(result.summary, /1 could not read/);
    assert.equal(result.totalBytes, 12900);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the item list keeps the plain guidance and the drive root is normalized', () => {
  assert.equal(ITEMS.length, 11);
  assert.ok(ITEMS.every((item) => item.label && item.action && item.guidance));
  assert.ok(ITEMS.some((item) => /powercfg \/h off/.test(item.guidance)));
  assert.ok(ITEMS.some((item) => /StartComponentCleanup/.test(item.guidance)));
  assert.equal(normalizeRoot('C:'), `C:${path.sep}`);
  assert.equal(normalizeRoot('D:\\'), `D:${path.sep}`);
  assert.equal(systemSpaceText({ root: 'C:', rows: [], totalBytes: 0 }), 'Ezuryseth system space\nDrive: C:\nTotal counted: 0 B');
});
