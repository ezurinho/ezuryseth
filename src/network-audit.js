'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { isMissingRegistryValue } = require('./registry-result');

const BACKUP_VERSION = 1;
const TCP_INTERFACE_ROOT =
  'HKLM\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces';
const TCP_GLOBAL_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters';

const NETWORK_AUDIT_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$route = Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric | Select-Object -First 1
if (-not $route) { Write-Output '{"available":false}'; exit 0 }
$adapter = Get-NetAdapter -InterfaceIndex $route.ifIndex
if (-not $adapter) { Write-Output '{"available":false}'; exit 0 }
$guid = [string]$adapter.InterfaceGuid
$properties = @(Get-NetAdapterAdvancedProperty -InterfaceIndex $route.ifIndex | Where-Object { $_.RegistryKeyword -match 'Interrupt|EEE|Energy|FlowControl|RSS' } | ForEach-Object { [ordered]@{ name = [string]$_.DisplayName; keyword = [string]$_.RegistryKeyword; value = [string]$_.DisplayValue } })
$rss = Get-NetAdapterRss -InterfaceIndex $route.ifIndex | Select-Object -First 1
$dns = @(Get-DnsClientServerAddress -InterfaceIndex $route.ifIndex -AddressFamily IPv4 | Select-Object -ExpandProperty ServerAddresses)
$tcp = Get-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Services\Tcpip\Parameters\Interfaces\$guid"
$global = Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Services\Tcpip\Parameters'
$do = Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\DeliveryOptimization\Config'
$profile = Get-NetConnectionProfile -InterfaceIndex $route.ifIndex
[ordered]@{
  available = $true
  adapter = [ordered]@{
    name = [string]$adapter.Name
    description = [string]$adapter.InterfaceDescription
    interfaceIndex = [int]$route.ifIndex
    interfaceGuid = $guid
    linkSpeed = [string]$adapter.LinkSpeed
    mediaType = [string]$adapter.MediaType
    wireless = [bool](([string]$adapter.PhysicalMediaType -match '802.11|Wireless') -or ([string]$adapter.MediaType -match '802.11|Wireless'))
    driverVersion = [string]$adapter.DriverVersion
    driverDate = [string]$adapter.DriverDate
    driverProvider = [string]$adapter.DriverProvider
  }
  networkProfile = [string]$profile.NetworkCategory
  properties = $properties
  rss = [string]$rss.Enabled
  dns = $dns
  tcp = [ordered]@{
    ackFrequency = $tcp.TcpAckFrequency
    noDelay = $tcp.TCPNoDelay
    delAckTicks = $tcp.TcpDelAckTicks
  }
  initialRto = $global.InitialRto
  doMode = $do.DODownloadMode
} | ConvertTo-Json -Depth 6 -Compress
`;

function runProcess(command, args, timeout = 20000) {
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

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function integer(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : null;
}

function parseOnOff(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (['true', 'enabled', 'on', '1'].includes(normalized)) return true;
  if (['false', 'disabled', 'off', '0'].includes(normalized)) return false;
  return null;
}

function normalizeGuid(value) {
  const bare = text(value).replace(/[{}]/g, '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bare)) {
    return null;
  }
  return `{${bare}}`;
}

function parseNetworkAudit(stdout) {
  const content = String(stdout || '')
    .replace(/^\uFEFF/, '')
    .trim();
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new Error('Windows did not return a readable network audit.');
  }

  let parsed;
  try {
    parsed = JSON.parse(content.slice(start, end + 1));
  } catch {
    throw new Error('Windows returned an invalid network audit.');
  }

  if (!parsed || parsed.available !== true) {
    return {
      available: false,
      adapter: null,
      networkProfile: '',
      properties: [],
      rss: null,
      dns: [],
      tcp: { ackFrequency: null, noDelay: null, delAckTicks: null },
      initialRto: null,
      doMode: null,
    };
  }

  const adapter = parsed.adapter && typeof parsed.adapter === 'object' ? parsed.adapter : {};
  const tcp = parsed.tcp && typeof parsed.tcp === 'object' ? parsed.tcp : {};
  const properties = Array.isArray(parsed.properties)
    ? parsed.properties
        .filter((entry) => entry && typeof entry === 'object')
        .slice(0, 24)
        .map((entry) => ({
          name: text(entry.name),
          keyword: text(entry.keyword),
          value: text(entry.value),
        }))
        .filter((entry) => entry.name || entry.keyword)
    : [];

  return {
    available: true,
    adapter: {
      name: text(adapter.name),
      description: text(adapter.description),
      interfaceIndex: integer(adapter.interfaceIndex),
      interfaceGuid: normalizeGuid(adapter.interfaceGuid),
      linkSpeed: text(adapter.linkSpeed),
      mediaType: text(adapter.mediaType),
      wireless: adapter.wireless === true,
      driverVersion: text(adapter.driverVersion),
      driverDate: text(adapter.driverDate),
      driverProvider: text(adapter.driverProvider),
    },
    networkProfile: text(parsed.networkProfile),
    properties,
    rss: parseOnOff(parsed.rss),
    dns: Array.isArray(parsed.dns)
      ? parsed.dns.map((entry) => text(entry)).filter(Boolean).slice(0, 8)
      : [],
    tcp: {
      ackFrequency: integer(tcp.ackFrequency),
      noDelay: integer(tcp.noDelay),
      delAckTicks: integer(tcp.delAckTicks),
    },
    initialRto: integer(parsed.initialRto),
    doMode: integer(parsed.doMode),
  };
}

function propertyValue(properties, pattern) {
  const match = properties.find(
    (entry) => pattern.test(entry.keyword) || pattern.test(entry.name)
  );
  return match ? match.value || '—' : 'Not exposed';
}

function buildNetworkItems(data = {}) {
  const adapter = data.adapter || {};
  const properties = Array.isArray(data.properties) ? data.properties : [];
  const tcp = data.tcp || {};
  const wireless = adapter.wireless === true;
  const link = adapter.linkSpeed || 'Link speed unknown';
  const driver = [adapter.driverProvider, adapter.driverVersion].filter(Boolean).join(' · ');
  const driverDate = adapter.driverDate ? ` · ${adapter.driverDate}` : '';
  const profile = data.networkProfile ? ` · ${data.networkProfile}` : '';

  const interrupt = propertyValue(properties, /InterruptModeration|Interrupt Moderation/i);
  const eee = propertyValue(properties, /EEE|EnergyEfficient|Energy Efficient/i);
  const flow = propertyValue(properties, /FlowControl|Flow Control/i);
  const nicValue = [
    interrupt !== 'Not exposed' ? `Interrupt ${interrupt}` : null,
    eee !== 'Not exposed' ? `EEE ${eee}` : null,
    flow !== 'Not exposed' ? `Flow ${flow}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const rss = data.rss === true ? 'On' : data.rss === false ? 'Off' : 'Unknown';
  const nagleOff = tcp.ackFrequency === 1 && tcp.noDelay === 1;
  const tcpDetail = [
    tcp.ackFrequency === null || tcp.ackFrequency === undefined
      ? 'ACK: default'
      : `ACK: ${tcp.ackFrequency}`,
    tcp.noDelay === null || tcp.noDelay === undefined ? 'NoDelay: default' : `NoDelay: ${tcp.noDelay}`,
    data.initialRto === null || data.initialRto === undefined
      ? 'RTO: default'
      : `RTO: ${data.initialRto} ms`,
  ].join(' · ');

  const doMode =
    data.doMode === 0
      ? 'HTTP only'
      : data.doMode === 1
        ? 'LAN peers'
        : data.doMode === 99
          ? 'Internet peers'
          : 'Windows default';

  return [
    {
      id: 'network-adapter',
      title: 'Active adapter',
      value: adapter.name || 'No active adapter',
      state: data.available && adapter.name ? 'ok' : 'warn',
      detail: `${wireless ? 'Wi-Fi' : 'Wired'} · ${link}${profile}${
        adapter.description ? ` · ${adapter.description}` : ''
      }`,
    },
    {
      id: 'network-driver',
      title: 'NIC driver',
      value: adapter.driverVersion || 'Unknown',
      state: 'info',
      detail: `${driver || adapter.description || 'Driver version unavailable'}${driverDate}`,
    },
    {
      id: 'network-features',
      title: 'NIC latency features',
      value: nicValue || 'Not exposed',
      state: 'info',
      detail:
        'Interrupt moderation, EEE and flow control are driver-managed. Ezuryseth audits them but does not change driver settings automatically.',
    },
    {
      id: 'network-rss',
      title: 'Receive-side scaling',
      value: rss,
      state: rss === 'On' ? 'ok' : 'info',
      detail:
        rss === 'On'
          ? 'Windows can spread receive processing across CPU cores.'
          : 'RSS is off or unavailable. Enable it in the adapter driver if your NIC supports it.',
    },
    {
      id: 'network-tcp',
      title: 'TCP responsiveness',
      value: nagleOff ? 'Low latency' : 'Windows default',
      state: nagleOff ? 'ok' : 'info',
      detail: `${tcpDetail}. This profile affects TCP only; most fast-paced games use UDP.`,
    },
    {
      id: 'network-dns',
      title: 'DNS & updates',
      value: data.dns && data.dns.length ? data.dns.join(', ') : 'Automatic',
      state: 'info',
      detail: `DNS affects name resolution, not in-game UDP ping. Delivery Optimization: ${doMode}.`,
    },
  ];
}

