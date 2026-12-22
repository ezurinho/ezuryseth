'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const SKIP_ENV = 'FPSBOOSTER_SKIP_NETWORK_TWEAKS';
const BACKUP_VERSION = 1;
const AUTOTUNING_VALUES = Object.freeze([
  'disabled',
  'highlyrestricted',
  'restricted',
  'normal',
  'experimental',
]);
const RSS_VALUES = Object.freeze(['enabled', 'disabled']);

const ADAPTER_POWER_SCRIPT = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  '$names = @()',
  "foreach ($adapter in @(Get-NetAdapter -Physical | Where-Object { $_.Status -eq 'Up' })) {",
  '  try {',
  '    if (-not $adapter.PnPDeviceID) { continue }',
  '    $setting = Get-CimInstance -Namespace root/wmi -ClassName MSPower_DeviceEnable -ErrorAction Stop |',
  '      Where-Object { $_.InstanceName -like "$($adapter.PnPDeviceID)*" } |',
  '      Select-Object -First 1',
  '    if (-not $setting) { continue }',
  '    $setting | Set-CimInstance -Property @{ Enable = $false } -ErrorAction Stop | Out-Null',
  '    $names += $adapter.Name',
  '  } catch {}',
  '}',
  'Write-Output ("ADAPTERS|{0}|{1}" -f $names.Count, ($names -join \', \'))',
].join('\r\n');

function buildAdapterPowerScript(instanceNames) {
  const targets = (Array.isArray(instanceNames) ? instanceNames : [])
    .map((name) => String(name).replace(/'/g, "''"))
    .filter(Boolean);
  const targetList = targets.map((name) => `'${name}'`).join(', ');
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    '$names = @()',
    `$targets = @(${targetList})`,
    "foreach ($adapter in @(Get-NetAdapter -Physical | Where-Object { $_.Status -eq 'Up' })) {",
    '  try {',
    '    if (-not $adapter.PnPDeviceID) { continue }',
    '    $setting = Get-CimInstance -Namespace root/wmi -ClassName MSPower_DeviceEnable -ErrorAction Stop |',
    '      Where-Object { $_.InstanceName -like "$($adapter.PnPDeviceID)*" } |',
    '      Select-Object -First 1',
    '    if (-not $setting) { continue }',
    '    if ($targets -notcontains [string]$setting.InstanceName) { continue }',
    '    $setting | Set-CimInstance -Property @{ Enable = $false } -ErrorAction Stop | Out-Null',
    '    $names += $adapter.Name',
    '  } catch {}',
    '}',
    'Write-Output ("ADAPTERS|{0}|{1}" -f $names.Count, ($names -join \', \'))',
  ].join('\r\n');
}

const NETWORK_CAPTURE_SCRIPT = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  "$auto = ''",
  "$rss = ''",
  'try {',
  '  $tcp = Get-NetTCPSetting -SettingName InternetCustom -ErrorAction Stop | Select-Object -First 1',
  '  if ($tcp) { $auto = [string]$tcp.AutoTuningLevelLocal }',
  '} catch {}',
  'try {',
  '  $offload = Get-NetOffloadGlobalSetting -ErrorAction Stop',
  '  if ($offload) { $rss = [string]$offload.ReceiveSideScaling }',
  '} catch {}',
  'Write-Output ("TCP|{0}|{1}" -f $auto, $rss)',
  "foreach ($adapter in @(Get-NetAdapter -Physical | Where-Object { $_.Status -eq 'Up' })) {",
  '  try {',
  '    if (-not $adapter.PnPDeviceID) { continue }',
  '    $setting = Get-CimInstance -Namespace root/wmi -ClassName MSPower_DeviceEnable -ErrorAction Stop |',
  '      Where-Object { $_.InstanceName -like "$($adapter.PnPDeviceID)*" } |',
  '      Select-Object -First 1',
  '    if (-not $setting) { continue }',
  '    Write-Output ("POWER|{0}|{1}|{2}" -f $setting.InstanceName, $adapter.Name, [int][bool]$setting.Enable)',
  '  } catch {}',
  '}',
].join('\r\n');

const DNS_COMMAND = Object.freeze({
  id: 'dns',
  title: 'DNS cache',
  command: 'ipconfig',
  args: ['/flushdns'],
  success: 'DNS cache flushed.',
  failure: 'Could not flush the DNS cache.',
});

