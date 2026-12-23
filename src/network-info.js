'use strict';

// Read-only network check. It reads the active adapter, the IPv4 address,
// the gateway, the DNS servers, the network profile and the Wi-Fi state from
// Windows. Nothing is written, no admin rights are needed and no network call
// is made.

const { execFile } = require('node:child_process');

const QUERY_TIMEOUT_MS = 12000;
const WLAN_TIMEOUT_MS = 2500;
const DNS_LIMIT = 4;
const NAME_LIMIT = 60;
const DESC_LIMIT = 100;
const SPEED_LIMIT = 20;
const IP_LIMIT = 40;
const SSID_LIMIT = 60;
const WEAK_SIGNAL = 40;

const NETWORK_QUERY = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  "$configs = @(Get-CimInstance -ClassName Win32_NetworkAdapterConfiguration -Filter 'IPEnabled = True')",
  "$adapters = @(Get-CimInstance -ClassName Win32_NetworkAdapter -Filter 'NetConnectionStatus = 2')",
  '$pick = $null',
  'foreach ($c in $configs) {',
  "  $gw = @($c.DefaultIPGateway | Where-Object { $_ -match '^\\d+\\.\\d+\\.\\d+\\.\\d+$' })",
  '  if ($gw.Count -gt 0) { $pick = $c; break }',
  '}',
  "if (-not $pick) { Write-Output '{\"available\":false}'; exit 0 }",
  '$adp = $adapters | Where-Object { $_.Index -eq $pick.Index } | Select-Object -First 1',
  '$ips = @($pick.IPAddress)',
  '$masks = @($pick.IPSubnet)',
  "$ipv4 = ''",
  "$mask = ''",
  'for ($i = 0; $i -lt $ips.Count; $i++) {',
  "  if ($ips[$i] -match '^\\d+\\.\\d+\\.\\d+\\.\\d+$' -and $ips[$i] -notmatch '^169\\.254\\.') {",
  '    $ipv4 = [string]$ips[$i]',
  '    if ($i -lt $masks.Count) { $mask = [string]$masks[$i] }',
  '    break',
  '  }',
  '}',
  "$gw4 = [string](@($pick.DefaultIPGateway | Where-Object { $_ -match '^\\d+\\.\\d+\\.\\d+\\.\\d+$' }) | Select-Object -First 1)",
  "$dns = @($pick.DNSServerSearchOrder | Where-Object { $_ -match '^\\d+\\.\\d+\\.\\d+\\.\\d+$' })",
  '$profile = Get-NetConnectionProfile -InterfaceIndex $pick.InterfaceIndex',
  '[ordered]@{',
  '  available = $true',
  '  adapter = [ordered]@{',
  '    name = [string]$adp.NetConnectionID',
  '    description = [string]$pick.Description',
  "    status = 'up'",
  '    speed = [int64]$adp.Speed',
  "    wireless = [bool](([string]$adp.Name -match '802\\.11|Wireless|Wi-Fi') -or ([string]$pick.Description -match '802\\.11|Wireless|Wi-Fi'))",
  '  }',
  '  address = [ordered]@{',
  '    ip = $ipv4',
  '    mask = $mask',
  '    gateway = $gw4',
  '    dhcp = [string]$pick.DHCPEnabled',
  '  }',
  '  dns = $dns',
  '  profile = [string]$profile.NetworkCategory',
  '} | ConvertTo-Json -Depth 5 -Compress',
].join('\r\n');

function runPowerShell(script = NETWORK_QUERY, timeoutMs = QUERY_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 1024 * 1024 },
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

function runNetsh(args = ['wlan', 'show', 'interfaces'], timeoutMs = WLAN_TIMEOUT_MS) {
  return new Promise((resolve) => {
    execFile(
      'netsh',
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 256 * 1024 },
      (error, stdout) => {
        resolve(String(stdout || ''));
      }
    );
  });
}

function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function formatSpeed(bps) {
  const value = Number(bps);
  if (!Number.isFinite(value) || value <= 0) return '';
  if (value >= 1e9) {
    const g = value / 1e9;
    return `${Number.isInteger(g) ? g : g.toFixed(1)} Gbps`;
  }
  if (value >= 1e6) {
    const m = value / 1e6;
    return `${Number.isInteger(m) ? m : m.toFixed(1)} Mbps`;
  }
  if (value >= 1e3) return `${Math.round(value / 1e3)} Kbps`;
  return `${Math.round(value)} bps`;
}

