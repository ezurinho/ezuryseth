'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseDriverDate,
  parseDrivers,
  buildDriverReport,
  driverText,
  readDriverDates,
} = require('../src/driver-dates');

const NOW = Date.parse('2026-12-23T00:00:00Z');

const FIXTURE = [
  { DeviceName: 'Realtek PCIe GbE Family Controller', DriverVersion: '10.75.324.2025', DriverDate: '/Date(1742774400000)/', DriverProviderName: 'Realtek' },
  { DeviceName: 'AMD Special Tools Driver', DriverVersion: '1.7.16.218', DriverDate: '/Date(1590537600000)/', DriverProviderName: 'Advanced Micro Devices' },
  { DeviceName: 'FakerInput Device', DriverVersion: '0.1.0.0', DriverDate: '/Date(1622678400000)/', DriverProviderName: 'Ryochan7' },
  { DeviceName: 'AMD Special Tools Driver', DriverVersion: '1.7.16.218', DriverDate: '/Date(1590537600000)/', DriverProviderName: 'Advanced Micro Devices' },
  { DeviceName: 'Microsoft Basic Display', DriverVersion: '10.0.1.0', DriverDate: '/Date(1590537600000)/', DriverProviderName: 'Microsoft' },
  { DeviceName: 'No Date Device', DriverVersion: '1.0.0.0', DriverDate: '', DriverProviderName: 'Vendor' },
  { Description: 'Fallback Name Device', DriverVersion: '2.0.0.0', DriverDate: '/Date(1704067200000)/', DriverProviderName: 'Vendor' },
];

test('parseDriverDate reads the WMI json date, iso dates and numbers', () => {
  assert.equal(parseDriverDate('/Date(1590537600000)/'), '2020-05-27');
  assert.equal(parseDriverDate('/Date(1622678400000)/'), '2021-06-03');
  assert.equal(parseDriverDate('2021-06-02T00:00:00'), '2021-06-02');
  assert.equal(parseDriverDate(1590537600000), '2020-05-27');
  assert.equal(parseDriverDate(''), '');
  assert.equal(parseDriverDate('not a date'), '');
});

test('parseDrivers keeps third-party drivers, drops Microsoft and duplicates and sorts oldest first', () => {
  const rows = parseDrivers(JSON.stringify(FIXTURE));
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((row) => row.name), [
    'AMD Special Tools Driver',
    'FakerInput Device',
    'Fallback Name Device',
    'Realtek PCIe GbE Family Controller',
  ]);
  assert.equal(rows[0].date, '2020-05-27');
  assert.equal(rows[0].provider, 'Advanced Micro Devices');
  assert.equal(rows[0].version, '1.7.16.218');
  assert.equal(rows[1].date, '2021-06-03');
  assert.equal(rows[2].date, '2024-01-01');
  assert.equal(rows[3].date, '2025-03-24');
});

test('parseDrivers handles one object, empty output and invalid json', () => {
  const single = parseDrivers(JSON.stringify(FIXTURE[1]));
  assert.equal(single.length, 1);
  assert.equal(single[0].name, 'AMD Special Tools Driver');
  assert.deepEqual(parseDrivers(''), []);
  assert.deepEqual(parseDrivers('[]'), []);
  assert.throws(() => parseDrivers('not json'), /invalid driver list/);
});

test('the report names the count, the old count and the oldest driver', () => {
  const report = buildDriverReport(parseDrivers(JSON.stringify(FIXTURE)), { now: NOW });
  assert.equal(report.total, 4);
  assert.equal(report.old, 2);
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, '4 third-party drivers · 2 older than 5 years · oldest 2020-05-27 (AMD Special Tools Driver).');
  assert.equal(report.detail, 'read 4 third-party drivers · read-only. nothing is changed.');
  assert.equal(report.rows[0].old, true);
  assert.equal(report.rows[1].old, true);
  assert.equal(report.rows[2].old, false);
  assert.equal(report.rows[3].old, false);
  assert.equal(report.text, 'Ezuryseth driver dates\n4 third-party drivers · 2 older than 5 years · oldest 2020-05-27 (AMD Special Tools Driver).\nread 4 third-party drivers · read-only. nothing is changed.\nAMD Special Tools Driver · Advanced Micro Devices · 1.7.16.218 · 2020-05-27\nFakerInput Device · Ryochan7 · 0.1.0.0 · 2021-06-03\nFallback Name Device · Vendor · 2.0.0.0 · 2024-01-01\nRealtek PCIe GbE Family Controller · Realtek · 10.75.324.2025 · 2025-03-24');
});

test('a single recent driver reads clean without an old count', () => {
  const report = buildDriverReport([{ name: 'Realtek PCIe GbE Family Controller', provider: 'Realtek', version: '10.75.324.2025', date: '2025-03-24' }], { now: NOW });
  assert.equal(report.total, 1);
  assert.equal(report.old, 0);
  assert.equal(report.summary, '1 third-party driver · oldest 2025-03-24 (Realtek PCIe GbE Family Controller).');
  assert.equal(report.detail, 'read 1 third-party driver · read-only. nothing is changed.');
});

test('no drivers reads clean', () => {
  const report = buildDriverReport([], { now: NOW });
  assert.equal(report.total, 0);
  assert.equal(report.old, 0);
  assert.equal(report.oldest, null);
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, 'no third-party drivers were found.');
  assert.equal(report.detail, 'read-only. nothing is changed.');
  assert.equal(report.text.split('\n').length, 3);
});

test('the report caps the rows at 12 and says the oldest are shown', () => {
  const rows = [];
  for (let index = 0; index < 15; index += 1) {
    rows.push({
      name: `Driver ${index + 1}`,
      provider: 'Vendor',
      version: '1.0.0.0',
      date: `2026-01-${String(index + 1).padStart(2, '0')}`,
    });
  }
  const report = buildDriverReport(rows, { now: NOW });
  assert.equal(report.total, 15);
  assert.equal(report.rows.length, 12);
  assert.equal(report.detail, 'read 15 third-party drivers · the 12 oldest are shown · read-only. nothing is changed.');
  assert.equal(driverText(report).split('\n').length, 15);
});

test('readDriverDates reads the runner output and is off Windows', async () => {
  const report = await readDriverDates({
    platform: 'win32',
    runner: async () => JSON.stringify(FIXTURE),
    now: NOW,
  });
  assert.equal(report.available, true);
  assert.equal(report.readable, true);
  assert.equal(report.total, 4);
  assert.equal(report.summary, '4 third-party drivers · 2 older than 5 years · oldest 2020-05-27 (AMD Special Tools Driver).');

  await assert.rejects(
    readDriverDates({ platform: 'win32', runner: async () => { throw new Error('Access is denied.'); }, now: NOW }),
    /Access is denied/
  );

  const other = await readDriverDates({ platform: 'linux', runner: async () => '[]', now: NOW });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.equal(other.text, '');
});