const ADMIN_COMMANDS = Object.freeze([
  Object.freeze({
    id: 'autotuning',
    title: 'TCP autotuning',
    command: 'netsh',
    args: ['int', 'tcp', 'set', 'global', 'autotuninglevel=normal'],
    success: "Windows receive-window autotuning set to the recommended Normal level.",
    failure: 'Could not verify TCP autotuning.',
  }),
  Object.freeze({
    id: 'rss',
    title: 'Receive-side scaling',
    command: 'netsh',
    args: ['int', 'tcp', 'set', 'global', 'rss=enabled'],
    success: 'Receive-side scaling enabled to spread network processing across CPU cores.',
    failure: 'Could not enable receive-side scaling; your adapter may not support it.',
  }),
  Object.freeze({
    id: 'adapter-power',
    title: 'Adapter power',
    command: 'powershell.exe',
    args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ADAPTER_POWER_SCRIPT],
    failure: 'Could not disable adapter power saving.',
  }),
]);

function runProcess(command, args) {
  return new Promise((resolve) => {
    execFile(command, args, { windowsHide: true, timeout: 20000 }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        stdout: String(stdout || ''),
        stderr: String(stderr || '').trim(),
      });
    });
  });
}

function firstLine(value) {
  return String(value || '').split(/\r?\n/).find(Boolean)?.trim() || '';
}

function parseAdapterResult(stdout) {
  const line = String(stdout || '')
    .split(/\r?\n/)
    .reverse()
    .find((entry) => entry.trim().startsWith('ADAPTERS|'));

  if (!line) return { count: 0, names: [] };

  const [, rawCount, rawNames] = line.trim().split('|');
  const names = rawNames ? rawNames.split(',').map((name) => name.trim()).filter(Boolean) : [];
  const count = Number(rawCount);
  return {
    count: Number.isFinite(count) ? count : names.length,
    names,
  };
}

function normalizeAutotuning(value) {
  const text = String(value || '').trim().toLowerCase();
  return AUTOTUNING_VALUES.includes(text) ? text : null;
}

function normalizeRss(value) {
  const text = String(value || '').trim().toLowerCase();
  return RSS_VALUES.includes(text) ? text : null;
}

function parseNetworkState(stdout) {
  const state = { autotuning: null, rss: null, adapters: [] };
  for (const raw of String(stdout || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('TCP|')) {
      const [, auto, rss] = line.split('|');
      state.autotuning = normalizeAutotuning(auto);
      state.rss = normalizeRss(rss);
    } else if (line.startsWith('POWER|')) {
      const parts = line.split('|');
      if (parts.length < 4) continue;
      const instanceName = parts[1].trim();
      const enable = parts[parts.length - 1].trim();
      const name = parts.slice(2, -1).join('|').trim();
      if (!instanceName || (enable !== '0' && enable !== '1')) continue;
      state.adapters.push({ instanceName, name, enable: enable === '1' });
    }
  }
  return state;
}

function isValidBackup(value) {
  return Boolean(
    value &&
      value.version === BACKUP_VERSION &&
      typeof value.createdAt === 'string' &&
      (value.autotuning === null || AUTOTUNING_VALUES.includes(value.autotuning)) &&
      (value.rss === null || RSS_VALUES.includes(value.rss)) &&
      Array.isArray(value.adapters) &&
      value.adapters.every(
        (entry) =>
          entry &&
          typeof entry.instanceName === 'string' &&
          entry.instanceName.length > 0 &&
          typeof entry.name === 'string' &&
          typeof entry.enable === 'boolean'
      )
  );
}

