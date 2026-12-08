'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const NVIDIA_ARGS = [
  '--query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu',
  '--format=csv,noheader,nounits',
];

const WINDOWS_GPU_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$items = @(Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine |
  Where-Object { $_.Name -match 'engtype_3D' })
$sum = ($items | Measure-Object -Property UtilizationPercentage -Sum).Sum
[ordered]@{
  utilization = if ($null -eq $sum) { $null } else { [math]::Round([double]$sum, 1) }
  engines = $items.Count
} | ConvertTo-Json -Compress
`;

const NVIDIA_TIMEOUT_MS = 3000;
const WINDOWS_TIMEOUT_MS = 4000;

function nvidiaCommandCandidates() {
  const systemRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  const programFiles =
    process.env.ProgramW6432 || process.env.ProgramFiles || 'C:\\Program Files';
  const candidates = [
    'nvidia-smi',
    path.join(systemRoot, 'System32', 'nvidia-smi.exe'),
    path.join(programFiles, 'NVIDIA Corporation', 'NVSMI', 'nvidia-smi.exe'),
  ];
  return [...new Set(candidates)].filter(
    (command, index) => index === 0 || fs.existsSync(command)
  );
}

function clampPercent(value) {
  return Math.max(0, Math.min(100, Number(value)));
}

function finiteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function parseMetric(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text || /^\[.*not supported.*\]$/i.test(text) || /^n\/a$/i.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

/**
 * Parse `nvidia-smi --query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu`.
 * Dedicated GPUs are queried; the busiest one represents the active render
 * device when more than one NVIDIA adapter is present.
 */
function parseNvidiaSmi(stdout) {
  const lines = String(stdout || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
  const samples = [];

  for (const line of lines) {
    const parts = line.split(',').map((part) => part.trim());
    if (parts.length < 2) continue;
    const utilization = parseMetric(parts[0]);
    if (utilization === null) continue;
    samples.push({
      utilization: clampPercent(utilization),
      memoryUsedMiB: parseMetric(parts[1]),
      memoryTotalMiB: parseMetric(parts[2]),
      temperatureC: parseMetric(parts[3]),
    });
  }

  if (!samples.length) return null;
  // Todas las cifras salen del mismo adaptador: mezclar la utilizacion del mas
  // cargado con la memoria o la temperatura del primero describe una GPU que no
  // existe (90% con 1 GB y 50 C cuando esos datos son de otra tarjeta).
  const primary = samples.reduce((best, sample) =>
    sample.utilization > best.utilization ? sample : best
  );
  return {
    source: 'nvidia-smi',
    utilization: primary.utilization,
    memoryUsedMiB: primary.memoryUsedMiB,
    memoryTotalMiB: primary.memoryTotalMiB,
    temperatureC: primary.temperatureC,
    gpuCount: samples.length,
  };
}

function parseWindowsGpuLoad(stdout) {
  const text = String(stdout || '')
    .replace(/^\uFEFF/, '')
    .trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;

  let parsed;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }

  const utilization = finiteNumber(parsed.utilization);
  if (utilization === null) return null;
  const engines = finiteNumber(parsed.engines);
  if (engines !== null && engines <= 0) return null;

  return {
    source: 'windows-counters',
    utilization: clampPercent(utilization),
    engines: engines === null ? null : Math.max(0, Math.round(engines)),
  };
}

function runCommand(file, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 128 * 1024 },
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

async function readGpuLoad({
  runner = runCommand,
  nvidiaCommands = nvidiaCommandCandidates(),
} = {}) {
  for (const command of nvidiaCommands) {
    try {
      const stdout = await runner(command, NVIDIA_ARGS, NVIDIA_TIMEOUT_MS);
      const parsed = parseNvidiaSmi(stdout);
      if (parsed) {
        return { ...parsed, available: true, sampledAt: new Date().toISOString() };
      }
    } catch {
      // Try the next known location before falling back to Windows counters.
    }
  }

  try {
    const stdout = await runner(
      'powershell.exe',
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        WINDOWS_GPU_SCRIPT,
      ],
      WINDOWS_TIMEOUT_MS
    );
    const parsed = parseWindowsGpuLoad(stdout);
    if (parsed) {
      return { ...parsed, available: true, sampledAt: new Date().toISOString() };
    }
  } catch {
    // Windows performance counters may be disabled by policy.
  }

  return {
    available: false,
    source: null,
    reason: 'GPU utilization is not available from the driver or Windows counters.',
    sampledAt: new Date().toISOString(),
  };
}

/**
 * Classify a live sample. This is deliberately a heuristic: utilization can
 * spike in menus and loading screens, and a saturated component is not proof
 * of a measured FPS gain.
 */
function classifyBottleneck({ gpuLoad, cpuLoad } = {}) {
  const gpu = finiteNumber(gpuLoad);
  const cpu = finiteNumber(cpuLoad);
  if (gpu === null || cpu === null) {
    return {
      state: 'unavailable',
      label: 'GPU load unavailable',
      detail: 'The driver and Windows counters did not expose a utilization sample. CPU load is still shown.',
      advice: 'Use Task Manager for a second opinion; this app never hooks the graphics driver.',
    };
  }

  const gpuRounded = Math.round(clampPercent(gpu));
  const cpuRounded = Math.round(clampPercent(cpu));
  const metrics = `GPU ${gpuRounded}% · CPU ${cpuRounded}%.`;

  if (gpuRounded >= 85 && cpuRounded >= 85) {
    return {
      state: 'mixed',
      label: 'Both near the limit',
      detail: `${metrics} Both components are under sustained load in this sample.`,
      advice: 'Lower GPU load first (resolution or DLSS/FSR), then CPU-heavy settings if the CPU stays high.',
    };
  }

  if (gpuRounded >= 90 || (gpuRounded >= 85 && cpuRounded < 85)) {
    return {
      state: 'gpu',
      label: 'GPU-bound',
      detail: `${metrics} The graphics card is the limiting component in this sample.`,
      advice: 'Lower resolution, enable DLSS/FSR, or reduce ray tracing and shadows first.',
    };
  }

  if (cpuRounded >= 85) {
    return {
      state: 'cpu',
      label: 'CPU-bound',
      detail: `${metrics} The processor is the limiting component in this sample.`,
      advice: 'Lower view distance, foliage and effects; close background apps and overlays.',
    };
  }

  if (gpuRounded < 15 && cpuRounded < 15) {
    return {
      state: 'warming',
      label: 'Waiting for workload',
      detail: `${metrics} The sample is too light to classify.`,
      advice: 'Check again during gameplay; menus and loading screens are not representative.',
    };
  }

  return {
    state: 'headroom',
    label: 'Headroom',
    detail: `${metrics} Neither component is saturated in this sample.`,
    advice: 'The sample may be a menu or a light scene; check again in gameplay before changing settings.',
  };
}

/**
 * The dashboard asks for a GPU sample every five seconds, but starting
 * nvidia-smi or PowerShell is the expensive part. Reuse a recent sample and
 * keep an unavailable result longer: retrying a missing driver every five
 * seconds only adds process churn.
 */
function createGpuLoadCache({
  read = readGpuLoad,
  now = () => Date.now(),
  ttlMs = 15000,
  unavailableTtlMs = 60000,
} = {}) {
  let cached = null;
  let expiresAt = 0;
  let pending = null;

  return async function getGpuLoad() {
    if (cached && now() < expiresAt) return cached;
    if (pending) return pending;
    pending = (async () => {
      try {
        const sample = await read();
        cached = sample;
        expiresAt = now() + (sample.available ? ttlMs : unavailableTtlMs);
        return sample;
      } finally {
        pending = null;
      }
    })();
    return pending;
  };
}

module.exports = {
  NVIDIA_ARGS,
  WINDOWS_GPU_SCRIPT,
  classifyBottleneck,
  createGpuLoadCache,
  nvidiaCommandCandidates,
  parseNvidiaSmi,
  parseWindowsGpuLoad,
  readGpuLoad,
  runCommand,
};
