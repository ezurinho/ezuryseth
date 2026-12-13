'use strict';

const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { auditNetwork } = require('./network-audit');

const DNS_BACKUP_VERSION = 1;

const DNS_PROVIDERS = Object.freeze([
  Object.freeze({
    id: 'cloudflare',
    name: 'Cloudflare',
    servers: Object.freeze(['1.1.1.1', '1.0.0.1']),
  }),
  Object.freeze({
    id: 'google',
    name: 'Google',
    servers: Object.freeze(['8.8.8.8', '8.8.4.4']),
  }),
  Object.freeze({
    id: 'quad9',
    name: 'Quad9',
    servers: Object.freeze(['9.9.9.9', '149.112.112.112']),
  }),
  Object.freeze({
    id: 'opendns',
    name: 'OpenDNS',
    servers: Object.freeze(['208.67.222.222', '208.67.220.220']),
  }),
  Object.freeze({
    id: 'adguard',
    name: 'AdGuard DNS',
    servers: Object.freeze(['94.140.14.14', '94.140.15.15']),
  }),
]);

const DNS_BENCHMARK_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$providers = @(
  @{ id = 'cloudflare'; name = 'Cloudflare'; servers = @('1.1.1.1', '1.0.0.1') },
  @{ id = 'google'; name = 'Google'; servers = @('8.8.8.8', '8.8.4.4') },
  @{ id = 'quad9'; name = 'Quad9'; servers = @('9.9.9.9', '149.112.112.112') },
  @{ id = 'opendns'; name = 'OpenDNS'; servers = @('208.67.222.222', '208.67.220.220') },
  @{ id = 'adguard'; name = 'AdGuard DNS'; servers = @('94.140.14.14', '94.140.15.15') }
)
$results = foreach ($provider in $providers) {
  $times = @()
  foreach ($server in $provider.servers) {
    $nonce = [guid]::NewGuid().ToString('N')
    $watch = [System.Diagnostics.Stopwatch]::StartNew()
    Resolve-DnsName -Name "$nonce.example.com" -Server $server -DnsOnly -QuickTimeout -ErrorAction SilentlyContinue | Out-Null
    $watch.Stop()
    $times += [Math]::Max(1, [int]$watch.Elapsed.TotalMilliseconds)
  }
  [ordered]@{
    id = $provider.id
    name = $provider.name
    servers = $provider.servers
    averageMs = if ($times.Count -gt 0) { [Math]::Round((($times | Measure-Object -Average).Average), 1) } else { $null }
    samples = $times.Count
  }
}
[ordered]@{
  checkedAt = (Get-Date).ToUniversalTime().ToString('o')
  providers = @($results)
} | ConvertTo-Json -Depth 5 -Compress
`;

function runProcess(command, args, timeout = 30000) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { windowsHide: true, timeout, maxBuffer: 2 * 1024 * 1024 },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          stdout: String(stdout || ''),
          stderr: String(stderr || '').trim(),
        });
      }
    );
  });
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function integer(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function isIp(value) {
  // The old pattern accepted "::::", "1:2:3" and "010.0.0.1", so a damaged
  // backup passed the guard and failed later inside Set-DnsClientServerAddress.
  // net.isIP is the parser Node documents for exactly this check.
  const address = text(value);
  const family = net.isIP(address);
  return family === 4 || family === 6;
}

function extractJson(stdout) {
  const content = String(stdout || '')
    .replace(/^\uFEFF/, '')
    .trim();
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new Error('Windows did not return a readable DNS benchmark.');
  }
  try {
    return JSON.parse(content.slice(start, end + 1));
  } catch {
    throw new Error('Windows returned an invalid DNS benchmark.');
  }
}

function parseDnsBenchmark(stdout, now = new Date()) {
  const parsed = extractJson(stdout);
  const allowed = new Map(DNS_PROVIDERS.map((provider) => [provider.id, provider]));
  const providers = (Array.isArray(parsed.providers) ? parsed.providers : [])
    .filter((entry) => entry && typeof entry === 'object' && allowed.has(text(entry.id)))
    .map((entry) => {
      const provider = allowed.get(text(entry.id));
      const rawAverage = Number(entry.averageMs);
      const averageMs =
        Number.isFinite(rawAverage) && rawAverage >= 0 ? Math.round(rawAverage * 10) / 10 : null;
      const samples = Math.max(0, Math.floor(Number(entry.samples) || 0));
      return {
        id: provider.id,
        name: provider.name,
        servers: [...provider.servers],
        averageMs,
        samples,
        ok: averageMs !== null && samples > 0,
      };
    });

  if (!providers.length) {
    throw new Error('The DNS benchmark returned no supported resolvers.');
  }

  const ranked = providers
    .filter((provider) => provider.ok)
    .sort((left, right) => left.averageMs - right.averageMs);
  const checked = new Date(parsed.checkedAt);

  return {
    checkedAt: Number.isFinite(checked.getTime()) ? checked.toISOString() : new Date(now).toISOString(),
    providers,
    recommended: ranked[0] || null,
  };
}

async function benchmarkDns({ runner = runProcess, now = new Date() } = {}) {
  const result = await runner(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      DNS_BENCHMARK_SCRIPT,
    ],
    30000
  );

  if (!result.ok && !String(result.stdout || '').includes('{')) {
    throw new Error(
      result.stderr || 'Windows did not return the DNS benchmark. Check the connection and try again.'
    );
  }

  return parseDnsBenchmark(result.stdout, now);
}

function isValidDnsBackup(value) {
  return Boolean(
    value &&
      value.version === DNS_BACKUP_VERSION &&
      typeof value.createdAt === 'string' &&
      integer(value.interfaceIndex) !== null &&
      typeof value.adapter === 'string' &&
      Array.isArray(value.servers) &&
      value.servers.length <= 8 &&
      value.servers.every(isIp)
  );
}

function readDnsBackupFile(filePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return isValidDnsBackup(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readDnsBackup(filePath) {
  if (!filePath) return { available: false };
  const backup = readDnsBackupFile(filePath);
  if (!backup) return { available: false };
  return {
    available: true,
    createdAt: backup.createdAt,
    interfaceIndex: backup.interfaceIndex,
    adapter: backup.adapter,
    servers: [...backup.servers],
    count: backup.servers.length,
  };
}

function writeDnsBackup(filePath, backup) {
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
      // Best-effort cleanup of the temporary backup.
    }
    throw error;
  }
}

function clearDnsBackup(filePath) {
  try {
    fs.unlinkSync(filePath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function findProvider(providerId) {
  return DNS_PROVIDERS.find((provider) => provider.id === text(providerId)) || null;
}

function buildApplyScript(interfaceIndex, servers) {
  const index = integer(interfaceIndex);
  if (!index) throw new Error('The active adapter has no usable interface index.');
  const addresses = servers.filter(isIp);
  if (!addresses.length) throw new Error('The DNS provider has no usable servers.');
  return [
    "$ErrorActionPreference = 'Stop'",
    `Set-DnsClientServerAddress -InterfaceIndex ${index} -ServerAddresses @(${addresses
      .map((server) => `'${server}'`)
      .join(', ')})`,
    `Get-DnsClientServerAddress -InterfaceIndex ${index} -AddressFamily IPv4 | Select-Object -ExpandProperty ServerAddresses | ConvertTo-Json -Compress`,
  ].join('\r\n');
}

function buildRestoreScript(backup) {
  const index = integer(backup.interfaceIndex);
  if (!index) throw new Error('The saved DNS backup has no usable interface index.');
  const addresses = Array.isArray(backup.servers) ? backup.servers.filter(isIp) : [];
  const command = addresses.length
    ? `Set-DnsClientServerAddress -InterfaceIndex ${index} -ServerAddresses @(${addresses
        .map((server) => `'${server}'`)
        .join(', ')})`
    : `Set-DnsClientServerAddress -InterfaceIndex ${index} -ResetServerAddresses`;
  return [
    "$ErrorActionPreference = 'Stop'",
    command,
    `Get-DnsClientServerAddress -InterfaceIndex ${index} -AddressFamily IPv4 | Select-Object -ExpandProperty ServerAddresses | ConvertTo-Json -Compress`,
  ].join('\r\n');
}

async function applyDnsProvider({
  providerId,
  isAdmin = false,
  statePath,
  runner = runProcess,
  audit = null,
} = {}) {
  if (!statePath) throw new Error('A DNS backup path is required.');
  if (!isAdmin) {
    throw new Error(
      'Administrator rights are required to change DNS. Click Elevate and try again.'
    );
  }

  const provider = findProvider(providerId);
  if (!provider) throw new Error('Choose a supported DNS resolver.');
  const saved = readDnsBackupFile(statePath);
  if (saved) {
    // Name the backup: a user who changed networks cannot tell which adapter
    // the blocked backup belongs to, and the old text only said one exists.
    const when = new Date(saved.createdAt);
    const stamp = Number.isFinite(when.getTime())
      ? ` from ${when.toISOString().slice(0, 16).replace('T', ' ')} UTC`
      : '';
    throw new Error(
      `A saved DNS backup for ${saved.adapter || 'the active adapter'}${stamp} already exists. ` +
        'Restore it before changing DNS again.'
    );
  }

  const current = audit || (await auditNetwork({ runner, backupPath: null }));
  const index = integer(current?.adapter?.interfaceIndex);
  if (!current?.available || !index) {
    throw new Error('No active network adapter was found. Connect to a network and try again.');
  }

  const previous = Array.isArray(current.dns) ? current.dns.filter(isIp).slice(0, 8) : [];
  writeDnsBackup(statePath, {
    version: DNS_BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    interfaceIndex: index,
    adapter: current.adapter.name || 'Active adapter',
    servers: previous,
  });

  const result = await runner(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      buildApplyScript(index, provider.servers),
    ],
    30000
  );

  if (!result.ok) {
    throw new Error(
      result.stderr ||
        'Windows could not apply the DNS resolver. The previous DNS values were saved for restore.'
    );
  }

  return {
    provider: {
      id: provider.id,
      name: provider.name,
      servers: [...provider.servers],
    },
    interfaceIndex: index,
    adapter: current.adapter.name || 'Active adapter',
    backup: readDnsBackup(statePath),
  };
}

async function restoreDns({ isAdmin = false, statePath, runner = runProcess } = {}) {
  if (!statePath) throw new Error('A DNS backup path is required.');
  if (!isAdmin) {
    throw new Error(
      'Administrator rights are required to restore DNS. Click Elevate and try again.'
    );
  }

  const backup = readDnsBackupFile(statePath);
  if (!backup) throw new Error('No saved DNS backup is available.');

  const result = await runner(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      buildRestoreScript(backup),
    ],
    30000
  );

  if (!result.ok) {
    throw new Error(
      result.stderr || 'Windows could not restore the saved DNS values. The backup is still available.'
    );
  }

  clearDnsBackup(statePath);
  return {
    restored: true,
    adapter: backup.adapter,
    servers: [...backup.servers],
  };
}

module.exports = {
  DNS_BACKUP_VERSION,
  DNS_BENCHMARK_SCRIPT,
  DNS_PROVIDERS,
  applyDnsProvider,
  benchmarkDns,
  buildApplyScript,
  buildRestoreScript,
  clearDnsBackup,
  findProvider,
  parseDnsBenchmark,
  readDnsBackup,
  restoreDns,
};