function readNetworkTweaksBackupFile(filePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return isValidBackup(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readNetworkTweaksBackup(filePath) {
  if (!filePath) return { available: false };
  const backup = readNetworkTweaksBackupFile(filePath);
  if (!backup) return { available: false };
  return {
    available: true,
    createdAt: backup.createdAt,
    autotuning: backup.autotuning,
    rss: backup.rss,
    adapterCount: backup.adapters.length,
  };
}

function writeNetworkTweaksBackup(filePath, backup) {
  if (!isValidBackup(backup)) throw new Error('Invalid network backup.');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(backup, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  try {
    fs.renameSync(temporary, filePath);
  } catch (error) {
    try {
      fs.unlinkSync(temporary);
    } catch {
      // Best effort cleanup of the temporary backup.
    }
    throw error;
  }
}

function clearNetworkTweaksBackup(filePath) {
  try {
    fs.unlinkSync(filePath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function buildAdapterRestoreScript(adapter) {
  const instance = String(adapter.instanceName).replace(/'/g, "''");
  const enable = adapter.enable ? '$true' : '$false';
  return [
    "$ErrorActionPreference = 'Stop'",
    `$target = '${instance}'`,
    '$setting = Get-CimInstance -Namespace root/wmi -ClassName MSPower_DeviceEnable -ErrorAction Stop |',
    '  Where-Object { $_.InstanceName -eq $target } |',
    '  Select-Object -First 1',
    "if (-not $setting) { Write-Output 'RESTORED|0'; exit 0 }",
    `$setting | Set-CimInstance -Property @{ Enable = ${enable} } -ErrorAction Stop | Out-Null`,
    "Write-Output 'RESTORED|1'",
  ].join('\r\n');
}

async function applyNetworkTweaks({
  isAdmin = false,
  dryRun = false,
  skip = process.env[SKIP_ENV] === '1',
  runner = runProcess,
  statePath = null,
  now = new Date(),
} = {}) {
  const steps = [];
  const applied = [];

  if (skip || dryRun) {
    steps.push({
      id: 'network',
      status: 'info',
      title: 'Network tuning',
      detail: skip
        ? 'Network tweaks are disabled for this run.'
        : 'Simulation: DNS, TCP, RSS and adapter power are ready. Nothing was changed.',
    });
    return {
      skipped: false,
      simulated: true,
      steps,
      applied,
      limited: !isAdmin,
      backup: readNetworkTweaksBackup(statePath),
    };
  }

  const safeRun = async (item) => {
    try {
      return await runner(item.command, item.args);
    } catch (error) {
      return { ok: false, stdout: '', stderr: error.message };
    }
  };

  const dns = await safeRun(DNS_COMMAND);
  if (dns.ok) {
    applied.push(DNS_COMMAND.id);
    steps.push({ id: `network-${DNS_COMMAND.id}`, status: 'ok', title: DNS_COMMAND.title, detail: DNS_COMMAND.success });
  } else {
    steps.push({
      id: `network-${DNS_COMMAND.id}`,
      status: 'warn',
      title: DNS_COMMAND.title,
      detail: `${DNS_COMMAND.failure}${dns.stderr ? ` ${firstLine(dns.stderr)}` : ''}`,
    });
  }

  if (!isAdmin) {
    steps.push({
      id: 'network-admin',
      status: 'warn',
      title: 'Network tuning',
      detail:
        'Administrator rights are required to verify TCP autotuning, enable RSS and disable adapter power saving. Click "Elevate" and run it again for the full tune.',
    });
    return {
      skipped: false,
      simulated: false,
      steps,
      applied,
      limited: true,
      backup: readNetworkTweaksBackup(statePath),
    };
  }

  const capture = await safeRun({
    command: 'powershell.exe',
    args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', NETWORK_CAPTURE_SCRIPT],
  });
  const previous = capture.ok
    ? parseNetworkState(capture.stdout)
    : { autotuning: null, rss: null, adapters: [] };

  const captured = {
    version: BACKUP_VERSION,
    createdAt: new Date(now).toISOString(),
    autotuning: previous.autotuning,
    rss: previous.rss,
    adapters: previous.adapters,
  };
  let backup = statePath ? readNetworkTweaksBackupFile(statePath) : null;
  if (statePath) {
    let next = backup;
    if (!backup) {
      if (previous.autotuning || previous.rss || previous.adapters.length) next = captured;
    } else {
      // Keep the first saved value for every setting, but extend the backup
      // with settings that were missing or adapters that appeared later so a
      // second tune-up never changes something Restore cannot put back.
      const adapters = [...backup.adapters];
      const seen = new Set(adapters.map((entry) => entry.instanceName));
      for (const adapter of previous.adapters) {
        if (!seen.has(adapter.instanceName)) {
          adapters.push(adapter);
          seen.add(adapter.instanceName);
        }
      }
      const merged = {
        ...backup,
        autotuning: backup.autotuning || previous.autotuning,
        rss: backup.rss || previous.rss,
        adapters,
      };
      const changed =
        merged.autotuning !== backup.autotuning ||
        merged.rss !== backup.rss ||
        merged.adapters.length !== backup.adapters.length;
      if (changed) next = merged;
    }
    if (next && next !== backup) {
      try {
        writeNetworkTweaksBackup(statePath, next);
        backup = next;
      } catch (error) {
        steps.push({
          id: 'network-backup',
          status: 'error',
          title: 'Network backup',
          detail: `Could not save the previous network settings, so the TCP and adapter tweaks were skipped: ${error.message}`,
        });
        return {
          skipped: false,
          simulated: false,
          steps,
          applied,
          limited: false,
          backup: readNetworkTweaksBackup(statePath),
        };
      }
    }
  }
  if (statePath && backup) {
    steps.push({
      id: 'network-backup',
      status: 'ok',
      title: 'Network backup',
      detail: 'Previous TCP and adapter settings are saved for Restore.',
    });
  }

  const coveredAdapters = backup ? backup.adapters : previous.adapters;

  for (const item of ADMIN_COMMANDS) {
    if (item.id === 'autotuning' && !previous.autotuning) {
      steps.push({
        id: 'network-autotuning',
        status: 'warn',
        title: item.title,
        detail: 'Could not read the current TCP autotuning level, so it was left unchanged.',
      });
      continue;
    }
    if (item.id === 'rss' && !previous.rss) {
      steps.push({
        id: 'network-rss',
        status: 'warn',
        title: item.title,
        detail: 'Could not read the current receive-side scaling setting, so it was left unchanged.',
      });
      continue;
    }
    if (item.id === 'adapter-power' && !previous.adapters.length) {
      steps.push({
        id: 'network-adapter',
        status: 'info',
        title: 'Adapter power',
        detail: 'No active adapters with a configurable power setting were found.',
      });
      continue;
    }

    const runItem =
      item.id === 'adapter-power'
        ? {
            ...item,
            args: [
              '-NoProfile',
              '-NonInteractive',
              '-ExecutionPolicy',
              'Bypass',
              '-Command',
              buildAdapterPowerScript(coveredAdapters.map((adapter) => adapter.instanceName)),
            ],
          }
        : item;
    const result = await safeRun(runItem);
    if (!result.ok) {
      steps.push({
        id: `network-${item.id}`,
        status: 'warn',
        title: item.title,
        detail: `${item.failure}${result.stderr ? ` ${firstLine(result.stderr)}` : ''}`,
      });
      continue;
    }

    if (item.id === 'adapter-power') {
      const adapters = parseAdapterResult(result.stdout);
      // The script exits 0 even when it found nothing to change; the summary
      // counts what changed, so an empty result is not an applied tweak.
      if (adapters.count) applied.push(item.id);
      steps.push({
        id: 'network-adapter',
        status: adapters.count ? 'ok' : 'info',
        title: 'Adapter power',
        detail: adapters.count
          ? `Power saving disabled on ${adapters.names.join(', ')}. Wake-on-LAN was left unchanged.`
          : 'No active adapters with a configurable power setting were found.',
      });
    } else {
      applied.push(item.id);
      steps.push({ id: `network-${item.id}`, status: 'ok', title: item.title, detail: item.success });
    }
  }

  return {
    skipped: false,
    simulated: false,
    steps,
    applied,
    limited: false,
    backup: readNetworkTweaksBackup(statePath),
  };
}

async function restoreNetworkTweaks({ isAdmin = false, statePath, runner = runProcess } = {}) {
  if (!statePath) throw new Error('A network backup path is required.');
  if (!isAdmin) {
    throw new Error(
      'Administrator rights are required to restore network settings. Click Elevate and try again.'
    );
  }

  const backup = readNetworkTweaksBackupFile(statePath);
  if (!backup) throw new Error('No saved network backup is available.');

  const safeRun = async (command, args) => {
    try {
      return await runner(command, args);
    } catch (error) {
      return { ok: false, stdout: '', stderr: error.message };
    }
  };

  const restored = [];
  const failed = [];

  if (backup.autotuning) {
    const result = await safeRun('netsh', [
      'int',
      'tcp',
      'set',
      'global',
      `autotuninglevel=${backup.autotuning}`,
    ]);
    if (result.ok) restored.push('TCP autotuning');
    else failed.push('TCP autotuning');
  }

  if (backup.rss) {
    const result = await safeRun('netsh', ['int', 'tcp', 'set', 'global', `rss=${backup.rss}`]);
    if (result.ok) restored.push('Receive-side scaling');
    else failed.push('Receive-side scaling');
  }

  for (const adapter of backup.adapters) {
    const label = adapter.name || adapter.instanceName;
    const result = await safeRun('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      buildAdapterRestoreScript(adapter),
    ]);
    if (result.ok && /(^|\r?\n)\s*RESTORED\|1\s*($|\r?\n)/.test(String(result.stdout || ''))) {
      restored.push(label);
    } else {
      failed.push(label);
    }
  }

  if (!failed.length) clearNetworkTweaksBackup(statePath);

  return {
    restored: restored.length,
    failed,
    backup: readNetworkTweaksBackup(statePath),
  };
}

module.exports = {
  SKIP_ENV,
  BACKUP_VERSION,
  NETWORK_COMMANDS: [DNS_COMMAND, ...ADMIN_COMMANDS],
  ADAPTER_POWER_SCRIPT,
  NETWORK_CAPTURE_SCRIPT,
  parseAdapterResult,
  parseNetworkState,
  readNetworkTweaksBackup,
  restoreNetworkTweaks,
  applyNetworkTweaks,
};