function parseRegistryDword(stdout, name) {
  const pattern = new RegExp(
    `^\\s*${escapeRegExp(name)}\\s+REG_DWORD\\s+(0x[0-9a-f]+|\\d+)`,
    'mi'
  );
  const match = String(stdout || '').match(pattern);
  return match ? match[1].trim() : null;
}

function buildTcpTargets(interfaceGuid) {
  const guid = normalizeGuid(interfaceGuid);
  if (!guid) throw new Error('The active adapter has no usable interface GUID.');

  return [
    {
      key: `${TCP_INTERFACE_ROOT}\\${guid}`,
      name: 'TcpAckFrequency',
      data: '1',
    },
    {
      key: `${TCP_INTERFACE_ROOT}\\${guid}`,
      name: 'TCPNoDelay',
      data: '1',
    },
    {
      key: TCP_GLOBAL_KEY,
      name: 'InitialRto',
      data: '300',
    },
  ];
}

function isValidBackup(value) {
  return Boolean(
    value &&
      value.version === BACKUP_VERSION &&
      typeof value.createdAt === 'string' &&
      typeof value.interfaceGuid === 'string' &&
      Array.isArray(value.entries) &&
      value.entries.every(
        (entry) =>
          entry &&
          typeof entry.key === 'string' &&
          typeof entry.name === 'string' &&
          typeof entry.type === 'string' &&
          typeof entry.exists === 'boolean' &&
          (entry.data === null || typeof entry.data === 'string')
      )
  );
}

