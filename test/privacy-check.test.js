'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  PRIVACY_TIMEOUT_MS,
  TELEMETRY_KEY,
  TELEMETRY_POLICY_KEY,
  TELEMETRY_MACHINE_KEY,
  ADS_KEY,
  PRIVACY_KEY,
  LOCATION_KEY,
  SUGGESTED_KEY,
  telemetryState,
  locationState,
  buildPrivacyReport,
  privacyText,
  readPrivacyCheck,
} = require('../src/privacy-check');

const REG_USER_TELEMETRY = [
  'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\DataCollection',
  '    AllowTelemetry    REG_DWORD    0x0',
].join('\r\n');

const REG_POLICY_TELEMETRY = [
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection',
  '    AllowTelemetry    REG_DWORD    0x1',
].join('\r\n');

const REG_MACHINE_TELEMETRY = [
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\DataCollection',
  '    AllowTelemetry    REG_DWORD    0x3',
].join('\r\n');

const REG_ADS_OFF = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo\r\n    Enabled    REG_DWORD    0x0';
const REG_ADS_ON = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo\r\n    Enabled    REG_DWORD    0x1';
const REG_ACTIVITY_OFF = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Privacy\r\n    PublishUserActivities    REG_DWORD    0x0';
const REG_ACTIVITY_ON = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Privacy\r\n    PublishUserActivities    REG_DWORD    0x1';
const REG_TAILORED_OFF = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Privacy\r\n    TailoredExperiencesWithDiagnosticDataEnabled    REG_DWORD    0x0';
const REG_TAILORED_ON = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Privacy\r\n    TailoredExperiencesWithDiagnosticDataEnabled    REG_DWORD    0x1';
const REG_LOCATION_DENY = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\location\r\n    Value    REG_SZ    Deny';
const REG_LOCATION_ALLOW = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\location\r\n    Value    REG_SZ    Allow';
const REG_SUGGESTED_OFF = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager\r\n    SilentInstalledAppsEnabled    REG_DWORD    0x0';
const REG_SUGGESTED_ON = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager\r\n    SilentInstalledAppsEnabled    REG_DWORD    0x1';

function runnerFrom(map) {
  return async (key, value) => {
    const entry = map[`${key}|${value}`];
    if (entry instanceof Error) throw entry;
    if (entry === undefined) throw new Error('not found');
    return entry;
  };
}

const REAL_MAP = {
  [`${TELEMETRY_KEY}|AllowTelemetry`]: REG_USER_TELEMETRY,
  [`${ADS_KEY}|Enabled`]: REG_ADS_OFF,
  [`${PRIVACY_KEY}|PublishUserActivities`]: REG_ACTIVITY_OFF,
  [`${PRIVACY_KEY}|TailoredExperiencesWithDiagnosticDataEnabled`]: REG_TAILORED_OFF,
  [`${LOCATION_KEY}|Value`]: REG_LOCATION_DENY,
  [`${SUGGESTED_KEY}|SilentInstalledAppsEnabled`]: REG_SUGGESTED_OFF,
};

test('telemetryState reads the four levels, the default and junk', () => {
  assert.equal(telemetryState(0), 'security');
  assert.equal(telemetryState(1), 'basic');
  assert.equal(telemetryState(2), 'enhanced');
  assert.equal(telemetryState(3), 'full');
  assert.equal(telemetryState(null), 'default');
  assert.equal(telemetryState(undefined), 'default');
  assert.equal(telemetryState(9), 'unknown');
  assert.equal(PRIVACY_TIMEOUT_MS, 5000);
});

test('locationState reads deny, allow, the default and junk', () => {
  assert.equal(locationState('Deny'), 'off');
  assert.equal(locationState('Allow'), 'on');
  assert.equal(locationState('deny'), 'off');
  assert.equal(locationState(''), 'default');
  assert.equal(locationState(null), 'default');
  assert.equal(locationState('Ask'), 'unknown');
});

