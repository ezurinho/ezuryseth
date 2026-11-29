'use strict';

const { execFile } = require('node:child_process');
const { readWindowsAudit } = require('./windows-audit-fast');
const { pcieLinkItem, readPcieLink } = require('./pcie-link');

/**
 * Read-only Windows gaming audit. The script only reads registry and WMI
 * values; it never writes, deletes or changes a setting.
 */
const AUDIT_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$result = [ordered]@{
  gameMode = $null
  gameDvr = $null
  appCapture = $null
  hagsMode = $null
  vbsStatus = $null
  hvciRunning = $null
  windowedOptimizations = $null
  vrrOptimizations = $null
  powerPlan = $null
}

$entry = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\GameBar' -Name 'AutoGameModeEnabled' -ErrorAction SilentlyContinue
if ($null -ne $entry -and $null -ne $entry.AutoGameModeEnabled) {
  $result.gameMode = [int]$entry.AutoGameModeEnabled
}

$entry = Get-ItemProperty -Path 'HKCU:\System\GameConfigStore' -Name 'GameDVR_Enabled' -ErrorAction SilentlyContinue
if ($null -ne $entry -and $null -ne $entry.GameDVR_Enabled) {
  $result.gameDvr = [int]$entry.GameDVR_Enabled
}

$entry = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\GameDVR' -Name 'AppCaptureEnabled' -ErrorAction SilentlyContinue
if ($null -ne $entry -and $null -ne $entry.AppCaptureEnabled) {
  $result.appCapture = [int]$entry.AppCaptureEnabled
}

$entry = Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\GraphicsDrivers' -Name 'HwSchMode' -ErrorAction SilentlyContinue
if ($null -ne $entry -and $null -ne $entry.HwSchMode) {
  $result.hagsMode = [int]$entry.HwSchMode
}

$guard = Get-CimInstance -Namespace 'root\Microsoft\Windows\DeviceGuard' -ClassName 'Win32_DeviceGuard' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($null -ne $guard) {
  $result.vbsStatus = [int]$guard.VirtualizationBasedSecurityStatus
  $result.hvciRunning = [bool](@($guard.SecurityServicesRunning) -contains 2)
}

$entry = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\DirectX\UserGpuPreferences' -Name 'DirectXUserGlobalSettings' -ErrorAction SilentlyContinue
if ($null -ne $entry -and $null -ne $entry.DirectXUserGlobalSettings) {
  $preferences = [string]$entry.DirectXUserGlobalSettings
  if ($preferences -match 'SwapEffectUpgradeEnable\s*=\s*([01])') {
    $result.windowedOptimizations = [int]$Matches[1]
  }
  if ($preferences -match 'VRROptimizeEnable\s*=\s*([01])') {
    $result.vrrOptimizations = [int]$Matches[1]
  }
}

$plan = [string]((powercfg /getactivescheme) -join ' ')
if ($plan -match '\(([^)]+)\)') {
  $result.powerPlan = $Matches[1].Trim()
} elseif ($plan.Trim()) {
  $result.powerPlan = $plan.Trim()
}

