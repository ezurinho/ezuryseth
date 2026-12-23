'use strict';

// The page file card reads the page file size, the current use, the peak use
// and the size setting from Windows and turns them into plain lines. Every
// runner is injected, so the test never reads the real PC.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  HIGH_USE,
  PAGE_FILE_QUERY,
  formatMb,
  parsePageFile,
  buildPageFileReport,
  pageFileText,
  readPageFile,
} = require('../src/page-file');

const REAL_PC = JSON.stringify({
  automatic: false,
  usage: [{ Name: 'C:\\pagefile.sys', AllocatedBaseSize: 49152, CurrentUsage: 3790, PeakUsage: 13883 }],
  settings: [{ Name: 'c:\\pagefile.sys', InitialSize: 49152, MaximumSize: 98304 }],
});

const AUTO_PC = JSON.stringify({
  automatic: true,
  usage: [{ Name: 'C:\\pagefile.sys', AllocatedBaseSize: 16384, CurrentUsage: 2150, PeakUsage: 4096 }],
  settings: [],
});

test('the query reads the page file usage, the setting and the automatic flag without admin rights', () => {
  assert.match(PAGE_FILE_QUERY, /Win32_ComputerSystem/);
  assert.match(PAGE_FILE_QUERY, /AutomaticManagedPagefile/);
  assert.match(PAGE_FILE_QUERY, /Win32_PageFileUsage/);
  assert.match(PAGE_FILE_QUERY, /AllocatedBaseSize/);
  assert.match(PAGE_FILE_QUERY, /CurrentUsage/);
  assert.match(PAGE_FILE_QUERY, /PeakUsage/);
  assert.match(PAGE_FILE_QUERY, /Win32_PageFileSetting/);
  assert.match(PAGE_FILE_QUERY, /InitialSize/);
  assert.match(PAGE_FILE_QUERY, /MaximumSize/);
  assert.equal(HIGH_USE, 80);
});

test('formatMb turns megabytes into short sizes', () => {
  assert.equal(formatMb(49152), '48 GB');
  assert.equal(formatMb(3790), '3.7 GB');
  assert.equal(formatMb(13883), '13.6 GB');
  assert.equal(formatMb(1024), '1 GB');
  assert.equal(formatMb(512), '512 MB');
  assert.equal(formatMb(64), '64 MB');
  assert.equal(formatMb(1.5), '1.5 MB');
  assert.equal(formatMb(0), '');
  assert.equal(formatMb('junk'), '');
});

test('parsePageFile reads the real PC shape and the automatic shape', () => {
  const real = parsePageFile(REAL_PC);
  assert.equal(real.available, true);
  assert.equal(real.automatic, false);
  assert.deepEqual(real.usage, [{ name: 'C:\\pagefile.sys', allocatedMb: 49152, currentMb: 3790, peakMb: 13883 }]);
  assert.deepEqual(real.settings, [{ name: 'c:\\pagefile.sys', initialMb: 49152, maximumMb: 98304 }]);

  const auto = parsePageFile(AUTO_PC);
  assert.equal(auto.automatic, true);
  assert.equal(auto.usage.length, 1);
  assert.deepEqual(auto.settings, []);
});

test('parsePageFile handles single objects, missing pieces and junk', () => {
  const single = parsePageFile(JSON.stringify({
    automatic: 'True',
    usage: { Name: 'D:\\pagefile.sys', AllocatedBaseSize: 8192, CurrentUsage: 1024, PeakUsage: 2048 },
    settings: { Name: 'D:\\pagefile.sys', InitialSize: 0, MaximumSize: 0 },
  }));
  assert.equal(single.automatic, true);
  assert.equal(single.usage.length, 1);
  assert.equal(single.settings.length, 1);
  assert.equal(single.settings[0].initialMb, 0);

  const junk = parsePageFile(JSON.stringify({
    automatic: false,
    usage: [{ Name: '', AllocatedBaseSize: 4096 }, { Name: 'C:\\pagefile.sys', AllocatedBaseSize: 0 }, null],
    settings: [null, { Name: 'C:\\pagefile.sys' }],
  }));
  assert.deepEqual(junk.usage, []);
  assert.deepEqual(junk.settings, [{ name: 'C:\\pagefile.sys', initialMb: 0, maximumMb: 0 }]);

  assert.deepEqual(parsePageFile(''), { available: false, automatic: false, usage: [], settings: [] });
  assert.deepEqual(parsePageFile('not json'), { available: false, automatic: false, usage: [], settings: [] });
  assert.deepEqual(parsePageFile('null'), { available: false, automatic: false, usage: [], settings: [] });
});