function maskToPrefix(mask) {
  const parts = String(mask || '').split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return 0;
  let bits = 0;
  for (const part of parts) {
    let value = part;
    while (value > 0) {
      bits += value & 1;
      value >>= 1;
    }
  }
  return bits;
}

function parseNetworkInfo(stdout) {
  const content = String(stdout || '').replace(/^\uFEFF/, '').trim();
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start === -1 || end <= start) return { available: false };
  let parsed;
  try {
    parsed = JSON.parse(content.slice(start, end + 1));
  } catch {
    return { available: false };
  }
  if (!parsed || parsed.available !== true) return { available: false };
  const adapter = parsed.adapter && typeof parsed.adapter === 'object' ? parsed.adapter : {};
  const address = parsed.address && typeof parsed.address === 'object' ? parsed.address : {};
  const rawDns = Array.isArray(parsed.dns) ? parsed.dns : [parsed.dns];
  const dns = rawDns.map(cleanText).filter(Boolean).slice(0, DNS_LIMIT);
  return {
    available: true,
    adapter: {
      name: cleanText(adapter.name).slice(0, NAME_LIMIT),
      description: cleanText(adapter.description).slice(0, DESC_LIMIT),
      status: cleanText(adapter.status).toLowerCase(),
      linkSpeed: formatSpeed(adapter.speed).slice(0, SPEED_LIMIT),
      wireless: adapter.wireless === true || /^true$/i.test(String(adapter.wireless)),
    },
    address: {
      ip: cleanText(address.ip).slice(0, IP_LIMIT),
      prefix: maskToPrefix(address.mask),
      gateway: cleanText(address.gateway).slice(0, IP_LIMIT),
      dhcp: cleanText(address.dhcp).toLowerCase(),
    },
    dns,
    profile: cleanText(parsed.profile).toLowerCase(),
  };
}

function parseWlanInterfaces(stdout) {
  const text = String(stdout || '');
  const empty = { found: false, name: '', state: '', ssid: '', signal: null, radioOff: false };
  if (!text.trim() || /no wireless interface/i.test(text)) return empty;
  const fields = {};
  let lastKey = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const match = line.match(/^([^:]+?)\s*:\s*(.*)$/);
    if (match) {
      const key = match[1].trim().toLowerCase();
      fields[key] = match[2].trim();
      lastKey = key;
    } else if (lastKey === 'radio status') {
      fields['radio status'] = `${fields['radio status']} ${line}`.trim();
    }
  }
  if (!fields.state && !fields.name) return empty;
  const signalRaw = parseInt(String(fields.signal || '').replace(/[^0-9]/g, ''), 10);
  const signal = Number.isFinite(signalRaw) ? Math.max(0, Math.min(100, signalRaw)) : null;
  const radio = String(fields['radio status'] || '').toLowerCase();
  return {
    found: true,
    name: cleanText(fields.name).slice(0, NAME_LIMIT),
    state: cleanText(fields.state).toLowerCase(),
    ssid: cleanText(fields.ssid).slice(0, SSID_LIMIT),
    signal,
    radioOff: /software off|hardware off/.test(radio),
  };
}

function networkDetail() {
  return 'read from the Windows network settings · read-only. nothing is changed.';
}

