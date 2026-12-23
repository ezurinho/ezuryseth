'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseRegValue,
  parseActivation,
  buildSettingsReport,
  settingsText,
  readWindowsSettings,
} = require('../src/windows-settings');

const NOW = Date.parse('2026-12-23T00:00:00Z');

const ALL_ON = {
  fastStartup: 1,
  hibernation: 1,
  storageSense: 1,
  reservedStorage: 1,
  updatePause: null,
  activation: 1,
};

test('parseRegValue reads dword and string values and returns null when the value is missing', () => {
  assert.equal(parseRegValue('    HiberbootEnabled    REG_DWORD    0x1\n', 'HiberbootEnabled'), 1);
  assert.equal(parseRegValue('    HiberbootEnabled    REG_DWORD    0x0\n', 'HiberbootEnabled'), 0);
  assert.equal(parseRegValue('    PauseUpdatesExpiryTime    REG_SZ    2099-08-17T20:09:55Z\n', 'PauseUpdatesExpiryTime'), '2099-08-17T20:09:55Z');
  assert.equal(parseRegValue('    01    REG_DWORD    0x1\n', '01'), 1);
  assert.equal(parseRegValue('    Other    REG_DWORD    0x1\n', 'HiberbootEnabled'), null);
  assert.equal(parseRegValue('', 'HiberbootEnabled'), null);
});

test('parseActivation reads the license status from the CIM json', () => {
  assert.equal(parseActivation('[{"Name":"Windows(R), Professional edition","LicenseStatus":1}]'), 1);
  assert.equal(parseActivation('{"Name":"Windows(R), Professional edition","LicenseStatus":0}'), 0);
  assert.equal(parseActivation('[]'), null);
  assert.equal(parseActivation(''), null);
  assert.equal(parseActivation('not json'), undefined);
});

test('all six settings on reads clean and keeps the fixed order', () => {
  const report = buildSettingsReport(ALL_ON, { now: NOW });
  assert.equal(report.total, 6);
  assert.equal(report.on, 6);
  assert.equal(report.off, 0);
  assert.equal(report.paused, 0);
  assert.equal(report.notActivated, 0);
  assert.equal(report.unknown, 0);
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, '6 settings · all on.');
  assert.equal(report.detail, 'read 6 Windows settings · read-only. nothing is changed.');
  assert.deepEqual(report.rows.map((row) => row.id), [
    'fast-startup',
    'hibernation',
    'storage-sense',
    'reserved-storage',
    'update-pause',
    'activation',
  ]);
  assert.equal(report.rows[0].state, 'on');
  assert.equal(report.rows[0].stateText, 'on');
  assert.equal(report.rows[0].guidance, 'Fast Startup is on. Windows saves part of the startup state to start faster.');
  assert.equal(report.rows[5].stateText, 'activated');
  assert.equal(report.rows[5].guidance, 'Windows is activated.');
  assert.match(report.text, /^Ezuryseth Windows settings\n6 settings · all on\.\nread 6 Windows settings · read-only\. nothing is changed\.\nfast startup: on · Fast Startup is on\. Windows saves part of the startup state to start faster\./);
});

test('a paused update and off settings are counted and turn the card amber', () => {
  const report = buildSettingsReport({
    fastStartup: 0,
    hibernation: 0,
    storageSense: 1,
    reservedStorage: 1,
    updatePause: '2099-08-17T20:09:55Z',
    activation: 1,
  }, { now: NOW });
  assert.equal(report.on, 3);
  assert.equal(report.off, 2);
  assert.equal(report.paused, 1);
  assert.equal(report.notActivated, 0);
  assert.equal(report.unknown, 0);
  assert.equal(report.tone, 'warn');
  assert.equal(report.summary, '6 settings · 3 on · 2 off · 1 paused.');
  const byId = Object.fromEntries(report.rows.map((row) => [row.id, row]));
  assert.equal(byId['fast-startup'].state, 'off');
  assert.equal(byId['fast-startup'].guidance, 'Fast Startup is off. Windows does a full start every time. Turn it on in Control Panel > Power Options > Choose what the power buttons do.');
  assert.equal(byId.hibernation.state, 'off');
  assert.match(byId.hibernation.guidance, /Turn it on with powercfg \/h on in an admin terminal\./);
  assert.equal(byId['storage-sense'].state, 'on');
  assert.equal(byId['reserved-storage'].state, 'on');
  assert.equal(byId['update-pause'].state, 'paused');
  assert.equal(byId['update-pause'].stateText, 'paused until 2099-08-17');
  assert.equal(byId['update-pause'].guidance, 'Windows updates are paused until 2099-08-17. Resume them in Settings > Windows Update.');
  assert.match(report.text, /windows updates: paused until 2099-08-17 · Windows updates are paused until 2099-08-17\./);
});

test('a pause date in the past reads as updates on', () => {
  const report = buildSettingsReport({
    ...ALL_ON,
    updatePause: '2025-01-01T00:00:00Z',
  }, { now: NOW });
  const row = report.rows.find((item) => item.id === 'update-pause');
  assert.equal(row.state, 'on');
  assert.equal(row.stateText, 'on');
  assert.equal(row.guidance, 'Windows updates are on. Windows checks for updates as usual.');
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, '6 settings · all on.');
});

