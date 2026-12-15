'use strict';

// Save report is a real download of one plain-text file: the last pass, the
// week, the score, the setup rows and the saved runs. Run the real functions
// from app.js in a VM, like the csv export test does.

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { rendererSource } = require('../tools/renderer-source');

const source = rendererSource();

function functionSource(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} exists`);
  const bodyStart = source.indexOf('{', start);
  let depth = 0;
  for (let end = bodyStart; end < source.length; end += 1) {
    if (source[end] === '{') depth += 1;
    if (source[end] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, end + 1);
    }
  }
  throw new Error(`could not read ${name}`);
}

test('cleanupReportText writes each section and keeps paths out', () => {
  const sandbox = {};
  vm.runInNewContext(
    `${functionSource('formatBytes')}\n${functionSource('cleanupReportText')}\nthis.cleanupReportText = cleanupReportText;`,
    sandbox
  );
  const text = sandbox.cleanupReportText({
    version: '1.40.3',
    generatedAt: '2026-12-15T10:00:00.000Z',
    receipt: 'Ezuryseth cleanup receipt\nResult: Clean pass\nFreed: 700 MB',
    week: 'Last 7 days: 700 MB in 1 pass',
    score: 82,
    grade: 'Good',
    doctor: [
      { term: 'Installed build', value: '1.40.3', state: 'pass' },
      { term: 'Last pass', value: 'Clean pass. 700 MB.', state: 'pass' },
    ],
    history: [
      { date: '2026-12-15T09:00:00Z', profileName: 'Standard optimization', freedBytes: 734003200, deletedFiles: 1240, status: 'ok' },
      { date: '2026-12-14T09:00:00Z', profileName: 'Standard optimization', deletedFiles: 10, status: 'warn' },
    ],
  });
  assert.match(text, /^Ezuryseth report\nVersion: 1\.40\.3\nGenerated: 2026-12-15T10:00:00\.000Z/);
  assert.match(text, /Last pass\nEzuryseth cleanup receipt/);
  assert.match(text, /Last 7 days\nLast 7 days: 700 MB in 1 pass/);
  assert.match(text, /PC health\nScore: 82 \(Good\)/);
  assert.match(text, /\[PASS\] Installed build: 1\.40\.3/);
  assert.match(text, /Saved runs\n2026-12-15T09:00:00Z · Standard optimization · 700 MB freed · 1240 files · ok/);
  assert.match(text, /2026-12-14T09:00:00Z · Standard optimization · unmeasured freed · 10 files · warn/);
  assert.doesNotMatch(text, /C:\\\\|Users\\\\/i);
});

test('cleanupReportText says what is missing instead of inventing data', () => {
  const sandbox = {};
  vm.runInNewContext(
    `${functionSource('formatBytes')}\n${functionSource('cleanupReportText')}\nthis.cleanupReportText = cleanupReportText;`,
    sandbox
  );
  const text = sandbox.cleanupReportText({ version: '1.40.3' });
  assert.match(text, /Last pass\nNo pass yet\. Run Optimize PC\./);
  assert.match(text, /Setup check\nNo setup check run yet\./);
  assert.match(text, /Saved runs\nNo saved runs yet\./);
  assert.doesNotMatch(text, /PC health/);
});

test('cleanupReportText adds the saved passes summary when the snapshot carries one', () => {
  const sandbox = {};
  vm.runInNewContext(
    `${functionSource('formatBytes')}\n${functionSource('cleanupReportText')}\nthis.cleanupReportText = cleanupReportText;`,
    sandbox
  );
  const text = sandbox.cleanupReportText({
    version: '1.40.3',
    week: 'Last 7 days: 700 MB in 1 pass',
    historySummary: '2 passes · 820 MB freed all-time · 410 MB average · 7 s average · last pass 71% above average',
  });
  assert.match(text, /Last 7 days\nLast 7 days: 700 MB in 1 pass\n\nHistory summary\n2 passes · 820 MB freed all-time · 410 MB average · 7 s average · last pass 71% above average/);
  const empty = sandbox.cleanupReportText({ version: '1.40.3' });
  assert.doesNotMatch(empty, /History summary/);
});

test('saveTextFile clicks an attached link and frees the blob later', () => {
  const events = [];
  const children = [];
  let attachedAtClick = null;
  const link = {
    href: '',
    download: '',
    click() {
      attachedAtClick = children.includes(link);
      events.push('click');
    },
    remove() { events.push('remove'); },
  };
  const document = {
    body: { appendChild(node) { children.push(node); events.push('append'); } },
    createElement() { events.push('create'); return link; },
  };
  const timers = [];
  let blobType = '';
  const sandbox = {
    document,
    Blob: class {
      constructor(parts, options) {
        this.parts = parts;
        blobType = options && options.type;
      }
    },
    URL: {
      createObjectURL() { events.push('create-url'); return 'blob:report'; },
      revokeObjectURL() { events.push('revoke'); },
    },
    setTimeout(callback) { timers.push(callback); },
  };
  vm.runInNewContext(`${functionSource('saveTextFile')}\nthis.saveTextFile = saveTextFile;`, sandbox);
  sandbox.saveTextFile('ezuryseth-report-2026-12-15.txt', 'Ezuryseth report');
  assert.equal(link.href, 'blob:report');
  assert.equal(link.download, 'ezuryseth-report-2026-12-15.txt');
  assert.equal(blobType, 'text/plain;charset=utf-8');
  assert.equal(attachedAtClick, true);
  assert.deepEqual(events, ['create-url', 'create', 'append', 'click', 'remove']);
  assert.equal(timers.length, 1);
  timers[0]();
  assert.equal(events.includes('revoke'), true);
});

test('downloadCleanupReport builds the snapshot, names the file by date and toasts', () => {
  const blobs = [];
  let clicked = null;
  const timers = [];
  const toasts = [];
  const sandbox = {
    state: {
      info: { version: '1.40.3' },
      lastReceipt: { text: 'Ezuryseth cleanup receipt\nResult: Clean pass' },
      week: { passes: 2, text: 'Last 7 days: 700 MB in 2 passes' },
      doctor: { version: '1.40.3' },
      history: [{ date: '2026-12-15T09:00:00Z', profileName: 'Standard optimization', freedBytes: 734003200, deletedFiles: 1240, status: 'ok' }],
    },
    briefSnapshot: () => ({ score: 82, grade: 'Good' }),
    doctorRows: () => [{ term: 'Installed build', value: '1.40.3', state: 'pass' }],
    showToast: (message) => toasts.push(message),
    document: {
      body: { appendChild() {} },
      createElement: () => ({
        href: '', download: '',
        click() { clicked = this.download; },
        remove() {},
      }),
    },
    Blob: class { constructor(parts, options) { blobs.push({ text: parts.join(''), type: options.type }); } },
    URL: { createObjectURL: () => 'blob:r', revokeObjectURL() {} },
    setTimeout(callback) { timers.push(callback); },
  };
  vm.runInNewContext(
    `${functionSource('formatBytes')}\n${functionSource('historySummary')}\n${functionSource('historyDeltaText')}\n${functionSource('historySummaryLine')}\n${functionSource('cleanupReportText')}\n${functionSource('saveTextFile')}\n${functionSource('downloadCleanupReport')}\nthis.run = downloadCleanupReport;`,
    sandbox
  );
  sandbox.run();
  assert.equal(blobs.length, 1);
  assert.equal(blobs[0].type, 'text/plain;charset=utf-8');
  assert.match(blobs[0].text, /Version: 1\.40\.3/);
  assert.match(blobs[0].text, /Last 7 days\nLast 7 days: 700 MB in 2 passes/);
  assert.match(blobs[0].text, /Score: 82 \(Good\)/);
  assert.match(blobs[0].text, /\[PASS\] Installed build: 1\.40\.3/);
  assert.match(clicked, /^ezuryseth-report-\d{4}-\d{2}-\d{2}\.txt$/);
  assert.deepEqual(toasts, ['Report saved to Downloads.']);
  timers[0]();
});

test('downloadCleanupReport handles no pass, no week, no score and no doctor yet', () => {
  const blobs = [];
  const sandbox = {
    state: { info: null, lastReceipt: null, week: { passes: 0, text: '' }, doctor: null, history: [] },
    briefSnapshot: () => ({ score: null, grade: '' }),
    doctorRows: () => [],
    showToast: () => {},
    document: { body: { appendChild() {} }, createElement: () => ({ click() {}, remove() {} }) },
    Blob: class { constructor(parts, options) { blobs.push(parts.join('')); } },
    URL: { createObjectURL: () => 'blob:r', revokeObjectURL() {} },
    setTimeout() {},
  };
  vm.runInNewContext(
    `${functionSource('formatBytes')}\n${functionSource('historySummary')}\n${functionSource('historyDeltaText')}\n${functionSource('historySummaryLine')}\n${functionSource('cleanupReportText')}\n${functionSource('saveTextFile')}\n${functionSource('downloadCleanupReport')}\nthis.run = downloadCleanupReport;`,
    sandbox
  );
  sandbox.run();
  assert.match(blobs[0], /Version: unknown/);
  assert.match(blobs[0], /Last pass\nNo pass yet/);
  assert.doesNotMatch(blobs[0], /Last 7 days/);
  assert.doesNotMatch(blobs[0], /PC health/);
  assert.match(blobs[0], /No setup check run yet/);
  assert.match(blobs[0], /No saved runs yet/);
});
