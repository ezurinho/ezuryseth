'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const TIMEOUT_MS = 5000;
const MAX_BUFFER = 256 * 1024;

const REGISTRY_VALUES = Object.freeze([
  {
    field: 'gameMode',
    key: 'HKCU\\Software\\Microsoft\\GameBar',
    name: 'AutoGameModeEnabled',
    type: 'integer',
  },
  {
    field: 'gameDvr',
    key: 'HKCU\\System\\GameConfigStore',
    name: 'GameDVR_Enabled',
    type: 'integer',
  },
  {
    field: 'appCapture',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR',
    name: 'AppCaptureEnabled',
    type: 'integer',
  },
  {
    field: 'hagsMode',
    key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers',
    name: 'HwSchMode',
    type: 'integer',
  },
  {
    field: 'directXSettings',
    key: 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences',
    name: 'DirectXUserGlobalSettings',
    type: 'string',
  },
]);

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function runCommand(file, args, timeoutMs = TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: MAX_BUFFER },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(String(stderr || error.message || 'Command failed').trim()));
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

function parseRegistryOutput(stdout, valueName) {
  const pattern = new RegExp(`^${escapeRegExp(valueName)}\\s+REG_[A-Z0-9_]+\\s+(.*)$`);
  for (const rawLine of String(stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith(valueName)) continue;
    const match = line.match(pattern);
    if (match) return match[1].trim();
  }
  return null;
}

function parseInteger(value) {
  const text = String(value || '').trim();
  if (!text) return null;
  const number = /^0x[0-9a-f]+$/i.test(text) ? Number.parseInt(text, 16) : Number(text);
  return Number.isInteger(number) ? number : null;
}

function parseDirectXSettings(value) {
  const text = String(value || '');
  const swap = text.match(/SwapEffectUpgradeEnable\s*=\s*([01])/i);
  const vrr = text.match(/VRROptimizeEnable\s*=\s*([01])/i);
  return {
    windowedOptimizations: swap ? Number(swap[1]) : null,
    vrrOptimizations: vrr ? Number(vrr[1]) : null,
  };
}

function parsePowerPlan(stdout) {
  const text = String(stdout || '').trim();
  if (!text) return null;
  // El nombre del plan puede llevar parentesis propios ("Paragon Performance
  // (V4)"), asi que se toma el ultimo grupo completo y no el primero: con
  // `[^)]+` el plan se leia como "Paragon Performance (V4" y puntuaba mal.
  const match = text.match(/\((.+)\)\s*$/);
  return match ? match[1].trim() : text;
}

function parseDeviceGuardOutput(stdout) {
  for (const rawLine of String(stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = line.match(/^(\d+)\s*,\s*([01])$/);
    if (match) {
      return {
        vbsStatus: Number(match[1]),
        hvciRunning: match[2] === '1',
      };
    }
  }
  return null;
}

function deviceGuardScriptPath() {
  const unpacked = process.resourcesPath
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'src', 'device-guard.vbs')
    : null;
  if (unpacked && fs.existsSync(unpacked)) return unpacked;
  return path.join(__dirname, 'device-guard.vbs');
}

function runDeviceGuard({ runner = runCommand } = {}) {
  const cscript = path.join(
    process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows',
    'System32',
    'cscript.exe'
  );
  if (!fs.existsSync(cscript)) throw new Error('cscript.exe is not available.');
  const scriptPath = deviceGuardScriptPath();
  if (!fs.existsSync(scriptPath)) throw new Error('The Device Guard probe is missing.');
  return runner(cscript, ['//nologo', scriptPath], TIMEOUT_MS);
}

async function readWindowsAudit({ runner = runCommand, deviceGuardRunner = runDeviceGuard } = {}) {
  if (process.platform !== 'win32') {
    throw new Error('The fast Windows audit is only available on Windows.');
  }

  const registryTasks = REGISTRY_VALUES.map(async (entry) => {
    const stdout = await runner(
      'reg',
      ['query', entry.key, '/v', entry.name],
      TIMEOUT_MS
    );
    return { entry, raw: parseRegistryOutput(stdout, entry.name) };
  });
  const [registryResults, powerResult, guardResult] = await Promise.all([
    Promise.allSettled(registryTasks),
    Promise.allSettled([runner('powercfg', ['/getactivescheme'], TIMEOUT_MS)]),
    Promise.allSettled([deviceGuardRunner()]),
  ]);

  const parsed = {};
  let readable = 0;
  for (const result of registryResults) {
    if (result.status !== 'fulfilled') continue;
    const { entry, raw } = result.value;
    if (raw === null) continue;
    readable += 1;
    if (entry.type === 'integer') parsed[entry.field] = parseInteger(raw);
    else parsed[entry.field] = raw;
  }
  if (!readable) throw new Error('The Windows registry did not return the gaming values.');

  const guardStdout = guardResult[0].status === 'fulfilled' ? guardResult[0].value : '';
  const guard = parseDeviceGuardOutput(guardStdout);
  if (!guard) throw new Error('Device Guard did not return a readable state.');

  parsed.vbsStatus = guard.vbsStatus;
  parsed.hvciRunning = guard.hvciRunning;
  parsed.powerPlan =
    powerResult[0].status === 'fulfilled' ? parsePowerPlan(powerResult[0].value) : null;

  const directX = parseDirectXSettings(parsed.directXSettings);
  parsed.windowedOptimizations = directX.windowedOptimizations;
  parsed.vrrOptimizations = directX.vrrOptimizations;
  delete parsed.directXSettings;

  return parsed;
}

module.exports = {
  REGISTRY_VALUES,
  deviceGuardScriptPath,
  parseDeviceGuardOutput,
  parseDirectXSettings,
  parseInteger,
  parsePowerPlan,
  parseRegistryOutput,
  readWindowsAudit,
  runDeviceGuard,
  runCommand,
};
