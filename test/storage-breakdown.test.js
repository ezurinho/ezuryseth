'use strict';

// Disk breakdown is a bounded, read-only sum of bytes by file type across the
// same user folders as the large file scan. It never writes or deletes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { categoryFor, scanBreakdown, breakdownRows, breakdownCsv } = require('../src/storage-breakdown');

async function withFolder(run) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-breakdown-'));
  try {
    return await run(folder);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

test('file names map to flat lowercase categories', () => {
  assert.equal(categoryFor('clip.MP4'), 'videos');
  assert.equal(categoryFor('photo.jpeg'), 'images');
  assert.equal(categoryFor('song.flac'), 'audio');
  assert.equal(categoryFor('notes.pdf'), 'documents');
  assert.equal(categoryFor('archive.7z'), 'archives');
  assert.equal(categoryFor('setup.exe'), 'installers');
  assert.equal(categoryFor('data.bin'), 'other');
  assert.equal(categoryFor('.gitignore'), 'other');
  assert.equal(categoryFor('noext'), 'other');
});

test('the scan adds real sizes by type and leaves skipped folders out', async () => {
  await withFolder(async (folder) => {
    const downloads = path.join(folder, 'Downloads');
    const docs = path.join(folder, 'Documents');
    fs.mkdirSync(path.join(downloads, 'nested'), { recursive: true });
    fs.mkdirSync(path.join(downloads, 'Steam'), { recursive: true });
    fs.mkdirSync(docs, { recursive: true });
    fs.writeFileSync(path.join(downloads, 'movie.mp4'), Buffer.alloc(100, 1));
    fs.writeFileSync(path.join(downloads, 'nested', 'photo.png'), Buffer.alloc(50, 1));
    fs.writeFileSync(path.join(downloads, 'setup.exe'), Buffer.alloc(200, 1));
    fs.writeFileSync(path.join(downloads, 'data.bin'), Buffer.alloc(10, 1));
    fs.writeFileSync(path.join(docs, 'paper.pdf'), Buffer.alloc(25, 1));
    fs.writeFileSync(path.join(docs, 'bundle.zip'), Buffer.alloc(75, 1));
    fs.writeFileSync(path.join(downloads, 'Steam', 'huge.mp4'), Buffer.alloc(999, 1));

    const all = await scanBreakdown({ roots: [downloads, docs] });
    assert.equal(all.totalFiles, 7);
    assert.equal(all.totalBytes, 1459);
    assert.equal(all.skipped, 0);
    assert.equal(all.truncated, false);
    const rows = breakdownRows(all);
    assert.deepEqual(rows.map((row) => row.category), ['videos', 'installers', 'archives', 'images', 'documents', 'other']);
    assert.equal(rows[0].bytes, 1099);
    assert.equal(rows[0].share, 75.3);
    assert.equal(rows.reduce((sum, row) => sum + row.bytes, 0), 1459);

    const skipped = await scanBreakdown({ roots: [downloads, docs], skip: ['steam'] });
    assert.equal(skipped.totalFiles, 6);
    assert.equal(skipped.totalBytes, 460);
    assert.ok(skipped.skipped >= 1);
    const bigVideo = skipped.categories.find((row) => row.category === 'videos');
    assert.equal(bigVideo.bytes, 100);
  });
});

test('the scan stays bounded by entry count and time', async () => {
  await withFolder(async (folder) => {
    for (let index = 0; index < 8; index += 1) {
      fs.writeFileSync(path.join(folder, `file${index}.txt`), 'hello');
    }
    const limited = await scanBreakdown({ roots: [folder], maxEntries: 3 });
    assert.equal(limited.truncated, true);
    assert.ok(limited.scanned <= 3);
    assert.ok(limited.totalFiles <= 3);

    const quick = await scanBreakdown({ roots: [folder], timeBudgetMs: 50, maxEntries: 100000 });
    assert.equal(quick.timedOut, false);
    assert.equal(quick.truncated, false);
  });
});

test('the CSV lists only aggregate rows and no paths', async () => {
  await withFolder(async (folder) => {
    fs.writeFileSync(path.join(folder, 'movie.mp4'), Buffer.alloc(80, 1));
    fs.writeFileSync(path.join(folder, 'setup.exe'), Buffer.alloc(20, 1));
    const result = await scanBreakdown({ roots: [folder] });
    const csv = breakdownCsv(result);
    const lines = csv.trim().split(/\r?\n/);
    assert.equal(lines[0], 'category,files,bytes,share_percent');
    assert.equal(lines[1], 'videos,1,80,80');
    assert.equal(lines[2], 'installers,1,20,20');
    assert.doesNotMatch(csv, /movie\.mp4|setup\.exe|C:/);
  });
});
