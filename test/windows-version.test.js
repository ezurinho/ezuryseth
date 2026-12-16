'use strict';

// The Windows build row reads the release from the registry values winver
// shows and names the last day of updates for that release. Nothing here
// writes to the registry or needs administrator rights.
const assert = require('node:assert/strict');
const test = require('node:test');

const {
  VERSION_KEY,
  WINDOWS_10_END,
  parseCurrentVersion,
  releaseName,
  classifyWindowsRelease,
  readWindowsVersion,
} = require('../src/windows-version');

// Trimmed `reg query ...\CurrentVersion` output on a Windows 11 24H2 PC.
const REG_OUTPUT = [
  '',
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion',
  '    ProductName    REG_SZ    Windows 11 Pro',
  '    DisplayVersion    REG_SZ    24H2',
  '    EditionID    REG_SZ    Professional',
  '    CurrentBuild    REG_SZ    26100',
  '    CurrentBuildNumber    REG_SZ    26100',
  '    UBR    REG_DWORD    0x2810',
  '    ReleaseId    REG_SZ    2009',
  '',
].join('\r\n');

const NOW = Date.parse('2026-12-16T10:00:00Z');

test('parses the registry values reg query prints', () => {
  const values = parseCurrentVersion(REG_OUTPUT);
  assert.equal(values.productName, 'Windows 11 Pro');
  assert.equal(values.displayVersion, '24H2');
  assert.equal(values.editionId, 'Professional');
  assert.equal(values.buildNumber, 26100);
  assert.equal(values.revision, 0x2810);
  const empty = parseCurrentVersion('nonsense');
  assert.equal(empty.buildNumber, 0);
  assert.equal(empty.displayVersion, '');
  assert.equal(parseCurrentVersion('    UBR    REG_DWORD    0x20\r\n').revision, 32);
});

test('the release name follows the build number, not the product name', () => {
  assert.equal(releaseName(26200, '25H2'), 'Windows 11 25H2');
  assert.equal(releaseName(26100, '24H2'), 'Windows 11 24H2');
  assert.equal(releaseName(26100, ''), 'Windows 11 24H2');
  assert.equal(releaseName(27000, '27H1'), 'Windows 11 27H1');
  assert.equal(releaseName(19045, '22H2'), 'Windows 10 22H2');
  assert.equal(releaseName(19044, '21H2'), 'Windows 10');
  assert.equal(releaseName(0, ''), '');
});

test('a supported Windows 11 release passes and names the update date', () => {
  const info = classifyWindowsRelease({ buildNumber: 26200, revision: 10253, now: NOW });
  assert.equal(info.readable, true);
  assert.equal(info.family, 'windows11');
  assert.equal(info.supported, true);
  assert.equal(info.build, '26200.10253');
  assert.equal(info.name, 'Windows 11 25H2');
  assert.equal(info.endDate, '2027-10-12');
  assert.equal(info.detail, 'Windows 11 25H2, build 26200.10253. Updates to 2027-10-12.');
});

test('a Windows 11 release past its update date warns and names the date', () => {
  const info = classifyWindowsRelease({ buildNumber: 26100, revision: 10253, now: NOW });
  assert.equal(info.supported, false);
  assert.equal(info.endDate, '2026-10-13');
  assert.match(info.detail, /^Windows 11 24H2 reached end of updates on 2026-10-13\./);
  assert.match(info.detail, /Move to the newest release in Windows Update\./);
  // The same build was still supported the day before the date.
  const before = classifyWindowsRelease({ buildNumber: 26100, now: Date.parse('2026-10-12T10:00:00Z') });
  assert.equal(before.supported, true);
  assert.match(before.detail, /Updates to 2026-10-13\./);
});

test('a business edition reads the business end date', () => {
  const home = classifyWindowsRelease({ buildNumber: 26100, editionId: 'Core', now: NOW });
  const enterprise = classifyWindowsRelease({ buildNumber: 26100, editionId: 'Enterprise', now: NOW });
  assert.equal(home.endDate, '2026-10-13');
  assert.equal(enterprise.endDate, '2027-10-12');
  assert.equal(enterprise.supported, true);
  assert.equal(classifyWindowsRelease({ buildNumber: 26100, editionId: 'Education', now: NOW }).supported, true);
});

test('Windows 10 warns with the end of support date', () => {
  const info = classifyWindowsRelease({ buildNumber: 19045, revision: 5247, now: NOW });
  assert.equal(info.family, 'windows10');
  assert.equal(info.supported, false);
  assert.equal(info.endDate, WINDOWS_10_END);
  assert.equal(info.detail, 'Windows 10 22H2, build 19045.5247. Support ended 2025-10-14; Windows 11 is the current release.');
});

test('a build outside the release table reads info without a wrong date', () => {
  const info = classifyWindowsRelease({ buildNumber: 27000, revision: 1, now: NOW });
  assert.equal(info.family, 'windows11');
  assert.equal(info.supported, null);
  assert.equal(info.endDate, '');
  assert.equal(info.detail, 'Windows 11, build 27000.1. This build is not in the release table.');
  const blank = classifyWindowsRelease({ buildNumber: 0 });
  assert.equal(blank.readable, false);
  assert.equal(blank.detail, 'Could not read the Windows version.');
});

test('the probe reads the registry on Windows and reports the release', async () => {
  const calls = [];
  const info = await readWindowsVersion({
    platform: 'win32',
    now: NOW,
    runner: (command, args) => {
      calls.push([command, ...args]);
      return Promise.resolve({ ok: true, stdout: REG_OUTPUT });
    },
  });
  assert.deepEqual(calls, [['reg', 'query', VERSION_KEY]]);
  assert.equal(info.available, true);
  assert.equal(info.readable, true);
  assert.equal(info.name, 'Windows 11 24H2');
  assert.equal(info.build, '26100.10256');
  assert.equal(info.supported, false);
  assert.match(info.detail, /^Windows 11 24H2 reached end of updates/);
});

test('the probe falls back to os.release() and reports unreadable off Windows', async () => {
  const fallback = await readWindowsVersion({
    platform: 'win32',
    release: '10.0.26200',
    now: NOW,
    runner: () => Promise.reject(new Error('reg is missing')),
  });
  assert.equal(fallback.readable, true);
  assert.equal(fallback.name, 'Windows 11 25H2');
  assert.equal(fallback.supported, true);
  const linux = await readWindowsVersion({ platform: 'linux', runner: async () => ({ ok: true, stdout: REG_OUTPUT }) });
  assert.equal(linux.available, false);
  assert.equal(linux.readable, false);
  assert.equal(linux.detail, 'Not available on this system.');
  const blank = await readWindowsVersion({
    platform: 'win32',
    release: '',
    runner: async () => ({ ok: false, stdout: '' }),
  });
  assert.equal(blank.readable, false);
  assert.equal(blank.detail, 'Could not read the Windows version.');
});

console.log('windows version rows ok');
