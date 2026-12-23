'use strict';

// Read-only power check. It reads the active power plan and the main power
// settings: the display timeout, the hard disk timeout, the processor state
// range, USB selective suspend and PCIe link power management. Nothing is
// written, no admin rights are needed and no window is shown.

const { execFile } = require('node:child_process');
const { parsePowerSettings, formatDuration } = require('./sleep-check');

const POWERCFG_TIMEOUT_MS = 2500;
const DISPLAY_OFF_GUID = '3c0bc021-c8a8-4e07-a973-6b14cbcb2b7e';
const DISK_OFF_GUID = '6738e2c4-e8a5-4a42-b16a-e040e769756e';
const CPU_MAX_GUID = 'bc5038f7-23e0-4960-96da-33abaf5935ec';
const CPU_MIN_GUID = '893dee8e-2bef-41e0-89c6-b55d0929964c';
const USB_SUSPEND_GUID = '48e6b7a6-50f5-4782-a5d4-53bb8f07e226';
const PCIE_ASPM_GUID = 'ee12f906-d277-404b-b6da-e5fa1a576df5';
const KNOWN_PLANS = Object.freeze({
  '381b4222-f694-41f0-9685-ff5bb260df2e': 'balanced',
  '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c': 'performance',
  'a1841308-3541-4fab-bc81-f71556f20b4a': 'saver',
  'e9a42b02-d5df-448d-aa00-03f14749eb61': 'ultimate',
});
const PLAN_LABELS = Object.freeze({
  ultimate: 'ultimate performance',
  performance: 'high performance',
  balanced: 'balanced',
  saver: 'power saver',
  custom: 'custom',
  unknown: 'unknown',
});
const ASPM_LABELS = Object.freeze({ 0: 'off', 1: 'moderate', 2: 'maximum' });

