'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  FEATURES_TIMEOUT_MS,
  MAX_LIST,
  FEATURES_SCRIPT,
  FAMILIES,
  parseFeaturesJson,
  classifyFeature,
  buildFeaturesReport,
  featuresText,
  readFeaturesCheck,
} = require('../src/features-check');

const REAL = [
  { name: 'WorkFolders-Client', caption: 'Work Folders Client' },
  { name: 'NetFx3', caption: '.NET Framework 3.5 (includes .NET 2.0 and 3.0)' },
  { name: 'WCF-Services45', caption: 'WCF Services' },
  { name: 'WCF-TCP-PortSharing45', caption: 'TCP Port Sharing' },
  { name: 'MediaPlayback', caption: 'Media Features' },
  { name: 'WindowsMediaPlayer', caption: 'Windows Media Player Legacy (App)' },
  { name: 'SmbDirect', caption: 'SMB Direct' },
  { name: 'Printing-PrintToPDFServices-Features', caption: 'Microsoft Print to PDF' },
  { name: 'SearchEngine-Client-Package', caption: 'Windows Search' },
  { name: 'Microsoft-Windows-Camera-CCX-Deployment', caption: 'Camera CCX Framework' },
  { name: 'LegacyComponents', caption: 'Legacy Components' },
  { name: 'DirectPlay', caption: 'DirectPlay' },
  { name: 'Printing-Foundation-Features', caption: 'Print and Document Services' },
  { name: 'Printing-Foundation-InternetPrinting-Client', caption: 'Internet Printing Client' },
  { name: 'MSRDC-Infrastructure', caption: 'Remote Differential Compression' },
  { name: 'NetFx4-AdvSrvs', caption: '.NET Framework 4.8 Advanced Services' },
];

test('parseFeaturesJson reads an array, a single object, an empty list and rejects junk', () => {
  assert.equal(parseFeaturesJson(JSON.stringify(REAL)).length, 16);
  assert.deepEqual(parseFeaturesJson('{"name":"NetFx3","caption":".NET 3.5"}'), [{ name: 'NetFx3', caption: '.NET 3.5' }]);
  assert.deepEqual(parseFeaturesJson('[]'), []);
  assert.equal(parseFeaturesJson(''), null);
  assert.equal(parseFeaturesJson('junk'), null);
  assert.equal(parseFeaturesJson('[1,2]'), null);
  assert.equal(parseFeaturesJson('null'), null);
  assert.equal(parseFeaturesJson('42'), null);
});

