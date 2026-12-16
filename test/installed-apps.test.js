'use strict';

// The installed programs list is read-only: it parses the uninstall keys,
// keeps one row per program, sums the estimated sizes and never asks for
// administrator rights.
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  LIST_LIMIT,
  INSTALLED_APPS_SCRIPT,
  isoDate,
  parseInstalledApps,
  summarizeInstalledApps,
  readInstalledApps,
  formatBytes,
} = require('../src/installed-apps');

test('the script reads the three uninstall keys and never writes', () => {
  assert.match(INSTALLED_APPS_SCRIPT, /HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall/);
  assert.match(INSTALLED_APPS_SCRIPT, /WOW6432Node/);
  assert.match(INSTALLED_APPS_SCRIPT, /HKCU:/);
  assert.match(INSTALLED_APPS_SCRIPT, /EstimatedSize/);
  assert.doesNotMatch(INSTALLED_APPS_SCRIPT, /Remove-Item|Set-ItemProperty|Uninstall-Package/);
});

test('install dates become ISO strings only when eight digits', () => {
  assert.equal(isoDate('20260115'), '2026-01-15');
  assert.equal(isoDate('2026'), '');
  assert.equal(isoDate(''), '');
  assert.equal(isoDate(null), '');
});

test('the parser dedupes the same program and sorts the biggest first', () => {
  const stdout = JSON.stringify([
    { name: 'Bravo', version: '1.0', publisher: 'B Corp', installDate: '20260105', size: 2000 },
    { name: 'Alpha', version: '2.0', publisher: 'A Corp', installDate: '20250101', size: 5000 },
    { name: 'Bravo', version: '1.0', publisher: 'B Corp', installDate: '20260105', size: 9000 },
    { name: 'No Size', version: '', publisher: '', installDate: '', size: 0 },
    { name: '   ', version: '9', publisher: '', installDate: '', size: 10 },
  ]);
  const apps = parseInstalledApps(stdout);
  assert.equal(apps.length, 3);
  assert.equal(apps[0].name, 'Bravo');
  assert.equal(apps[0].size, 9000);
  assert.equal(apps[0].installDate, '2026-01-05');
  assert.equal(apps[1].name, 'Alpha');
  assert.equal(apps[2].name, 'No Size');
  assert.equal(apps[2].size, 0);
});

test('a single object from ConvertTo-Json still becomes one row', () => {
  const apps = parseInstalledApps('{"name":"Solo","version":"3.1","size":1024}');
  assert.equal(apps.length, 1);
  assert.equal(apps[0].name, 'Solo');
  assert.equal(apps[0].size, 1024);
});

test('an empty list and junk output are handled', () => {
  assert.deepEqual(parseInstalledApps('[]'), []);
  assert.throws(() => parseInstalledApps('not json at all'), /readable program list/);
  assert.throws(() => parseInstalledApps('{ "name": '), /readable program list/);
});

test('the summary counts every row and totals only the sized ones', () => {
  const apps = [
    { name: 'One', version: '1', size: 3 * 1024 * 1024 * 1024 },
    { name: 'Two', version: '1', size: 512 * 1024 * 1024 },
    { name: 'Three', version: '1', size: 0 },
  ];
  const summary = summarizeInstalledApps(apps);
  assert.equal(summary.count, 3);
  assert.equal(summary.sized, 2);
  assert.equal(summary.totalSize, 3.5 * 1024 * 1024 * 1024);
  assert.equal(summary.apps.length, 3);
  assert.equal(summary.truncated, false);
  assert.equal(summary.detail, '3 programs, about 4 GB estimated.');
  assert.equal(formatBytes(3.5 * 1024 * 1024 * 1024), '4 GB');
  assert.equal(formatBytes(1024 * 1024 * 1024), '1 GB');
  assert.equal(formatBytes(512 * 1024 * 1024), '512 MB');
  assert.equal(formatBytes(0), '0 B');
});

test('the summary caps the list and names the truncation', () => {
  const apps = Array.from({ length: 5 }, (_, index) => ({
    name: `App ${index}`,
    version: '1',
    size: (5 - index) * 1024 * 1024,
  }));
  const summary = summarizeInstalledApps(apps, { limit: 2 });
  assert.equal(summary.count, 5);
  assert.equal(summary.apps.length, 2);
  assert.equal(summary.truncated, true);
  assert.equal(summary.apps[0].name, 'App 0');
  assert.equal(summary.apps[1].name, 'App 1');
  assert.equal(summarizeInstalledApps([]).detail, 'No installed programs found in the uninstall keys.');
  assert.equal(summarizeInstalledApps(null).count, 0);
});

test('the reader runs PowerShell on Windows and returns the summary', async () => {
  const calls = [];
  const runner = async (command, args) => {
    calls.push({ command, args });
    return {
      ok: true,
      stdout: JSON.stringify([
        { name: 'Editor', version: '4.2', publisher: 'Editor Co', installDate: '20260401', size: 1073741824 },
        { name: 'Player', version: '1.0', publisher: '', installDate: '', size: 0 },
      ]),
    };
  };
  const result = await readInstalledApps({ platform: 'win32', runner });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, 'powershell.exe');
  assert.ok(calls[0].args.includes('-NoProfile'));
  assert.equal(result.available, true);
  assert.equal(result.readable, true);
  assert.equal(result.count, 2);
  assert.equal(result.sized, 1);
  assert.equal(result.totalSize, 1024 * 1024 * 1024);
  assert.match(result.detail, /^2 programs, about 1 GB estimated\.$/);
});

test('the reader fails closed on another platform and on a bad reply', async () => {
  const other = await readInstalledApps({ platform: 'linux', runner: () => { throw new Error('no'); } });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.apps.length, 0);

  const bad = await readInstalledApps({ platform: 'win32', runner: async () => ({ ok: false, stdout: '', stderr: 'denied' }) });
  assert.equal(bad.readable, false);
  assert.equal(bad.detail, 'Could not read the installed programs.');

  const junk = await readInstalledApps({ platform: 'win32', runner: async () => ({ ok: true, stdout: 'noise' }) });
  assert.equal(junk.readable, false);

  const crash = await readInstalledApps({ platform: 'win32', runner: async () => { throw new Error('boom'); } });
  assert.equal(crash.readable, false);
});

test('the default limit is named and the list carries the biggest programs', () => {
  assert.equal(LIST_LIMIT, 60);
});
