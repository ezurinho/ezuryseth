'use strict';

// Skip folders are local scan preferences: whole folder names left out of the
// large file scan and the disk breakdown scan. They never delete anything.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { normalizeScanTerm, normalizeScanSkip, pathSkipped, SCAN_SKIP_LIMIT } = require('../src/scan-skip');
const { scanLargeFiles } = require('../src/large-files');
const Store = require('../src/store');

async function withFolder(run) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-skip-'));
  try {
    return await run(folder);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

test('scan skip terms become clean lower case folder paths', () => {
  assert.equal(normalizeScanTerm('  Node_Modules\\\\Cache  '), 'node_modules/cache');
  assert.equal(normalizeScanTerm('/Steam/steamapps/'), 'steam/steamapps');
  assert.equal(normalizeScanTerm(''), '');
  assert.equal(normalizeScanTerm('..'), '');
  assert.equal(normalizeScanTerm('a/../b'), '');
  assert.equal(normalizeScanTerm('C:/Users'), '');
  assert.equal(normalizeScanTerm('*.tmp'), '');
  assert.equal(normalizeScanTerm('x'.repeat(65)), '');
});

test('scan skip list dedupes and caps the saved names', () => {
  const many = Array.from({ length: 20 }, (_, index) => `folder${index}`);
  const clean = normalizeScanSkip(['Temp', 'temp', '', '..', ...many]);
  assert.equal(clean[0], 'temp');
  assert.equal(clean.length, SCAN_SKIP_LIMIT);
  assert.deepEqual(normalizeScanSkip('not a list'), []);
});

test('a skip rule matches whole path segments only', () => {
  const rules = normalizeScanSkip(['node_modules', 'steam/steamapps']);
  assert.equal(pathSkipped('C:/Users/Alice/project/node_modules/pkg/index.js', rules), true);
  assert.equal(pathSkipped('C:\\Users\\Alice\\Steam\\SteamApps\\common\\big.bin', rules), true);
  assert.equal(pathSkipped('C:/Users/Alice/project/node_modules-old/big.bin', rules), false);
  assert.equal(pathSkipped('C:/Users/Alice/Downloads/steam/big.bin', rules), false);
  assert.equal(pathSkipped('', rules), false);
});

test('the large file scan leaves skipped folders out and counts them', async () => {
  await withFolder(async (folder) => {
    const downloads = path.join(folder, 'Downloads');
    const keep = path.join(downloads, 'keep');
    const heavy = path.join(downloads, 'Steam', 'steamapps');
    fs.mkdirSync(keep, { recursive: true });
    fs.mkdirSync(heavy, { recursive: true });
    fs.writeFileSync(path.join(keep, 'small.txt'), 'one');
    fs.writeFileSync(path.join(heavy, 'huge.bin'), Buffer.alloc(4096, 1));

    const all = await scanLargeFiles({ roots: [downloads], limit: 10 });
    assert.deepEqual(all.files.map((file) => file.name), ['huge.bin', 'small.txt']);

    const skipped = await scanLargeFiles({ roots: [downloads], limit: 10, skip: ['Steam'] });
    assert.deepEqual(skipped.files.map((file) => file.name), ['small.txt']);
    assert.ok(skipped.skipped >= 1);
  });
});

test('the settings file keeps skip folders and defaults to an empty list', async () => {
  await withFolder((folder) => {
    const fresh = path.join(folder, 'fresh.json');
    assert.deepEqual(new Store(fresh).get().scanSkip, []);

    const file = path.join(folder, 'settings.json');
    const first = new Store(file);
    first.set({ scanSkip: normalizeScanSkip(['Cache', 'cache', '..', 'build/output']) });
    const second = new Store(file);
    assert.deepEqual(second.get().scanSkip, ['cache', 'build/output']);
  });
});