test('the real PC shape reads calm with the size, the use, the peak and the custom range', () => {
  const report = buildPageFileReport(parsePageFile(REAL_PC));
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, 'page file 48 GB · 3.7 GB in use · peak 13.6 GB · custom size from 48 GB to 96 GB.');
  assert.equal(report.detail, 'read from the Windows page file settings · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { size: '48 GB', inUse: '3.7 GB', peak: '13.6 GB', managed: 'custom' });
  assert.deepEqual(report.rows, [
    { id: 'pagefile', label: 'page file', detail: 'C:\\pagefile.sys · the hidden file windows uses when ram is full.', state: '48 GB', warn: false },
    { id: 'inuse', label: 'in use', detail: '3.7 GB of 48 GB in use right now.', state: '8%', warn: false },
    { id: 'peak', label: 'peak', detail: 'the most the page file has used since the last start.', state: '13.6 GB', warn: false },
    { id: 'managed', label: 'managed by', detail: 'a custom size is set in windows: 48 GB to 96 GB.', state: 'custom', warn: false },
  ]);
  const lines = report.text.split('\n');
  assert.equal(lines[0], 'Ezuryseth page file');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines[3], 'page file · C:\\pagefile.sys · the hidden file windows uses when ram is full. · 48 GB');
  assert.equal(lines[4], 'in use · 3.7 GB of 48 GB in use right now. · 8%');
  assert.equal(lines[5], 'peak · the most the page file has used since the last start. · 13.6 GB');
  assert.equal(lines[6], 'managed by · a custom size is set in windows: 48 GB to 96 GB. · custom');
  assert.equal(lines.length, 7);
  assert.equal(pageFileText(report), report.text);
});

test('a Windows managed page file reads calm and names Windows', () => {
  const report = buildPageFileReport(parsePageFile(AUTO_PC));
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, 'page file 16 GB · 2.1 GB in use · peak 4 GB · windows manages the size.');
  assert.deepEqual(report.stats, { size: '16 GB', inUse: '2.1 GB', peak: '4 GB', managed: 'windows' });
  assert.equal(report.rows[3].detail, 'windows sets the size.');
  assert.equal(report.rows[3].state, 'windows');
});

test('a custom size with only one bound reads plainly, and a zero setting reads Windows managed', () => {
  const initialOnly = JSON.parse(REAL_PC);
  initialOnly.settings[0].MaximumSize = 0;
  const from = buildPageFileReport(parsePageFile(JSON.stringify(initialOnly)));
  assert.equal(from.summary, 'page file 48 GB · 3.7 GB in use · peak 13.6 GB · custom size from 48 GB.');
  assert.equal(from.rows[3].detail, 'a custom size is set in windows: 48 GB.');

  const maxOnly = JSON.parse(REAL_PC);
  maxOnly.settings[0].InitialSize = 0;
  const upTo = buildPageFileReport(parsePageFile(JSON.stringify(maxOnly)));
  assert.equal(upTo.summary, 'page file 48 GB · 3.7 GB in use · peak 13.6 GB · custom size up to 96 GB.');
  assert.equal(upTo.rows[3].detail, 'a custom size is set in windows: up to 96 GB.');

  const zero = JSON.parse(REAL_PC);
  zero.settings[0].InitialSize = 0;
  zero.settings[0].MaximumSize = 0;
  const managed = buildPageFileReport(parsePageFile(JSON.stringify(zero)));
  assert.equal(managed.stats.managed, 'windows');
  assert.equal(managed.summary, 'page file 48 GB · 3.7 GB in use · peak 13.6 GB · windows manages the size.');
});

