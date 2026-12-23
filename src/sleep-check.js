'use strict';

// Read-only sleep check. It reads how this PC sleeps and wakes: the sleep
// states Windows reports, hibernation, fast startup, the sleep timeout, the
// wake timers and the devices that can wake the PC. Nothing is written, no
// admin rights are needed and no window is shown.

const { execFile } = require('node:child_process');
const { parseRegValue, REG_TIMEOUT_MS } = require('./pending-restart');

const POWERCFG_TIMEOUT_MS = 2500;
const WAKE_TIMEOUT_MS = 4000;
const POWER_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power';
const SESSION_POWER_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power';
const SLEEP_AFTER_GUID = '29f6c1db-86da-48c5-9fdb-f2b67b1f44da';
const WAKE_TIMERS_GUID = 'bd3b718a-0680-4d9d-8ab2-e1d2b4ac806d';

function runPowercfg(args, timeoutMs = POWERCFG_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'powercfg.exe',
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 256 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'powercfg failed.'));
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

function runPowercfgStates() {
  return runPowercfg(['/a']);
}

function runPowercfgSleep() {
  return runPowercfg(['/q', 'SCHEME_CURRENT', 'SUB_SLEEP']);
}

function runWakeDevices() {
  return runPowercfg(['/devicequery', 'wake_armed'], WAKE_TIMEOUT_MS);
}

