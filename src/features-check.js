'use strict';

// Read-only optional features check. It reads the Windows optional features
// that are on through Win32_OptionalFeature, groups them by family and names
// the legacy ones. Nothing is written, no admin rights are needed and no
// window is shown.

const { execFile } = require('node:child_process');

const FEATURES_TIMEOUT_MS = 20000;
const MAX_LIST = 12;

const FEATURES_SCRIPT = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  "$items = @(Get-CimInstance -ClassName Win32_OptionalFeature -Filter 'InstallState = 1' | ForEach-Object { [pscustomobject]@{ name = [string]$_.Name; caption = [string]$_.Caption } })",
  "if ($items.Count -eq 0) { Write-Output '[]' }",
  'else { $items | ConvertTo-Json -Depth 3 -Compress }',
].join('\n');

const FAMILIES = Object.freeze([
  { id: 'smb1', test: /^SMB1Protocol/, label: 'smb1 file sharing', detail: 'the old file sharing protocol. windows 11 does not install it by default.', category: 'legacy' },
  { id: 'powershell2', test: /^MicrosoftWindowsPowerShellV2/, label: 'powershell 2.0', detail: 'the old powershell engine. deprecated since 2017.', category: 'legacy' },
  { id: 'ie11', test: /^Internet-Explorer-Optional/, label: 'internet explorer 11', detail: 'the retired browser. use edge or another browser.', category: 'legacy' },
  { id: 'telnet', test: /^TelnetClient$/, label: 'telnet client', detail: 'the old remote shell. sends text with no encryption.', category: 'legacy' },
  { id: 'tftp', test: /^TFTP$/, label: 'tftp client', detail: 'the old file transfer client. sends files with no encryption.', category: 'legacy' },
  { id: 'simpletcp', test: /^SimpleTCP$/, label: 'simple tcp/ip services', detail: 'old echo and time services. not needed on a home pc.', category: 'legacy' },
  { id: 'directplay', test: /^DirectPlay$/, label: 'directplay', detail: 'the old game networking layer. only old games need it.', category: 'legacy' },
  { id: 'legacy', test: /^LegacyComponents$/, label: 'legacy components', detail: 'old directx and directplay parts. only old games need them.', category: 'legacy' },
  { id: 'ftp', test: /^IIS-FTP/, label: 'ftp server', detail: 'the old ftp server. sends files with no encryption.', category: 'legacy' },
  { id: 'iislegacy', test: /^IIS-LegacyScripts$/, label: 'iis legacy scripts', detail: 'the old iis scripting engine. not needed on a home pc.', category: 'legacy' },
  { id: 'fax', test: /^FaxService$/, label: 'fax service', detail: 'the old fax service. not needed on a home pc.', category: 'legacy' },
  { id: 'hyperv', test: /^(Microsoft-Hyper-V|HyperV-)/, label: 'hyper-v', detail: 'runs virtual machines.', category: 'virtual' },
  { id: 'wsl', test: /^Microsoft-Windows-Subsystem-Linux$/, label: 'windows subsystem for linux', detail: 'runs linux on windows.', category: 'virtual' },
  { id: 'vmp', test: /^VirtualMachinePlatform$/, label: 'virtual machine platform', detail: 'the layer wsl 2 and sandbox need.', category: 'virtual' },
  { id: 'sandbox', test: /^Containers-DisposableClientVM$/, label: 'windows sandbox', detail: 'opens a clean windows for unknown files.', category: 'virtual' },
  { id: 'containers', test: /^Containers/, label: 'windows containers', detail: 'runs windows containers.', category: 'virtual' },
  { id: 'hypervisor', test: /^HypervisorPlatform$/, label: 'windows hypervisor platform', detail: 'lets other apps use the hypervisor.', category: 'virtual' },
  { id: 'bridging', test: /^DataCenterBridging$/, label: 'data center bridging', detail: 'network bridging for virtual machines.', category: 'virtual' },
  { id: 'media', test: /^(MediaPlayback|WindowsMediaPlayer)$/, label: 'media features', detail: 'plays media files and the legacy media player.', category: 'media' },
  { id: 'iis', test: /^IIS-/, label: 'iis web server', detail: 'runs a web server on this pc.', category: 'server' },
  { id: 'was', test: /^WAS-/, label: 'web activation service', detail: 'runs web apps for iis.', category: 'server' },
  { id: 'msmq', test: /^MSMQ-/, label: 'message queue', detail: 'runs message queues for apps.', category: 'server' },
  { id: 'multipoint', test: /^MultiPoint-/, label: 'multipoint', detail: 'shares one pc with many screens.', category: 'server' },
  { id: 'appserver', test: /^AppServerClient$/, label: 'app server client', detail: 'connects to app servers.', category: 'server' },
  { id: 'adam', test: /^DirectoryServices-ADAM-Client$/, label: 'active directory client', detail: 'connects to active directory services.', category: 'server' },
  { id: 'netfx3', test: /^NetFx3$/, label: '.net framework 3.5', detail: 'runs older .net apps.', category: 'other' },
  { id: 'netfx4', test: /^NetFx4/, label: '.net framework 4.8', detail: 'runs modern .net framework apps.', category: 'other' },
  { id: 'wcf', test: /^WCF-/, label: 'wcf services', detail: 'runs wcf services for .net apps.', category: 'other' },
  { id: 'identity', test: /^Windows-Identity-Foundation$/, label: 'windows identity foundation', detail: 'runs older identity apps.', category: 'other' },
  { id: 'printing', test: /^Printing-/, label: 'printing features', detail: 'print to pdf, xps and shared printers.', category: 'other' },
  { id: 'nfs', test: /^(NFS-|ServicesForNFS-|ClientForNFS-)/, label: 'nfs client', detail: 'connects to network file shares.', category: 'other' },
  { id: 'smbdirect', test: /^SmbDirect$/, label: 'smb direct', detail: 'moves files over smb with rdma.', category: 'other' },
  { id: 'workfolders', test: /^WorkFolders-Client$/, label: 'work folders client', detail: 'syncs work files with a server.', category: 'other' },
  { id: 'msrdc', test: /^MSRDC-Infrastructure$/, label: 'remote differential compression', detail: 'syncs changed file blocks over the network.', category: 'other' },
  { id: 'search', test: /^(SearchEngine-Client-Package|TIFFIFilter)$/, label: 'windows search', detail: 'indexes files for search.', category: 'other' },
  { id: 'camera', test: /^Microsoft-Windows-Camera-CCX-Deployment$/, label: 'camera', detail: 'lets apps use the camera.', category: 'other' },
  { id: 'sysmon', test: /^Sysmon/, label: 'sysmon', detail: 'logs system events for security.', category: 'other' },
  { id: 'defender', test: /^Windows-Defender-Default-Definitions$/, label: 'defender definitions', detail: 'the default defender definitions.', category: 'other' },
  { id: 'lockdown', test: /^Client-/, label: 'device lockdown', detail: 'locks the pc to one app or task.', category: 'other' },
  { id: 'hostguardian', test: /^HostGuardian$/, label: 'host guardian', detail: 'protects shielded virtual machines.', category: 'other' },
]);

