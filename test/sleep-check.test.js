'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  POWER_KEY,
  SESSION_POWER_KEY,
  SLEEP_AFTER_GUID,
  WAKE_TIMERS_GUID,
  parseSleepStates,
  standbyFromStates,
  parsePowerSettings,
  parseWakeDevices,
  parseRegNumber,
  formatDuration,
  buildSleepReport,
  sleepText,
  readSleepCheck,
} = require('../src/sleep-check');

const STATES_S3 = [
  'The following sleep states are available on this system:',
  '    Standby (S3)',
  '',
  'The following sleep states are not available on this system:',
  '    Standby (S1)',
  '\tThe system firmware does not support this standby state.',
  '',
  '    Standby (S2)',
  '\tThe system firmware does not support this standby state.',
  '',
  '    Hibernate',
  '\tHibernation has not been enabled.',
  '',
  '    Standby (S0 Low Power Idle)',
  '\tThe system firmware does not support this standby state.',
  '',
  '    Hybrid Sleep',
  '\tHibernation is not available.',
  '',
  '    Fast Startup',
  '\tHibernation is not available.',
].join('\r\n');

const STATES_S0 = [
  'The following sleep states are available on this system:',
  '    Standby (S0 Low Power Idle) Network Connected',
  '    Hibernate',
  '    Fast Startup',
  '',
  'The following sleep states are not available on this system:',
  '    Standby (S1)',
  '\tThe system firmware does not support this standby state.',
  '',
  '    Standby (S2)',
  '\tThe system firmware does not support this standby state.',
  '',
  '    Standby (S3)',
  '\tThe system firmware does not support this standby state.',
  '',
  '    Hybrid Sleep',
  '\tHibernation is not available.',
].join('\r\n');

const STATES_NONE = [
  'The following sleep states are not available on this system:',
  '    Standby (S1)',
  '\tThe system firmware does not support this standby state.',
  '',
  '    Standby (S2)',
  '\tThe system firmware does not support this standby state.',
  '',
  '    Standby (S3)',
  '\tThe system firmware does not support this standby state.',
  '',
  '    Hibernate',
  '\tHibernation has not been enabled.',
  '',
  '    Standby (S0 Low Power Idle)',
  '\tThe system firmware does not support this standby state.',
  '',
  '    Hybrid Sleep',
  '\tHibernation is not available.',
  '',
  '    Fast Startup',
  '\tHibernation is not available.',
].join('\r\n');

const SLEEP_QUERY = [
  'Power Scheme GUID: de58d1d7-a8d5-4de4-97a5-0e34835e1600  (Ultimate Performance)',
  '  Subgroup GUID: 238c9fa8-0aad-41ed-83f4-97be242c8f20  (Sleep)',
  '    GUID Alias: SUB_SLEEP',
  '    Power Setting GUID: 29f6c1db-86da-48c5-9fdb-f2b67b1f44da  (Sleep after)',
  '      GUID Alias: STANDBYIDLE',
  '      Minimum Possible Setting: 0x00000000',
  '      Maximum Possible Setting: 0xffffffff',
  '      Possible Settings increment: 0x00000001',
  '      Possible Settings units: Seconds',
  '    Current AC Power Setting Index: 0x00000000',
  '    Current DC Power Setting Index: 0x00000000',
  '',
  '    Power Setting GUID: 94ac6d29-73ce-41a6-809f-6363ba21b47e  (Allow hybrid sleep)',
  '      GUID Alias: HYBRIDSLEEP',
  '      Possible Setting Index: 000',
  '      Possible Setting Friendly Name: Off',
  '      Possible Setting Index: 001',
  '      Possible Setting Friendly Name: On',
  '    Current AC Power Setting Index: 0x00000001',
  '    Current DC Power Setting Index: 0x00000001',
  '',
  '    Power Setting GUID: 9d7815a6-7ee4-497e-8888-515a05f02364  (Hibernate after)',
  '      GUID Alias: HIBERNATEIDLE',
  '      Minimum Possible Setting: 0x00000000',
  '      Maximum Possible Setting: 0xffffffff',
  '      Possible Settings increment: 0x00000001',
  '      Possible Settings units: Seconds',
  '    Current AC Power Setting Index: 0x00000000',
  '    Current DC Power Setting Index: 0x00000000',
  '',
  '    Power Setting GUID: bd3b718a-0680-4d9d-8ab2-e1d2b4ac806d  (Allow wake timers)',
  '      GUID Alias: RTCWAKE',
  '      Possible Setting Index: 000',
  '      Possible Setting Friendly Name: Disable',
  '      Possible Setting Index: 001',
  '      Possible Setting Friendly Name: Enable',
  '      Possible Setting Index: 002',
  '      Possible Setting Friendly Name: Important Wake Timers Only',
  '    Current AC Power Setting Index: 0x00000001',
  '    Current DC Power Setting Index: 0x00000001',
].join('\r\n');