function runPowercfg(args = ['/q', 'SCHEME_CURRENT'], timeoutMs = POWERCFG_TIMEOUT_MS) {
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

function classifyPlan(guid, name) {
  const known = KNOWN_PLANS[String(guid || '').toLowerCase()];
  if (known) return known;
  const lower = String(name || '').toLowerCase();
  if (/ultimate performance/.test(lower)) return 'ultimate';
  if (/high performance/.test(lower)) return 'performance';
  if (/power saver/.test(lower)) return 'saver';
  if (/balanced/.test(lower)) return 'balanced';
  return 'custom';
}

// The first line of powercfg /q is the scheme GUID and its name in
// parentheses. The name can hold its own parentheses, so take the last
// complete group on the line.
function parseScheme(stdout) {
  const line = String(stdout || '').split(/\r?\n/).find((raw) => /^Power Scheme GUID:/i.test(raw));
  if (!line) return null;
  const guidMatch = line.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  if (!guidMatch) return null;
  const guid = guidMatch[1].toLowerCase();
  const nameMatch = line.match(/\((.+)\)\s*$/);
  const name = nameMatch ? nameMatch[1].trim() : '';
  return { guid, name, kind: classifyPlan(guid, name) };
}

function pair(value) {
  if (!value || !Number.isFinite(value.ac) || !Number.isFinite(value.dc)) return null;
  return { ac: value.ac, dc: value.dc };
}

function timeoutRow(id, label, value, what) {
  if (!value) {
    return { id, label, detail: `the ${what} timeout could not be read.`, state: 'unknown', warn: false };
  }
  const { ac, dc } = value;
  if (ac <= 0 && dc <= 0) {
    return { id, label, detail: `the ${what} never turns off by itself.`, state: 'never', warn: id === 'displayoff' };
  }
  if (ac <= 0) {
    return { id, label, detail: `the ${what} never turns off on ac and turns off after ${formatDuration(dc)} on battery.`, state: 'never', warn: id === 'displayoff' };
  }
  if (dc <= 0) {
    return { id, label, detail: `the ${what} turns off after ${formatDuration(ac)} on ac and never on battery.`, state: formatDuration(ac), warn: false };
  }
  if (ac === dc) {
    return { id, label, detail: `the ${what} turns off after ${formatDuration(ac)}.`, state: formatDuration(ac), warn: false };
  }
  return { id, label, detail: `the ${what} turns off after ${formatDuration(ac)} on ac and ${formatDuration(dc)} on battery.`, state: formatDuration(ac), warn: false };
}

function planRow(plan) {
  if (!plan || !plan.kind || plan.kind === 'unknown') {
    return { id: 'plan', label: 'power plan', detail: 'the power plan could not be read.', state: 'unknown', warn: false };
  }
  const state = PLAN_LABELS[plan.kind] || 'custom';
  if (plan.kind === 'ultimate') {
    return { id: 'plan', label: 'power plan', detail: 'ultimate performance is the active power plan.', state, warn: false };
  }
  if (plan.kind === 'performance') {
    return { id: 'plan', label: 'power plan', detail: 'high performance is the active power plan.', state, warn: false };
  }
  if (plan.kind === 'balanced') {
    return { id: 'plan', label: 'power plan', detail: 'balanced is the active power plan · windows balances speed and power.', state, warn: false };
  }
  if (plan.kind === 'saver') {
    return { id: 'plan', label: 'power plan', detail: 'power saver is the active power plan · windows caps the cpu to save power.', state, warn: true };
  }
  return { id: 'plan', label: 'power plan', detail: `a custom power plan is active: ${plan.name || 'unnamed'}.`, state, warn: false };
}

function cpuMaxRow(value) {
  if (!value) {
    return { id: 'cpumax', label: 'cpu max', detail: 'the maximum processor state could not be read.', state: 'unknown', warn: false };
  }
  const { ac, dc } = value;
  const state = `${ac}%`;
  if (ac < 100) {
    const detail = ac === dc
      ? `the cpu is capped at ${ac}% on ac and battery.`
      : `the cpu is capped at ${ac}% on ac and ${dc}% on battery.`;
    return { id: 'cpumax', label: 'cpu max', detail, state, warn: true };
  }
  const detail = ac === dc
    ? `the cpu can use up to ${ac}% on ac and battery.`
    : `the cpu can use up to ${ac}% on ac and ${dc}% on battery.`;
  return { id: 'cpumax', label: 'cpu max', detail, state, warn: false };
}

function cpuMinRow(value) {
  if (!value) {
    return { id: 'cpumin', label: 'cpu min', detail: 'the minimum processor state could not be read.', state: 'unknown', warn: false };
  }
  const { ac, dc } = value;
  const state = `${ac}%`;
  if (ac >= 100) {
    return { id: 'cpumin', label: 'cpu min', detail: `the cpu stays at ${ac}% on ac · it never slows down.`, state, warn: true };
  }
  const detail = ac === dc
    ? `the cpu stays at ${ac}% or more.`
    : `the cpu stays at ${ac}% or more on ac and ${dc}% or more on battery.`;
  return { id: 'cpumin', label: 'cpu min', detail, state, warn: false };
}

function usbRow(value) {
  if (!value) {
    return { id: 'usb', label: 'usb suspend', detail: 'the usb selective suspend setting could not be read.', state: 'unknown', warn: false };
  }
  const { ac, dc } = value;
  if (![0, 1].includes(ac) || ![0, 1].includes(dc)) {
    return { id: 'usb', label: 'usb suspend', detail: 'the usb selective suspend setting could not be read.', state: 'unknown', warn: false };
  }
  const state = ac === 1 ? 'on' : 'off';
  if (ac === dc) {
    return { id: 'usb', label: 'usb suspend', detail: ac === 1 ? 'usb devices can sleep to save power.' : 'usb devices stay awake.', state, warn: false };
  }
  if (ac === 0) {
    return { id: 'usb', label: 'usb suspend', detail: 'usb devices stay awake on ac and can sleep on battery.', state, warn: false };
  }
  return { id: 'usb', label: 'usb suspend', detail: 'usb devices can sleep on ac and stay awake on battery.', state, warn: false };
}

function pcieRow(value) {
  if (!value) {
    return { id: 'pcie', label: 'pcie link', detail: 'the pcie link power setting could not be read.', state: 'unknown', warn: false };
  }
  const { ac, dc } = value;
  const acName = ASPM_LABELS[ac];
  const dcName = ASPM_LABELS[dc];
  if (!acName || !dcName) {
    return { id: 'pcie', label: 'pcie link', detail: 'the pcie link power setting could not be read.', state: 'unknown', warn: false };
  }
  if (ac === dc) {
    return { id: 'pcie', label: 'pcie link', detail: `pcie link power management is ${acName}.`, state: acName, warn: false };
  }
  return { id: 'pcie', label: 'pcie link', detail: `pcie link power management is ${acName} on ac and ${dcName} on battery.`, state: acName, warn: false };
}

function powerDetail() {
  return 'read from the Windows power settings · read-only. nothing is changed.';
}

function powerText(report) {
  const lines = ['Ezuryseth power', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} · ${row.detail} · ${row.state}`);
  return lines.join('\n');
}

function buildPowerReport({
  plan = null,
  displayOff = null,
  diskOff = null,
  cpuMax = null,
  cpuMin = null,
  usbSuspend = null,
  pcieLink = null,
} = {}) {
  const detail = powerDetail();
  const planInfo = plan && plan.kind ? plan : null;
  const rows = [
    planRow(planInfo),
    timeoutRow('displayoff', 'display off', pair(displayOff), 'screen'),
    timeoutRow('diskoff', 'disk off', pair(diskOff), 'hard disk'),
    cpuMaxRow(pair(cpuMax)),
    cpuMinRow(pair(cpuMin)),
    usbRow(pair(usbSuspend)),
    pcieRow(pair(pcieLink)),
  ];
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
  const warn = rows.some((row) => row.warn);
  const report = {
    rows,
    tone: warn ? 'warn' : 'ok',
    stats: {
      plan: byId.plan.state,
      displayOff: byId.displayoff.state,
      cpuMax: byId.cpumax.state,
      usbSuspend: byId.usb.state,
      status: warn ? 'check' : 'clean',
    },
    summary: `power plan ${byId.plan.state} · display off ${byId.displayoff.state} · cpu max ${byId.cpumax.state} · usb suspend ${byId.usb.state}.`,
    detail,
  };
  report.text = powerText(report);
  return report;
}

async function readPowerCheck({
  platform = process.platform,
  runQuery = runPowercfg,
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
      stats: { plan: '—', displayOff: '—', cpuMax: '—', usbSuspend: '—', status: '—' },
    };
  }
  let stdout = '';
  try {
    stdout = await runQuery();
  } catch {
    throw new Error('Windows did not return the power settings.');
  }
  const plan = parseScheme(stdout);
  if (!plan) throw new Error('Windows did not return the power settings.');
  const settings = parsePowerSettings(stdout);
  return {
    available: true,
    readable: true,
    ...buildPowerReport({
      plan,
      displayOff: settings[DISPLAY_OFF_GUID] || null,
      diskOff: settings[DISK_OFF_GUID] || null,
      cpuMax: settings[CPU_MAX_GUID] || null,
      cpuMin: settings[CPU_MIN_GUID] || null,
      usbSuspend: settings[USB_SUSPEND_GUID] || null,
      pcieLink: settings[PCIE_ASPM_GUID] || null,
    }),
  };
}

module.exports = {
  POWERCFG_TIMEOUT_MS,
  DISPLAY_OFF_GUID,
  DISK_OFF_GUID,
  CPU_MAX_GUID,
  CPU_MIN_GUID,
  USB_SUSPEND_GUID,
  PCIE_ASPM_GUID,
  KNOWN_PLANS,
  classifyPlan,
  parseScheme,
  buildPowerReport,
  powerText,
  readPowerCheck,
};