test('classifyFeature names the legacy, virtual, media, server and other families', () => {
  assert.equal(classifyFeature('SMB1Protocol').category, 'legacy');
  assert.equal(classifyFeature('SMB1Protocol-Client').id, 'smb1');
  assert.equal(classifyFeature('MicrosoftWindowsPowerShellV2Root').id, 'powershell2');
  assert.equal(classifyFeature('Internet-Explorer-Optional-amd64').id, 'ie11');
  assert.equal(classifyFeature('TelnetClient').id, 'telnet');
  assert.equal(classifyFeature('TFTP').id, 'tftp');
  assert.equal(classifyFeature('SimpleTCP').id, 'simpletcp');
  assert.equal(classifyFeature('DirectPlay').id, 'directplay');
  assert.equal(classifyFeature('LegacyComponents').id, 'legacy');
  assert.equal(classifyFeature('IIS-FTPServer').id, 'ftp');
  assert.equal(classifyFeature('IIS-LegacyScripts').id, 'iislegacy');
  assert.equal(classifyFeature('FaxService').id, 'fax');
  assert.equal(classifyFeature('Microsoft-Hyper-V-All').category, 'virtual');
  assert.equal(classifyFeature('Microsoft-Hyper-V-Hypervisor').id, 'hyperv');
  assert.equal(classifyFeature('HyperV-Guest-KernelInt').id, 'hyperv');
  assert.equal(classifyFeature('Microsoft-Windows-Subsystem-Linux').id, 'wsl');
  assert.equal(classifyFeature('VirtualMachinePlatform').id, 'vmp');
  assert.equal(classifyFeature('Containers-DisposableClientVM').id, 'sandbox');
  assert.equal(classifyFeature('Containers').id, 'containers');
  assert.equal(classifyFeature('HypervisorPlatform').id, 'hypervisor');
  assert.equal(classifyFeature('DataCenterBridging').id, 'bridging');
  assert.equal(classifyFeature('MediaPlayback').category, 'media');
  assert.equal(classifyFeature('WindowsMediaPlayer').id, 'media');
  assert.equal(classifyFeature('IIS-WebServerRole').category, 'server');
  assert.equal(classifyFeature('WAS-ProcessModel').id, 'was');
  assert.equal(classifyFeature('MSMQ-Server').id, 'msmq');
  assert.equal(classifyFeature('MultiPoint-Connector').id, 'multipoint');
  assert.equal(classifyFeature('AppServerClient').id, 'appserver');
  assert.equal(classifyFeature('DirectoryServices-ADAM-Client').id, 'adam');
  assert.equal(classifyFeature('NetFx3').label, '.net framework 3.5');
  assert.equal(classifyFeature('NetFx4-AdvSrvs').label, '.net framework 4.8');
  assert.equal(classifyFeature('WCF-Services45').label, 'wcf services');
  assert.equal(classifyFeature('Printing-PrintToPDFServices-Features').label, 'printing features');
  assert.equal(classifyFeature('WorkFolders-Client').label, 'work folders client');
  assert.equal(classifyFeature('SmbDirect').label, 'smb direct');
  assert.equal(classifyFeature('MSRDC-Infrastructure').label, 'remote differential compression');
  assert.equal(classifyFeature('SearchEngine-Client-Package').label, 'windows search');
  assert.equal(classifyFeature('Microsoft-Windows-Camera-CCX-Deployment').label, 'camera');
  assert.equal(classifyFeature('Sysmon').label, 'sysmon');
  assert.equal(classifyFeature('Windows-Defender-Default-Definitions').label, 'defender definitions');
  assert.equal(classifyFeature('Client-DeviceLockdown').label, 'device lockdown');
  assert.equal(classifyFeature('HostGuardian').label, 'host guardian');
  assert.equal(classifyFeature('Windows-Identity-Foundation').label, 'windows identity foundation');
  assert.equal(classifyFeature('NFS-Administration').label, 'nfs client');
  assert.equal(FEATURES_TIMEOUT_MS, 20000);
  assert.equal(MAX_LIST, 12);
  assert.ok(FAMILIES.length >= 30);
  assert.match(FEATURES_SCRIPT, /Win32_OptionalFeature/);
  assert.match(FEATURES_SCRIPT, /InstallState = 1/);
});

test('classifyFeature falls back to the caption or the cleaned name', () => {
  const caption = classifyFeature('Contoso-Widget', 'Contoso Widget');
  assert.equal(caption.id, 'other:contoso-widget');
  assert.equal(caption.label, 'Contoso Widget');
  assert.equal(caption.detail, 'an optional windows feature.');
  assert.equal(caption.category, 'other');
  const accent = classifyFeature('Contoso-Widget', 'Contoso W\u00eddget');
  assert.equal(accent.label, 'contoso widget');
  const bare = classifyFeature('Microsoft-Windows-Contoso-Thing', '');
  assert.equal(bare.label, 'contoso thing');
});

test('the real PC shape groups 16 features into 12 rows and names the 2 legacy ones', () => {
  const report = buildFeaturesReport({ features: REAL });
  assert.equal(report.summary, '16 features on \u00b7 2 legacy \u00b7 0 virtual \u00b7 2 media.');
  assert.equal(report.detail, 'read from the Windows optional features \u00b7 read-only. nothing is changed.');
  assert.equal(report.tone, 'warn');
  assert.deepEqual(report.stats, { enabled: '16', legacy: '2', virtual: '0', media: '2', status: 'check' });
  assert.equal(report.rows.length, 12);
  assert.deepEqual(report.rows.map((row) => row.id), [
    'directplay', 'legacy', 'media', 'netfx3', 'netfx4', 'camera',
    'printing', 'msrdc', 'smbdirect', 'wcf', 'search', 'workfolders',
  ]);
  assert.equal(report.rows[0].label, 'directplay');
  assert.equal(report.rows[0].state, 'legacy');
  assert.equal(report.rows[0].warn, true);
  assert.equal(report.rows[1].label, 'legacy components');
  assert.equal(report.rows[1].state, 'legacy');
  assert.equal(report.rows[1].warn, true);
  assert.equal(report.rows[2].label, 'media features');
  assert.equal(report.rows[2].detail, 'plays media files and the legacy media player. 2 parts are on.');
  assert.equal(report.rows[2].state, 'media');
  assert.equal(report.rows[2].warn, false);
  assert.equal(report.rows[3].label, '.net framework 3.5');
  assert.equal(report.rows[3].state, 'on');
  assert.equal(report.rows[6].label, 'printing features');
  assert.equal(report.rows[6].detail, 'print to pdf, xps and shared printers. 3 parts are on.');
  assert.equal(report.rows[9].label, 'wcf services');
  assert.equal(report.rows[9].detail, 'runs wcf services for .net apps. 2 parts are on.');
  assert.equal(report.rows.every((row) => row.warn === (row.state === 'legacy')), true);
});