function readNetworkBackupFile(filePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return isValidBackup(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readNetworkBackup(filePath) {
  if (!filePath) return { available: false };
  const backup = readNetworkBackupFile(filePath);
  if (!backup) return { available: false };
  return {
    available: true,
    createdAt: backup.createdAt,
    interfaceGuid: backup.interfaceGuid,
    count: backup.entries.length,
  };
}

function writeNetworkBackup(filePath, backup) {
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

function clearNetworkBackup(filePath) {
  try {
    fs.unlinkSync(filePath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function auditNetwork({ runner = runProcess, backupPath = null, now = new Date() } = {}) {
  const result = await runner(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      NETWORK_AUDIT_SCRIPT,
    ],
    25000
  );

  if (!result.ok && !String(result.stdout || '').includes('{')) {
    throw new Error(
      result.stderr ||
        'Windows did not return the network audit. Run as administrator and try again.'
    );
  }

  const parsed = parseNetworkAudit(result.stdout);
  return {
    ...parsed,
    items: buildNetworkItems(parsed),
    backup: readNetworkBackup(backupPath),
    checkedAt: new Date(now).toISOString(),
  };
}

async function applyTcpProfile({
  isAdmin = false,
  statePath,
  runner = runProcess,
  audit = null,
} = {}) {
  if (!statePath) throw new Error('A network backup path is required.');
  if (!isAdmin) {
    throw new Error(
      'Administrator rights are required to change TCP settings. Click Elevate and try again.'
    );
  }
  if (readNetworkBackupFile(statePath)) {
    throw new Error('A saved TCP backup already exists. Restore it before applying the profile again.');
  }

  const current = audit || (await auditNetwork({ runner, backupPath: statePath }));
  if (!current.available || !current.adapter?.interfaceGuid) {
    throw new Error('No active network adapter was found. Connect to a network and try again.');
  }

  const targets = buildTcpTargets(current.adapter.interfaceGuid);
  const entries = [];

  for (const target of targets) {
    const result = await runner('reg', ['query', target.key, '/v', target.name]);
    const data = result.ok ? parseRegistryDword(result.stdout, target.name) : null;
    entries.push({
      key: target.key,
      name: target.name,
      type: 'REG_DWORD',
      exists: Boolean(data),
      data,
      target: target.data,
    });
  }

  writeNetworkBackup(statePath, {
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    interfaceGuid: current.adapter.interfaceGuid,
    entries: entries.map(({ target: _target, ...entry }) => entry),
  });

  const changed = [];
  const failed = [];
  for (const entry of entries) {
    const result = await runner('reg', [
      'add',
      entry.key,
      '/v',
      entry.name,
      '/t',
      'REG_DWORD',
      '/d',
      entry.target,
      '/f',
    ]);
    if (result.ok) changed.push(entry.name);
    else failed.push(entry.name);
  }

  return {
    changed,
    failed,
    interfaceGuid: current.adapter.interfaceGuid,
    backup: readNetworkBackup(statePath),
  };
}

async function restoreTcpProfile({ isAdmin = false, statePath, runner = runProcess } = {}) {
  if (!statePath) throw new Error('A network backup path is required.');
  if (!isAdmin) {
    throw new Error(
      'Administrator rights are required to restore TCP settings. Click Elevate and try again.'
    );
  }

  const backup = readNetworkBackupFile(statePath);
  if (!backup) throw new Error('No saved TCP backup is available.');

  const restored = [];
  const failed = [];
  for (const entry of backup.entries) {
    if (entry.exists) {
      const data = typeof entry.data === 'string' ? entry.data.trim() : '';
      if (!/^(0x[0-9a-f]+|\d+)$/i.test(data)) {
        failed.push(entry.name);
        continue;
      }
      const result = await runner('reg', [
        'add',
        entry.key,
        '/v',
        entry.name,
        '/t',
        entry.type,
        '/d',
        data,
        '/f',
      ]);
      if (result.ok) restored.push(entry.name);
      else failed.push(entry.name);
      continue;
    }

    const result = await runner('reg', ['delete', entry.key, '/v', entry.name, '/f']);
    if (result.ok || isMissingRegistryValue(result)) restored.push(entry.name);
    else failed.push(entry.name);
  }

  if (!failed.length && restored.length) clearNetworkBackup(statePath);

  return {
    restored: restored.length,
    failed,
    backup: readNetworkBackup(statePath),
  };
}

module.exports = {
  BACKUP_VERSION,
  NETWORK_AUDIT_SCRIPT,
  TCP_GLOBAL_KEY,
  TCP_INTERFACE_ROOT,
  applyTcpProfile,
  auditNetwork,
  buildNetworkItems,
  buildTcpTargets,
  normalizeGuid,
  parseNetworkAudit,
  parseRegistryDword,
  readNetworkBackup,
  restoreTcpProfile,
};