function runRegValue(key, value) {
  return new Promise((resolve, reject) => {
    execFile(
      'reg',
      ['query', key, '/v', value],
      { windowsHide: true, timeout: REG_TIMEOUT_MS, maxBuffer: 128 * 1024 },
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

// powercfg /a prints one indented line per sleep state and a tab line with
// the reason when the state is not available. The (S0) to (S3) codes are the
// same on every language, so the parser reads those and ignores the words.
function parseSleepStates(stdout) {
  const states = { s0: false, s1: false, s2: false, s3: false, found: false };
  let current = null;
  const finish = () => {
    if (current && current.available) states[current.key] = true;
    current = null;
  };
  for (const raw of String(stdout || '').split(/\r?\n/)) {
    if (/^\t/.test(raw)) {
      if (current) current.available = false;
      continue;
    }
    const match = raw.match(/^ {4}(\S.*)$/);
    if (match) {
      finish();
      const code = match[1].match(/\(S(\d)\b/i);
      if (code && ['0', '1', '2', '3'].includes(code[1])) {
        current = { key: `s${code[1]}`, available: true };
        states.found = true;
      }
      continue;
    }
    if (!raw.trim()) finish();
  }
  finish();
  return states;
}

function standbyFromStates(states) {
  if (!states || !states.found) return 'unknown';
  if (states.s0) return 's0';
  if (states.s3) return 's3';
  if (states.s2) return 's2';
  if (states.s1) return 's1';
  return 'none';
}

// powercfg /q prints one block per setting with the setting GUID and the
// current AC and DC hex indices. The GUIDs and the hex values are the same
// on every language.
function parsePowerSettings(stdout) {
  const settings = {};
  const blocks = String(stdout || '').split(/Power Setting GUID:\s*/i).slice(1);
  for (const block of blocks) {
    const guid = (block.match(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i) || [])[1];
    if (!guid) continue;
    const ac = block.match(/Current AC Power Setting Index:\s*0x([0-9a-f]+)/i);
    const dc = block.match(/Current DC Power Setting Index:\s*0x([0-9a-f]+)/i);
    if (!ac || !dc) continue;
    settings[guid.toLowerCase()] = {
      ac: Number.parseInt(ac[1], 16),
      dc: Number.parseInt(dc[1], 16),
    };
  }
  return settings;
}

function parseWakeDevices(stdout) {
  const devices = [];
  for (const raw of String(stdout || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^none$/i.test(line)) continue;
    if (!devices.includes(line)) devices.push(line.slice(0, 80));
  }
  return devices;
}

function parseRegNumber(stdout, name) {
  const raw = cleanText(parseRegValue(stdout, name));
  if (!raw) return null;
  if (/^0x[0-9a-f]+$/i.test(raw)) return Number.parseInt(raw.slice(2), 16);
  if (/^\d+$/.test(raw)) return Number.parseInt(raw, 10);
  return null;
}

function formatDuration(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return 'never';
  if (value < 60) return `${Math.round(value)} s`;
  if (value < 3600) return `${Math.round(value / 60)} min`;
  const hours = Math.round((value / 3600) * 10) / 10;
  return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

function sleepDetail() {
  return 'read from the Windows sleep settings · read-only. nothing is changed.';
}

function sleepText(report) {
  const lines = ['Ezuryseth sleep', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} · ${row.detail} · ${row.state}`);
  return lines.join('\n');
}

function buildSleepReport({
  standby = 'unknown',
  hibernate = 'unknown',
  fastStartup = 'unknown',
  wakeTimers = 'unknown',
  sleepAfter = null,
  wakeDevices = null,
} = {}) {
  const detail = sleepDetail();
  const sleepState = ['s0', 's3', 's2', 's1', 'none'].includes(standby) ? standby : 'unknown';
  const hibernateState = ['on', 'off'].includes(hibernate) ? hibernate : 'unknown';
  const fastState = ['on', 'off'].includes(fastStartup) ? fastStartup : 'unknown';
  const timersState = ['on', 'off', 'important'].includes(wakeTimers) ? wakeTimers : 'unknown';
  const after = sleepAfter && Number.isFinite(sleepAfter.ac) && Number.isFinite(sleepAfter.dc) ? sleepAfter : null;
  const devices = Array.isArray(wakeDevices) ? wakeDevices.filter((name) => typeof name === 'string' && name.trim()) : null;

  const statesRow = sleepState === 's0'
    ? { id: 'states', label: 'sleep states', detail: 'modern standby (s0) is available · the pc stays ready to wake fast.', state: 's0', warn: false }
    : sleepState === 's3'
      ? { id: 'states', label: 'sleep states', detail: 'standby (s3) is available · modern standby (s0) is not supported.', state: 's3', warn: false }
      : sleepState === 's2' || sleepState === 's1'
        ? { id: 'states', label: 'sleep states', detail: `standby (${sleepState}) is available.`, state: sleepState, warn: false }
        : sleepState === 'none'
          ? { id: 'states', label: 'sleep states', detail: 'no standby sleep state is available on this pc.', state: 'none', warn: true }
          : { id: 'states', label: 'sleep states', detail: 'the sleep states could not be read.', state: 'unknown', warn: false };

  const hibernateRow = hibernateState === 'on'
    ? { id: 'hibernate', label: 'hibernate', detail: 'hibernation is on · windows saves the session to disk and turns the pc off.', state: 'on', warn: false }
    : hibernateState === 'off'
      ? { id: 'hibernate', label: 'hibernate', detail: 'hibernation is off · the hibernation file is not on the disk.', state: 'off', warn: false }
      : { id: 'hibernate', label: 'hibernate', detail: 'the hibernation setting could not be read.', state: 'unknown', warn: false };

  const fastRow = fastState === 'on'
    ? { id: 'faststartup', label: 'fast startup', detail: 'fast startup is on · windows saves part of the start state to start faster.', state: 'on', warn: false }
    : fastState === 'off'
      ? { id: 'faststartup', label: 'fast startup', detail: 'fast startup is off · windows does a full start every time.', state: 'off', warn: false }
      : { id: 'faststartup', label: 'fast startup', detail: 'the fast startup setting could not be read.', state: 'unknown', warn: false };

  let afterRow;
  if (!after) {
    afterRow = { id: 'sleepafter', label: 'sleep after', detail: 'the sleep timeout could not be read.', state: 'unknown', warn: false };
  } else if (after.ac <= 0 && after.dc <= 0) {
    afterRow = { id: 'sleepafter', label: 'sleep after', detail: 'the pc never sleeps on its own.', state: 'never', warn: false };
  } else if (after.ac === after.dc) {
    afterRow = { id: 'sleepafter', label: 'sleep after', detail: `the pc goes to sleep after ${formatDuration(after.ac)}.`, state: formatDuration(after.ac), warn: false };
  } else {
    afterRow = { id: 'sleepafter', label: 'sleep after', detail: `the pc goes to sleep after ${formatDuration(after.ac)} on ac and ${formatDuration(after.dc)} on battery.`, state: formatDuration(after.ac), warn: false };
  }

  const timersRow = timersState === 'on'
    ? { id: 'waketimers', label: 'wake timers', detail: 'wake timers are on · apps and windows can wake this pc from sleep.', state: 'on', warn: true }
    : timersState === 'important'
      ? { id: 'waketimers', label: 'wake timers', detail: 'wake timers are on for important tasks only · windows can wake this pc for updates.', state: 'important', warn: false }
      : timersState === 'off'
        ? { id: 'waketimers', label: 'wake timers', detail: 'wake timers are off · apps cannot wake this pc from sleep.', state: 'off', warn: false }
        : { id: 'waketimers', label: 'wake timers', detail: 'the wake timers setting could not be read.', state: 'unknown', warn: false };

  let devicesRow;
  if (!devices) {
    devicesRow = { id: 'wakedevices', label: 'wake devices', detail: 'the wake devices could not be read.', state: 'unknown', warn: false };
  } else if (devices.length === 0) {
    devicesRow = { id: 'wakedevices', label: 'wake devices', detail: 'no device can wake this pc from sleep.', state: 'none', warn: false };
  } else {
    const shown = devices.slice(0, 3);
    const rest = devices.length - shown.length;
    const names = rest > 0 ? `${shown.join(', ')} and ${rest} more` : shown.join(', ');
    devicesRow = {
      id: 'wakedevices',
      label: 'wake devices',
      detail: `${devices.length} ${devices.length === 1 ? 'device' : 'devices'} can wake this pc: ${names}.`,
      state: String(devices.length),
      warn: false,
    };
  }

  const warn = timersState === 'on' || sleepState === 'none';
  const report = {
    rows: [statesRow, hibernateRow, fastRow, afterRow, timersRow, devicesRow],
    tone: warn ? 'warn' : 'ok',
    stats: {
      sleep: sleepState,
      hibernate: hibernateState,
      fastStartup: fastState,
      wakeTimers: timersState,
      status: warn ? 'check' : 'clean',
    },
    summary: `sleep ${sleepState} · hibernate ${hibernateState} · fast startup ${fastState} · wake timers ${timersState}.`,
    detail,
  };
  report.text = sleepText(report);
  return report;
}

async function readSleepCheck({
  platform = process.platform,
  runStates = runPowercfgStates,
  runSleep = runPowercfgSleep,
  runWake = runWakeDevices,
  runReg = runRegValue,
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
      stats: { sleep: '—', hibernate: '—', fastStartup: '—', wakeTimers: '—', status: '—' },
    };
  }
  const [statesResult, sleepResult, wakeResult, hibernateResult, fastResult] = await Promise.allSettled([
    runStates(),
    runSleep(),
    runWake(),
    runReg(POWER_KEY, 'HibernateEnabled'),
    runReg(SESSION_POWER_KEY, 'HiberbootEnabled'),
  ]);
  if (
    statesResult.status === 'rejected' &&
    sleepResult.status === 'rejected' &&
    wakeResult.status === 'rejected' &&
    hibernateResult.status === 'rejected' &&
    fastResult.status === 'rejected'
  ) {
    throw new Error('Windows did not return the sleep settings.');
  }
  const standby = statesResult.status === 'fulfilled' ? standbyFromStates(parseSleepStates(statesResult.value)) : 'unknown';
  const settings = sleepResult.status === 'fulfilled' ? parsePowerSettings(sleepResult.value) : {};
  const sleepAfter = settings[SLEEP_AFTER_GUID] || null;
  const wakeValue = settings[WAKE_TIMERS_GUID];
  const wakeTimers = wakeValue ? (wakeValue.ac === 0 ? 'off' : wakeValue.ac === 2 ? 'important' : 'on') : 'unknown';
  const wakeDevices = wakeResult.status === 'fulfilled' ? parseWakeDevices(wakeResult.value) : null;
  const hibernateValue = hibernateResult.status === 'fulfilled' ? parseRegNumber(hibernateResult.value, 'HibernateEnabled') : null;
  const hibernate = hibernateValue === 1 ? 'on' : hibernateValue === 0 ? 'off' : 'unknown';
  const fastValue = fastResult.status === 'fulfilled' ? parseRegNumber(fastResult.value, 'HiberbootEnabled') : null;
  const fastStartup = fastValue === 1 ? 'on' : fastValue === 0 ? 'off' : 'unknown';
  return { available: true, readable: true, ...buildSleepReport({ standby, hibernate, fastStartup, wakeTimers, sleepAfter, wakeDevices }) };
}

module.exports = {
  POWERCFG_TIMEOUT_MS,
  WAKE_TIMEOUT_MS,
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
};
