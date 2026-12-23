'use strict';

// The firmware card reads the BIOS, the board and the PC type through one
// PowerShell call and turns them into plain lines. Every runner is injected,
// so the test never reads the real firmware.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  FIRMWARE_SCRIPT,
  OLD_YEARS,
  shortMaker,
  parseFirmwareJson,
  parseFirmware,
  buildFirmwareReport,
  firmwareText,
  readFirmwareInfo,
} = require('../src/firmware-info');

const NOW = Date.parse('2026-12-23T00:00:00Z');

function payload({
  bios = { Manufacturer: 'American Megatrends International, LLC.', SMBIOSBIOSVersion: 'FHc', ReleaseDate: '/Date(1699488000000)/', Version: 'ALASKA - 1072009' },
  board = { Manufacturer: 'Gigabyte Technology Co., Ltd.', Product: 'Z790 AORUS ELITE AX', Version: '1.0' },
  system = { Manufacturer: 'Gigabyte Technology Co., Ltd.', Model: 'Z790 AORUS ELITE AX', SystemFamily: 'Z790 MB', PCSystemType: 1, PCSystemTypeEx: 1 },
} = {}) {
  return JSON.stringify({ bios: [bios], board: [board], system: [system] });
}

const REAL_PC = payload();

test('the PowerShell script reads the BIOS, the board and the computer system in one call', () => {
  assert.match(FIRMWARE_SCRIPT, /Get-CimInstance Win32_BIOS/);
  assert.match(FIRMWARE_SCRIPT, /Get-CimInstance Win32_BaseBoard/);
  assert.match(FIRMWARE_SCRIPT, /Get-CimInstance Win32_ComputerSystem/);
  assert.match(FIRMWARE_SCRIPT, /SMBIOSBIOSVersion/);
  assert.match(FIRMWARE_SCRIPT, /ReleaseDate/);
  assert.match(FIRMWARE_SCRIPT, /SystemFamily/);
  assert.match(FIRMWARE_SCRIPT, /PCSystemTypeEx/);
  assert.match(FIRMWARE_SCRIPT, /ConvertTo-Json -Compress/);
  assert.equal(OLD_YEARS, 3);
});

test('shortMaker drops the legal words and keeps the plain name', () => {
  assert.equal(shortMaker('Gigabyte Technology Co., Ltd.'), 'Gigabyte');
  assert.equal(shortMaker('American Megatrends International, LLC.'), 'American Megatrends');
  assert.equal(shortMaker('ASUSTeK COMPUTER INC.'), 'ASUSTeK');
  assert.equal(shortMaker('Micro-Star International Co., Ltd.'), 'Micro-Star');
  assert.equal(shortMaker('Dell Inc.'), 'Dell');
  assert.equal(shortMaker('LENOVO'), 'LENOVO');
  assert.equal(shortMaker(''), '');
});

test('parseFirmware reads the real PC shape and falls back to the plain BIOS version', () => {
  const parsed = parseFirmware(REAL_PC);
  assert.deepEqual(parsed.bios, {
    maker: 'American Megatrends International, LLC.',
    makerShort: 'American Megatrends',
    version: 'FHc',
    date: '2023-11-09',
  });
  assert.deepEqual(parsed.board, {
    maker: 'Gigabyte Technology Co., Ltd.',
    makerShort: 'Gigabyte',
    model: 'Z790 AORUS ELITE AX',
    version: '1.0',
  });
  assert.deepEqual(parsed.system, {
    maker: 'Gigabyte Technology Co., Ltd.',
    makerShort: 'Gigabyte',
    model: 'Z790 AORUS ELITE AX',
    family: 'Z790 MB',
    type: 'desktop',
  });

  const fallback = parseFirmware(payload({ bios: { Manufacturer: 'AMI', SMBIOSBIOSVersion: '', ReleaseDate: '2024-02-03T00:00:00', Version: 'ALASKA - 1072009' } }));
  assert.equal(fallback.bios.version, 'ALASKA - 1072009');
  assert.equal(fallback.bios.date, '2024-02-03');
});

