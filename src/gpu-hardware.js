'use strict';

const { execFile } = require('node:child_process');

const DISPLAY_CLASS_KEY =
  'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}';
const REG_TIMEOUT_MS = 2500;
const REG_MAX_BUFFER = 2 * 1024 * 1024;
const VIRTUAL_ADAPTER =
  /microsoft basic|microsoft remote|remote display|virtual|vmware|virtualbox|hyper-v|citrix|parsec|dameware|displaylink|idd|indirect display/i;

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parse `reg query <display class> /s /v <value>` output. Only four-digit
 * adapter subkeys are kept, so the class key's Configuration/Properties
 * children cannot masquerade as hardware.
 */
function parseRegistryValues(stdout, valueName) {
  const values = new Map();
  let currentKey = null;
  const valuePattern = new RegExp(
    `^${escapeRegExp(valueName)}\\s+REG_[A-Z0-9_]+\\s+(.*)$`
  );

  for (const rawLine of String(stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^(?:HKEY_LOCAL_MACHINE|HKLM)\\/i.test(line)) {
      currentKey = /\\\d{4}$/.test(line) ? line : null;
      continue;
    }
    if (!currentKey || !line.startsWith(valueName)) continue;
    const match = line.match(valuePattern);
    if (match) values.set(currentKey, match[1].trim());
  }

  return values;
}

function parseMemoryBytes(value) {
  const text = String(value || '').trim();
  if (!text) return 0;
  if (/^0x[0-9a-f]+$/i.test(text)) {
    try {
      return Number(BigInt(text));
    } catch {
      return 0;
    }
  }
  const number = Number(text);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function detectVendor(model) {
  const text = String(model || '');
  if (/nvidia|geforce|quadro|tesla/i.test(text)) return 'NVIDIA';
  if (/amd|radeon|firepro|instinct/i.test(text)) return 'AMD';
  if (/intel|arc|iris|uhd/i.test(text)) return 'Intel';
  return '';
}

function parseWindowsGpuInfo(driverOutput, memoryOutput, display = null) {
  const models = parseRegistryValues(driverOutput, 'DriverDesc');
  const memories = parseRegistryValues(memoryOutput, 'HardwareInformation.qwMemorySize');
  const allModels = [];
  // La memoria y el nombre tienen que salir del mismo adaptador. Tomar el
  // modelo del primero y el maximo de todos describia una GPU que no existe
  // (una iGPU listada primero con los 8 GB de la tarjeta dedicada).
  let primary = null;

  for (const [key, rawModel] of models) {
    const model = String(rawModel || '').trim();
    if (!model || VIRTUAL_ADAPTER.test(model)) continue;
    if (!allModels.some((existing) => existing.toLowerCase() === model.toLowerCase())) {
      allModels.push(model);
    }
    const bytes = parseMemoryBytes(memories.get(key));
    if (!primary || bytes > primary.bytes) primary = { model, bytes };
  }

  if (!allModels.length) return null;

  const current = display && typeof display === 'object' ? display : {};
  const refreshRate = Number(current.refreshRate) || 0;
  return {
    gpu: {
      model: primary.model,
      allModels,
      vramGB: primary.bytes ? Math.round((primary.bytes / (1024 ** 3)) * 10) / 10 : 0,
      vendor: detectVendor(primary.model),
    },
    display: {
      width: Number(current.width) || 0,
      height: Number(current.height) || 0,
      refreshRate,
      model: '',
    },
    refreshRate,
  };
}

function runRegistryCommand(file, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: REG_MAX_BUFFER },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(String(stderr || error.message || 'Registry query failed').trim()));
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

async function readWindowsGpuInfo({ display = null, runner = runRegistryCommand } = {}) {
  if (process.platform !== 'win32') return null;

  const query = (valueName) =>
    runner('reg', ['query', DISPLAY_CLASS_KEY, '/s', '/v', valueName], REG_TIMEOUT_MS);
  const [driverResult, memoryResult] = await Promise.allSettled([
    query('DriverDesc'),
    query('HardwareInformation.qwMemorySize'),
  ]);

  if (driverResult.status !== 'fulfilled') throw driverResult.reason;
  const memoryOutput = memoryResult.status === 'fulfilled' ? memoryResult.value : '';
  return parseWindowsGpuInfo(driverResult.value, memoryOutput, display);
}

module.exports = {
  DISPLAY_CLASS_KEY,
  detectVendor,
  parseMemoryBytes,
  parseRegistryValues,
  parseWindowsGpuInfo,
  readWindowsGpuInfo,
  runRegistryCommand,
};
