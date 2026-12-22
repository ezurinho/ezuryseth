'use strict';

// The Windows update card reads installed updates from Win32_QuickFixEngineering
// and the restart flags from the registry. Every runner is injected, so the
// test never touches the real update list.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  UPDATE_QUERY,
  MAX_ROWS,
  parseInstalledOn,
  parseUpdateHistory,
  formatUpdateDay,
  updateHistorySummary,
  updateHistoryDetail,
  updateHistoryRows,
  updateHistoryText,
  buildUpdateHistoryReport,
  readUpdateHistory,
} = require('../src/update-history');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
const UTC = { timeZone: 'UTC' };

const UPDATES_JSON = JSON.stringify([
  {
    HotFixID: 'KB5127690',
    Description: 'Update',
    InstalledOn: { value: '/Date(1793509200000)/', DateTime: 'Sunday, November 1, 2026 12:00:00 AM' },
  },
  {
    HotFixID: 'KB5054156',
    Description: 'Update',
    InstalledOn: { value: '/Date(1792386000000)/', DateTime: 'Monday, October 19, 2026 12:00:00 AM' },
  },
  {
    HotFixID: 'KB5127648',
    Description: 'Security Update',
    InstalledOn: { value: '/Date(1792386000000)/', DateTime: 'Monday, October 19, 2026 12:00:00 AM' },
  },
  {
    HotFixID: 'KB5127647',
    Description: 'Security Update',
    InstalledOn: { value: '/Date(1792386000000)/', DateTime: 'Monday, October 19, 2026 12:00:00 AM' },
  },
  { HotFixID: 'KB5127690', Description: 'Update', InstalledOn: '/Date(1790000000000)/' },
  { HotFixID: 'File 1', Description: 'Update', InstalledOn: null },
  { HotFixID: 'KB0000001', Description: 'Update', InstalledOn: null },
]);

test('parseInstalledOn reads the date forms Windows returns', () => {
  assert.equal(parseInstalledOn(1793509200000), 1793509200000);
  assert.equal(parseInstalledOn('/Date(1793509200000)/'), 1793509200000);
  assert.equal(parseInstalledOn({ value: '/Date(1793509200000)/' }), 1793509200000);
  assert.equal(parseInstalledOn({ DateTime: '2026-11-01T05:00:00.000Z' }), Date.parse('2026-11-01T05:00:00.000Z'));
  assert.equal(parseInstalledOn('2026-11-01T05:00:00.000Z'), Date.parse('2026-11-01T05:00:00.000Z'));
  assert.equal(parseInstalledOn(null), null);
  assert.equal(parseInstalledOn(''), null);
  assert.equal(parseInstalledOn('junk'), null);
  assert.equal(parseInstalledOn(0), null);
  assert.equal(parseInstalledOn({ value: 'junk' }), null);
});

test('the update parser keeps KB entries, drops repeats and sorts newest first', () => {
  const updates = parseUpdateHistory(UPDATES_JSON);
  assert.deepEqual(updates.map((item) => item.id), [
    'KB5127690',
    'KB5054156',
    'KB5127647',
    'KB5127648',
    'KB0000001',
  ]);
  assert.equal(updates[0].description, 'Update');
  assert.equal(updates[0].installedAt, new Date(1793509200000).toISOString());
  assert.equal(updates[3].description, 'Security Update');
  assert.equal(updates[4].installedAt, '');
  assert.equal(updates[4].installedMs, null);

  const single = parseUpdateHistory(JSON.stringify({ HotFixID: 'kb5000001', Description: 'Security Update', InstalledOn: '/Date(1792386000000)/' }));
  assert.equal(single.length, 1);
  assert.equal(single[0].id, 'KB5000001');
  assert.deepEqual(parseUpdateHistory(''), []);
  assert.deepEqual(parseUpdateHistory('[]'), []);
  assert.throws(() => parseUpdateHistory('not json'), /invalid update list/);
});

