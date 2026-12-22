'use strict';

// Read-only device check. It asks Windows for the present Plug and Play
// devices and lists the ones whose ConfigManagerErrorCode is not zero, with
// the plain meaning of each code from the Microsoft Learn Device Manager
// error table. Nothing is written, no shell is opened and no network call is
// made.

const { execFile } = require('node:child_process');

const QUERY_TIMEOUT_MS = 20000;

const DEVICE_QUERY = [
  "$ErrorActionPreference = 'Stop'",
  '$items = @(Get-CimInstance -ClassName Win32_PnPEntity | Where-Object { $_.Present -eq $true } | Select-Object Name, PNPClass, ConfigManagerErrorCode, Status, PNPDeviceID)',
  'ConvertTo-Json -InputObject $items -Compress -Depth 3',
].join('\r\n');

// Plain meanings from the Microsoft Learn Device Manager error table and the
// Win32_PnPEntity ConfigManagerErrorCode list.
const DEVICE_ERROR_MEANINGS = Object.freeze({
  1: 'This device is not configured correctly.',
  2: 'Windows cannot load the driver for this device.',
  3: 'The driver may be corrupted, or the PC may be low on memory.',
  4: 'This device is not working properly. A driver or the registry may be corrupted.',
  5: 'The driver needs a resource that Windows cannot manage.',
  6: 'The boot configuration for this device conflicts with other devices.',
  7: 'Windows cannot filter this device.',
  8: 'The driver loader for this device is missing.',
  9: 'The firmware is reporting the device resources incorrectly.',
  10: 'This device cannot start.',
  11: 'This device failed.',
  12: 'This device cannot find enough free resources to use.',
  13: "Windows cannot verify this device's resources.",
  14: 'This device cannot work properly until the PC restarts.',
  15: 'This device is not working properly because of a re-enumeration problem.',
  16: 'Windows cannot identify all the resources this device uses.',
  17: 'This device is asking for an unknown resource type.',
  18: 'Reinstall the drivers for this device.',
  19: 'The registry might be corrupted.',
  20: 'The registry might be corrupted.',
  21: 'Windows is removing this device.',
  22: 'This device is disabled.',
  23: 'Windows is removing this device. Try a different driver.',
  24: 'This device is not present, not working properly, or missing drivers.',
  25: 'Windows is still setting up this device.',
  26: 'Windows is still setting up this device.',
  27: 'This device does not have a valid log configuration.',
  28: 'The drivers for this device are not installed.',
  29: 'This device is disabled because the firmware did not give it the required resources.',
  31: 'Windows cannot load the drivers required for this device.',
  32: 'A driver for this device has been disabled.',
  33: 'Windows cannot determine which resources are required for this device.',
  34: 'Windows cannot determine the settings for this device.',
  35: 'The system firmware does not include enough information to configure this device.',
  36: 'This device is requesting a PCI interrupt but is configured for an ISA interrupt.',
  37: 'Windows cannot initialize the device driver for this hardware.',
  38: 'Windows cannot load the driver because a previous copy is still in memory.',
  39: 'Windows cannot load the device driver. The driver may be corrupted or missing.',
  40: 'The service key information in the registry is missing or recorded incorrectly.',
  41: 'Windows loaded the driver but cannot find the hardware device.',
  42: 'A duplicate device is already running in the system.',
  43: 'Windows has stopped this device because it has reported problems.',
  44: 'An application or service has shut down this hardware device.',
  45: 'This hardware device is not connected to the computer.',
  46: 'Windows cannot access this device because Windows is shutting down.',
  47: 'This device was prepared for safe removal but has not been removed.',
  48: 'The software for this device is blocked because it is known to have problems with Windows.',
  49: 'The system hive is too large to start new hardware devices.',
  50: 'Windows cannot apply all of the properties for this device.',
  51: 'This device is waiting on a dependency.',
  52: 'Windows cannot verify the digital signature for the drivers required for this device.',
  53: 'This device is reserved for use by the Windows kernel debugger.',
  54: 'This device has been reset.',
  55: 'This device is not available because the console is locked.',
  56: 'This device needs a class configuration.',
  57: 'This device failed guest assignment.',
});

function runPowerShell(script = DEVICE_QUERY, timeoutMs = QUERY_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'PowerShell failed.'));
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

