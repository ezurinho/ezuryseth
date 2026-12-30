'use strict';

// Pass digest: one plain-text line per saved pass for the clipboard. The
// helper reads the same fields the history cards read, skips junk entries and
// never turns a missing number into zero.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { LIMIT, formatBytes, formatSeconds, formatDay, statusLabel, passDigestLine, passDigest } = require('../src/pass-digest');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');

test('format helpers keep short clean values', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(734003200), '700 MB');
  assert.equal(formatBytes(5 * 1024 ** 3), '5 GB');
  assert.equal(formatBytes(-50), '0 B');
  assert.equal(formatBytes('junk'), '0 B');
  assert.equal(formatSeconds(8400), '8.4 s');
  assert.equal(formatSeconds(12345), '12 s');
  assert.equal(formatSeconds(0), '');
  assert.equal(formatSeconds('x'), '');
  assert.equal(formatDay('2026-12-21T10:00:00.000Z'), '2026-12-21');
  assert.equal(formatDay('yesterday'), 'unknown date');
  assert.equal(statusLabel('ok'), 'Clean pass');
  assert.equal(statusLabel('warn'), 'Finished with warnings');
  assert.equal(statusLabel('error'), 'Finished with errors');
});

test('one pass line names day, status, profile, freed, files and duration', () => {
  const line = passDigestLine({
    date: '2026-12-21T10:00:00.000Z',
    profileName: 'Standard optimization',
    status: 'ok',
    freedBytes: 734003200,
    deletedFiles: 1240,
    failedFiles: 2,
    durationMs: 8400,
  });
  assert.equal(line, '2026-12-21 · Clean pass · Standard optimization · 700 MB freed · 1,240 files · 2 in use · 8.4 s');

  const bare = passDigestLine({ date: '2026-12-20T00:00:00.000Z' });
  assert.equal(bare, '2026-12-20 · Clean pass · 0 files');

  const single = passDigestLine({ date: 'bad', deletedFiles: 1, freedBytes: null });
  assert.equal(single, 'unknown date · Clean pass · 1 file');
});

test('digest lists newest first, caps at the limit and skips junk', () => {
  const history = [
    { date: '2026-12-21T10:00:00.000Z', freedBytes: 1024, deletedFiles: 3 },
    null,
    'junk',
    {},
    { date: '2026-12-20T10:00:00.000Z', freedBytes: 2048, deletedFiles: 4 },
    { date: '2026-12-19T10:00:00.000Z', freedBytes: 4096, deletedFiles: 5 },
  ];
  const text = passDigest(history, 2);
  const lines = text.split('\n');
  assert.equal(lines[0], 'Ezuryseth saved passes');
  assert.equal(lines[1], '2026-12-21 · Clean pass · 1 KB freed · 3 files');
  assert.equal(lines[2], '2026-12-20 · Clean pass · 2 KB freed · 4 files');
  assert.equal(lines.length, 3);
  assert.equal(passDigest([], LIMIT), '');
  assert.equal(passDigest(null), '');
  assert.equal(passDigest([null, 'x']), '');
});

test('copy digest button is wired through preload, main and the renderer', () => {
  const html = read('renderer', 'index.html');
  const app = read('renderer', 'app.js');
  const preload = read('preload.js');
  const main = read('main.js');
  assert.ok(html.includes('id="copyDigest"'));
  assert.ok(html.includes('>copy digest</button>'));
  assert.ok(app.includes("els.copyDigest = $('#copyDigest')"));
  assert.ok(app.includes("els.copyDigest.addEventListener('click', copyDigest)"));
  assert.ok(app.includes("api.passDigest"));
  assert.ok(preload.includes("passDigest: (history) => invoke('passes:digest'"));
  assert.ok(main.includes("require('./src/pass-digest')"));
  assert.ok(main.includes("handle('passes:digest'"));
  const pkg = JSON.parse(read('package.json'));
  assert.match(pkg.version, /^1\.(6[2-9]|[7-9]\d|1\d\d)\.\d+$/);
  const changelog = read('CHANGELOG.md');
  assert.ok(changelog.includes('## 1.62.0'));
  assert.ok(read('README.md').includes('1.63.0'));
});
