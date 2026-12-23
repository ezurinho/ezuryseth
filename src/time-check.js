'use strict';

// Read-only time check. It reads how this PC keeps time: the time zone, the
// daylight saving state, the time sync type, the time server, the Windows
// Time service start type and the BIOS clock mode. Nothing is written, no
// admin rights are needed and no window is shown.

const { execFile } = require('node:child_process');
const { parseRegValue, REG_TIMEOUT_MS } = require('./pending-restart');

const SC_TIMEOUT_MS = 2500;
const TIME_ZONE_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\TimeZoneInformation';
const W32TIME_PARAMS_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\W32Time\\Parameters';
const TIME_SERVICE = 'w32time';

function runRegQuery(key, timeoutMs = REG_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'reg',
      ['query', key],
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

function runScQuery(args = ['qc', TIME_SERVICE], timeoutMs = SC_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'sc.exe',
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 128 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'sc query failed.'));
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

function parseRegNumber(stdout, name) {
  const raw = cleanText(parseRegValue(stdout, name));
  if (!raw) return null;
  if (/^0x[0-9a-f]+$/i.test(raw)) return Number.parseInt(raw.slice(2), 16);
  if (/^\d+$/.test(raw)) return Number.parseInt(raw, 10);
  return null;
}

function toSigned32(value) {
  return value > 0x7fffffff ? value - 0x100000000 : value;
}

function formatOffset(minutes) {
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  const hours = String(Math.floor(abs / 60)).padStart(2, '0');
  const rest = String(abs % 60).padStart(2, '0');
  return `utc${sign}${hours}:${rest}`;
}

// The TimeZoneInformation key holds the zone name, the current bias in
// minutes (UTC = local + bias), the daylight saving switch and the BIOS
// clock mode. A zero DaylightStart means the zone has no daylight saving.
function parseTimeZone(stdout) {
  const name = cleanText(parseRegValue(stdout, 'TimeZoneKeyName'));
  const dstDisabled = parseRegNumber(stdout, 'DynamicDaylightTimeDisabled');
  const activeBias = parseRegNumber(stdout, 'ActiveTimeBias');
  const bias = parseRegNumber(stdout, 'Bias');
  const daylightStart = cleanText(parseRegValue(stdout, 'DaylightStart'));
  const realTime = parseRegNumber(stdout, 'RealTimeIsUniversal');
  const rawBias = activeBias !== null ? activeBias : bias;
  const offsetMinutes = rawBias === null ? null : (-toSigned32(rawBias) || 0);
  const dstSupported = daylightStart ? !/^0+$/.test(daylightStart.replace(/\s+/g, '')) : true;
  const daylight = dstDisabled === null ? 'unknown' : dstSupported && dstDisabled === 0 ? 'on' : 'off';
  return {
    name: name || null,
    offsetMinutes,
    daylight,
    dstSupported,
    realTimeUniversal: realTime === 1 ? 'on' : 'off',
  };
}

function parseTimeService(stdout) {
  const match = String(stdout || '').match(/START_TYPE\s*:\s*(\d)/i);
  if (!match) return 'unknown';
  const code = Number(match[1]);
  if (code === 2) return 'auto';
  if (code === 3) return 'demand';
  if (code === 4) return 'disabled';
  return 'unknown';
}

// W32Time Parameters: Type is NTP, NT5DS, NoSync or AllSync. NtpServer is a
// space separated list; each entry can end with a ,0x flag.
function parseW32Time(stdout) {
  const typeRaw = cleanText(parseRegValue(stdout, 'Type')).toUpperCase();
  const sync = typeRaw === 'NTP' ? 'ntp'
    : typeRaw === 'NT5DS' ? 'domain'
      : typeRaw === 'NOSYNC' ? 'off'
        : typeRaw === 'ALLSYNC' ? 'all'
          : 'unknown';
  const serverRaw = cleanText(parseRegValue(stdout, 'NtpServer'));
  const servers = [];
  for (const part of serverRaw.split(/\s+/)) {
    const host = part.replace(/,0x[0-9a-f]+$/i, '').trim();
    if (!host) continue;
    if (!servers.includes(host)) servers.push(host.slice(0, 80));
  }
  return { sync, servers: servers.slice(0, 6) };
}

