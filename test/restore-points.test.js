'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseWmiDate,
  parseRestorePoints,
  buildRestoreReport,
  restoreText,
  readRestorePoints,
} = require('../src/restore-points');

const ONE = [
  { SequenceNumber: 25, Description: 'Windows Update', CreationTime: '20261222213321.707262-000', RestorePointType: 17 },
];

test('parseWmiDate reads the WMI date and time', () => {
  assert.equal(parseWmiDate('20261222213321.707262-000'), '2026-12-22 21:33');
  assert.equal(parseWmiDate('20250101000000.000000-000'), '2025-01-01 00:00');
  assert.equal(parseWmiDate(''), '');
  assert.equal(parseWmiDate('not a date'), 'not a date');
});

test('parseRestorePoints reads the json, sorts newest first and names the type', () => {
  const rows = parseRestorePoints(JSON.stringify([
    { SequenceNumber: 12, Description: 'Ezuryseth pass', CreationTime: '20261201090000.000000-000', RestorePointType: 12 },
    { SequenceNumber: 25, Description: 'Windows Update', CreationTime: '20261222213321.707262-000', RestorePointType: 17 },
    { SequenceNumber: 30, Description: 'Driver', CreationTime: '20261223100000.000000-000', RestorePointType: 99 },
  ]));
  assert.equal(rows.length, 3);
  assert.equal(rows[0].description, 'Driver');
  assert.equal(rows[0].date, '2026-12-23 10:00');
  assert.equal(rows[0].typeLabel, 'type 99');
  assert.equal(rows[1].description, 'Windows Update');
  assert.equal(rows[1].typeLabel, 'windows update');
  assert.equal(rows[2].description, 'Ezuryseth pass');
  assert.equal(rows[2].typeLabel, 'settings change');
  assert.equal(rows[2].sequence, 12);
  assert.equal(rows[2].sortKey, undefined);
});

test('parseRestorePoints handles one object, empty output and invalid json', () => {
  const single = parseRestorePoints(JSON.stringify(ONE[0]));
  assert.equal(single.length, 1);
  assert.equal(single[0].description, 'Windows Update');
  assert.deepEqual(parseRestorePoints(''), []);
  assert.deepEqual(parseRestorePoints('[]'), []);
  assert.throws(() => parseRestorePoints('not json'), /invalid restore point list/);
});

test('one restore point reads clean and names the latest date', () => {
  const report = buildRestoreReport(parseRestorePoints(JSON.stringify(ONE)));
  assert.equal(report.total, 1);
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, '1 restore point · latest 2026-12-22 21:33 (Windows Update).');
  assert.equal(report.detail, 'read 1 restore point · read-only. nothing is changed.');
  assert.equal(report.latest.description, 'Windows Update');
  assert.equal(report.text, 'Ezuryseth restore points\n1 restore point · latest 2026-12-22 21:33 (Windows Update).\nread 1 restore point · read-only. nothing is changed.\n2026-12-22 21:33 · Windows Update · windows update');
});

test('no restore points warns and names System Protection', () => {
  const report = buildRestoreReport([]);
  assert.equal(report.total, 0);
  assert.equal(report.latest, null);
  assert.equal(report.tone, 'warn');
  assert.equal(report.summary, 'no restore points found.');
  assert.equal(report.detail, 'read-only. System Protection may be off. Open Control Panel > System > System Protection to check it.');
  assert.equal(report.text.split('\n').length, 3);
});

test('the report caps the rows at 20 but counts all of them', () => {
  const rows = [];
  for (let index = 0; index < 25; index += 1) {
    rows.push({
      sequence: index + 1,
      description: `Point ${index + 1}`,
      date: `2026-12-${String((index % 28) + 1).padStart(2, '0')} 10:00`,
      type: 12,
      typeLabel: 'settings change',
    });
  }
  const report = buildRestoreReport(rows);
  assert.equal(report.total, 25);
  assert.equal(report.rows.length, 20);
  assert.equal(report.summary, '25 restore points · latest 2026-12-01 10:00 (Point 1).');
  assert.equal(report.detail, 'read 25 restore points · read-only. nothing is changed.');
  assert.equal(restoreText(report).split('\n').length, 23);
});

test('readRestorePoints reads the runner output and handles the disabled message', async () => {
  const report = await readRestorePoints({
    platform: 'win32',
    runner: async () => JSON.stringify(ONE),
  });
  assert.equal(report.available, true);
  assert.equal(report.readable, true);
  assert.equal(report.total, 1);
  assert.equal(report.summary, '1 restore point · latest 2026-12-22 21:33 (Windows Update).');

  const disabled = await readRestorePoints({
    platform: 'win32',
    runner: async () => { throw new Error('The system restore feature is not enabled on this computer.'); },
  });
  assert.equal(disabled.total, 0);
  assert.equal(disabled.tone, 'warn');
  assert.equal(disabled.summary, 'no restore points found.');

  await assert.rejects(
    readRestorePoints({ platform: 'win32', runner: async () => { throw new Error('Access is denied.'); } }),
    /Access is denied/
  );
});

test('readRestorePoints is off Windows', async () => {
  const other = await readRestorePoints({ platform: 'linux', runner: async () => '[]' });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.equal(other.text, '');
});
