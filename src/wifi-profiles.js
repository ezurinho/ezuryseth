'use strict';

// Read-only Wi-Fi profiles check. It reads the saved Wi-Fi networks with one
// hidden netsh call, names the security type and the connection mode, and
// marks open, WEP and old WPA networks. Nothing is written, no admin rights
// are needed, no window is shown and no key is read.

const { execFile } = require('node:child_process');

const WIFI_TIMEOUT_MS = 8000;
const MAX_LIST = 8;
const WIFI_PROFILE_ARGS = ['wlan', 'show', 'profile', 'name=*'];

function runWifiProfiles(timeoutMs = WIFI_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'netsh',
      WIFI_PROFILE_ARGS,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        const output = String(stdout || '');
        if (error && !output.trim()) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'netsh failed.'));
          return;
        }
        resolve(output);
      }
    );
  });
}

function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function parseWifiProfiles(stdout) {
  const text = String(stdout || '').replace(/^\uFEFF/, '');
  if (!text.trim()) return null;
  const profiles = [];
  const seen = new Set();
  let current = null;
  const push = () => {
    if (!current) return;
    const name = cleanText(current.name);
    const key = name.toLowerCase();
    if (name && !seen.has(key)) {
      seen.add(key);
      profiles.push({
        name,
        auto: current.auto,
        auth: current.auth.slice(),
        ciphers: current.ciphers.slice(),
      });
    }
    current = null;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const heading = line.match(/^Profile\s+(.+?)\s+on interface\s+.+:\s*$/i);
    if (heading) {
      push();
      current = { name: cleanText(heading[1]), auto: null, auth: [], ciphers: [] };
      continue;
    }
    if (!current) continue;
    const match = line.match(/^([^:]+?)\s*:\s*(.*)$/);
    if (!match) continue;
    const field = match[1].trim().toLowerCase();
    const value = cleanText(match[2]);
    if (!value) continue;
    if (field === 'name' && !current.name) {
      current.name = value;
    } else if (field === 'connection mode') {
      if (/automatically/i.test(value)) current.auto = true;
      else if (/manually/i.test(value)) current.auto = false;
    } else if (field === 'authentication') {
      const auth = value.toLowerCase();
      if (!current.auth.includes(auth)) current.auth.push(auth);
    } else if (field === 'cipher') {
      const cipher = value.toLowerCase();
      if (!current.ciphers.includes(cipher)) current.ciphers.push(cipher);
    }
  }
  push();
  return profiles;
}

function classifyWifiProfile(profile = {}) {
  const auth = Array.isArray(profile.auth)
    ? profile.auth.map((item) => cleanText(item).toLowerCase()).filter(Boolean)
    : [];
  const ciphers = Array.isArray(profile.ciphers)
    ? profile.ciphers.map((item) => cleanText(item).toLowerCase()).filter(Boolean)
    : [];
  const connect = profile.auto === true
    ? 'connects automatically'
    : profile.auto === false
      ? 'connects manually'
      : 'connection mode unknown';
  const has = (list, pattern) => list.some((item) => pattern.test(item));
  if (has(ciphers, /wep/) || has(auth, /shared/)) {
    return {
      security: 'wep',
      label: 'wep',
      detail: `wep \u00b7 old and broken \u00b7 ${connect}.`,
      state: 'wep',
      warn: true,
    };
  }
  if (has(auth, /wpa3/)) {
    const kind = auth.find((item) => /wpa3/.test(item)) || 'wpa3';
    return {
      security: 'wpa3',
      label: kind,
      detail: `${kind} \u00b7 ${connect}.`,
      state: 'secure',
      warn: false,
    };
  }
  if (has(auth, /wpa2/)) {
    const kind = auth.find((item) => /wpa2/.test(item)) || 'wpa2';
    const tkipOnly = ciphers.length > 0 && ciphers.every((item) => /tkip/.test(item));
    if (tkipOnly) {
      return {
        security: 'old wpa',
        label: 'old wpa',
        detail: `${kind} with tkip \u00b7 old cipher \u00b7 ${connect}.`,
        state: 'old wpa',
        warn: true,
      };
    }
    return {
      security: 'wpa2',
      label: kind,
      detail: `${kind} \u00b7 ${connect}.`,
      state: 'secure',
      warn: false,
    };
  }
  if (has(auth, /^wpa($|-)/)) {
    return {
      security: 'old wpa',
      label: 'old wpa',
      detail: `old wpa \u00b7 uses tkip \u00b7 ${connect}.`,
      state: 'old wpa',
      warn: true,
    };
  }
  if (has(auth, /open/)) {
    if (has(ciphers, /ccmp|gcmp/)) {
      return {
        security: 'enhanced open',
        label: 'enhanced open',
        detail: `enhanced open \u00b7 encrypts with no password \u00b7 ${connect}.`,
        state: 'secure',
        warn: false,
      };
    }
    return {
      security: 'open',
      label: 'open',
      detail: `open \u00b7 no password \u00b7 ${connect}.`,
      state: 'open',
      warn: true,
    };
  }
  return {
    security: 'unknown',
    label: 'unknown',
    detail: `the security type could not be read \u00b7 ${connect}.`,
    state: 'unknown',
    warn: false,
  };
}