const WAKE_DEVICES = [
  'HID Keyboard Device (001)',
  'HID-compliant mouse (004)',
  'HID Keyboard Device (021)',
  'HID-compliant mouse (017)',
  'HID Keyboard Device (044)',
  'HID-compliant mouse (033)',
  'HID Keyboard Device (054)',
  'HID Keyboard Device (076)',
].join('\r\n');

const REG_HIBERNATE_OFF = 'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Power\r\n    HibernateEnabled    REG_DWORD    0x0\r\n';
const REG_HIBERNATE_ON = 'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Power\r\n    HibernateEnabled    REG_DWORD    0x1\r\n';
const REG_FAST_OFF = 'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power\r\n    HiberbootEnabled    REG_DWORD    0x0\r\n';
const REG_FAST_ON = 'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power\r\n    HiberbootEnabled    REG_DWORD    0x1\r\n';

test('parseSleepStates reads the real PC output and the modern standby output', () => {
  const s3 = parseSleepStates(STATES_S3);
  assert.deepEqual(s3, { s0: false, s1: false, s2: false, s3: true, found: true });
  assert.equal(standbyFromStates(s3), 's3');
  const s0 = parseSleepStates(STATES_S0);
  assert.deepEqual(s0, { s0: true, s1: false, s2: false, s3: false, found: true });
  assert.equal(standbyFromStates(s0), 's0');
  const none = parseSleepStates(STATES_NONE);
  assert.deepEqual(none, { s0: false, s1: false, s2: false, s3: false, found: true });
  assert.equal(standbyFromStates(none), 'none');
  assert.equal(standbyFromStates(parseSleepStates('')), 'unknown');
  assert.equal(standbyFromStates(parseSleepStates('junk output')), 'unknown');
});

test('parsePowerSettings reads the sleep after and wake timers values by GUID', () => {
  const settings = parsePowerSettings(SLEEP_QUERY);
  assert.deepEqual(settings[SLEEP_AFTER_GUID], { ac: 0, dc: 0 });
  assert.deepEqual(settings[WAKE_TIMERS_GUID], { ac: 1, dc: 1 });
  assert.deepEqual(settings['94ac6d29-73ce-41a6-809f-6363ba21b47e'], { ac: 1, dc: 1 });
  assert.equal(settings['00000000-0000-0000-0000-000000000000'], undefined);
  assert.deepEqual(parsePowerSettings(''), {});
  assert.deepEqual(parsePowerSettings('Power Setting GUID: nope'), {});
});

test('parseWakeDevices reads the armed devices and skips NONE', () => {
  const devices = parseWakeDevices(WAKE_DEVICES);
  assert.equal(devices.length, 8);
  assert.equal(devices[0], 'HID Keyboard Device (001)');
  assert.equal(devices[7], 'HID Keyboard Device (076)');
  assert.deepEqual(parseWakeDevices('NONE'), []);
  assert.deepEqual(parseWakeDevices(''), []);
  assert.deepEqual(parseWakeDevices('HID Keyboard Device (001)\r\nHID Keyboard Device (001)\r\n'), ['HID Keyboard Device (001)']);
});

test('parseRegNumber reads hex and decimal registry values', () => {
  assert.equal(parseRegNumber(REG_HIBERNATE_OFF, 'HibernateEnabled'), 0);
  assert.equal(parseRegNumber(REG_HIBERNATE_ON, 'HibernateEnabled'), 1);
  assert.equal(parseRegNumber(REG_FAST_OFF, 'HiberbootEnabled'), 0);
  assert.equal(parseRegNumber(REG_FAST_ON, 'HiberbootEnabled'), 1);
  assert.equal(parseRegNumber('    HibernateEnabled    REG_DWORD    2\r\n', 'HibernateEnabled'), 2);
  assert.equal(parseRegNumber('junk', 'HibernateEnabled'), null);
  assert.equal(parseRegNumber('', 'HibernateEnabled'), null);
});

