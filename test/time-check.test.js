'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  TIME_ZONE_KEY,
  W32TIME_PARAMS_KEY,
  parseRegNumber,
  toSigned32,
  formatOffset,
  parseTimeZone,
  parseTimeService,
  parseW32Time,
  buildTimeReport,
  timeText,
  readTimeCheck,
} = require('../src/time-check');

const TZ_REAL = [
  'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\TimeZoneInformation',
  '    Bias    REG_DWORD    0x168',
  '    DaylightBias    REG_DWORD    0xffffffc4',
  '    DaylightName    REG_SZ    @tzres.dll,-161',
  '    DaylightStart    REG_BINARY    00000300020002000000000000000000',
  '    DynamicDaylightTimeDisabled    REG_DWORD    0x0',
  '    StandardBias    REG_DWORD    0x0',
  '    StandardName    REG_SZ    @tzres.dll,-162',
  '    StandardStart    REG_BINARY    00000B00010002000000000000000000',
  '    TimeZoneKeyName    REG_SZ    Central Standard Time',
  '    ActiveTimeBias    REG_DWORD    0x168',
].join('\r\n');

const TZ_UTC = [
  'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\TimeZoneInformation',
  '    Bias    REG_DWORD    0x0',
  '    DaylightStart    REG_BINARY    00000000000000000000000000000000',
  '    DynamicDaylightTimeDisabled    REG_DWORD    0x0',
  '    TimeZoneKeyName    REG_SZ    UTC',
  '    ActiveTimeBias    REG_DWORD    0x0',
  '    RealTimeIsUniversal    REG_DWORD    0x1',
].join('\r\n');

const TZ_PLUS1 = [
  'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\TimeZoneInformation',
  '    Bias    REG_DWORD    0xffffffc4',
  '    DaylightStart    REG_BINARY    00000300020002000000000000000000',
  '    DynamicDaylightTimeDisabled    REG_DWORD    0x1',
  '    TimeZoneKeyName    REG_SZ    W. Europe Standard Time',
  '    ActiveTimeBias    REG_DWORD    0xffffffc4',
].join('\r\n');

const SC_DEMAND = [
  '[SC] QueryServiceConfig SUCCESS',
  '',
  'SERVICE_NAME: w32time',
  '        TYPE               : 20  WIN32_SHARE_PROCESS ',
  '        START_TYPE         : 3   DEMAND_START',
  '        ERROR_CONTROL      : 1   NORMAL',
].join('\r\n');

const SC_AUTO = 'SERVICE_NAME: w32time\r\n        START_TYPE         : 2   AUTO_START\r\n';
const SC_DISABLED = 'SERVICE_NAME: w32time\r\n        START_TYPE         : 4   DISABLED\r\n';

const PARAMS_REAL = [
  'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Services\\W32Time\\Parameters',
  '    ServiceDll    REG_EXPAND_SZ    %systemroot%\\system32\\w32time.dll',
  '    ServiceDllUnloadOnStop    REG_DWORD    0x1',
  '    ServiceMain    REG_SZ    SvchostEntry_W32Time',
  '    Type    REG_SZ    NTP',
  '    NtpServer    REG_SZ    0.pool.ntp.org 1.pool.ntp.org 2.pool.ntp.org 3.pool.ntp.org',
].join('\r\n');

const PARAMS_DOMAIN = [
  'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Services\\W32Time\\Parameters',
  '    Type    REG_SZ    NT5DS',
].join('\r\n');

const PARAMS_NOSYNC = [
  'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Services\\W32Time\\Parameters',
  '    Type    REG_SZ    NoSync',
].join('\r\n');

const PARAMS_FLAGS = [
  'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Services\\W32Time\\Parameters',
  '    Type    REG_SZ    NTP',
  '    NtpServer    REG_SZ    time.windows.com,0x9 time.windows.com,0x9 pool.ntp.org,0x1',
].join('\r\n');

