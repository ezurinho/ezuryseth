'use strict';

// Read-only security basics check. It reads six Windows settings from the
// registry: firewall profiles, real-time protection, Secure Boot, memory
// integrity, User Account Control and SmartScreen. Nothing is written, no
// shell is opened, no admin rights are needed and no network call is made.

const { execFile } = require('node:child_process');
const { isMissingRegistryValue } = require('./registry-result');

const REG_TIMEOUT_MS = 2500;
const FIREWALL_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy';

const QUERIES = Object.freeze({
  firewallDomain: { key: `${FIREWALL_KEY}\\DomainProfile`, name: 'EnableFirewall' },
  firewallPrivate: { key: `${FIREWALL_KEY}\\StandardProfile`, name: 'EnableFirewall' },
  firewallPublic: { key: `${FIREWALL_KEY}\\PublicProfile`, name: 'EnableFirewall' },
  defender: { key: 'HKLM\\SOFTWARE\\Microsoft\\Windows Defender\\Real-Time Protection', name: 'DisableRealtimeMonitoring' },
  secureBoot: { key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\SecureBoot\\State', name: 'UEFISecureBootEnabled' },
  memoryIntegrity: { key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\DeviceGuard\\Scenarios\\HypervisorEnforcedCodeIntegrity', name: 'Enabled' },
  uac: { key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System', name: 'EnableLUA' },
  smartScreen: { key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer', name: 'SmartScreenEnabled' },
});

const CHECK_ORDER = Object.freeze([
  'firewall',
  'defender',
  'secure-boot',
  'memory-integrity',
  'uac',
  'smartscreen',
]);

const STATE_TEXT = Object.freeze({
  on: 'on',
  off: 'off',
  partial: 'partial',
  unknown: 'unknown',
  'not-supported': 'not supported',
});

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function runRegQuery(command, args) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { windowsHide: true, timeout: REG_TIMEOUT_MS, maxBuffer: 128 * 1024 },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          stdout: String(stdout || ''),
          stderr: String(stderr || (error ? error.message : '')),
        });
      }
    );
  });
}

function parseRegValue(stdout, name) {
  const pattern = new RegExp(`^${escapeRegExp(name)}\\s+REG_[A-Z0-9_]+\\s*(.*)$`, 'i');
  for (const rawLine of String(stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.toLowerCase().startsWith(String(name).toLowerCase())) continue;
    const match = line.match(pattern);
    if (!match) continue;
    const data = match[1].trim();
    if (/^0x[0-9a-f]+$/i.test(data)) return Number.parseInt(data, 16);
    if (/^-?\d+$/.test(data)) return Number(data);
    return data;
  }
  return null;
}

async function queryValue(runner, { key, name }) {
  let result;
  try {
    result = await runner('reg', ['query', key, '/v', name]);
  } catch {
    return undefined;
  }
  if (result && result.ok) {
    const value = parseRegValue(result.stdout, name);
    return value === null ? undefined : value;
  }
  if (isMissingRegistryValue(result)) return null;
  return undefined;
}

function firewallState(values) {
  const profiles = [
    { name: 'domain', value: values.firewallDomain },
    { name: 'private', value: values.firewallPrivate },
    { name: 'public', value: values.firewallPublic },
  ];
  const on = profiles.filter((profile) => profile.value === 1);
  const off = profiles.filter((profile) => profile.value === 0);
  const unknown = profiles.filter((profile) => profile.value !== 1 && profile.value !== 0);
  if (on.length === 3) {
    return { state: 'on', guidance: 'Windows Firewall is on for domain, private and public networks.' };
  }
  if (off.length === 3) {
    return {
      state: 'off',
      guidance: 'Windows Firewall is off for domain, private and public networks. Turn it on in Windows Security > Firewall & network protection.',
    };
  }
  if (off.length > 0) {
    const names = off.map((profile) => profile.name).join(', ');
    return {
      state: 'partial',
      guidance: `Windows Firewall is off for: ${names}. Turn it on in Windows Security > Firewall & network protection.`,
    };
  }
  if (on.length > 0) {
    const names = unknown.map((profile) => profile.name).join(', ');
    return {
      state: 'partial',
      guidance: `Windows Firewall is on for some networks. The ${names} profile could not be read. Open Windows Security > Firewall & network protection to check it.`,
    };
  }
  return {
    state: 'unknown',
    guidance: 'Windows Firewall state could not be read. Open Windows Security > Firewall & network protection to check it.',
  };
}

function defenderState(value) {
  if (value === 0) return { state: 'on', guidance: 'Real-time protection is on.' };
  if (value === 1) {
    return {
      state: 'off',
      guidance: 'Real-time protection is off. Turn it on in Windows Security > Virus & threat protection. If you use another antivirus, this can be normal.',
    };
  }
  return {
    state: 'unknown',
    guidance: 'Real-time protection state could not be read. Open Windows Security > Virus & threat protection to check it.',
  };
}