test('a page file that is almost full turns the card amber and says so', () => {
  const full = JSON.parse(REAL_PC);
  full.usage[0].CurrentUsage = 45000;
  const report = buildPageFileReport(parsePageFile(JSON.stringify(full)));
  assert.equal(report.tone, 'warn');
  assert.equal(report.summary, 'page file 48 GB · 43.9 GB in use · peak 13.6 GB · custom size from 48 GB to 96 GB · almost full.');
  assert.equal(report.rows[1].detail, '43.9 GB of 48 GB in use right now.');
  assert.equal(report.rows[1].state, '92%');
  assert.equal(report.rows[1].warn, true);
  assert.equal(report.rows[0].warn, false);
  assert.equal(report.rows[2].warn, false);
});

test('no page file turns the card amber and names what needs one', () => {
  const report = buildPageFileReport(parsePageFile(JSON.stringify({ automatic: false, usage: [], settings: [] })));
  assert.equal(report.tone, 'warn');
  assert.equal(report.summary, 'no page file is set.');
  assert.equal(report.detail, 'read from the Windows page file settings · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { size: '—', inUse: '—', peak: '—', managed: 'off' });
  assert.deepEqual(report.rows, [
    { id: 'pagefile', label: 'page file', detail: 'windows has no page file on this pc. some apps and crash dumps need one.', state: 'off', warn: true },
  ]);
  assert.equal(report.text.split('\n')[0], 'Ezuryseth page file');
  assert.equal(report.text.split('\n')[1], 'no page file is set.');
});

test('more than one page file is named in the page file row', () => {
  const two = JSON.parse(REAL_PC);
  two.usage.push({ Name: 'D:\\pagefile.sys', AllocatedBaseSize: 8192, CurrentUsage: 512, PeakUsage: 1024 });
  const report = buildPageFileReport(parsePageFile(JSON.stringify(two)));
  assert.equal(report.rows[0].detail, 'C:\\pagefile.sys · and 1 more page file.');
  assert.equal(report.summary, 'page file 48 GB · 3.7 GB in use · peak 13.6 GB · custom size from 48 GB to 96 GB.');

  const three = JSON.parse(REAL_PC);
  three.usage.push({ Name: 'D:\\pagefile.sys', AllocatedBaseSize: 8192, CurrentUsage: 512, PeakUsage: 1024 });
  three.usage.push({ Name: 'E:\\pagefile.sys', AllocatedBaseSize: 4096, CurrentUsage: 256, PeakUsage: 512 });
  const reportThree = buildPageFileReport(parsePageFile(JSON.stringify(three)));
  assert.equal(reportThree.rows[0].detail, 'C:\\pagefile.sys · and 2 more page files.');
});

test('readPageFile runs the runner once and names the failing and non-Windows paths', async () => {
  let calls = 0;
  const report = await readPageFile({
    platform: 'win32',
    run: async () => {
      calls += 1;
      return REAL_PC;
    },
  });
  assert.equal(calls, 1);
  assert.equal(report.available, true);
  assert.equal(report.readable, true);
  assert.equal(report.summary, 'page file 48 GB · 3.7 GB in use · peak 13.6 GB · custom size from 48 GB to 96 GB.');

  const other = await readPageFile({ platform: 'linux', run: async () => { throw new Error('should not run'); } });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.equal(other.detail, 'Not available on this system.');
  assert.deepEqual(other.rows, []);
  assert.deepEqual(other.stats, { size: '—', inUse: '—', peak: '—', managed: '—' });

  await assert.rejects(
    readPageFile({ platform: 'win32', run: async () => { throw new Error('access denied'); } }),
    /Windows did not return the page file settings/
  );
});
