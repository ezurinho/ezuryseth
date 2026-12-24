'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFENDER_TIMEOUT_MS,
  STALE_DAYS,
  parseWmiDate,
  ageDays,
  parseDefenderJson,
  buildDefenderReport,
  defenderText,
  readDefenderCheck,
} = require('../src/defender-check');

const NOW = Date.parse('2026-12-24T00:53:00.000Z');
const TODAY = '2026-12-23T20:38:59.868Z';
const YESTERDAY = '2026-12-22T23:22:39.000Z';
const THREE_DAYS = '2026-12-21T00:00:00.000Z';
const TEN_DAYS = '2026-12-14T00:00:00.000Z';

const REAL_JSON = JSON.stringify({
  realTime: false,
  tamper: false,
  sigVersion: '1.467.132.0',
  sigUpdated: '/Date(1797981759000)/',
  quickScanEnd: '/Date(1798058339868)/',
  fullScanEnd: null,
  pua: 0,
  exPaths: 21,
  exExt: 1,
  exProc: 29,
  exIp: 1,
});

test('parseWmiDate reads the WMI date, an ISO date and junk', () => {
  assert.equal(parseWmiDate('/Date(1797981759000)/'), '2026-12-22T23:22:39.000Z');
  assert.equal(parseWmiDate('2026-12-22T23:22:39.000Z'), '2026-12-22T23:22:39.000Z');
  assert.equal(parseWmiDate(null), null);
  assert.equal(parseWmiDate(''), null);
  assert.equal(parseWmiDate('junk'), null);
  assert.equal(parseWmiDate('/Date(nope)/'), null);
});

test('ageDays reads today, one day and many days', () => {
  assert.equal(ageDays(TODAY, NOW), 0);
  assert.equal(ageDays(YESTERDAY, NOW), 1);
  assert.equal(ageDays(THREE_DAYS, NOW), 3);
  assert.equal(ageDays(null, NOW), null);
  assert.equal(ageDays('junk', NOW), null);
  assert.equal(DEFENDER_TIMEOUT_MS, 20000);
  assert.equal(STALE_DAYS, 7);
});

test('parseDefenderJson reads an object and rejects junk', () => {
  assert.deepEqual(parseDefenderJson(REAL_JSON), JSON.parse(REAL_JSON));
  assert.equal(parseDefenderJson(''), null);
  assert.equal(parseDefenderJson('junk'), null);
  assert.equal(parseDefenderJson('[1,2]'), null);
  assert.equal(parseDefenderJson('null'), null);
});

test('the real PC shape reads warn with real-time off and 52 exclusions', () => {
  const report = buildDefenderReport({
    realTime: false,
    tamper: false,
    sigVersion: '1.467.132.0',
    sigUpdated: YESTERDAY,
    quickScanEnd: TODAY,
    fullScanEnd: null,
    pua: 0,
    exPaths: 21,
    exExt: 1,
    exProc: 29,
    exIp: 1,
    now: NOW,
  });
  assert.equal(report.summary, 'real-time off · signatures 1 day ago · 52 exclusions · last scan today.');
  assert.equal(report.detail, 'read from the Windows Defender status · read-only. nothing is changed.');
  assert.equal(report.tone, 'warn');
  assert.deepEqual(report.stats, { realTime: 'off', signatures: '1 day ago', exclusions: '52', lastScan: 'today', status: 'check' });
  assert.equal(report.rows.length, 7);
  assert.deepEqual(report.rows.map((row) => row.id), ['realtime', 'signatures', 'quickscan', 'fullscan', 'exclusions', 'pua', 'tamper']);
  assert.equal(report.rows[0].detail, 'real-time protection is off · windows is not checking files as they open.');
  assert.equal(report.rows[0].state, 'off');
  assert.equal(report.rows[0].warn, true);
  assert.equal(report.rows[1].detail, 'signatures 1.467.132.0 · updated 1 day ago.');
  assert.equal(report.rows[1].state, '1 day ago');
  assert.equal(report.rows[1].warn, false);
  assert.equal(report.rows[2].detail, 'the last quick scan ended today.');
  assert.equal(report.rows[2].state, 'today');
  assert.equal(report.rows[3].detail, 'no full scan is on record.');
  assert.equal(report.rows[3].state, 'never');
  assert.equal(report.rows[4].detail, '52 items are excluded from Defender: 21 folders, 1 extension, 29 processes and 1 address.');
  assert.equal(report.rows[4].state, '52');
  assert.equal(report.rows[4].warn, true);
  assert.equal(report.rows[5].detail, 'pua protection is off · windows does not block potentially unwanted apps.');
  assert.equal(report.rows[5].warn, true);
  assert.equal(report.rows[6].detail, 'tamper protection is off · apps can change the Defender settings.');
  assert.equal(report.rows[6].warn, true);
  assert.match(report.text, /^Ezuryseth defender\nreal-time off · signatures 1 day ago · 52 exclusions · last scan today\./);
});