test('parseFirmwareJson reads single objects, empty text and junk', () => {
  const single = JSON.stringify({ bios: { Manufacturer: 'AMI' }, board: { Product: 'X' }, system: { PCSystemType: 2 } });
  assert.equal(parseFirmwareJson(single).bios.Manufacturer, 'AMI');
  assert.equal(parseFirmwareJson(single).system.PCSystemType, 2);
  assert.deepEqual(parseFirmwareJson(''), { bios: null, board: null, system: null });
  const junk = JSON.stringify({ bios: [null, 'x'], board: 'x', system: [] });
  assert.deepEqual(parseFirmwareJson(junk), { bios: null, board: null, system: null });
  assert.throws(() => parseFirmwareJson('not json'), /invalid firmware list/);
});

test('the real PC shape reads as Gigabyte Z790 with a 3 year old BIOS', () => {
  const report = buildFirmwareReport(REAL_PC, { now: NOW });
  assert.equal(report.tone, 'warn');
  assert.equal(report.bios.ageYears, 3);
  assert.equal(report.bios.old, true);
  assert.equal(report.summary, 'board Gigabyte Z790 AORUS ELITE AX · bios FHc from 2023-11-09 (3 years old) · desktop.');
  assert.equal(report.detail, 'read from the Windows firmware records · bios by American Megatrends · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { bios: 'FHc', biosDate: '2023-11-09', board: 'Z790 AORUS ELITE AX', type: 'desktop' });
  assert.deepEqual(report.rows, [
    { id: 'board', label: 'board', detail: 'Gigabyte Technology Co., Ltd. · version 1.0', state: 'Z790 AORUS ELITE AX', old: false },
    { id: 'bios', label: 'bios', detail: 'American Megatrends International, LLC. · version FHc', state: '2023-11-09', old: true },
    { id: 'type', label: 'pc type', detail: 'system family Z790 MB', state: 'desktop', old: false },
  ]);
  const lines = report.text.split('\n');
  assert.equal(lines[0], 'Ezuryseth firmware');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines[3], 'board · Gigabyte Technology Co., Ltd. · version 1.0 · Z790 AORUS ELITE AX');
  assert.equal(lines[4], 'bios · American Megatrends International, LLC. · version FHc · 2023-11-09');
  assert.equal(lines[5], 'pc type · system family Z790 MB · desktop');
  assert.equal(lines.length, 6);
  assert.equal(firmwareText(report), report.text);
});

test('a recent BIOS stays calm and reads without the age words', () => {
  const recent = payload({
    bios: { Manufacturer: 'American Megatrends International, LLC.', SMBIOSBIOSVersion: 'FJd', ReleaseDate: '/Date(1748736000000)/', Version: 'ALASKA' },
    board: { Manufacturer: 'Gigabyte Technology Co., Ltd.', Product: 'Z790 AORUS ELITE AX', Version: '1.0' },
    system: { Manufacturer: 'Gigabyte Technology Co., Ltd.', Model: 'Z790 AORUS ELITE AX', SystemFamily: 'Z790 MB', PCSystemType: 1, PCSystemTypeEx: 1 },
  });
  const report = buildFirmwareReport(recent, { now: NOW });
  assert.equal(report.tone, 'ok');
  assert.equal(report.bios.date, '2025-06-01');
  assert.equal(report.bios.ageYears, 1);
  assert.equal(report.bios.old, false);
  assert.equal(report.summary, 'board Gigabyte Z790 AORUS ELITE AX · bios FJd from 2025-06-01 · desktop.');
  assert.equal(report.rows[1].old, false);
});