test('formatDuration reads seconds, minutes and hours', () => {
  assert.equal(formatDuration(0), 'never');
  assert.equal(formatDuration(-5), 'never');
  assert.equal(formatDuration(45), '45 s');
  assert.equal(formatDuration(900), '15 min');
  assert.equal(formatDuration(3600), '1 hour');
  assert.equal(formatDuration(5400), '1.5 hours');
  assert.equal(formatDuration(7200), '2 hours');
});

test('the real PC shape reads warn with s3, hibernate off and wake timers on', () => {
  const report = buildSleepReport({
    standby: 's3',
    hibernate: 'off',
    fastStartup: 'off',
    wakeTimers: 'on',
    sleepAfter: { ac: 0, dc: 0 },
    wakeDevices: parseWakeDevices(WAKE_DEVICES),
  });
  assert.equal(report.summary, 'sleep s3 · hibernate off · fast startup off · wake timers on.');
  assert.equal(report.detail, 'read from the Windows sleep settings · read-only. nothing is changed.');
  assert.equal(report.tone, 'warn');
  assert.deepEqual(report.stats, { sleep: 's3', hibernate: 'off', fastStartup: 'off', wakeTimers: 'on', status: 'check' });
  assert.equal(report.rows.length, 6);
  assert.equal(report.rows[0].detail, 'standby (s3) is available · modern standby (s0) is not supported.');
  assert.equal(report.rows[0].state, 's3');
  assert.equal(report.rows[1].detail, 'hibernation is off · the hibernation file is not on the disk.');
  assert.equal(report.rows[2].detail, 'fast startup is off · windows does a full start every time.');
  assert.equal(report.rows[3].detail, 'the pc never sleeps on its own.');
  assert.equal(report.rows[3].state, 'never');
  assert.equal(report.rows[4].detail, 'wake timers are on · apps and windows can wake this pc from sleep.');
  assert.equal(report.rows[4].warn, true);
  assert.equal(report.rows[5].detail, '8 devices can wake this pc: HID Keyboard Device (001), HID-compliant mouse (004), HID Keyboard Device (021) and 5 more.');
  assert.equal(report.rows[5].state, '8');
  assert.match(report.text, /^Ezuryseth sleep\nsleep s3 · hibernate off · fast startup off · wake timers on\./);
  assert.equal(sleepText(report), report.text);
});

test('a modern standby laptop reads calm with sleep after on ac and battery', () => {
  const report = buildSleepReport({
    standby: 's0',
    hibernate: 'on',
    fastStartup: 'on',
    wakeTimers: 'off',
    sleepAfter: { ac: 1800, dc: 900 },
    wakeDevices: ['HID Keyboard Device'],
  });
  assert.equal(report.summary, 'sleep s0 · hibernate on · fast startup on · wake timers off.');
  assert.equal(report.tone, 'ok');
  assert.equal(report.stats.status, 'clean');
  assert.equal(report.rows[0].detail, 'modern standby (s0) is available · the pc stays ready to wake fast.');
  assert.equal(report.rows[1].detail, 'hibernation is on · windows saves the session to disk and turns the pc off.');
  assert.equal(report.rows[2].detail, 'fast startup is on · windows saves part of the start state to start faster.');
  assert.equal(report.rows[3].detail, 'the pc goes to sleep after 30 min on ac and 15 min on battery.');
  assert.equal(report.rows[3].state, '30 min');
  assert.equal(report.rows[4].detail, 'wake timers are off · apps cannot wake this pc from sleep.');
  assert.equal(report.rows[5].detail, '1 device can wake this pc: HID Keyboard Device.');
  assert.equal(report.rows[5].state, '1');
});

test('important wake timers stay calm and a same AC and DC timeout reads once', () => {
  const report = buildSleepReport({
    standby: 's3',
    hibernate: 'on',
    fastStartup: 'on',
    wakeTimers: 'important',
    sleepAfter: { ac: 3600, dc: 3600 },
    wakeDevices: [],
  });
  assert.equal(report.summary, 'sleep s3 · hibernate on · fast startup on · wake timers important.');
  assert.equal(report.tone, 'ok');
  assert.equal(report.rows[3].detail, 'the pc goes to sleep after 1 hour.');
  assert.equal(report.rows[3].state, '1 hour');
  assert.equal(report.rows[4].detail, 'wake timers are on for important tasks only · windows can wake this pc for updates.');
  assert.equal(report.rows[4].state, 'important');
  assert.equal(report.rows[4].warn, false);
  assert.equal(report.rows[5].detail, 'no device can wake this pc from sleep.');
  assert.equal(report.rows[5].state, 'none');
});