function secureBootState(value) {
  if (value === 1) return { state: 'on', guidance: 'Secure Boot is on.' };
  if (value === 0) return { state: 'off', guidance: 'Secure Boot is off. Turn it on in the UEFI firmware settings.' };
  if (value === null) {
    return {
      state: 'not-supported',
      guidance: 'This PC does not report Secure Boot. It may use legacy BIOS boot.',
    };
  }
  return { state: 'unknown', guidance: 'Secure Boot state could not be read.' };
}

function memoryIntegrityState(value) {
  if (value === 1) return { state: 'on', guidance: 'Memory integrity is on.' };
  if (value === 0 || value === null) {
    return {
      state: 'off',
      guidance: 'Memory integrity is off. Turn it on in Windows Security > Device security > Core isolation details.',
    };
  }
  return {
    state: 'unknown',
    guidance: 'Memory integrity state could not be read. Open Windows Security > Device security to check it.',
  };
}

function uacState(value) {
  if (value === 1) return { state: 'on', guidance: 'User Account Control is on.' };
  if (value === 0) {
    return {
      state: 'off',
      guidance: 'User Account Control is off. Turn it on in Control Panel > User Accounts > Change User Account Control settings.',
    };
  }
  return { state: 'unknown', guidance: 'User Account Control state could not be read.' };
}

function smartScreenState(value) {
  if (typeof value === 'string' && value.trim()) {
    if (/^off$/i.test(value.trim())) {
      return {
        state: 'off',
        guidance: 'SmartScreen is off. Turn it on in Windows Security > App & browser control.',
      };
    }
    return { state: 'on', guidance: 'SmartScreen is on.' };
  }
  return {
    state: 'unknown',
    guidance: 'SmartScreen state could not be read. Open Windows Security > App & browser control to check it.',
  };
}

function securitySummary(report) {
  const total = report.rows.length;
  if (!total) return 'no security settings were read.';
  if (report.off === 0 && report.unknown === 0 && report.notSupported === 0) {
    return `all ${total} security checks are on.`;
  }
  const parts = [`${report.on} of ${total} checks are on`];
  if (report.off) parts.push(`${report.off} ${report.off === 1 ? 'needs' : 'need'} a look`);
  if (report.unknown) parts.push(`${report.unknown} unknown`);
  if (report.notSupported) parts.push(`${report.notSupported} not supported`);
  return `${parts.join(' · ')}.`;
}

function securityDetail(report) {
  const total = report.rows.length;
  return `read ${total} Windows security ${total === 1 ? 'setting' : 'settings'} · read-only. nothing is changed.`;
}

function securityCheckText(report) {
  const lines = ['Ezuryseth security check', report.summary, report.detail];
  for (const row of report.rows) {
    lines.push(`${row.label}: ${STATE_TEXT[row.state] || row.state} · ${row.guidance}`);
  }
  return lines.join('\n');
}

function buildSecurityReport(values = {}) {
  const states = {
    firewall: firewallState(values),
    defender: defenderState(values.defender),
    'secure-boot': secureBootState(values.secureBoot),
    'memory-integrity': memoryIntegrityState(values.memoryIntegrity),
    uac: uacState(values.uac),
    smartscreen: smartScreenState(values.smartScreen),
  };
  const labels = {
    firewall: 'firewall',
    defender: 'real-time protection',
    'secure-boot': 'secure boot',
    'memory-integrity': 'memory integrity',
    uac: 'user account control',
    smartscreen: 'smartscreen',
  };
  const rank = (state) => {
    if (state === 'off' || state === 'partial') return 0;
    if (state === 'unknown' || state === 'not-supported') return 1;
    return 2;
  };
  const rows = CHECK_ORDER.map((id, index) => ({ id, index }))
    .sort((left, right) => rank(states[left.id].state) - rank(states[right.id].state) || left.index - right.index)
    .map(({ id }) => ({
      id,
      label: labels[id],
      state: states[id].state,
      stateText: STATE_TEXT[states[id].state] || states[id].state,
      guidance: states[id].guidance,
    }));
  const on = rows.filter((row) => row.state === 'on').length;
  const off = rows.filter((row) => row.state === 'off' || row.state === 'partial').length;
  const unknown = rows.filter((row) => row.state === 'unknown').length;
  const notSupported = rows.filter((row) => row.state === 'not-supported').length;
  const report = {
    rows,
    total: rows.length,
    on,
    off,
    unknown,
    notSupported,
    tone: off > 0 ? 'warn' : 'ok',
  };
  report.summary = securitySummary(report);
  report.detail = securityDetail(report);
  report.text = securityCheckText(report);
  return report;
}

async function readSecurityCheck({ platform = process.platform, runner = runRegQuery } = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      rows: [],
      total: 0,
      on: 0,
      off: 0,
      unknown: 0,
      notSupported: 0,
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
      tone: 'ok',
    };
  }
  const entries = await Promise.all(
    Object.entries(QUERIES).map(async ([id, query]) => [id, await queryValue(runner, query)])
  );
  const values = Object.fromEntries(entries);
  return { available: true, readable: true, ...buildSecurityReport(values) };
}

module.exports = {
  QUERIES,
  CHECK_ORDER,
  STATE_TEXT,
  parseRegValue,
  buildSecurityReport,
  securityCheckText,
  readSecurityCheck,
};