function networkText(report) {
  const lines = ['Ezuryseth network', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} · ${row.detail} · ${row.state}`);
  return lines.join('\n');
}

function wlanRow(wlan) {
  if (!wlan || !wlan.found) {
    return { id: 'wifi', label: 'wi-fi', detail: 'no Wi-Fi adapter was found.', state: 'none', warn: false };
  }
  if (wlan.state === 'connected' && wlan.ssid) {
    const signal = wlan.signal;
    const weak = signal !== null && signal < WEAK_SIGNAL;
    const signalText = signal === null ? '' : ` · signal ${signal}%${weak ? ' (weak)' : ''}`;
    return {
      id: 'wifi',
      label: 'wi-fi',
      detail: `connected to ${wlan.ssid}${signalText}.`,
      state: signal === null ? 'on' : `${signal}%`,
      warn: weak,
    };
  }
  if (wlan.radioOff) {
    return { id: 'wifi', label: 'wi-fi', detail: 'Wi-Fi is turned off.', state: 'off', warn: false };
  }
  return { id: 'wifi', label: 'wi-fi', detail: 'Wi-Fi is not connected.', state: 'off', warn: false };
}

function profileRow(profile) {
  if (profile === 'private') {
    return { id: 'profile', label: 'network profile', detail: 'private network · other devices on this network can see this pc.', state: 'private', warn: false };
  }
  if (profile === 'public') {
    return { id: 'profile', label: 'network profile', detail: 'public network · this pc is hidden from other devices.', state: 'public', warn: false };
  }
  if (profile === 'domainauthenticated' || profile === 'domain') {
    return { id: 'profile', label: 'network profile', detail: 'domain network · managed by a workplace.', state: 'domain', warn: false };
  }
  return { id: 'profile', label: 'network profile', detail: 'the network profile was not named.', state: 'unknown', warn: false };
}

function buildNetworkReport(info, wlan = { found: false }) {
  const detail = networkDetail();
  if (!info || info.available !== true) {
    const report = {
      connected: false,
      rows: [{ id: 'connection', label: 'connection', detail: 'no adapter has a default route. check the cable, the wi-fi or the router.', state: 'off', warn: true }],
      tone: 'warn',
      stats: { adapter: '—', speed: '—', address: '—', gateway: '—' },
      summary: 'no network connection was found.',
      detail,
    };
    report.text = networkText(report);
    return report;
  }
  const kind = info.adapter.wireless ? 'wi-fi' : 'ethernet';
  const name = info.adapter.name || (info.adapter.wireless ? 'Wi-Fi' : 'Ethernet');
  const lowerName = name.toLowerCase();
  const label = lowerName.startsWith(kind) ? lowerName : `${kind} ${lowerName}`;
  const speed = info.adapter.linkSpeed || '—';
  const ip = info.address.ip || '—';
  const gateway = info.address.gateway || '';
  const dns = Array.isArray(info.dns) ? info.dns : [];
  const dhcp = /true|enabled|yes|^1$/.test(info.address.dhcp) ? 'dhcp' : 'static';
  const wifi = wlanRow(wlan);
  const rows = [
    {
      id: 'adapter',
      label: 'adapter',
      detail: `${[kind, info.adapter.description, info.adapter.status].filter(Boolean).join(' · ')}.`,
      state: speed,
      warn: false,
    },
    {
      id: 'address',
      label: 'address',
      detail: `${ip}${info.address.prefix ? `/${info.address.prefix}` : ''} · ${dhcp === 'dhcp' ? 'set by the router' : 'set by hand'}.`,
      state: dhcp,
      warn: false,
    },
    {
      id: 'dns',
      label: 'dns',
      detail: dns.length ? 'the servers that turn names into addresses.' : 'no dns server is set.',
      state: dns.length ? dns.join(', ') : 'none',
      warn: dns.length === 0,
    },
    profileRow(info.profile),
    wifi,
  ];
  const parts = [label, speed];
  if (ip && ip !== '—') parts.push(ip);
  if (gateway) parts.push(`gateway ${gateway}`);
  if (dns.length) parts.push(`dns ${dns.join(', ')}`);
  else parts.push('no dns server is set');
  const weak = kind === 'wi-fi' && wifi.warn;
  if (weak && wlan.signal !== null) parts.push(`signal ${wlan.signal}% (weak)`);
  const tone = dns.length === 0 || weak ? 'warn' : 'ok';
  const report = {
    connected: true,
    rows,
    tone,
    stats: { adapter: name, speed, address: ip, gateway: gateway || '—' },
    summary: `${parts.join(' · ')}.`,
    detail,
  };
  report.text = networkText(report);
  return report;
}

async function readNetworkInfo({ platform = process.platform, run = runPowerShell, runWlan = runNetsh } = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      connected: false,
      rows: [],
      tone: 'ok',
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
      stats: { adapter: '—', speed: '—', address: '—', gateway: '—' },
    };
  }
  let stdout = '';
  try {
    stdout = await run();
  } catch {
    throw new Error('Windows did not return the network settings.');
  }
  const info = parseNetworkInfo(stdout);
  let wlan = { found: false, name: '', state: '', ssid: '', signal: null, radioOff: false };
  if (info.available) {
    try {
      wlan = parseWlanInterfaces(await runWlan());
    } catch {
      wlan = { found: false, name: '', state: '', ssid: '', signal: null, radioOff: false };
    }
  }
  return { available: true, readable: true, ...buildNetworkReport(info, wlan) };
}

module.exports = {
  QUERY_TIMEOUT_MS,
  WLAN_TIMEOUT_MS,
  DNS_LIMIT,
  WEAK_SIGNAL,
  NETWORK_QUERY,
  formatSpeed,
  maskToPrefix,
  parseNetworkInfo,
  parseWlanInterfaces,
  buildNetworkReport,
  networkText,
  readNetworkInfo,
};