function timeDetail() {
  return 'read from the Windows time settings · read-only. nothing is changed.';
}

function timeText(report) {
  const lines = ['Ezuryseth time', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} · ${row.detail} · ${row.state}`);
  return lines.join('\n');
}

function buildTimeReport({
  timeZone = null,
  daylight = 'unknown',
  sync = 'unknown',
  servers = null,
  service = 'unknown',
  realTimeUniversal = 'unknown',
} = {}) {
  const detail = timeDetail();
  const zone = timeZone && (timeZone.name || Number.isFinite(timeZone.offsetMinutes)) ? timeZone : null;
  const offsetText = zone && Number.isFinite(zone.offsetMinutes) ? formatOffset(zone.offsetMinutes) : 'unknown';
  const zoneName = zone && zone.name ? zone.name.toLowerCase() : '';
  const dstState = ['on', 'off'].includes(daylight) ? daylight : 'unknown';
  const syncState = ['ntp', 'domain', 'all', 'off'].includes(sync) ? sync : 'unknown';
  const serviceState = ['auto', 'demand', 'disabled'].includes(service) ? service : 'unknown';
  const realState = ['on', 'off'].includes(realTimeUniversal) ? realTimeUniversal : 'unknown';
  const list = Array.isArray(servers) ? servers.filter((name) => typeof name === 'string' && name.trim()) : null;

  const zoneRow = zone
    ? { id: 'timezone', label: 'time zone', detail: `the clock is set to ${zoneName || 'a time zone'} (${offsetText}).`, state: offsetText, warn: false }
    : { id: 'timezone', label: 'time zone', detail: 'the time zone could not be read.', state: 'unknown', warn: false };

  const dstRow = dstState === 'on'
    ? { id: 'daylight', label: 'daylight saving', detail: 'daylight saving is on · the clock moves one hour in spring and fall.', state: 'on', warn: false }
    : dstState === 'off'
      ? { id: 'daylight', label: 'daylight saving', detail: 'daylight saving is off · the clock stays on standard time all year.', state: 'off', warn: false }
      : { id: 'daylight', label: 'daylight saving', detail: 'the daylight saving setting could not be read.', state: 'unknown', warn: false };

  const syncRow = syncState === 'ntp'
    ? { id: 'sync', label: 'time sync', detail: 'time sync is on · windows sets the clock from the time server.', state: 'ntp', warn: false }
    : syncState === 'domain'
      ? { id: 'sync', label: 'time sync', detail: 'time sync is on · the clock follows the domain.', state: 'domain', warn: false }
      : syncState === 'all'
        ? { id: 'sync', label: 'time sync', detail: 'time sync is on · windows sets the clock from the time server and the domain.', state: 'all', warn: false }
        : syncState === 'off'
          ? { id: 'sync', label: 'time sync', detail: 'time sync is off · windows does not set the clock.', state: 'off', warn: true }
          : { id: 'sync', label: 'time sync', detail: 'the time sync setting could not be read.', state: 'unknown', warn: false };

  let serverRow;
  if (!list) {
    serverRow = { id: 'server', label: 'time server', detail: 'the time server could not be read.', state: 'unknown', warn: false };
  } else if (list.length === 0) {
    serverRow = syncState === 'domain'
      ? { id: 'server', label: 'time server', detail: 'the clock follows the domain controller.', state: 'domain', warn: false }
      : { id: 'server', label: 'time server', detail: 'no time server is set.', state: 'none', warn: false };
  } else {
    const shown = list.slice(0, 3);
    const rest = list.length - shown.length;
    const names = rest > 0 ? `${shown.join(', ')} and ${rest} more` : shown.join(', ');
    serverRow = {
      id: 'server',
      label: 'time server',
      detail: `${list.length} ${list.length === 1 ? 'server' : 'servers'}: ${names}.`,
      state: String(list.length),
      warn: false,
    };
  }

  const serviceRow = serviceState === 'auto'
    ? { id: 'service', label: 'time service', detail: 'the windows time service starts with windows.', state: 'auto', warn: false }
    : serviceState === 'demand'
      ? { id: 'service', label: 'time service', detail: 'the windows time service starts on demand.', state: 'demand', warn: false }
      : serviceState === 'disabled'
        ? { id: 'service', label: 'time service', detail: 'the windows time service is disabled.', state: 'disabled', warn: true }
        : { id: 'service', label: 'time service', detail: 'the windows time service could not be read.', state: 'unknown', warn: false };

  const realRow = realState === 'on'
    ? { id: 'bios', label: 'bios clock', detail: 'the bios clock uses utc · good for dual boot with linux.', state: 'on', warn: false }
    : realState === 'off'
      ? { id: 'bios', label: 'bios clock', detail: 'the bios clock uses local time.', state: 'off', warn: false }
      : { id: 'bios', label: 'bios clock', detail: 'the bios clock setting could not be read.', state: 'unknown', warn: false };

  const warn = syncState === 'off' || serviceState === 'disabled' || (syncState === 'ntp' && list !== null && list.length === 0);
  const zonePart = zoneName ? `time zone ${offsetText} ${zoneName}` : `time zone ${offsetText}`;
  const serverPart = !list ? 'server unknown' : list.length ? `server ${list[0]}` : syncState === 'domain' ? 'server domain' : 'server none';
  const report = {
    rows: [zoneRow, dstRow, syncRow, serverRow, serviceRow, realRow],
    tone: warn ? 'warn' : 'ok',
    stats: {
      timeZone: offsetText,
      daylight: dstState,
      sync: syncState,
      server: !list ? 'unknown' : list.length ? list[0] : syncState === 'domain' ? 'domain' : 'none',
      status: warn ? 'check' : 'clean',
    },
    summary: `${zonePart} · daylight saving ${dstState} · time sync ${syncState} · ${serverPart}.`,
    detail,
  };
  report.text = timeText(report);
  return report;
}

async function readTimeCheck({
  platform = process.platform,
  runZone = () => runRegQuery(TIME_ZONE_KEY),
  runService = () => runScQuery(['qc', TIME_SERVICE]),
  runParams = () => runRegQuery(W32TIME_PARAMS_KEY),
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
      stats: { timeZone: '—', daylight: '—', sync: '—', server: '—', status: '—' },
    };
  }
  const [zoneResult, serviceResult, paramsResult] = await Promise.allSettled([runZone(), runService(), runParams()]);
  if (zoneResult.status === 'rejected' && serviceResult.status === 'rejected' && paramsResult.status === 'rejected') {
    throw new Error('Windows did not return the time settings.');
  }
  const zone = zoneResult.status === 'fulfilled' ? parseTimeZone(zoneResult.value) : null;
  const service = serviceResult.status === 'fulfilled' ? parseTimeService(serviceResult.value) : 'unknown';
  const params = paramsResult.status === 'fulfilled' ? parseW32Time(paramsResult.value) : { sync: 'unknown', servers: null };
  return {
    available: true,
    readable: true,
    ...buildTimeReport({
      timeZone: zone,
      daylight: zone ? zone.daylight : 'unknown',
      sync: params.sync,
      servers: params.servers,
      service,
      realTimeUniversal: zone ? zone.realTimeUniversal : 'unknown',
    }),
  };
}

module.exports = {
  SC_TIMEOUT_MS,
  TIME_ZONE_KEY,
  W32TIME_PARAMS_KEY,
  TIME_SERVICE,
  parseRegNumber,
  toSigned32,
  formatOffset,
  parseTimeZone,
  parseTimeService,
  parseW32Time,
  buildTimeReport,
  timeText,
  readTimeCheck,
};