test('windows not activated is named and turns the card amber', () => {
  const report = buildSettingsReport({
    ...ALL_ON,
    activation: 0,
  }, { now: NOW });
  assert.equal(report.on, 5);
  assert.equal(report.off, 0);
  assert.equal(report.notActivated, 1);
  assert.equal(report.tone, 'warn');
  assert.equal(report.summary, '6 settings · 5 on · 1 not activated.');
  const row = report.rows.find((item) => item.id === 'activation');
  assert.equal(row.state, 'off');
  assert.equal(row.stateText, 'not activated');
  assert.equal(row.guidance, 'Windows is not activated. Open Settings > System > Activation to fix it.');
  assert.match(report.text, /windows activation: not activated · Windows is not activated\./);
});

test('missing and unreadable values are named unknown', () => {
  const report = buildSettingsReport({
    fastStartup: null,
    hibernation: undefined,
    storageSense: null,
    reservedStorage: undefined,
    updatePause: undefined,
    activation: undefined,
  }, { now: NOW });
  assert.equal(report.on, 0);
  assert.equal(report.off, 0);
  assert.equal(report.paused, 0);
  assert.equal(report.notActivated, 0);
  assert.equal(report.unknown, 6);
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, '6 settings · 6 unknown.');
  const byId = Object.fromEntries(report.rows.map((row) => [row.id, row]));
  assert.equal(byId['fast-startup'].state, 'unknown');
  assert.equal(byId['fast-startup'].guidance, 'Fast Startup state could not be read. Open Control Panel > Power Options to check it.');
  assert.equal(byId.hibernation.state, 'unknown');
  assert.equal(byId['storage-sense'].state, 'unknown');
  assert.equal(byId['reserved-storage'].state, 'unknown');
  assert.equal(byId['update-pause'].state, 'unknown');
  assert.equal(byId.activation.state, 'unknown');
  assert.equal(byId.activation.guidance, 'Windows activation state could not be read. Open Settings > System > Activation to check it.');
});

test('readWindowsSettings reads the registry and activation through the runner', async () => {
  const runner = async (command, args) => {
    if (command === 'powershell.exe') {
      return { ok: true, stdout: '[{"Name":"Windows(R), Professional edition","LicenseStatus":1}]', stderr: '' };
    }
    assert.equal(command, 'reg');
    const key = args[1];
    const name = args[3];
    if (key.includes('StorageSense')) {
      return { ok: true, stdout: '    01    REG_DWORD    0x1\n', stderr: '' };
    }
    if (key.includes('WindowsUpdate')) {
      return { ok: false, stdout: '', stderr: 'ERROR: The system was unable to find the specified registry key or value.' };
    }
    if (key.includes('Session Manager')) {
      return { ok: true, stdout: '    HiberbootEnabled    REG_DWORD    0x0\n', stderr: '' };
    }
    return { ok: true, stdout: `    ${name}    REG_DWORD    0x1\n`, stderr: '' };
  };
  const report = await readWindowsSettings({ platform: 'win32', runner, now: NOW });
  assert.equal(report.available, true);
  assert.equal(report.readable, true);
  assert.equal(report.on, 5);
  assert.equal(report.off, 1);
  assert.equal(report.paused, 0);
  assert.equal(report.notActivated, 0);
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, '6 settings · 5 on · 1 off.');
  assert.equal(report.rows.find((row) => row.id === 'fast-startup').state, 'off');
  assert.equal(report.rows.find((row) => row.id === 'update-pause').state, 'on');
  assert.equal(report.rows.find((row) => row.id === 'activation').stateText, 'activated');
});

test('readWindowsSettings reports unknown when the runner fails and is off Windows', async () => {
  const failing = async () => ({ ok: false, stdout: '', stderr: 'Access is denied.' });
  const report = await readWindowsSettings({ platform: 'win32', runner: failing, now: NOW });
  assert.equal(report.unknown, 6);
  assert.equal(report.on, 0);
  assert.equal(report.summary, '6 settings · 6 unknown.');

  const other = await readWindowsSettings({ platform: 'linux', runner: failing, now: NOW });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.equal(other.text, '');
});

test('settingsText lists one plain line per setting', () => {
  const report = buildSettingsReport(ALL_ON, { now: NOW });
  const text = settingsText(report);
  assert.equal(text.split('\n').length, 9);
  assert.match(text, /hibernation: on · Hibernation is on\. Windows can save open apps to the disk\./);
  assert.match(text, /storage sense: on · Storage Sense is on\. Windows can free space on its own\./);
  assert.match(text, /reserved storage: on · Reserved storage is on\. Windows keeps space for updates and system files\./);
  assert.match(text, /windows updates: on · Windows updates are on\. Windows checks for updates as usual\./);
  assert.match(text, /windows activation: activated · Windows is activated\./);
});