test('the real PC shape reads calm with every switch off', () => {
  const report = buildPrivacyReport({ telemetry: 0, ads: 0, activity: 0, location: 'Deny', tailored: 0, suggested: 0 });
  assert.equal(report.summary, 'telemetry security · advertising id off · activity history off · location off.');
  assert.equal(report.detail, 'read from the Windows privacy settings · read-only. nothing is changed.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { telemetry: 'security', ads: 'off', activity: 'off', location: 'off', status: 'clean' });
  assert.equal(report.rows.length, 6);
  assert.deepEqual(report.rows.map((row) => row.id), ['telemetry', 'ads', 'activity', 'location', 'tailored', 'suggested']);
  assert.equal(report.rows[0].detail, 'windows sends security data only · the lowest level.');
  assert.equal(report.rows[0].state, 'security');
  assert.equal(report.rows[1].detail, 'apps cannot use an advertising id for ads.');
  assert.equal(report.rows[2].detail, 'windows does not publish your activity to the timeline.');
  assert.equal(report.rows[3].detail, 'apps cannot use the location.');
  assert.equal(report.rows[4].detail, 'windows does not use your diagnostic data for tailored tips and ads.');
  assert.equal(report.rows[5].detail, 'windows does not install suggested apps on its own.');
  assert.equal(report.rows.some((row) => row.warn), false);
  assert.match(report.text, /^Ezuryseth privacy\ntelemetry security · advertising id off · activity history off · location off\./);
});

test('a default Windows shape reads warn with every switch on the default', () => {
  const report = buildPrivacyReport({});
  assert.equal(report.summary, 'telemetry default · advertising id default · activity history default · location default.');
  assert.equal(report.tone, 'warn');
  assert.deepEqual(report.stats, { telemetry: 'default', ads: 'default', activity: 'default', location: 'default', status: 'check' });
  assert.equal(report.rows[0].detail, 'windows uses the default level · basic diagnostic data.');
  assert.equal(report.rows[0].warn, true);
  assert.equal(report.rows[1].detail, 'windows uses the default · the advertising id is on.');
  assert.equal(report.rows[1].warn, true);
  assert.equal(report.rows[2].detail, 'windows uses the default · activity history is on.');
  assert.equal(report.rows[3].detail, 'windows uses the default · apps can ask for the location.');
  assert.equal(report.rows[4].detail, 'windows uses the default · tailored experiences are on.');
  assert.equal(report.rows[5].detail, 'windows uses the default · suggested apps are on.');
  assert.equal(report.rows.every((row) => row.warn), true);
});

test('a mixed shape reads warn with the on switches named', () => {
  const report = buildPrivacyReport({ telemetry: 1, ads: 1, activity: 1, location: 'Allow', tailored: 1, suggested: 1 });
  assert.equal(report.summary, 'telemetry basic · advertising id on · activity history on · location on.');
  assert.equal(report.tone, 'warn');
  assert.equal(report.stats.status, 'check');
  assert.equal(report.rows[0].detail, 'windows sends basic diagnostic data.');
  assert.equal(report.rows[0].state, 'basic');
  assert.equal(report.rows[0].warn, true);
  assert.equal(report.rows[1].detail, 'apps can use an advertising id to show more relevant ads.');
  assert.equal(report.rows[1].state, 'on');
  assert.equal(report.rows[2].detail, 'windows publishes your activity to the timeline.');
  assert.equal(report.rows[3].detail, 'apps can use the location.');
  assert.equal(report.rows[3].state, 'on');
  assert.equal(report.rows[4].detail, 'windows uses your diagnostic data for tailored tips and ads.');
  assert.equal(report.rows[5].detail, 'windows can install suggested apps on its own.');
});

test('enhanced and full telemetry read warn with their own lines', () => {
  const enhanced = buildPrivacyReport({ telemetry: 2, ads: 0, activity: 0, location: 'Deny', tailored: 0, suggested: 0 });
  assert.equal(enhanced.summary, 'telemetry enhanced · advertising id off · activity history off · location off.');
  assert.equal(enhanced.rows[0].detail, 'windows sends enhanced diagnostic data.');
  assert.equal(enhanced.rows[0].state, 'enhanced');
  assert.equal(enhanced.tone, 'warn');
  const full = buildPrivacyReport({ telemetry: 3, ads: 0, activity: 0, location: 'Deny', tailored: 0, suggested: 0 });
  assert.equal(full.summary, 'telemetry full · advertising id off · activity history off · location off.');
  assert.equal(full.rows[0].detail, 'windows sends full diagnostic data.');
  assert.equal(full.rows[0].state, 'full');
  assert.equal(full.tone, 'warn');
});

test('unknown values read plainly and stay calm', () => {
  const report = buildPrivacyReport({ telemetry: 9, ads: 7, activity: 7, location: 'Ask', tailored: 7, suggested: 7 });
  assert.equal(report.summary, 'telemetry unknown · advertising id unknown · activity history unknown · location unknown.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { telemetry: 'unknown', ads: 'unknown', activity: 'unknown', location: 'unknown', status: 'clean' });
  assert.equal(report.rows[0].detail, 'the telemetry level could not be read.');
  assert.equal(report.rows[1].detail, 'the advertising id setting could not be read.');
  assert.equal(report.rows[2].detail, 'the activity history setting could not be read.');
  assert.equal(report.rows[3].detail, 'the location setting could not be read.');
  assert.equal(report.rows[4].detail, 'the tailored experiences setting could not be read.');
  assert.equal(report.rows[5].detail, 'the suggested apps setting could not be read.');
  assert.equal(report.rows.some((row) => row.warn), false);
});

test('privacyText lists one plain line per row', () => {
  const report = buildPrivacyReport({ telemetry: 0, ads: 0, activity: 0, location: 'Deny', tailored: 0, suggested: 0 });
  const lines = privacyText(report).split('\n');
  assert.equal(lines[0], 'Ezuryseth privacy');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines.length, 3 + report.rows.length);
  assert.equal(lines[3], 'telemetry · windows sends security data only · the lowest level. · security');
});

test('readPrivacyCheck runs the queries once and reads the real PC shape', async () => {
  const calls = [];
  const report = await readPrivacyCheck({
    platform: 'win32',
    runQuery: async (key, value) => {
      calls.push(`${key}|${value}`);
      const entry = REAL_MAP[`${key}|${value}`];
      if (entry === undefined) throw new Error('not found');
      return entry;
    },
  });
  assert.equal(calls.length, 8);
  assert.equal(report.summary, 'telemetry security · advertising id off · activity history off · location off.');
  assert.equal(report.tone, 'ok');
  assert.equal(report.stats.telemetry, 'security');
});

test('readPrivacyCheck falls back from the user key to the policy and machine keys', async () => {
  const policyMap = {
    [`${TELEMETRY_POLICY_KEY}|AllowTelemetry`]: REG_POLICY_TELEMETRY,
    [`${ADS_KEY}|Enabled`]: REG_ADS_OFF,
    [`${PRIVACY_KEY}|PublishUserActivities`]: REG_ACTIVITY_OFF,
    [`${PRIVACY_KEY}|TailoredExperiencesWithDiagnosticDataEnabled`]: REG_TAILORED_OFF,
    [`${LOCATION_KEY}|Value`]: REG_LOCATION_DENY,
    [`${SUGGESTED_KEY}|SilentInstalledAppsEnabled`]: REG_SUGGESTED_OFF,
  };
  const policy = await readPrivacyCheck({ platform: 'win32', runQuery: runnerFrom(policyMap) });
  assert.equal(policy.stats.telemetry, 'basic');
  assert.equal(policy.tone, 'warn');

  const machineMap = {
    [`${TELEMETRY_MACHINE_KEY}|AllowTelemetry`]: REG_MACHINE_TELEMETRY,
    [`${ADS_KEY}|Enabled`]: REG_ADS_ON,
    [`${PRIVACY_KEY}|PublishUserActivities`]: REG_ACTIVITY_ON,
    [`${PRIVACY_KEY}|TailoredExperiencesWithDiagnosticDataEnabled`]: REG_TAILORED_ON,
    [`${LOCATION_KEY}|Value`]: REG_LOCATION_ALLOW,
    [`${SUGGESTED_KEY}|SilentInstalledAppsEnabled`]: REG_SUGGESTED_ON,
  };
  const machine = await readPrivacyCheck({ platform: 'win32', runQuery: runnerFrom(machineMap) });
  assert.equal(machine.stats.telemetry, 'full');
  assert.equal(machine.summary, 'telemetry full · advertising id on · activity history on · location on.');
  assert.equal(machine.tone, 'warn');
});

test('readPrivacyCheck names the failing and non-Windows paths', async () => {
  await assert.rejects(
    () => readPrivacyCheck({ platform: 'win32', runQuery: async () => { throw new Error('boom'); } }),
    /Windows did not return the privacy settings\./
  );
  const other = await readPrivacyCheck({ platform: 'linux', runQuery: async () => REG_USER_TELEMETRY });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.deepEqual(other.stats, { telemetry: '—', ads: '—', activity: '—', location: '—', status: '—' });
  assert.equal(other.rows.length, 0);
});
