'use strict';

// Read-only privacy check. It reads the main Windows privacy switches: the
// telemetry level, the advertising id, the activity history, the location,
// the tailored experiences and the suggested apps. Nothing is written, no
// admin rights are needed and no window is shown.

const { execFile } = require('node:child_process');
const { parseRegValue } = require('./pending-restart');
const { parseRegNumber } = require('./crash-dump-check');

const PRIVACY_TIMEOUT_MS = 5000;
const TELEMETRY_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\DataCollection';
const TELEMETRY_POLICY_KEY = 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection';
const TELEMETRY_MACHINE_KEY = 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\DataCollection';
const ADS_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo';
const PRIVACY_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Privacy';
const LOCATION_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\location';
const SUGGESTED_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager';

function runReg(key, value, timeoutMs = PRIVACY_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'reg',
      ['query', key, '/v', value],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 128 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'reg query failed.'));
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function parseRegText(stdout, name) {
  return cleanText(parseRegValue(stdout, name));
}

function onOff(value) {
  if (value === null || value === undefined) return 'default';
  if (value === 0) return 'off';
  if (value === 1) return 'on';
  return 'unknown';
}

function telemetryState(value) {
  if (value === null || value === undefined) return 'default';
  if (value === 0) return 'security';
  if (value === 1) return 'basic';
  if (value === 2) return 'enhanced';
  if (value === 3) return 'full';
  return 'unknown';
}

function locationState(value) {
  const text = cleanText(value).toLowerCase();
  if (!text) return 'default';
  if (text === 'deny') return 'off';
  if (text === 'allow') return 'on';
  return 'unknown';
}

function privacyDetail() {
  return 'read from the Windows privacy settings · read-only. nothing is changed.';
}