test('a clean PC shape reads calm with no legacy features', () => {
  const features = [
    { name: 'NetFx3', caption: '.NET Framework 3.5' },
    { name: 'NetFx4-AdvSrvs', caption: '.NET Framework 4.8' },
    { name: 'Printing-PrintToPDFServices-Features', caption: 'Microsoft Print to PDF' },
    { name: 'Printing-Foundation-Features', caption: 'Print and Document Services' },
    { name: 'Printing-Foundation-InternetPrinting-Client', caption: 'Internet Printing Client' },
    { name: 'WorkFolders-Client', caption: 'Work Folders Client' },
  ];
  const report = buildFeaturesReport({ features });
  assert.equal(report.summary, '6 features on \u00b7 0 legacy \u00b7 0 virtual \u00b7 0 media.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { enabled: '6', legacy: '0', virtual: '0', media: '0', status: 'clean' });
  assert.equal(report.rows.length, 4);
  assert.equal(report.rows.every((row) => row.warn === false), true);
  assert.equal(report.rows[0].label, '.net framework 3.5');
  assert.equal(report.rows[2].label, 'printing features');
  assert.equal(report.rows[2].detail, 'print to pdf, xps and shared printers. 3 parts are on.');
});

test('legacy features turn the card amber and group the smb1 parts', () => {
  const features = [
    { name: 'SMB1Protocol', caption: 'SMB 1.0/CIFS File Sharing Support' },
    { name: 'SMB1Protocol-Client', caption: 'SMB 1.0/CIFS Client' },
    { name: 'TelnetClient', caption: 'Telnet Client' },
    { name: 'MicrosoftWindowsPowerShellV2Root', caption: 'Windows PowerShell 2.0' },
  ];
  const report = buildFeaturesReport({ features });
  assert.equal(report.summary, '4 features on \u00b7 4 legacy \u00b7 0 virtual \u00b7 0 media.');
  assert.equal(report.tone, 'warn');
  assert.deepEqual(report.stats, { enabled: '4', legacy: '4', virtual: '0', media: '0', status: 'check' });
  assert.deepEqual(report.rows.map((row) => row.id), ['powershell2', 'smb1', 'telnet']);
  assert.equal(report.rows[0].label, 'powershell 2.0');
  assert.equal(report.rows[1].label, 'smb1 file sharing');
  assert.equal(report.rows[1].detail, 'the old file sharing protocol. windows 11 does not install it by default. 2 parts are on.');
  assert.equal(report.rows[2].label, 'telnet client');
  assert.equal(report.rows.every((row) => row.state === 'legacy' && row.warn === true), true);
});

test('virtual features read calm and count every part', () => {
  const features = [
    { name: 'Microsoft-Hyper-V-All', caption: 'Hyper-V' },
    { name: 'Microsoft-Hyper-V', caption: 'Hyper-V Platform' },
    { name: 'Microsoft-Hyper-V-Hypervisor', caption: 'Hyper-V Hypervisor' },
    { name: 'Microsoft-Windows-Subsystem-Linux', caption: 'Windows Subsystem for Linux' },
    { name: 'VirtualMachinePlatform', caption: 'Virtual Machine Platform' },
    { name: 'Containers-DisposableClientVM', caption: 'Windows Sandbox' },
  ];
  const report = buildFeaturesReport({ features });
  assert.equal(report.summary, '6 features on \u00b7 0 legacy \u00b7 6 virtual \u00b7 0 media.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { enabled: '6', legacy: '0', virtual: '6', media: '0', status: 'clean' });
  assert.deepEqual(report.rows.map((row) => row.id), ['hyperv', 'vmp', 'sandbox', 'wsl']);
  assert.equal(report.rows[0].detail, 'runs virtual machines. 3 parts are on.');
  assert.equal(report.rows.every((row) => row.state === 'virtual' && row.warn === false), true);
});

test('media features group the player and the media playback parts', () => {
  const report = buildFeaturesReport({
    features: [
      { name: 'MediaPlayback', caption: 'Media Features' },
      { name: 'WindowsMediaPlayer', caption: 'Windows Media Player Legacy (App)' },
    ],
  });
  assert.equal(report.summary, '2 features on \u00b7 0 legacy \u00b7 0 virtual \u00b7 2 media.');
  assert.equal(report.tone, 'ok');
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].label, 'media features');
  assert.equal(report.rows[0].state, 'media');
  assert.equal(report.rows[0].warn, false);
});