test('parseRegNumber reads hex and decimal registry values', () => {
  assert.equal(parseRegNumber(TZ_REAL, 'ActiveTimeBias'), 360);
  assert.equal(parseRegNumber(TZ_REAL, 'DynamicDaylightTimeDisabled'), 0);
  assert.equal(parseRegNumber(TZ_PLUS1, 'Bias'), 0xffffffc4);
  assert.equal(parseRegNumber('    Count    REG_DWORD    16\r\n', 'Count'), 16);
  assert.equal(parseRegNumber('junk', 'Bias'), null);
  assert.equal(parseRegNumber('', 'Bias'), null);
});

test('toSigned32 and formatOffset read the UTC offset', () => {
  assert.equal(toSigned32(0x168), 360);
  assert.equal(toSigned32(0xffffffc4), -60);
  assert.equal(formatOffset(-360), 'utc-06:00');
  assert.equal(formatOffset(60), 'utc+01:00');
  assert.equal(formatOffset(330), 'utc+05:30');
  assert.equal(formatOffset(0), 'utc+00:00');
  assert.equal(formatOffset(-210), 'utc-03:30');
});

test('parseTimeZone reads the real PC shape, a UTC zone and a zone with daylight saving off', () => {
  const real = parseTimeZone(TZ_REAL);
  assert.equal(real.name, 'Central Standard Time');
  assert.equal(real.offsetMinutes, -360);
  assert.equal(real.daylight, 'on');
  assert.equal(real.dstSupported, true);
  assert.equal(real.realTimeUniversal, 'off');

  const utc = parseTimeZone(TZ_UTC);
  assert.equal(utc.name, 'UTC');
  assert.equal(utc.offsetMinutes, 0);
  assert.equal(utc.daylight, 'off');
  assert.equal(utc.dstSupported, false);
  assert.equal(utc.realTimeUniversal, 'on');

  const plus1 = parseTimeZone(TZ_PLUS1);
  assert.equal(plus1.name, 'W. Europe Standard Time');
  assert.equal(plus1.offsetMinutes, 60);
  assert.equal(plus1.daylight, 'off');
  assert.equal(plus1.dstSupported, true);
  assert.equal(plus1.realTimeUniversal, 'off');

  const empty = parseTimeZone('');
  assert.equal(empty.name, null);
  assert.equal(empty.offsetMinutes, null);
  assert.equal(empty.daylight, 'unknown');
});

test('parseTimeService reads auto, demand, disabled and junk', () => {
  assert.equal(parseTimeService(SC_AUTO), 'auto');
  assert.equal(parseTimeService(SC_DEMAND), 'demand');
  assert.equal(parseTimeService(SC_DISABLED), 'disabled');
  assert.equal(parseTimeService('junk'), 'unknown');
  assert.equal(parseTimeService(''), 'unknown');
});

test('parseW32Time reads the sync type and strips the server flags', () => {
  const real = parseW32Time(PARAMS_REAL);
  assert.equal(real.sync, 'ntp');
  assert.deepEqual(real.servers, ['0.pool.ntp.org', '1.pool.ntp.org', '2.pool.ntp.org', '3.pool.ntp.org']);
  const domain = parseW32Time(PARAMS_DOMAIN);
  assert.equal(domain.sync, 'domain');
  assert.deepEqual(domain.servers, []);
  const nosync = parseW32Time(PARAMS_NOSYNC);
  assert.equal(nosync.sync, 'off');
  const flags = parseW32Time(PARAMS_FLAGS);
  assert.equal(flags.sync, 'ntp');
  assert.deepEqual(flags.servers, ['time.windows.com', 'pool.ntp.org']);
  const all = parseW32Time('    Type    REG_SZ    AllSync\r\n');
  assert.equal(all.sync, 'all');
  const junk = parseW32Time('junk');
  assert.equal(junk.sync, 'unknown');
  assert.deepEqual(junk.servers, []);
});