const STATE_ORDER = Object.freeze({ open: 0, wep: 1, 'old wpa': 2, unknown: 3, secure: 4 });

function buildWifiReport({ profiles = [] } = {}) {
  const list = Array.isArray(profiles) ? profiles : [];
  const seen = new Set();
  const built = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const name = cleanText(item.name || item.Name || item.SSID);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const info = classifyWifiProfile(item);
    built.push({
      id: `wifi:${key}`,
      label: name,
      detail: info.detail,
      state: info.state,
      warn: info.warn,
      auto: item.auto === true,
    });
  }
  built.sort((a, b) => {
    const diff = STATE_ORDER[a.state] - STATE_ORDER[b.state];
    if (diff !== 0) return diff;
    return a.label.toLowerCase().localeCompare(b.label.toLowerCase());
  });
  const saved = built.length;
  const secure = built.filter((row) => row.state === 'secure').length;
  const weak = built.filter((row) => row.warn).length;
  const unknown = built.filter((row) => row.state === 'unknown').length;
  const auto = built.filter((row) => row.auto).length;
  const rows = built.slice(0, MAX_LIST).map(({ id, label, detail, state, warn }) => ({
    id,
    label,
    detail,
    state,
    warn,
  }));
  const warn = weak > 0;
  const detail = built.length > MAX_LIST
    ? `read from the saved Wi-Fi profiles \u00b7 the first ${MAX_LIST} are shown \u00b7 read-only. nothing is changed.`
    : 'read from the saved Wi-Fi profiles \u00b7 read-only. nothing is changed.';
  const parts = [
    `${saved} saved ${saved === 1 ? 'network' : 'networks'}`,
    `${secure} secure`,
    `${weak} weak`,
  ];
  if (unknown > 0) parts.push(`${unknown} unknown`);
  parts.push(`${auto} auto connect`);
  const report = {
    rows,
    tone: warn ? 'warn' : 'ok',
    stats: {
      saved: String(saved),
      secure: String(secure),
      weak: String(weak),
      auto: String(auto),
      status: warn ? 'check' : 'clean',
    },
    summary: saved === 0 ? 'no saved Wi-Fi network was found.' : `${parts.join(' \u00b7 ')}.`,
    detail,
  };
  report.text = wifiText(report);
  return report;
}

function wifiText(report) {
  const lines = ['Ezuryseth wi-fi profiles', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} \u00b7 ${row.detail} \u00b7 ${row.state}`);
  return lines.join('\n');
}

async function readWifiProfiles({
  platform = process.platform,
  run = runWifiProfiles,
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
      stats: { saved: '\u2014', secure: '\u2014', weak: '\u2014', auto: '\u2014', status: '\u2014' },
    };
  }
  let stdout = '';
  try {
    stdout = await run();
  } catch {
    throw new Error('Windows did not return the saved Wi-Fi profiles.');
  }
  const profiles = parseWifiProfiles(stdout);
  if (profiles === null) throw new Error('Windows did not return the saved Wi-Fi profiles.');
  return {
    available: true,
    readable: true,
    ...buildWifiReport({ profiles }),
  };
}

module.exports = {
  WIFI_TIMEOUT_MS,
  MAX_LIST,
  WIFI_PROFILE_ARGS,
  runWifiProfiles,
  parseWifiProfiles,
  classifyWifiProfile,
  buildWifiReport,
  wifiText,
  readWifiProfiles,
};
