'use strict';

// Unit checks for the standalone setup HTML report and the large files view
// (folder filter + sort) that the list and the CSV share.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');

function extract(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} exists`);
  let depth = 0;
  let end = source.indexOf('{', start);
  for (; end < source.length; end += 1) {
    if (source[end] === '{') depth += 1;
    if (source[end] === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  return source.slice(start, end + 1);
}

const sandbox = {};
vm.runInNewContext(
  [
    'escapeHtml',
    'doctorRows',
    'doctorOverall',
    'doctorSummaryLine',
    'setupHistoryScore',
    'setupHistoryChanges',
    'doctorHtmlText',
    'largeFileArea',
    'largeFilesCounts',
    'largeFilesView',
  ].map(extract).join('\n')
    + '\nthis.api = { escapeHtml, doctorRows, doctorOverall, doctorSummaryLine, doctorHtmlText, largeFileArea, largeFilesCounts, largeFilesView };',
  sandbox,
);

const report = {
  version: '1.42.0',
  update: 'This build is current.',
  browser: 'Connected. This window is open.',
  account: 'Not needed. This check reads local data.',
  battery: 'No daily readings yet. Open Capacity history.',
  storageTrend: 'Need two days. The next local day adds the second point.',
  lastPass: 'No pass yet. Run Optimize PC.',
  passWeek: 'No passes in the last 7 days.',
  reboot: 'No restart pending.',
  powerPlan: 'Balanced is the active power plan.',
  startupApps: '2 enabled, 1 disabled. Review them in Advanced.',
  memory: 'Low memory: 0.4 GB free of 8 GB.',
  uptime: 'Windows has been up for 2 days.',
  windows: 'Windows 11 25H2, build 26200.10253.',
  driveHealth: 'Healthy: the C drive is an SSD, 4% wear.',
  missing: 'No required data is missing.',
  error: 'No error recorded.',
};

const rows = sandbox.api.doctorRows(report);
assert.equal(rows.length, 17);
const base = {
  version: '1.42.0',
  generatedAt: '2026-12-16T14:00:00.000Z',
  setupHistory: [{ at: '2026-12-16T13:59:00.000Z', overall: 'attention', score: 80, rows }],
  startupApps: [
    { name: 'Steam', disabled: false },
    { name: '<script>alert(1)</script>', disabled: false },
    { name: 'Backup tool', disabled: true },
  ],
};
const html = sandbox.api.doctorHtmlText(report, base);
assert.match(html, /^<!doctype html>/);
assert.match(html, /<html lang="en">/);
assert.match(html, /<meta charset="utf-8">/);
assert.match(html, /ezuryseth setup · attention · /);
assert.match(html, /generated 2026-12-16T14:00:00.000Z/);
assert.equal((html.match(/<tr data-state=/g) || []).length, 17);
assert.match(html, /startup apps/);
assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
assert.equal(html.includes('<script'), false, 'no script tags in the report');
assert.equal(html.includes('vs previous check'), false, 'one check has no comparison');
assert.equal(html.includes('Low memory'), true);
assert.equal(/Alice|C:\\\\Users/.test(html), false, 'no paths or user names');

const before = JSON.parse(JSON.stringify(rows));
before.find((row) => row.term === 'Power plan').state = 'warn';
const compare = sandbox.api.doctorHtmlText(report, {
  ...base,
  setupHistory: [
    { at: '2026-12-16T13:59:00.000Z', overall: 'attention', score: 75, rows: before },
    { at: '2026-12-16T14:00:00.000Z', overall: sandbox.api.doctorOverall(rows).state, score: 80, rows },
  ],
});
assert.match(compare, /vs previous check/);
assert.match(compare, /power plan/);
assert.match(compare, /improved/);
assert.equal(/<script/i.test(compare), false);

const files = [
  { path: 'C:/Users/Alice/Downloads/backup.iso', name: 'backup.iso', size: 2147483648, ageDays: 10 },
  { path: 'C:/Users/Alice/Downloads/old.zip', name: 'old.zip', size: 104857600, ageDays: 40 },
  { path: 'C:/Users/Alice/Documents/thesis.pdf', name: 'thesis.pdf', size: 314572800, ageDays: 25 },
  { path: 'C:/Users/Alice/Desktop/clip.mp4', name: 'clip.mp4', size: 1073741824, ageDays: 2 },
  { path: 'C:/Users/Alice/AppData/Local/Temp/cache.bin', name: 'cache.bin', size: 52428800, ageDays: 30 },
];
assert.equal(sandbox.api.largeFileArea(files[0]), 'downloads');
assert.equal(sandbox.api.largeFileArea(files[4]), 'temp');
assert.deepEqual(
  JSON.parse(JSON.stringify(sandbox.api.largeFilesCounts(files))),
  { all: 5, downloads: 2, documents: 1, desktop: 1, temp: 1, other: 0 },
);
const bySize = sandbox.api.largeFilesView(files, 'all', 'size');
assert.deepEqual([...bySize.files.map((file) => file.name)], ['backup.iso', 'clip.mp4', 'thesis.pdf', 'old.zip', 'cache.bin']);
assert.equal(bySize.area, 'all');
assert.equal(bySize.sort, 'size');
const downloads = sandbox.api.largeFilesView(files, 'downloads', 'size');
assert.deepEqual([...downloads.files.map((file) => file.name)], ['backup.iso', 'old.zip']);
const oldest = sandbox.api.largeFilesView(files, 'downloads', 'age');
assert.deepEqual([...oldest.files.map((file) => file.name)], ['old.zip', 'backup.iso']);
const byName = sandbox.api.largeFilesView(files, 'all', 'name');
assert.deepEqual([...byName.files.map((file) => file.name)], ['backup.iso', 'cache.bin', 'clip.mp4', 'old.zip', 'thesis.pdf']);
const fallback = sandbox.api.largeFilesView(files, 'other', 'junk');
assert.equal(fallback.area, 'all');
assert.equal(fallback.sort, 'size');
assert.equal(fallback.files.length, 5);