test('the real PC shape reads calm with the time zone, daylight saving, ntp and four servers', () => {
  const zone = parseTimeZone(TZ_REAL);
  const params = parseW32Time(PARAMS_REAL);
  const report = buildTimeReport({
    timeZone: zone,
    daylight: zone.daylight,
    sync: params.sync,
    servers: params.servers,
    service: parseTimeService(SC_DEMAND),
    realTimeUniversal: zone.realTimeUniversal,
  });
  assert.equal(report.summary, 'time zone utc-06:00 central standard time · daylight saving on · time sync ntp · server 0.pool.ntp.org.');
  assert.equal(report.detail, 'read from the Windows time settings · read-only. nothing is changed.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { timeZone: 'utc-06:00', daylight: 'on', sync: 'ntp', server: '0.pool.ntp.org', status: 'clean' });
  assert.equal(report.rows.length, 6);
  assert.equal(report.rows[0].detail, 'the clock is set to central standard time (utc-06:00).');
  assert.equal(report.rows[0].state, 'utc-06:00');
  assert.equal(report.rows[1].detail, 'daylight saving is on · the clock moves one hour in spring and fall.');
  assert.equal(report.rows[2].detail, 'time sync is on · windows sets the clock from the time server.');
  assert.equal(report.rows[2].state, 'ntp');
  assert.equal(report.rows[3].detail, '4 servers: 0.pool.ntp.org, 1.pool.ntp.org, 2.pool.ntp.org and 1 more.');
  assert.equal(report.rows[3].state, '4');
  assert.equal(report.rows[4].detail, 'the windows time service starts on demand.');
  assert.equal(report.rows[4].state, 'demand');
  assert.equal(report.rows[5].detail, 'the bios clock uses local time.');
  assert.equal(report.rows[5].state, 'off');
  assert.match(report.text, /^Ezuryseth time\ntime zone utc-06:00 central standard time · daylight saving on · time sync ntp · server 0\.pool\.ntp\.org\./);
  assert.equal(timeText(report), report.text);
});

test('time sync off and a disabled time service turn the card amber', () => {
  const off = buildTimeReport({
    timeZone: parseTimeZone(TZ_REAL),
    daylight: 'on',
    sync: 'off',
    servers: [],
    service: 'demand',
    realTimeUniversal: 'off',
  });
  assert.equal(off.summary, 'time zone utc-06:00 central standard time · daylight saving on · time sync off · server none.');
  assert.equal(off.tone, 'warn');
  assert.equal(off.rows[2].detail, 'time sync is off · windows does not set the clock.');
  assert.equal(off.rows[2].warn, true);
  assert.equal(off.rows[3].detail, 'no time server is set.');
  assert.equal(off.rows[3].state, 'none');

  const disabled = buildTimeReport({
    timeZone: parseTimeZone(TZ_REAL),
    daylight: 'on',
    sync: 'ntp',
    servers: ['time.windows.com'],
    service: 'disabled',
    realTimeUniversal: 'off',
  });
  assert.equal(disabled.tone, 'warn');
  assert.equal(disabled.rows[4].detail, 'the windows time service is disabled.');
  assert.equal(disabled.rows[4].warn, true);
  assert.equal(disabled.rows[3].detail, '1 server: time.windows.com.');
  assert.equal(disabled.rows[3].state, '1');

  const noServer = buildTimeReport({
    timeZone: parseTimeZone(TZ_REAL),
    daylight: 'on',
    sync: 'ntp',
    servers: [],
    service: 'auto',
    realTimeUniversal: 'off',
  });
  assert.equal(noServer.tone, 'warn');
  assert.equal(noServer.summary, 'time zone utc-06:00 central standard time · daylight saving on · time sync ntp · server none.');
  assert.equal(noServer.rows[4].detail, 'the windows time service starts with windows.');
});

test('a domain clock reads calm with no server list', () => {
  const report = buildTimeReport({
    timeZone: parseTimeZone(TZ_PLUS1),
    daylight: 'off',
    sync: 'domain',
    servers: [],
    service: 'auto',
    realTimeUniversal: 'off',
  });
  assert.equal(report.summary, 'time zone utc+01:00 w. europe standard time · daylight saving off · time sync domain · server domain.');
  assert.equal(report.tone, 'ok');
  assert.equal(report.rows[2].detail, 'time sync is on · the clock follows the domain.');
  assert.equal(report.rows[2].state, 'domain');
  assert.equal(report.rows[3].detail, 'the clock follows the domain controller.');
  assert.equal(report.rows[3].state, 'domain');
  assert.equal(report.stats.server, 'domain');
});

test('a UTC zone with the BIOS clock on UTC reads plainly', () => {
  const zone = parseTimeZone(TZ_UTC);
  const report = buildTimeReport({
    timeZone: zone,
    daylight: zone.daylight,
    sync: 'ntp',
    servers: ['time.windows.com'],
    service: 'auto',
    realTimeUniversal: zone.realTimeUniversal,
  });
  assert.equal(report.summary, 'time zone utc+00:00 utc · daylight saving off · time sync ntp · server time.windows.com.');
  assert.equal(report.tone, 'ok');
  assert.equal(report.rows[1].detail, 'daylight saving is off · the clock stays on standard time all year.');
  assert.equal(report.rows[5].detail, 'the bios clock uses utc · good for dual boot with linux.');
  assert.equal(report.rows[5].state, 'on');
});

test('unknown values read plainly and stay calm', () => {
  const report = buildTimeReport();
  assert.equal(report.summary, 'time zone unknown · daylight saving unknown · time sync unknown · server unknown.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { timeZone: 'unknown', daylight: 'unknown', sync: 'unknown', server: 'unknown', status: 'clean' });
  assert.equal(report.rows[0].detail, 'the time zone could not be read.');
  assert.equal(report.rows[1].detail, 'the daylight saving setting could not be read.');
  assert.equal(report.rows[2].detail, 'the time sync setting could not be read.');
  assert.equal(report.rows[3].detail, 'the time server could not be read.');
  assert.equal(report.rows[4].detail, 'the windows time service could not be read.');
  assert.equal(report.rows[5].detail, 'the bios clock setting could not be read.');
});

test('readTimeCheck runs the runners once and names the failing and non-Windows paths', async () => {
  const calls = [];
  const report = await readTimeCheck({
    platform: 'win32',
    runZone: async () => { calls.push('zone'); return TZ_REAL; },
    runService: async () => { calls.push('service'); return SC_DEMAND; },
    runParams: async () => { calls.push('params'); return PARAMS_REAL; },
  });
  assert.deepEqual(calls, ['zone', 'service', 'params']);
  assert.equal(report.summary, 'time zone utc-06:00 central standard time · daylight saving on · time sync ntp · server 0.pool.ntp.org.');
  assert.equal(report.tone, 'ok');

  const off = await readTimeCheck({ platform: 'linux' });
  assert.equal(off.available, false);
  assert.equal(off.summary, 'Not available on this system.');
  assert.equal(off.text, '');

  const fail = async () => { throw new Error('nope'); };
  await assert.rejects(
    () => readTimeCheck({ platform: 'win32', runZone: fail, runService: fail, runParams: fail }),
    /Windows did not return the time settings\./
  );

  const partial = await readTimeCheck({
    platform: 'win32',
    runZone: fail,
    runService: fail,
    runParams: fail,
  }).catch((error) => error.message);
  assert.equal(partial, 'Windows did not return the time settings.');

  const onlyParams = await readTimeCheck({
    platform: 'win32',
    runZone: fail,
    runService: fail,
    runParams: async () => PARAMS_NOSYNC,
  });
  assert.equal(onlyParams.summary, 'time zone unknown · daylight saving unknown · time sync off · server none.');
  assert.equal(onlyParams.tone, 'warn');
  assert.equal(onlyParams.rows[0].state, 'unknown');
  assert.equal(onlyParams.rows[2].state, 'off');
  assert.equal(onlyParams.rows[4].state, 'unknown');
  assert.equal(onlyParams.rows[5].state, 'unknown');
});

test('the registry keys and the service name are the Windows ones', () => {
  assert.equal(TIME_ZONE_KEY, 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\TimeZoneInformation');
  assert.equal(W32TIME_PARAMS_KEY, 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\W32Time\\Parameters');
});