function privacyText(report) {
  const lines = ['Ezuryseth privacy', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} · ${row.detail} · ${row.state}`);
  return lines.join('\n');
}

function telemetryRow(state) {
  if (state === 'security') return { id: 'telemetry', label: 'telemetry', detail: 'windows sends security data only · the lowest level.', state, warn: false };
  if (state === 'basic') return { id: 'telemetry', label: 'telemetry', detail: 'windows sends basic diagnostic data.', state, warn: true };
  if (state === 'enhanced') return { id: 'telemetry', label: 'telemetry', detail: 'windows sends enhanced diagnostic data.', state, warn: true };
  if (state === 'full') return { id: 'telemetry', label: 'telemetry', detail: 'windows sends full diagnostic data.', state, warn: true };
  if (state === 'default') return { id: 'telemetry', label: 'telemetry', detail: 'windows uses the default level · basic diagnostic data.', state, warn: true };
  return { id: 'telemetry', label: 'telemetry', detail: 'the telemetry level could not be read.', state: 'unknown', warn: false };
}

function adsRow(state) {
  if (state === 'off') return { id: 'ads', label: 'advertising id', detail: 'apps cannot use an advertising id for ads.', state, warn: false };
  if (state === 'on') return { id: 'ads', label: 'advertising id', detail: 'apps can use an advertising id to show more relevant ads.', state, warn: true };
  if (state === 'default') return { id: 'ads', label: 'advertising id', detail: 'windows uses the default · the advertising id is on.', state, warn: true };
  return { id: 'ads', label: 'advertising id', detail: 'the advertising id setting could not be read.', state: 'unknown', warn: false };
}

function activityRow(state) {
  if (state === 'off') return { id: 'activity', label: 'activity history', detail: 'windows does not publish your activity to the timeline.', state, warn: false };
  if (state === 'on') return { id: 'activity', label: 'activity history', detail: 'windows publishes your activity to the timeline.', state, warn: true };
  if (state === 'default') return { id: 'activity', label: 'activity history', detail: 'windows uses the default · activity history is on.', state, warn: true };
  return { id: 'activity', label: 'activity history', detail: 'the activity history setting could not be read.', state: 'unknown', warn: false };
}

function locationRow(state) {
  if (state === 'off') return { id: 'location', label: 'location', detail: 'apps cannot use the location.', state, warn: false };
  if (state === 'on') return { id: 'location', label: 'location', detail: 'apps can use the location.', state, warn: true };
  if (state === 'default') return { id: 'location', label: 'location', detail: 'windows uses the default · apps can ask for the location.', state, warn: true };
  return { id: 'location', label: 'location', detail: 'the location setting could not be read.', state: 'unknown', warn: false };
}

function tailoredRow(state) {
  if (state === 'off') return { id: 'tailored', label: 'tailored experiences', detail: 'windows does not use your diagnostic data for tailored tips and ads.', state, warn: false };
  if (state === 'on') return { id: 'tailored', label: 'tailored experiences', detail: 'windows uses your diagnostic data for tailored tips and ads.', state, warn: true };
  if (state === 'default') return { id: 'tailored', label: 'tailored experiences', detail: 'windows uses the default · tailored experiences are on.', state, warn: true };
  return { id: 'tailored', label: 'tailored experiences', detail: 'the tailored experiences setting could not be read.', state: 'unknown', warn: false };
}

function suggestedRow(state) {
  if (state === 'off') return { id: 'suggested', label: 'suggested apps', detail: 'windows does not install suggested apps on its own.', state, warn: false };
  if (state === 'on') return { id: 'suggested', label: 'suggested apps', detail: 'windows can install suggested apps on its own.', state, warn: true };
  if (state === 'default') return { id: 'suggested', label: 'suggested apps', detail: 'windows uses the default · suggested apps are on.', state, warn: true };
  return { id: 'suggested', label: 'suggested apps', detail: 'the suggested apps setting could not be read.', state: 'unknown', warn: false };
}

function buildPrivacyReport({
  telemetry = null,
  ads = null,
  activity = null,
  location = null,
  tailored = null,
  suggested = null,
} = {}) {
  const detail = privacyDetail();
  const telemetryValue = telemetryState(telemetry);
  const adsValue = onOff(ads);
  const activityValue = onOff(activity);
  const locationValue = locationState(location);
  const tailoredValue = onOff(tailored);
  const suggestedValue = onOff(suggested);
  const rows = [
    telemetryRow(telemetryValue),
    adsRow(adsValue),
    activityRow(activityValue),
    locationRow(locationValue),
    tailoredRow(tailoredValue),
    suggestedRow(suggestedValue),
  ];
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
  const warn = rows.some((row) => row.warn);
  const report = {
    rows,
    tone: warn ? 'warn' : 'ok',
    stats: {
      telemetry: byId.telemetry.state,
      ads: byId.ads.state,
      activity: byId.activity.state,
      location: byId.location.state,
      status: warn ? 'check' : 'clean',
    },
    summary: `telemetry ${byId.telemetry.state} · advertising id ${byId.ads.state} · activity history ${byId.activity.state} · location ${byId.location.state}.`,
    detail,
  };
  report.text = privacyText(report);
  return report;
}

async function readPrivacyCheck({
  platform = process.platform,
  runQuery = runReg,
} = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      rows: [],
      tone: 'ok',
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
      stats: { telemetry: '—', ads: '—', activity: '—', location: '—', status: '—' },
    };
  }
  const [telemetryUser, telemetryPolicy, telemetryMachine, adsResult, activityResult, tailoredResult, locationResult, suggestedResult] = await Promise.allSettled([
    runQuery(TELEMETRY_KEY, 'AllowTelemetry'),
    runQuery(TELEMETRY_POLICY_KEY, 'AllowTelemetry'),
    runQuery(TELEMETRY_MACHINE_KEY, 'AllowTelemetry'),
    runQuery(ADS_KEY, 'Enabled'),
    runQuery(PRIVACY_KEY, 'PublishUserActivities'),
    runQuery(PRIVACY_KEY, 'TailoredExperiencesWithDiagnosticDataEnabled'),
    runQuery(LOCATION_KEY, 'Value'),
    runQuery(SUGGESTED_KEY, 'SilentInstalledAppsEnabled'),
  ]);
  const results = [telemetryUser, telemetryPolicy, telemetryMachine, adsResult, activityResult, tailoredResult, locationResult, suggestedResult];
  if (results.every((result) => result.status === 'rejected')) {
    throw new Error('Windows did not return the privacy settings.');
  }
  const numberFrom = (result, name) => (result.status === 'fulfilled' ? parseRegNumber(result.value, name) : null);
  let telemetry = numberFrom(telemetryUser, 'AllowTelemetry');
  if (telemetry === null) telemetry = numberFrom(telemetryPolicy, 'AllowTelemetry');
  if (telemetry === null) telemetry = numberFrom(telemetryMachine, 'AllowTelemetry');
  const ads = numberFrom(adsResult, 'Enabled');
  const activity = numberFrom(activityResult, 'PublishUserActivities');
  const tailored = numberFrom(tailoredResult, 'TailoredExperiencesWithDiagnosticDataEnabled');
  const location = locationResult.status === 'fulfilled' ? parseRegText(locationResult.value, 'Value') : null;
  const suggested = numberFrom(suggestedResult, 'SilentInstalledAppsEnabled');
  return {
    available: true,
    readable: true,
    ...buildPrivacyReport({ telemetry, ads, activity, location, tailored, suggested }),
  };
}

module.exports = {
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
};
