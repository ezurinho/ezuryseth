'use strict';

const { execFile } = require('node:child_process');

const SKIP_ENV = 'FPSBOOSTER_SKIP_NETWORK_TWEAKS';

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

async function applyNetworkTweaks({
  isAdmin = false,
  dryRun = false,
  skip = process.env[SKIP_ENV] === '1',
  runner = runProcess,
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
    return { skipped: false, simulated: true, steps, applied, limited: !isAdmin };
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
    return { skipped: false, simulated: false, steps, applied, limited: true };
  }

  for (const item of ADMIN_COMMANDS) {
    const result = await safeRun(item);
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

  return { skipped: false, simulated: false, steps, applied, limited: false };
}

module.exports = {
  SKIP_ENV,
  NETWORK_COMMANDS: [DNS_COMMAND, ...ADMIN_COMMANDS],
  ADAPTER_POWER_SCRIPT,
  parseAdapterResult,
  applyNetworkTweaks,
};