test('an empty list reads calm and a single feature reads singular', () => {
  const none = buildFeaturesReport({ features: [] });
  assert.equal(none.summary, 'no optional feature is on.');
  assert.equal(none.tone, 'ok');
  assert.deepEqual(none.stats, { enabled: '0', legacy: '0', virtual: '0', media: '0', status: 'clean' });
  assert.equal(none.rows.length, 0);
  assert.equal(none.text, 'Ezuryseth features\nno optional feature is on.\nread from the Windows optional features \u00b7 read-only. nothing is changed.');
  const one = buildFeaturesReport({ features: [{ name: 'TelnetClient', caption: 'Telnet Client' }] });
  assert.equal(one.summary, '1 feature on \u00b7 1 legacy \u00b7 0 virtual \u00b7 0 media.');
  assert.equal(one.rows.length, 1);
  assert.equal(one.rows[0].label, 'telnet client');
});

test('unknown features use the caption or the cleaned name and duplicates are dropped', () => {
  const report = buildFeaturesReport({
    features: [
      { name: 'Contoso-Widget', caption: 'Contoso Widget' },
      { name: 'contoso-widget', caption: 'Contoso Widget' },
      { name: 'Contoso-Thing', caption: 'Contoso W\u00eddget' },
    ],
  });
  assert.equal(report.summary, '2 features on \u00b7 0 legacy \u00b7 0 virtual \u00b7 0 media.');
  assert.equal(report.rows.length, 2);
  assert.equal(report.rows[0].label, 'contoso thing');
  assert.equal(report.rows[0].detail, 'an optional windows feature.');
  assert.equal(report.rows[0].state, 'on');
  assert.equal(report.rows[1].label, 'Contoso Widget');
});

test('the list stops at twelve rows and names the cap in the detail', () => {
  const features = Array.from({ length: 15 }, (_, i) => ({ name: `Contoso-Feature-${String(i).padStart(2, '0')}`, caption: `Contoso Feature ${i}` }));
  const report = buildFeaturesReport({ features });
  assert.equal(report.summary, '15 features on \u00b7 0 legacy \u00b7 0 virtual \u00b7 0 media.');
  assert.equal(report.rows.length, 12);
  assert.equal(report.detail, 'read from the Windows optional features \u00b7 the first 12 are shown \u00b7 read-only. nothing is changed.');
  assert.equal(report.text.split('\n').length, 3 + 12);
});

test('featuresText lists one plain line per row', () => {
  const report = buildFeaturesReport({ features: REAL });
  const lines = featuresText(report).split('\n');
  assert.equal(lines[0], 'Ezuryseth features');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines.length, 3 + report.rows.length);
  assert.equal(lines[3], 'directplay \u00b7 the old game networking layer. only old games need it. \u00b7 legacy');
  assert.equal(lines[5], 'media features \u00b7 plays media files and the legacy media player. 2 parts are on. \u00b7 media');
});

test('readFeaturesCheck runs the script and names the failing and non-Windows paths', async () => {
  let calls = 0;
  const real = await readFeaturesCheck({
    platform: 'win32',
    runScript: async () => {
      calls += 1;
      return JSON.stringify(REAL);
    },
  });
  assert.equal(calls, 1);
  assert.equal(real.available, true);
  assert.equal(real.readable, true);
  assert.equal(real.summary, '16 features on \u00b7 2 legacy \u00b7 0 virtual \u00b7 2 media.');
  assert.equal(real.tone, 'warn');

  const empty = await readFeaturesCheck({ platform: 'win32', runScript: async () => '[]' });
  assert.equal(empty.summary, 'no optional feature is on.');
  assert.equal(empty.rows.length, 0);

  await assert.rejects(
    () => readFeaturesCheck({ platform: 'win32', runScript: async () => { throw new Error('boom'); } }),
    /Windows did not return the optional features\./
  );
  await assert.rejects(
    () => readFeaturesCheck({ platform: 'win32', runScript: async () => 'junk' }),
    /Windows did not return the optional features\./
  );
  await assert.rejects(
    () => readFeaturesCheck({ platform: 'win32', runScript: async () => '' }),
    /Windows did not return the optional features\./
  );

  const other = await readFeaturesCheck({ platform: 'linux', runScript: async () => '[]' });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.deepEqual(other.stats, { enabled: '\u2014', legacy: '\u2014', virtual: '\u2014', media: '\u2014', status: '\u2014' });
  assert.equal(other.rows.length, 0);
});