test('a laptop reads as laptop and uses the extended PC type first', () => {
  const laptop = payload({
    bios: { Manufacturer: 'LENOVO', SMBIOSBIOSVersion: 'N23ET86W', ReleaseDate: '/Date(1684368000000)/', Version: 'N23ET86W' },
    board: { Manufacturer: 'LENOVO', Product: '20KN', Version: 'SDK0J40697 WIN' },
    system: { Manufacturer: 'LENOVO', Model: '20KN', SystemFamily: 'ThinkPad T480', PCSystemType: 2, PCSystemTypeEx: 2 },
  });
  const report = buildFirmwareReport(laptop, { now: NOW });
  assert.equal(report.tone, 'warn');
  assert.equal(report.system.type, 'laptop');
  assert.equal(report.summary, 'board LENOVO 20KN · bios N23ET86W from 2023-05-18 (3 years old) · laptop.');
  assert.equal(report.detail, 'read from the Windows firmware records · bios by LENOVO · read-only. nothing is changed.');
  assert.equal(report.rows[2].detail, 'system family ThinkPad T480');
  assert.equal(report.rows[2].state, 'laptop');

  const slate = payload({ system: { Manufacturer: 'Microsoft', Model: 'Surface', SystemFamily: 'Surface', PCSystemType: 1, PCSystemTypeEx: 8 } });
  assert.equal(buildFirmwareReport(slate, { now: NOW }).system.type, 'tablet');

  const fallback = payload({ system: { Manufacturer: 'Dell Inc.', Model: 'XPS', SystemFamily: 'XPS', PCSystemType: 2, PCSystemTypeEx: 0 } });
  assert.equal(buildFirmwareReport(fallback, { now: NOW }).system.type, 'laptop');
});

test('missing pieces are left out and the empty read stays calm', () => {
  const boardOnly = JSON.stringify({ bios: [], board: [{ Manufacturer: 'ASRock', Product: 'B650M', Version: '' }], system: [] });
  const boardReport = buildFirmwareReport(boardOnly, { now: NOW });
  assert.equal(boardReport.tone, 'ok');
  assert.equal(boardReport.summary, 'board ASRock B650M.');
  assert.equal(boardReport.detail, 'read from the Windows firmware records · read-only. nothing is changed.');
  assert.deepEqual(boardReport.rows, [
    { id: 'board', label: 'board', detail: 'ASRock', state: 'B650M', old: false },
  ]);
  assert.deepEqual(boardReport.stats, { bios: '—', biosDate: '—', board: 'B650M', type: '—' });

  const dateOnly = JSON.stringify({ bios: [{ Manufacturer: '', SMBIOSBIOSVersion: '', ReleaseDate: '2022-01-15', Version: '' }], board: [], system: [] });
  const dateReport = buildFirmwareReport(dateOnly, { now: NOW });
  assert.equal(dateReport.summary, 'bios from 2022-01-15 (4 years old).');
  assert.equal(dateReport.rows[0].detail, 'the bios maker is not named.');
  assert.equal(dateReport.rows[0].state, '2022-01-15');

  const empty = buildFirmwareReport('', { now: NOW });
  assert.equal(empty.tone, 'ok');
  assert.deepEqual(empty.rows, []);
  assert.equal(empty.summary, 'no firmware records were found.');
  assert.equal(empty.detail, 'read from the Windows firmware records · read-only. nothing is changed.');
  assert.deepEqual(empty.stats, { bios: '—', biosDate: '—', board: '—', type: '—' });
  assert.equal(empty.text, 'Ezuryseth firmware\nno firmware records were found.\nread from the Windows firmware records · read-only. nothing is changed.');
});

test('readFirmwareInfo runs the runner once and names the failing and non-Windows paths', async () => {
  let calls = 0;
  const report = await readFirmwareInfo({
    platform: 'win32',
    now: NOW,
    runner: async () => {
      calls += 1;
      return REAL_PC;
    },
  });
  assert.equal(calls, 1);
  assert.equal(report.available, true);
  assert.equal(report.readable, true);
  assert.equal(report.summary, 'board Gigabyte Z790 AORUS ELITE AX · bios FHc from 2023-11-09 (3 years old) · desktop.');

  const other = await readFirmwareInfo({ platform: 'linux', runner: async () => { throw new Error('should not run'); } });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.equal(other.detail, 'Not available on this system.');
  assert.deepEqual(other.rows, []);
  assert.deepEqual(other.stats, { bios: '—', biosDate: '—', board: '—', type: '—' });

  await assert.rejects(
    readFirmwareInfo({ platform: 'win32', runner: async () => { throw new Error('access denied'); } }),
    /access denied/
  );
  await assert.rejects(
    readFirmwareInfo({ platform: 'win32', runner: async () => 'not json' }),
    /invalid firmware list/
  );
});