function deviceErrorMeaning(code) {
  const value = Number(code);
  if (DEVICE_ERROR_MEANINGS[value]) return DEVICE_ERROR_MEANINGS[value];
  return `Windows reports problem code ${Number.isInteger(value) ? value : 'unknown'} for this device.`;
}

function parseDeviceProblems(stdout) {
  const text = String(stdout || '').replace(/^\uFEFF/, '').trim();
  if (!text) return { total: 0, problems: [] };
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Windows returned an invalid device list.');
  }
  const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? [parsed] : [];
  let total = 0;
  const problems = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    if (item.Present === false) continue;
    total += 1;
    const code = Number(item.ConfigManagerErrorCode);
    if (!Number.isInteger(code) || code <= 0 || code === 45) continue;
    problems.push({
      name: (cleanText(item.Name) || 'Unknown device').slice(0, 80),
      deviceClass: (cleanText(item.PNPClass) || 'Unknown class').slice(0, 40),
      code,
      meaning: deviceErrorMeaning(code),
      status: cleanText(item.Status).slice(0, 24),
      id: cleanText(item.PNPDeviceID).slice(0, 160),
    });
  }
  problems.sort((a, b) => a.name.localeCompare(b.name) || a.code - b.code);
  return { total, problems };
}

function deviceProblemSummary(model) {
  const problems = Array.isArray(model && model.problems) ? model.problems : [];
  if (!problems.length) return 'no device problems found.';
  const active = problems.filter((item) => item.code !== 22);
  if (!active.length) {
    return `${problems.length} ${problems.length === 1 ? 'device is' : 'devices are'} disabled.`;
  }
  const codes = [...new Set(active.map((item) => item.code))].sort((a, b) => a - b);
  const shown = codes.slice(0, 3).join(', ');
  const extra = codes.length > 3 ? `, +${codes.length - 3} more` : '';
  return `${active.length} ${active.length === 1 ? 'device needs' : 'devices need'} attention · ${codes.length === 1 ? 'code' : 'codes'} ${shown}${extra}.`;
}

function deviceProblemDetail(model) {
  const total = Math.max(0, Math.round(Number(model && model.total) || 0));
  const problems = Array.isArray(model && model.problems) ? model.problems : [];
  const active = problems.filter((item) => item.code !== 22).length;
  const disabled = problems.length - active;
  const parts = [`checked ${total} ${total === 1 ? 'device' : 'devices'}`];
  if (!problems.length) {
    parts.push('all report no problem');
  } else {
    if (active) parts.push(`${active} ${active === 1 ? 'needs' : 'need'} attention`);
    if (disabled) parts.push(`${disabled} ${disabled === 1 ? 'is' : 'are'} disabled`);
  }
  return `${parts.join(' · ')}.`;
}

function deviceProblemsText(model) {
  const problems = Array.isArray(model && model.problems) ? model.problems : [];
  const lines = ['Ezuryseth device check', deviceProblemSummary(model), deviceProblemDetail(model)];
  for (const item of problems) {
    lines.push(`${item.name} (${item.deviceClass}) · code ${item.code} · ${item.meaning}`);
  }
  return lines.join('\n');
}

function buildDeviceReport(stdout) {
  const parsed = parseDeviceProblems(stdout);
  const model = { total: parsed.total, problems: parsed.problems };
  const active = parsed.problems.some((item) => item.code !== 22);
  return {
    total: parsed.total,
    problems: parsed.problems,
    summary: deviceProblemSummary(model),
    detail: deviceProblemDetail(model),
    text: deviceProblemsText(model),
    tone: active ? 'warn' : 'ok',
  };
}

async function readDeviceProblems({ platform = process.platform, runner = runPowerShell } = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      detail: 'Not available on this system.',
      total: 0,
      problems: [],
      summary: '',
      text: '',
      tone: 'ok',
    };
  }
  let stdout = '';
  try {
    stdout = await runner();
  } catch {
    throw new Error('Windows did not return the device list.');
  }
  return { available: true, readable: true, ...buildDeviceReport(stdout) };
}

module.exports = {
  DEVICE_QUERY,
  DEVICE_ERROR_MEANINGS,
  deviceErrorMeaning,
  parseDeviceProblems,
  deviceProblemSummary,
  deviceProblemDetail,
  deviceProblemsText,
  buildDeviceReport,
  readDeviceProblems,
};