test('unknown values read plainly and stay calm', () => {
  const report = buildSleepReport();
  assert.equal(report.summary, 'sleep unknown · hibernate unknown · fast startup unknown · wake timers unknown.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { sleep: 'unknown', hibernate: 'unknown', fastStartup: 'unknown', wakeTimers: 'unknown', status: 'clean' });
  assert.equal(report.rows[0].detail, 'the sleep states could not be read.');
  assert.equal(report.rows[1].detail, 'the hibernation setting could not be read.');
  assert.equal(report.rows[2].detail, 'the fast startup setting could not be read.');
  assert.equal(report.rows[3].detail, 'the sleep timeout could not be read.');
  assert.equal(report.rows[4].detail, 'the wake timers setting could not be read.');
  assert.equal(report.rows[5].detail, 'the wake devices could not be read.');
});

test('no standby sleep state turns the card amber', () => {
  const report = buildSleepReport({
    standby: 'none',
    hibernate: 'off',
    fastStartup: 'off',
    wakeTimers: 'off',
    sleepAfter: { ac: 0, dc: 0 },
    wakeDevices: [],
  });
  assert.equal(report.summary, 'sleep none · hibernate off · fast startup off · wake timers off.');
  assert.equal(report.tone, 'warn');
  assert.equal(report.rows[0].detail, 'no standby sleep state is available on this pc.');
  assert.equal(report.rows[0].state, 'none');
  assert.equal(report.rows[0].warn, true);
});

test('readSleepCheck runs the runners once and names the failing and non-Windows paths', async () => {
  const calls = [];
  const report = await readSleepCheck({
    platform: 'win32',
    runStates: async () => { calls.push('states'); return STATES_S3; },
    runSleep: async () => { calls.push('sleep'); return SLEEP_QUERY; },
    runWake: async () => { calls.push('wake'); return WAKE_DEVICES; },
    runReg: async (key, value) => {
      calls.push(`reg:${key}:${value}`);
      if (value === 'HibernateEnabled') return REG_HIBERNATE_OFF;
      return REG_FAST_OFF;
    },
  });
  assert.equal(calls.filter((c) => c === 'states').length, 1);
  assert.equal(calls.filter((c) => c === 'sleep').length, 1);
  assert.equal(calls.filter((c) => c === 'wake').length, 1);
  assert.ok(calls.includes(`reg:${POWER_KEY}:HibernateEnabled`));
  assert.ok(calls.includes(`reg:${SESSION_POWER_KEY}:HiberbootEnabled`));
  assert.equal(report.summary, 'sleep s3 · hibernate off · fast startup off · wake timers on.');
  assert.equal(report.tone, 'warn');

  const off = await readSleepCheck({ platform: 'linux' });
  assert.equal(off.available, false);
  assert.equal(off.summary, 'Not available on this system.');
  assert.equal(off.text, '');

  const fail = async () => { throw new Error('nope'); };
  await assert.rejects(
    () => readSleepCheck({ platform: 'win32', runStates: fail, runSleep: fail, runWake: fail, runReg: fail }),
    /Windows did not return the sleep settings\./
  );

  const partial = await readSleepCheck({
    platform: 'win32',
    runStates: fail,
    runSleep: fail,
    runWake: fail,
    runReg: async (key, value) => (value === 'HibernateEnabled' ? REG_HIBERNATE_ON : REG_FAST_ON),
  });
  assert.equal(partial.summary, 'sleep unknown · hibernate on · fast startup on · wake timers unknown.');
  assert.equal(partial.tone, 'ok');
  assert.equal(partial.rows[0].state, 'unknown');
  assert.equal(partial.rows[1].state, 'on');
  assert.equal(partial.rows[2].state, 'on');
  assert.equal(partial.rows[3].state, 'unknown');
  assert.equal(partial.rows[4].state, 'unknown');
  assert.equal(partial.rows[5].state, 'unknown');
});