const CATEGORY_ORDER = Object.freeze(['legacy', 'virtual', 'media', 'server', 'other']);

function runFeaturesScript(timeoutMs = FEATURES_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', FEATURES_SCRIPT],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'powershell failed.'));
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

function parseFeaturesJson(stdout) {
  const text = cleanText(stdout);
  if (!text) return null;
  try {
    const data = JSON.parse(text);
    if (Array.isArray(data)) {
      const items = data.filter((item) => item && typeof item === 'object' && !Array.isArray(item));
      if (data.length > 0 && items.length === 0) return null;
      return items;
    }
    if (data && typeof data === 'object') return [data];
    return null;
  } catch {
    return null;
  }
}

function fallbackLabel(name, caption) {
  const cleanCaption = cleanText(caption);
  if (cleanCaption && /^[\x20-\x7E]+$/.test(cleanCaption)) return cleanCaption;
  const cleaned = cleanText(name)
    .replace(/^Microsoft-Windows-/i, '')
    .replace(/^Microsoft-/i, '')
    .replace(/[-_]+/g, ' ')
    .toLowerCase();
  return cleaned || 'windows feature';
}

function classifyFeature(name, caption = '') {
  const raw = cleanText(name);
  for (const family of FAMILIES) {
    if (family.test.test(raw)) {
      return { id: family.id, label: family.label, detail: family.detail, category: family.category };
    }
  }
  return {
    id: `other:${raw.toLowerCase()}`,
    label: fallbackLabel(raw, caption),
    detail: 'an optional windows feature.',
    category: 'other',
  };
}

function buildFeaturesReport({ features = [] } = {}) {
  const list = Array.isArray(features) ? features : [];
  const seen = new Set();
  const groups = new Map();
  let enabled = 0;
  let legacy = 0;
  let virtualCount = 0;
  let media = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const name = cleanText(item.name || item.Name);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const family = classifyFeature(name, item.caption || item.Caption);
    enabled += 1;
    if (family.category === 'legacy') legacy += 1;
    else if (family.category === 'virtual') virtualCount += 1;
    else if (family.category === 'media') media += 1;
    const group = groups.get(family.id) || { ...family, count: 0 };
    group.count += 1;
    groups.set(family.id, group);
  }
  const allRows = Array.from(groups.values())
    .sort((a, b) => {
      const diff = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category);
      if (diff !== 0) return diff;
      return a.label.toLowerCase().localeCompare(b.label.toLowerCase());
    })
    .map((group) => {
      const detail = group.count > 1 ? `${group.detail} ${group.count} parts are on.` : group.detail;
      return {
        id: group.id,
        label: group.label,
        detail,
        state: group.category === 'other' ? 'on' : group.category,
        warn: group.category === 'legacy',
      };
    });
  const rows = allRows.slice(0, MAX_LIST);
  const warn = legacy > 0;
  const detail = allRows.length > MAX_LIST
    ? `read from the Windows optional features \u00b7 the first ${MAX_LIST} are shown \u00b7 read-only. nothing is changed.`
    : 'read from the Windows optional features \u00b7 read-only. nothing is changed.';
  const report = {
    rows,
    tone: warn ? 'warn' : 'ok',
    stats: {
      enabled: String(enabled),
      legacy: String(legacy),
      virtual: String(virtualCount),
      media: String(media),
      status: warn ? 'check' : 'clean',
    },
    summary: enabled === 0
      ? 'no optional feature is on.'
      : `${enabled} ${enabled === 1 ? 'feature' : 'features'} on \u00b7 ${legacy} legacy \u00b7 ${virtualCount} virtual \u00b7 ${media} media.`,
    detail,
  };
  report.text = featuresText(report);
  return report;
}

function featuresText(report) {
  const lines = ['Ezuryseth features', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} \u00b7 ${row.detail} \u00b7 ${row.state}`);
  return lines.join('\n');
}

async function readFeaturesCheck({
  platform = process.platform,
  runScript = runFeaturesScript,
} = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      rows: [],
      tone: 'ok',
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
      stats: { enabled: '\u2014', legacy: '\u2014', virtual: '\u2014', media: '\u2014', status: '\u2014' },
    };
  }
  let stdout = '';
  try {
    stdout = await runScript();
  } catch {
    throw new Error('Windows did not return the optional features.');
  }
  const data = parseFeaturesJson(stdout);
  if (data === null) throw new Error('Windows did not return the optional features.');
  return {
    available: true,
    readable: true,
    ...buildFeaturesReport({ features: data }),
  };
}

module.exports = {
  FEATURES_TIMEOUT_MS,
  MAX_LIST,
  FEATURES_SCRIPT,
  FAMILIES,
  parseFeaturesJson,
  classifyFeature,
  buildFeaturesReport,
  featuresText,
  readFeaturesCheck,
};
