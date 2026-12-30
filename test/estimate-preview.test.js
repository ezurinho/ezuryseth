'use strict';

// Cleanup preview: the read-only cleanup estimate as plain text for the
// clipboard. Summary line plus one line per folder, biggest first. Junk rows
// are ignored and missing numbers never become zero.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { formatBytes, estimateSummary, estimateGroups, estimatePreviewText } = require('../src/estimate-preview');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');

test('formatBytes keeps short clean values', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(734003200), '700 MB');
  assert.equal(formatBytes(5 * 1024 ** 3), '5 GB');
  assert.equal(formatBytes(-50), '0 B');
  assert.equal(formatBytes('junk'), '0 B');
});

test('the preview names the total, the kept entries and the partial scan', () => {
  assert.equal(estimateSummary({ files: 1240, bytes: 734003200 }),
    '700 MB in 1,240 files can be freed by the pass.');
  assert.equal(estimateSummary({ files: 1, bytes: 1024, kept: 1 }),
    '1 KB in 1 file can be freed by the pass. 1 entry kept by the keep list.');
  assert.equal(estimateSummary({ files: 5, bytes: 2048, kept: 2, truncated: true }),
    '2 KB in 5 files can be freed by the pass. 2 entries kept by the keep list. Partial scan; the real total may be higher.');
  assert.equal(estimateSummary({ files: 0, bytes: 0 }), 'Nothing to clear in the chosen folders right now.');
  assert.equal(estimateSummary(null), '');
  assert.equal(estimateSummary('x'), '');
});

test('the preview lists folders biggest first and drops empty or junk rows', () => {
  const result = {
    files: 30, bytes: 3000,
    groups: [
      { title: 'Temp', files: 10, bytes: 1000 },
      { title: 'Browser cache', files: 20, bytes: 2000 },
      { title: 'Empty', files: 0, bytes: 0 },
      null,
      'x',
      { title: '  ', files: 1, bytes: 10 },
      { title: 'Bad numbers', files: 'abc', bytes: 'zzz' },
    ],
  };
  assert.deepEqual(estimateGroups(result), [
    'Browser cache: 1.95 KB in 20 files',
    'Temp: 1000 B in 10 files',
    'Folder: 10 B in 1 file',
  ]);
  assert.equal(estimatePreviewText(result),
    '2.93 KB in 30 files can be freed by the pass.\nBrowser cache: 1.95 KB in 20 files\nTemp: 1000 B in 10 files\nFolder: 10 B in 1 file');
  assert.equal(estimatePreviewText({ files: 0, bytes: 0 }), 'Nothing to clear in the chosen folders right now.');
  assert.equal(estimatePreviewText(null), '');
});

test('copy preview button is wired through preload, main and the renderer', () => {
  const html = read('renderer', 'index.html');
  const app = read('renderer', 'app.js');
  const preload = read('preload.js');
  const main = read('main.js');
  assert.ok(html.includes('id="cleanupPreviewBtn"'));
  assert.ok(html.includes('>copy preview</button>'));
  assert.ok(app.includes("els.cleanupPreviewBtn = $('#cleanupPreviewBtn')"));
  assert.ok(app.includes("els.cleanupPreviewBtn.addEventListener('click', copyCleanupPreview)"));
  assert.ok(app.includes('api.estimatePreview'));
  assert.ok(preload.includes("estimatePreview: (result) => invoke('cleanup:preview'"));
  assert.ok(main.includes("require('./src/estimate-preview')"));
  assert.ok(main.includes("handle('cleanup:preview'"));
  const pkg = JSON.parse(read('package.json'));
  assert.match(pkg.version, /^1\.(6[3-9]|[7-9]\d|1\d\d)\.\d+$/);
  assert.ok(read('CHANGELOG.md').includes('## 1.63.0'));
  assert.ok(read('README.md').includes(pkg.version));
});