$result | ConvertTo-Json -Compress
`;

function toInteger(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isInteger(number) ? number : null;
}

function toBoolean(value) {
  if (value === true || value === 1 || value === '1' || value === 'true') return true;
  if (value === false || value === 0 || value === '0' || value === 'false') return false;
  return null;
}

function parseAuditOutput(stdout) {
  const text = String(stdout || '')
    .replace(/^\uFEFF/, '')
    .trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new Error('Windows did not return a readable gaming audit.');
  }

  let parsed;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error('Windows returned an invalid gaming audit.');
  }

  return {
    gameMode: toInteger(parsed.gameMode),
    gameDvr: toInteger(parsed.gameDvr),
    appCapture: toInteger(parsed.appCapture),
    hagsMode: toInteger(parsed.hagsMode),
    vbsStatus: toInteger(parsed.vbsStatus),
    hvciRunning: toBoolean(parsed.hvciRunning),
    windowedOptimizations: toInteger(parsed.windowedOptimizations),
    vrrOptimizations: toInteger(parsed.vrrOptimizations),
    powerPlan: typeof parsed.powerPlan === 'string' && parsed.powerPlan.trim()
      ? parsed.powerPlan.trim()
      : null,
  };
}

function captureState(data) {
  const values = [toInteger(data.gameDvr), toInteger(data.appCapture)].filter(
    (value) => value !== null
  );
  if (!values.length) return { value: 'Not set', state: 'info', detail: 'Not configured; Windows uses its default capture behavior.' };
  if (values.includes(1) && values.includes(0)) {
    return {
      value: 'Mixed',
      state: 'info',
      detail: 'One background capture switch is still on. Check Game Bar settings if you want capture fully off.',
    };
  }
  if (values.includes(1)) {
    return {
      value: 'On',
      state: 'info',
      detail: 'Background capture is enabled. Leave it on if you record; disable it when you want the least capture overhead.',
    };
  }
  return {
    value: 'Off',
    state: 'ok',
    detail: 'Game Bar background capture is off, so it cannot record while you play.',
  };
}

function integrityState(data) {
  const hvci = toBoolean(data.hvciRunning);
  const vbs = toInteger(data.vbsStatus);

  if (hvci === true) {
    return {
      value: 'Running',
      state: 'ok',
      detail: 'Memory integrity and VBS are active. Ezuryseth leaves this security layer untouched.',
    };
  }

  if (hvci === false) {
    return {
      value: 'Off',
      state: 'warn',
      detail:
        vbs === 2
          ? 'VBS is running, but memory integrity (HVCI) is off. This app never disables security features; enable it in Windows Security if you want it.'
          : 'Memory integrity (HVCI) is off. This app never disables security features; enable it in Windows Security if you want it.',
    };
  }

  return {
    value: 'Unknown',
    state: 'info',
    detail: 'Windows did not expose the Device Guard state. Run as administrator for a complete security check.',
  };
}

function buildAuditItems(data = {}, hardware = null) {
  const gameMode = toInteger(data.gameMode);
  const hags = toInteger(data.hagsMode);
  const windowed = toInteger(data.windowedOptimizations);
  const vrr = toInteger(data.vrrOptimizations);
  const capture = captureState(data);
  const integrity = integrityState(data);

  return [
    {
      id: 'game-mode',
      title: 'Game Mode',
      value: gameMode === 1 ? 'On' : gameMode === 0 ? 'Off' : 'Not set',
      state: gameMode === 1 ? 'ok' : gameMode === 0 ? 'warn' : 'info',
      detail:
        gameMode === 1
          ? 'Windows prioritizes the game and defers background work.'
          : gameMode === 0
            ? 'Off can allow more background activity. Turn it on in Settings > Gaming > Game Mode.'
            : 'Not configured. Review the Windows default in Settings > Gaming > Game Mode.',
    },
    {
      id: 'capture',
      title: 'Game capture',
      value: capture.value,
      state: capture.state,
      detail: capture.detail,
    },
    {
      id: 'hags',
      title: 'Hardware GPU scheduling',
      value: hags === 2 ? 'On' : hags === 1 ? 'Off' : 'Default',
      state: 'info',
      detail:
        'Driver- and game-dependent. Not changed automatically; test one game at a time and use a restart when comparing.',
    },
    {
      id: 'memory-integrity',
      title: 'Memory integrity',
      value: integrity.value,
      state: integrity.state,
      detail: integrity.detail,
    },
    {
      id: 'windowed-optimizations',
      title: 'Windowed game optimizations',
      value: windowed === 1 ? 'On' : windowed === 0 ? 'Off' : 'Not set',
      state: windowed === 1 ? 'ok' : windowed === 0 ? 'warn' : 'info',
      detail:
        windowed === 1
          ? vrr === 1
            ? 'DX10/11 borderless games can use lower-latency flip presentation, and VRR optimization is on. This only matters on a compatible display.'
            : 'DX10/11 borderless games can use lower-latency flip presentation; VRR optimization is off or not set.'
          : windowed === 0
            ? 'Windows default is off. Enable it in Settings > System > Display > Graphics for smoother borderless play.'
            : 'Not configured. Check Settings > System > Display > Graphics if you play borderless.',
    },
    {
      id: 'power-plan',
      title: 'Power plan',
      value: data.powerPlan || 'Unavailable',
      state: 'info',
      detail:
        'High performance can prevent clock dips on desktops; Balanced can be the better thermal choice on laptops.',
    },
    pcieLinkItem(hardware?.pcie || null),
  ];
}

function runAuditScript() {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      reject(new Error('The system audit is only available on Windows.'));
      return;
    }

    execFile(
      'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', AUDIT_SCRIPT],
      { windowsHide: true, timeout: 15000, maxBuffer: 256 * 1024 },
      (error, stdout, stderr) => {
        if (error && !String(stdout || '').includes('{')) {
          reject(
            new Error(
              String(stderr || '').trim() ||
                'Windows did not return the gaming audit. Run as administrator and try again.'
            )
          );
          return;
        }
        resolve(stdout);
      }
    );
  });
}

async function auditSystem({
  isAdmin = false,
  runner = runAuditScript,
  fastRunner = readWindowsAudit,
  linkReader = readPcieLink,
} = {}) {
  let parsed;
  try {
    parsed = await fastRunner();
    if (!parsed) throw new Error('Fast audit unavailable.');
  } catch {
    parsed = parseAuditOutput(await runner());
  }
  const pcie = await linkReader().catch(() => null);
  const items = buildAuditItems(parsed, { pcie });
  return {
    items,
    isAdmin: Boolean(isAdmin),
    checkedAt: new Date().toISOString(),
    warnings: items.filter((item) => item.state === 'warn').length,
  };
}

module.exports = {
  AUDIT_SCRIPT,
  auditSystem,
  buildAuditItems,
  integrityState,
  parseAuditOutput,
};