test('the summary, detail, rows and copy text name the last update and the restart state', () => {
  const updates = parseUpdateHistory(UPDATES_JSON);
  const calm = buildUpdateHistoryReport({
    xml: UPDATES_JSON,
    reboot: { available: true, pending: false, reasons: [] },
  }, UTC);
  assert.equal(calm.tone, 'ok');
  assert.equal(calm.summary, 'last update: KB5127690 on Nov 1, 2026.');
  assert.equal(calm.detail, '5 updates listed · 2 security updates · no restart pending.');
  assert.equal(calm.rows.length, 5);
  assert.equal(calm.rows.length <= MAX_ROWS, true);
  assert.deepEqual(calm.rows[0], {
    id: 'KB5127690',
    description: 'Update',
    when: 'Nov 1, 2026',
    label: 'KB5127690 · Update',
  });
  assert.equal(calm.text.split('\n')[0], 'Ezuryseth Windows update check');
  assert.equal(calm.text.split('\n')[1], 'last update: KB5127690 on Nov 1, 2026.');
  assert.equal(calm.text.split('\n')[2], '5 updates listed · 2 security updates · no restart pending.');
  assert.equal(calm.text.split('\n')[3], 'Nov 1, 2026 · KB5127690 · Update');

  const pending = buildUpdateHistoryReport({
    xml: UPDATES_JSON,
    reboot: { available: true, pending: true, reasons: ['Windows update', 'Pending file rename'] },
  }, UTC);
  assert.equal(pending.tone, 'warn');
  assert.equal(pending.pendingRestart, true);
  assert.equal(pending.summary, 'last update: KB5127690 on Nov 1, 2026 · restart pending.');
  assert.equal(
    pending.detail,
    '5 updates listed · 2 security updates · restart pending: Windows update, Pending file rename.'
  );

  const unknown = buildUpdateHistoryReport({ xml: UPDATES_JSON, reboot: null }, UTC);
  assert.equal(unknown.tone, 'ok');
  assert.equal(unknown.detail, '5 updates listed · 2 security updates · restart state not read.');

  const empty = buildUpdateHistoryReport({ xml: '[]', reboot: { available: true, pending: false, reasons: [] } }, UTC);
  assert.equal(empty.summary, 'no installed updates found.');
  assert.equal(empty.detail, 'no updates listed · no restart pending.');
  assert.deepEqual(empty.rows, []);

  const emptyPending = buildUpdateHistoryReport({ xml: '', reboot: { available: true, pending: true, reasons: [] } }, UTC);
  assert.equal(emptyPending.summary, 'no installed updates found · restart pending.');
  assert.equal(emptyPending.detail, 'no updates listed · restart pending: Windows asked for a restart.');

  assert.equal(formatUpdateDay('junk', UTC), 'unknown date');
  assert.equal(updateHistorySummary({ updates: [{ id: 'KB1', installedAt: '' }] }, UTC), 'last update: KB1 on unknown date.');
  assert.equal(updateHistoryDetail({ updates: [{ id: 'KB1', description: 'Update' }], rebootKnown: false }), '1 update listed · restart state not read.');
  assert.equal(updateHistoryRows({ updates }, UTC).length, 5);
  assert.match(updateHistoryText({ updates, rebootKnown: false }, UTC), /^Ezuryseth Windows update check/);
});

test('the reader runs the query and the restart check and reports a plain error', async () => {
  const offWindows = await readUpdateHistory({ platform: 'linux' });
  assert.equal(offWindows.available, false);
  assert.equal(offWindows.readable, false);
  assert.equal(offWindows.detail, 'Not available on this system.');

  const report = await readUpdateHistory({
    platform: 'win32',
    runner: async () => UPDATES_JSON,
    rebootReader: async () => ({ available: true, pending: true, reasons: ['Windows update'] }),
  });
  assert.equal(report.available, true);
  assert.equal(report.readable, true);
  assert.equal(report.pendingRestart, true);
  assert.equal(report.tone, 'warn');
  assert.equal(report.updates.length, 5);
  assert.match(report.text, /^Ezuryseth Windows update check/);

  const noReboot = await readUpdateHistory({
    platform: 'win32',
    runner: async () => UPDATES_JSON,
    rebootReader: async () => { throw new Error('denied'); },
  });
  assert.equal(noReboot.pendingRestart, false);
  assert.match(noReboot.detail, /restart state not read/);

  await assert.rejects(
    () => readUpdateHistory({
      platform: 'win32',
      runner: async () => { throw new Error('denied'); },
      rebootReader: async () => ({ available: true, pending: false, reasons: [] }),
    }),
    /did not return the update history/
  );
  assert.match(UPDATE_QUERY, /Win32_QuickFixEngineering/);
  assert.match(UPDATE_QUERY, /HotFixID/);
  assert.match(UPDATE_QUERY, /ConvertTo-Json/);
});

test('the Windows update card is wired through preload, main, renderer, styles and docs', () => {
  const html = read('renderer', 'index.html');
  const app = read('renderer', 'app.js');
  const preload = read('preload.js');
  const main = read('main.js');
  const css = read('renderer', 'redesign.css');
  const readme = read('README.md');
  assert.ok(html.includes('id="winUpdateCard"'));
  assert.ok(html.includes('id="winUpdateLoad"'));
  assert.ok(html.includes('id="winUpdateCopy"'));
  assert.ok(html.includes('id="winUpdateList"'));
  assert.ok(app.includes("els.winUpdateLoad = $('#winUpdateLoad')"));
  assert.ok(app.includes('api.getUpdateHistory'));
  assert.ok(app.includes('wireWinUpdates();'));
  assert.ok(preload.includes("getUpdateHistory: () => invoke('system:update-history')"));
  assert.ok(main.includes("const { readUpdateHistory } = require('./src/update-history');"));
  assert.ok(main.includes("handle('system:update-history'"));
  assert.match(css, /\.win-update-card \.stability-list/);
  assert.match(readme, /Windows updates/i);
});