test('a clean PC shape reads calm with every switch on and no exclusions', () => {
  const report = buildDefenderReport({
    realTime: true,
    tamper: true,
    sigVersion: '1.467.132.0',
    sigUpdated: TODAY,
    quickScanEnd: TODAY,
    fullScanEnd: THREE_DAYS,
    pua: 1,
    exPaths: 0,
    exExt: 0,
    exProc: 0,
    exIp: 0,
    now: NOW,
  });
  assert.equal(report.summary, 'real-time on · signatures today · 0 exclusions · last scan today.');
  assert.equal(report.tone, 'ok');
  assert.equal(report.stats.status, 'clean');
  assert.equal(report.rows[0].detail, 'real-time protection is on · windows checks files as they open.');
  assert.equal(report.rows[0].warn, false);
  assert.equal(report.rows[1].detail, 'signatures 1.467.132.0 · updated today.');
  assert.equal(report.rows[1].state, 'today');
  assert.equal(report.rows[3].detail, 'the last full scan ended 3 days ago.');
  assert.equal(report.rows[3].state, '3 days ago');
  assert.equal(report.rows[4].detail, 'nothing is excluded from Defender.');
  assert.equal(report.rows[4].state, '0');
  assert.equal(report.rows[4].warn, false);
  assert.equal(report.rows[5].detail, 'pua protection is on · windows blocks potentially unwanted apps.');
  assert.equal(report.rows[6].detail, 'tamper protection is on · apps cannot change the Defender settings.');
  assert.equal(report.rows.some((row) => row.warn), false);
});

test('stale signatures turn the card amber', () => {
  const report = buildDefenderReport({
    realTime: true,
    tamper: true,
    sigVersion: '1.467.132.0',
    sigUpdated: TEN_DAYS,
    quickScanEnd: TODAY,
    fullScanEnd: null,
    pua: 1,
    now: NOW,
  });
  assert.equal(report.summary, 'real-time on · signatures 10 days ago · 0 exclusions · last scan today.');
  assert.equal(report.tone, 'warn');
  assert.equal(report.rows[1].detail, 'signatures 1.467.132.0 · updated 10 days ago.');
  assert.equal(report.rows[1].state, '10 days ago');
  assert.equal(report.rows[1].warn, true);
});

test('exclusion rows read one kind, one item and many kinds', () => {
  const folders = buildDefenderReport({ realTime: true, tamper: true, pua: 1, exPaths: 3, now: NOW });
  assert.equal(folders.rows[4].detail, '3 folders are excluded from Defender.');
  assert.equal(folders.rows[4].state, '3');
  assert.equal(folders.rows[4].warn, true);
  const one = buildDefenderReport({ realTime: true, tamper: true, pua: 1, exProc: 1, now: NOW });
  assert.equal(one.rows[4].detail, '1 process is excluded from Defender.');
  assert.equal(one.rows[4].state, '1');
  const two = buildDefenderReport({ realTime: true, tamper: true, pua: 1, exPaths: 2, exIp: 1, now: NOW });
  assert.equal(two.rows[4].detail, '3 items are excluded from Defender: 2 folders and 1 address.');
  const extensions = buildDefenderReport({ realTime: true, tamper: true, pua: 1, exExt: 2, now: NOW });
  assert.equal(extensions.rows[4].detail, '2 extensions are excluded from Defender.');
});

