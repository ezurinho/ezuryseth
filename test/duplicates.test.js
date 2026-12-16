'use strict';

// Duplicate files are grouped by exact size first and hashed only inside
// size groups. Everything is read-only and bounded; breakdown comparison is
// pure snapshot math shared by the card and its tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { scanDuplicates, duplicatesCsv } = require('../src/duplicates');
const { compareBreakdown } = require('../src/storage-breakdown');

async function withFolder(run) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-dupes-'));
  try {
    return await run(folder);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

test('duplicate scan groups identical files and skips tiny, different and skipped ones', async () => {
  await withFolder(async (folder) => {
    const downloads = path.join(folder, 'Downloads');
    const nested = path.join(downloads, 'backup');
    const skipped = path.join(downloads, 'skipme');
    fs.mkdirSync(nested, { recursive: true });
    fs.mkdirSync(skipped, { recursive: true });
    const same = Buffer.from('01020304050607080910', 'utf8');
    const other = Buffer.from('10908070605040302010', 'utf8');
    fs.writeFileSync(path.join(downloads, 'photo.jpg'), same);
    fs.writeFileSync(path.join(nested, 'photo-copy.jpg'), same);
    fs.writeFileSync(path.join(skipped, 'photo-copy.jpg'), same);
    fs.writeFileSync(path.join(downloads, 'other.jpg'), other);
    fs.writeFileSync(path.join(downloads, 'a.txt'), 'tiny');
    fs.writeFileSync(path.join(downloads, 'b.txt'), 'tiny');

    const result = await scanDuplicates({ roots: [downloads, path.join(folder, 'missing')], minBytes: 16, skip: ['skipme'] });
    assert.equal(result.groups.length, 1);
    assert.equal(result.groups[0].size, same.length);
    assert.equal(result.groups[0].files.length, 2);
    assert.equal(result.groups[0].wasted, same.length);
    assert.deepEqual(result.groups[0].files.map((file) => file.name), ['photo-copy.jpg', 'photo.jpg']);
    assert.equal(result.totalGroups, 1);
    assert.equal(result.totalWasted, same.length);
    assert.equal(result.truncated, false);
    assert.ok(result.skipped >= 1);
    assert.ok(result.hashed >= 3);
  });
});

test('duplicate scan has no invented groups and respects the entry cap', async () => {
  await withFolder(async (folder) => {
    fs.writeFileSync(path.join(folder, 'one.bin'), Buffer.alloc(64, 1));
    fs.writeFileSync(path.join(folder, 'two.bin'), Buffer.alloc(64, 2));
    const none = await scanDuplicates({ roots: [folder], minBytes: 32 });
    assert.deepEqual(none.groups, []);
    assert.equal(none.totalWasted, 0);

    fs.writeFileSync(path.join(folder, 'three.bin'), Buffer.alloc(64, 1));
    const capped = await scanDuplicates({ roots: [folder], minBytes: 32, maxEntries: 1 });
    assert.equal(capped.truncated, true);
    const empty = await scanDuplicates({ roots: [], minBytes: 1 });
    assert.deepEqual(empty.groups, []);
    assert.equal(empty.candidates, 0);
  });
});

test('duplicate csv writes one row per file with safe cells', async () => {
  await withFolder(async (folder) => {
    fs.writeFileSync(path.join(folder, 'same, one.bin'), Buffer.alloc(128, 7));
    fs.writeFileSync(path.join(folder, 'same-two.bin'), Buffer.alloc(128, 7));
    const result = await scanDuplicates({ roots: [folder], minBytes: 64 });
    const csv = duplicatesCsv(result);
    const lines = csv.trim().split(/\r?\n/);
    assert.equal(lines[0], 'group,size_bytes,copies,wasted_bytes,file_name,file_path');
    assert.equal(lines.length, 3);
    const body = lines.slice(1).join(String.fromCharCode(10));
    assert.match(body, /^1,128,2,128,"same, one\.bin",.*$/m);
    assert.match(body, /^1,128,2,128,same-two\.bin,.*$/m);
    assert.equal(duplicatesCsv(null).trim(), 'group,size_bytes,copies,wasted_bytes,file_name,file_path');
  });
});

test('breakdown comparison names category deltas and ignores unchanged rows', () => {
  const previous = {
    at: '2026-12-15T10:00:00.000Z',
    totalBytes: 1000,
    categories: [
      { category: 'videos', bytes: 600 },
      { category: 'documents', bytes: 400 },
    ],
  };
  const current = {
    totalBytes: 1400,
    categories: [
      { category: 'videos', bytes: 900 },
      { category: 'documents', bytes: 400 },
      { category: 'images', bytes: 100 },
      { category: 'manual', bytes: 50 },
    ],
  };
  const diff = compareBreakdown(previous, current);
  assert.equal(diff.delta, 400);
  assert.equal(diff.previousTotal, 1000);
  assert.equal(diff.currentTotal, 1400);
  const byCategory = Object.fromEntries(diff.categories.map((row) => [row.category, row.delta]));
  assert.equal(byCategory.videos, 300);
  assert.equal(byCategory.images, 100);
  assert.equal(byCategory.other, 50);
  assert.equal(byCategory.documents, undefined);
  assert.equal(diff.categories[0].category, 'videos');
  const none = compareBreakdown(previous, previous);
  assert.deepEqual(none.categories, []);
  assert.equal(none.delta, 0);
  const empty = compareBreakdown(null, null);
  assert.equal(empty.delta, 0);
});

test('duplicates and breakdown delta are wired through main, preload and the page', () => {
  const root = path.resolve(__dirname, '..');
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'renderer', 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'renderer', 'app.js'), 'utf8');
  assert.match(main, /const \{ scanDuplicates \} = require\('\.\/src\/duplicates'\);/);
  assert.match(main, /handle\('storage:duplicates'/);
  assert.match(preload, /scanDuplicates: \(options\) => invoke\('storage:duplicates', options\)/);
  assert.match(html, /id="storageDuplicatesScan"/);
  assert.match(html, /id="storageBreakdownDelta"/);
  assert.match(app, /BREAKDOWN_STORE_KEY = 'ezuryseth\.breakdown\.last'/);
  assert.match(app, /function scanDuplicatesUi\(/);
  assert.match(app, /wireDuplicates\(\);/);
});