test('unknown values read plainly and stay calm', () => {
  const report = buildDefenderReport({ now: NOW });
  assert.equal(report.summary, 'real-time unknown · signatures unknown · 0 exclusions · last scan never.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { realTime: 'unknown', signatures: 'unknown', exclusions: '0', lastScan: 'never', status: 'clean' });
  assert.equal(report.rows[0].detail, 'the real-time protection state could not be read.');
  assert.equal(report.rows[1].detail, 'the signature version could not be read.');
  assert.equal(report.rows[2].detail, 'no quick scan is on record.');
  assert.equal(report.rows[3].detail, 'no full scan is on record.');
  assert.equal(report.rows[4].detail, 'nothing is excluded from Defender.');
  assert.equal(report.rows[5].detail, 'the pua protection setting could not be read.');
  assert.equal(report.rows[6].detail, 'the tamper protection state could not be read.');
  assert.equal(report.rows.some((row) => row.warn), false);

  const noDate = buildDefenderReport({ realTime: true, tamper: true, pua: 1, sigVersion: '1.467.132.0', now: NOW });
  assert.equal(noDate.rows[1].detail, 'signatures 1.467.132.0 · the update date could not be read.');
  assert.equal(noDate.rows[1].state, 'unknown');
  assert.equal(noDate.rows[1].warn, false);
  assert.equal(noDate.summary, 'real-time on · signatures unknown · 0 exclusions · last scan never.');
});

test('defenderText lists one plain line per row', () => {
  const report = buildDefenderReport({ realTime: true, tamper: true, pua: 1, sigVersion: '1.467.132.0', sigUpdated: TODAY, quickScanEnd: TODAY, now: NOW });
  const lines = defenderText(report).split('\n');
  assert.equal(lines[0], 'Ezuryseth defender');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines.length, 3 + report.rows.length);
  assert.equal(lines[3], 'real-time protection · real-time protection is on · windows checks files as they open. · on');
});

test('readDefenderCheck runs the script once and names the failing and non-Windows paths', async () => {
  let calls = 0;
  const real = await readDefenderCheck({ platform: 'win32', runScript: async () => { calls += 1; return REAL_JSON; }, now: NOW });
  assert.equal(calls, 1);
  assert.equal(real.summary, 'real-time off · signatures 1 day ago · 52 exclusions · last scan today.');
  assert.equal(real.tone, 'warn');

  const clean = await readDefenderCheck({
    platform: 'win32',
    runScript: async () => JSON.stringify({ realTime: true, tamper: true, sigVersion: '1.467.132.0', sigUpdated: TODAY, quickScanEnd: TODAY, fullScanEnd: null, pua: 1, exPaths: 0, exExt: 0, exProc: 0, exIp: 0 }),
    now: NOW,
  });
  assert.equal(clean.tone, 'ok');
  assert.equal(clean.stats.realTime, 'on');

  await assert.rejects(() => readDefenderCheck({ platform: 'win32', runScript: async () => { throw new Error('boom'); } }), /Windows did not return the Defender status\./);
  await assert.rejects(() => readDefenderCheck({ platform: 'win32', runScript: async () => 'junk' }), /Windows did not return the Defender status\./);

  const other = await readDefenderCheck({ platform: 'linux', runScript: async () => REAL_JSON });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.deepEqual(other.stats, { realTime: '—', signatures: '—', exclusions: '—', lastScan: '—', status: '—' });
  assert.equal(other.rows.length, 0);
});
