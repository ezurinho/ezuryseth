'use strict';

// Full-page renders of the real renderer for docs/renders: 1920x1080 and
// 1366x768. The Electron bridge is stubbed with the same values the browser
// tests use, so the page paints without the app. Headless Chromium, no window
// on screen. Fails when the page scrolls sideways or a card leaves the frame.
//
//   node tools/render-pages.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'renders');
const GB = 1024 * 1024 * 1024;
const SIZES = [
  { width: 1920, height: 1080, file: 'ezuryseth-1920x1080.png' },
  { width: 1366, height: 768, file: 'ezuryseth-1366x768.png' },
  { width: 1280, height: 800, file: 'ezuryseth-1280x800.png' },
  { width: 1024, height: 768, file: 'ezuryseth-1024x768.png' },
];

function serve() {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end('not found'); return;
    }
    const type = file.endsWith('.js') ? 'text/javascript'
      : file.endsWith('.css') ? 'text/css'
        : file.endsWith('.html') ? 'text/html' : 'application/octet-stream';
    res.writeHead(200, { 'content-type': type }); res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function stubBridge() {
  // addInitScript takes one argument: a version string, or { version, updateState }.
  return (arg) => {
    const appVersion = typeof arg === 'string' ? arg : arg.version;
    const updateState = typeof arg === 'string' ? null : arg.updateState;
    const empty = () => Promise.resolve({});
    const GB = 1024 * 1024 * 1024;
    window.fps = new Proxy({
      getPrefs: () => Promise.resolve({ ok: true, data: { keepList: [], scanSkip: ['node_modules'], restorePointPick: false, tempPick: true } }),
      getInfo: () => Promise.resolve({ ok: true, data: { isAdmin: true, version: appVersion } }),
      getUpdateState: () => Promise.resolve({
        ok: true,
        data: updateState || {
          state: 'up-to-date', currentVersion: appVersion, version: appVersion,
          percent: 0, message: 'This build is current.', notes: '', notesList: [],
          canCheck: true, canDownload: false, canInstall: false,
        },
      }),
      getSmokeTweak: () => Promise.resolve(null),
      getWindowsVersion: () => Promise.resolve({
        ok: true,
        data: {
          available: true, readable: true, family: 'windows11', name: 'Windows 11 25H2',
          edition: 'Professional', build: '26200.10253', buildNumber: 26200, supported: true,
          endDate: '2027-10-12', detail: 'Windows 11 25H2, build 26200.10253. Updates to 2027-10-12.',
        },
      }),
      getDriveHealth: () => Promise.resolve({
        ok: true,
        data: {
          available: true, readable: true, letter: 'C', health: 'Healthy', media: 'SSD',
          wear: 4, state: 'ok', detail: 'Healthy: the C drive is an SSD, 4% wear.',
        },
      }),
      getInstalledApps: () => Promise.resolve({
        ok: true,
        data: {
          available: true, readable: true, count: 3, sized: 2, totalSize: 3 * GB, truncated: false,
          detail: '3 programs, about 3 GB estimated.',
          apps: [
            { name: 'Big Editor', version: '4.2', publisher: 'Editor Co', installDate: '2026-04-01', size: 2 * GB },
            { name: 'Small Player', version: '1.0', publisher: 'Player Co', installDate: '', size: GB },
            { name: 'No Size Tool', version: '', publisher: '', installDate: '', size: 0 },
          ],
        },
      }),
      getProcesses: () => Promise.resolve({ ok: true, data: [] }),
      getListeningPorts: () => Promise.resolve({
        ok: true,
        data: {
          available: true, readable: true, count: 4, exposed: 2, loopback: 2, processes: 4, truncated: false,
          detail: '4 listening ports · 2 reachable from the network · 2 loopback.',
          ports: [
            { address: '0.0.0.0', port: 445, pid: 4, process: 'System', exposed: true, scope: 'exposed' },
            { address: '127.0.0.1', port: 3000, pid: 4321, process: 'node', exposed: false, scope: 'loopback' },
            { address: '0.0.0.0', port: 27036, pid: 9012, process: 'steam', exposed: true, scope: 'exposed' },
            { address: '::1', port: 5432, pid: 555, process: 'postgres', exposed: false, scope: 'loopback' },
          ],
        },
      }),
      getPortDetails: (payload) => {
        const id = Number(payload && payload.pid);
        const rows = {
          4321: { name: 'node.exe', path: 'C:/Program Files/nodejs/node.exe', commandLine: 'node server.js --port 3000', parentPid: 1200, parentName: 'pwsh.exe', chain: [{ name: 'pwsh.exe', pid: 1200 }, { name: 'explorer.exe', pid: 800 }, { name: 'userinit.exe', pid: 300 }], user: 'ezur', startedAt: '2026-12-19T08:15:02Z' },
          9012: { name: 'steam.exe', path: 'C:/Program Files (x86)/Steam/steam.exe', commandLine: 'steam.exe -silent', parentPid: 700, parentName: 'explorer.exe', user: 'ezur', startedAt: '2026-12-19T07:02:40Z' },
          555: { name: 'postgres.exe', path: 'C:/Program Files/PostgreSQL/16/bin/postgres.exe', commandLine: 'postgres -D C:/ProgramData/PostgreSQL/16/data', parentPid: 640, parentName: 'pg_ctl.exe', user: 'postgres', startedAt: '2026-12-19T06:40:11Z' },
        };
        const row = rows[id];
        if (!row) return Promise.resolve({ ok: true, data: { available: true, readable: false, pid: id, detail: 'That process is no longer running.' } });
        return Promise.resolve({ ok: true, data: { available: true, readable: true, detail: '', pid: id, ...row } });
      },
      getBattery: () => Promise.resolve({
        ok: true,
        data: {
          available: true, error: false, state: 'On battery',
          detail: 'Full charge is 90% of the design capacity.',
          percent: 82, health: 90, cycles: 120, minutes: 130,
        },
      }),
      getDiskInfo: () => Promise.resolve({
        ok: true,
        data: { root: 'C:\\', total: 500 * GB, free: 120 * GB, freePercent: 24 },
      }),
      getSystemAudit: () => Promise.resolve({
        ok: true,
        data: {
          checkedAt: '2026-12-14T10:00:00Z',
          items: [
            { state: 'ok', title: 'Hardware graphics scheduling', value: 'On', detail: 'Windows manages the GPU queue.' },
            { state: 'ok', title: 'Memory integrity', value: 'On', detail: 'Core isolation is on.' },
            { state: 'ok', title: 'Power plan', value: 'Balanced', detail: 'The active plan is balanced.' },
          ],
        },
      }),
      getPerformanceScore: () => Promise.resolve({
        ok: true,
        data: {
          score: 82, grade: 'Good', summary: 'The main parts answer quickly.',
          categories: [{ id: 'cpu', label: 'CPU', available: true, score: 82, detail: 'Ready.' }],
          checkedAt: '2026-12-14T10:00:00Z',
        },
      }),
      getBuildSignature: () => Promise.resolve({
        ok: true,
        data: { available: false, state: 'Signature unavailable', detail: 'Build signatures are read on Windows.' },
      }),
      getReleaseHistory: () => Promise.resolve({
        ok: true,
        data: { releases: [{ version: appVersion, publishedAt: '2026-12-14T10:00:00Z', setup: null }] },
      }),
      getStartupApps: () => Promise.resolve({
        ok: true,
        data: [
          { name: 'Steam', disabled: false },
          { name: 'Backup tool', disabled: true },
          { name: 'Discord', disabled: false },
        ],
      }),
      getStability: () => Promise.resolve({
        ok: true,
        data: {
          restarts: [
            { at: '2026-12-18T21:14:00.000Z', code: '0x0000009f', powerButton: false },
            { at: '2026-12-10T10:00:00.000Z', code: '', powerButton: true },
          ],
          bugchecks: [
            { at: '2026-12-18T21:14:00.000Z', code: '0x0000009f' },
            { at: '2026-12-01T08:00:00.000Z', code: '0x000000d1' },
          ],
          errors: { total: 5, capped: false, sources: [{ source: 'Devices-AccessBroker', count: 2 }] },
          apps: {
            total: 3,
            capped: false,
            apps: [{ app: 'AOT3.exe', count: 2 }, { app: 'test-common.exe', count: 1 }],
            crashes: [
              { at: '2026-12-22T15:40:52.000Z', app: 'test-common.exe', module: 'ntdll.dll' },
              { at: '2026-12-22T06:51:38.000Z', app: 'AOT3.exe', module: 'nvwgf2umx.dll' },
              { at: '2026-12-21T10:00:00.000Z', app: 'AOT3.exe', module: 'nvwgf2umx.dll' },
            ],
          },
          summary: '2 unexpected restarts in the last 30 days · last: Dec 18, 9:14 PM · 2 blue screens (0x0000009f).',
          detail: '5 system errors in the last 7 days · top: Devices-AccessBroker (2), Dhcp-Client (1), Service Control Manager (1). 3 app crashes in the last 7 days · top: AOT3.exe (2), test-common.exe (1).',
          events: [
            { at: '2026-12-22T15:40:52.000Z', when: 'Dec 22, 3:40 PM', label: 'app crash: test-common.exe (ntdll.dll)' },
            { at: '2026-12-22T06:51:38.000Z', when: 'Dec 22, 6:51 AM', label: 'app crash: AOT3.exe (nvwgf2umx.dll)' },
            { at: '2026-12-21T10:00:00.000Z', when: 'Dec 21, 10:00 AM', label: 'app crash: AOT3.exe (nvwgf2umx.dll)' },
            { at: '2026-12-18T21:14:00.000Z', when: 'Dec 18, 9:14 PM', label: 'unexpected restart · blue screen 0x0000009f' },
            { at: '2026-12-10T10:00:00.000Z', when: 'Dec 10, 10:00 AM', label: 'unexpected restart · power button held' },
          ],
          text: 'Ezuryseth stability check',
          tone: 'warn',
        },
      }),
      getDeviceProblems: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          total: 221,
          problems: [
            {
              name: 'XBOX Synthetic Gamepad Bus',
              deviceClass: 'HIDClass',
              code: 10,
              meaning: 'This device cannot start.',
              status: 'Error',
              id: 'SWD\\SYNTHETICGAMEPADENUM\\SYNTHETICGAMEPAD0',
            },
          ],
          summary: '1 device needs attention · code 10.',
          detail: 'checked 221 devices · 1 needs attention.',
          text: 'Ezuryseth device check\n1 device needs attention · code 10.\nchecked 221 devices · 1 needs attention.\nXBOX Synthetic Gamepad Bus (HIDClass) · code 10 · This device cannot start.',
          tone: 'warn',
        },
      }),
      getUpdateHistory: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          updates: [
            { id: 'KB5127690', description: 'Update', installedMs: 1793509200000, installedAt: '2026-11-01T05:00:00.000Z' },
            { id: 'KB5054156', description: 'Update', installedMs: 1792386000000, installedAt: '2026-10-19T05:00:00.000Z' },
            { id: 'KB5127648', description: 'Security Update', installedMs: 1792386000000, installedAt: '2026-10-19T05:00:00.000Z' },
            { id: 'KB5127647', description: 'Security Update', installedMs: 1792386000000, installedAt: '2026-10-19T05:00:00.000Z' },
          ],
          pendingRestart: false,
          reasons: [],
          summary: 'last update: KB5127690 on Nov 1, 2026.',
          detail: '4 updates listed · 2 security updates · no restart pending.',
          rows: [
            { id: 'KB5127690', description: 'Update', when: 'Nov 1, 2026', label: 'KB5127690 · Update' },
            { id: 'KB5054156', description: 'Update', when: 'Oct 19, 2026', label: 'KB5054156 · Update' },
            { id: 'KB5127648', description: 'Security Update', when: 'Oct 19, 2026', label: 'KB5127648 · Security Update' },
            { id: 'KB5127647', description: 'Security Update', when: 'Oct 19, 2026', label: 'KB5127647 · Security Update' },
          ],
          text: 'Ezuryseth Windows update check',
          tone: 'ok',
        },
      }),
      getBootTimes: () => Promise.resolve({
        ok: true,
        data: {
          boots: [
            { at: '2026-10-20T20:00:36.473Z', bootMs: 64747, mainMs: 9747, postMs: 55000, startupApps: 9, degraded: true, label: '1 min 5 s', short: '1m 5s' },
            { at: '2026-10-19T20:03:33.855Z', bootMs: 44470, mainMs: 8970, postMs: 35500, startupApps: 9, degraded: true, label: '44 s', short: '44s' },
            { at: '2026-10-19T03:20:39.648Z', bootMs: 142709, mainMs: 108109, postMs: 34600, startupApps: 16, degraded: false, label: '2 min 23 s', short: '2m 23s' },
          ],
          summary: {
            tone: 'warn',
            title: 'last boot: 1 min 5 s',
            detail: 'last record Oct 20 · average 1 min 24 s over 3 boots · slowest 2 min 23 s · Windows flagged 2 of 3 as slow.',
            hint: 'slow starts: review startup apps in Advanced.',
          },
          stats: { last: '1 min 5 s', average: '1 min 24 s', slowest: '2 min 23 s', flags: '2 of 3' },
        },
      }),
      getStartupImpact: () => Promise.resolve({
        ok: true,
        data: {
          rows: [
            { name: 'MsMpEng.exe', friendly: 'Microsoft Defender Antimalware Service', totalMs: 82342, addedMs: 77342, totalText: '82.3 s', addedText: '77.3 s', slow: true },
            { name: 'MSPCManager.exe', friendly: 'MSPCManager', totalMs: 45100, addedMs: 40100, totalText: '45.1 s', addedText: '40.1 s', slow: true },
            { name: 'brave.exe', friendly: 'Brave', totalMs: 35400, addedMs: 30400, totalText: '35.4 s', addedText: '30.4 s', slow: true },
            { name: 'Discord.exe', friendly: '', totalMs: 20200, addedMs: 15200, totalText: '20.2 s', addedText: '15.2 s', slow: true },
            { name: 'sppsvc.exe', friendly: 'Microsoft Software Protection Platform Service', totalMs: 14500, addedMs: 9500, totalText: '14.5 s', addedText: '9.5 s', slow: true },
            { name: 'dwm.exe', friendly: 'Desktop Window Manager', totalMs: 8900, addedMs: 3900, totalText: '8.9 s', addedText: '3.9 s', slow: false },
            { name: 'earnapp.exe', friendly: '', totalMs: 8800, addedMs: 3800, totalText: '8.8 s', addedText: '3.8 s', slow: false },
            { name: 'svchost.exe', friendly: 'Host Process for Windows Services', totalMs: 5400, addedMs: 1900, totalText: '5.4 s', addedText: '1.9 s', slow: false },
          ],
          total: 10,
          over: 5,
          tone: 'ok',
          slowest: { name: 'MsMpEng.exe', addedMs: 77342, totalMs: 82342, addedText: '77.3 s' },
          startIso: '2026-10-20T19:58:49.7385988Z',
          startLabel: 'oct 20, 14:58',
          startDay: 'oct 20',
          summary: '10 items logged at the last start · 5 took over 5 s longer than usual · slowest MsMpEng.exe (77.3 s longer).',
          detail: 'read from the Windows startup log · start oct 20, 14:58 · read-only. nothing is changed.',
          stats: { items: '10', over: '5', slowest: '77.3 s', start: 'oct 20' },
          text: 'Ezuryseth startup impact\n10 items logged at the last start · 5 took over 5 s longer than usual · slowest MsMpEng.exe (77.3 s longer).\nread from the Windows startup log · start oct 20, 14:58 · read-only. nothing is changed.\nMsMpEng.exe · 77.3 s longer than usual · 82.3 s to start · Microsoft Defender Antimalware Service\nMSPCManager.exe · 40.1 s longer than usual · 45.1 s to start · MSPCManager\nbrave.exe · 30.4 s longer than usual · 35.4 s to start · Brave\nDiscord.exe · 15.2 s longer than usual · 20.2 s to start\nsppsvc.exe · 9.5 s longer than usual · 14.5 s to start · Microsoft Software Protection Platform Service\ndwm.exe · 3.9 s longer than usual · 8.9 s to start · Desktop Window Manager\nearnapp.exe · 3.8 s longer than usual · 8.8 s to start\nsvchost.exe · 1.9 s longer than usual · 5.4 s to start · Host Process for Windows Services',
        },
      }),
      scanStorageBreakdown: () => Promise.resolve({
        ok: true,
        data: {
          categories: [
            { category: 'videos', files: 7, bytes: 6.4 * GB },
            { category: 'images', files: 48, bytes: 1.1 * GB },
            { category: 'audio', files: 12, bytes: 420 * 1024 * 1024 },
            { category: 'documents', files: 31, bytes: 380 * 1024 * 1024 },
            { category: 'archives', files: 5, bytes: 2.3 * GB },
            { category: 'installers', files: 4, bytes: 1.8 * GB },
            { category: 'other', files: 22, bytes: 260 * 1024 * 1024 },
          ],
          totalFiles: 129,
          totalBytes: 12.52 * GB,
          scanned: 1400,
          skipped: 6,
          truncated: false,
        },
      }),
      getSystemSpace: () => Promise.resolve({
        ok: true,
        data: {
          root: 'C:',
          rows: [
            { id: 'hiberfil', label: 'hibernation file', kind: 'file', action: 'admin command', guidance: 'Memory image for hibernate and fast startup. Turn hibernation off with powercfg /h off in an admin terminal to remove it.', path: 'hiberfil.sys', bytes: 6.4 * GB, state: 'present', partial: false },
            { id: 'update-cache', label: 'Windows Update cache', kind: 'folder', action: 'disk cleanup', guidance: 'Downloaded update files. Disk Cleanup > Windows Update Cleanup clears them; Windows downloads them again when needed.', path: 'Windows\\SoftwareDistribution\\Download', bytes: 4.2 * GB, state: 'present', partial: false },
            { id: 'windows-old', label: 'previous Windows install', kind: 'folder', action: 'disk cleanup', guidance: 'Kept for 10 days after an upgrade so you can go back. Disk Cleanup > Previous Windows installation(s) removes it.', path: 'Windows.old', bytes: 3.1 * GB, state: 'present', partial: false },
            { id: 'pagefile', label: 'page file', kind: 'file', action: 'leave on', guidance: 'Extra memory Windows uses when RAM is full. Leave it on; Windows manages the size.', path: 'pagefile.sys', bytes: 2 * GB, state: 'present', partial: false },
            { id: 'crash-dumps', label: 'crash dumps', kind: 'mixed', action: 'safe to clear', guidance: 'Blue screen records. Safe to delete after you read them; Windows writes new ones.', path: 'Windows\\Minidump', bytes: 820 * 1024 * 1024, state: 'present', partial: false },
            { id: 'windows-temp', label: 'Windows temp', kind: 'folder', action: 'cleanup pass', guidance: 'Temporary files from Windows and installers. The cleanup pass clears old files here.', path: 'Windows\\Temp', bytes: 640 * 1024 * 1024, state: 'present', partial: false },
            { id: 'installer', label: 'Windows Installer cache', kind: 'folder', action: 'leave on', guidance: 'Used to repair and uninstall apps. Do not delete it.', path: 'Windows\\Installer', bytes: 520 * 1024 * 1024, state: 'present', partial: false },
            { id: 'delivery-optimization', label: 'Delivery Optimization cache', kind: 'folder', action: 'settings', guidance: 'Update pieces shared with other PCs. Settings > Storage > Temporary files > Delivery Optimization Files clears them.', path: 'Windows\\ServiceProfiles\\NetworkService\\AppData\\Local\\Microsoft\\Windows\\DeliveryOptimization\\Cache', bytes: 380 * 1024 * 1024, state: 'present', partial: false },
            { id: 'swapfile', label: 'swap file', kind: 'file', action: 'leave on', guidance: 'Small file Windows uses for some apps. Leave it on.', path: 'swapfile.sys', bytes: 0, state: 'missing', partial: false },
            { id: 'winsxs', label: 'component store (WinSxS)', kind: 'not-counted', action: 'leave on', guidance: 'Windows system files for updates and repairs. Do not delete. An admin can shrink old versions with DISM /Online /Cleanup-Image /StartComponentCleanup.', path: 'Windows\\WinSxS', bytes: null, state: 'not-counted', partial: false },
            { id: 'restore-points', label: 'System Restore points', kind: 'not-counted', action: 'settings', guidance: 'Snapshots kept by System Protection. Check the space limit in System Protection in Control Panel.', path: 'System Volume Information', bytes: null, state: 'not-counted', partial: false },
          ],
          totalBytes: 18.0 * GB,
          countedItems: 8,
          partialItems: 0,
          missingItems: 1,
          notCountedItems: 2,
          unreadableItems: 0,
          scanned: 4200,
          truncated: false,
          durationMs: 640,
          summary: '18 GB counted · 8 items · 1 not present · 2 not counted',
          detail: 'read-only. sizes of the big Windows files and folders on the system drive. nothing is deleted.',
          text: 'Ezuryseth system space\nDrive: C:\nhibernation file: 6.4 GB · admin command\nWindows Update cache: 4.2 GB · disk cleanup\nTotal counted: 18 GB',
        },
      }),
      getLogonTasks: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          rows: [
            { path: '\\Vendor\\BootAgent', builtIn: false, trigger: 'boot', triggerLabel: 'at boot', enabled: true, hidden: false, action: 'exec', commandLine: 'C:\\Program Files\\Vendor\\agent.exe --boot' },
            { path: '\\Vendor\\Hidden', builtIn: false, trigger: 'logon', triggerLabel: 'at logon', enabled: true, hidden: true, action: 'exec', commandLine: 'wscript.exe //B "C:\\Vendor\\sync.vbs"' },
            { path: '\\Vendor\\NoUri', builtIn: false, trigger: 'logon', triggerLabel: 'at logon', enabled: true, hidden: false, action: 'exec', commandLine: 'C:\\Tools\\no-uri.exe' },
            { path: '\\Vendor\\Updater', builtIn: false, trigger: 'logon', triggerLabel: 'at logon', enabled: true, hidden: false, action: 'exec', commandLine: 'C:\\Program Files\\Vendor\\updater.exe /silent' },
            { path: '\\Vendor\\Both', builtIn: false, trigger: 'both', triggerLabel: 'at logon and boot', enabled: false, hidden: true, action: 'com', commandLine: 'COM handler' },
          ],
          total: 5,
          enabled: 4,
          disabled: 1,
          logon: 4,
          boot: 2,
          hidden: 1,
          builtIn: 1,
          scanned: 9,
          skipped: 0,
          truncated: false,
          durationMs: 18,
          summary: '5 logon tasks · 4 enabled · 1 disabled · 1 hidden.',
          detail: 'read 9 task files · 1 built-in task left out.',
          text: 'Ezuryseth logon tasks\n5 logon tasks · 4 enabled · 1 disabled · 1 hidden.\nread 9 task files · 1 built-in task left out.\n\\Vendor\\BootAgent · at boot · enabled · C:\\Program Files\\Vendor\\agent.exe --boot\n\\Vendor\\Hidden · at logon · hidden · wscript.exe //B "C:\\Vendor\\sync.vbs"\n\\Vendor\\Both · at logon and boot · disabled · COM handler',
          tone: 'warn',
        },
      }),
      getSecurityCheck: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          rows: [
            { id: 'secure-boot', label: 'secure boot', state: 'off', stateText: 'off', guidance: 'Secure Boot is off. Turn it on in the UEFI firmware settings.' },
            { id: 'memory-integrity', label: 'memory integrity', state: 'off', stateText: 'off', guidance: 'Memory integrity is off. Turn it on in Windows Security > Device security > Core isolation details.' },
            { id: 'firewall', label: 'firewall', state: 'on', stateText: 'on', guidance: 'Windows Firewall is on for domain, private and public networks.' },
            { id: 'defender', label: 'real-time protection', state: 'on', stateText: 'on', guidance: 'Real-time protection is on.' },
            { id: 'uac', label: 'user account control', state: 'on', stateText: 'on', guidance: 'User Account Control is on.' },
            { id: 'smartscreen', label: 'smartscreen', state: 'on', stateText: 'on', guidance: 'SmartScreen is on.' },
          ],
          total: 6,
          on: 4,
          off: 2,
          unknown: 0,
          notSupported: 0,
          summary: '4 of 6 checks are on · 2 need a look.',
          detail: 'read 6 Windows security settings · read-only. nothing is changed.',
          text: 'Ezuryseth security check\n4 of 6 checks are on · 2 need a look.\nread 6 Windows security settings · read-only. nothing is changed.\nsecure boot: off · Secure Boot is off. Turn it on in the UEFI firmware settings.\nmemory integrity: off · Memory integrity is off. Turn it on in Windows Security > Device security > Core isolation details.\nfirewall: on · Windows Firewall is on for domain, private and public networks.',
          tone: 'warn',
        },
      }),
      getWindowsSettings: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          rows: [
            { id: 'fast-startup', label: 'fast startup', state: 'off', stateText: 'off', guidance: 'Fast Startup is off. Windows does a full start every time. Turn it on in Control Panel > Power Options > Choose what the power buttons do.' },
            { id: 'hibernation', label: 'hibernation', state: 'off', stateText: 'off', guidance: 'Hibernation is off. The hibernation file is not on the disk. Turn it on with powercfg /h on in an admin terminal.' },
            { id: 'storage-sense', label: 'storage sense', state: 'on', stateText: 'on', guidance: 'Storage Sense is on. Windows can free space on its own.' },
            { id: 'reserved-storage', label: 'reserved storage', state: 'on', stateText: 'on', guidance: 'Reserved storage is on. Windows keeps space for updates and system files.' },
            { id: 'update-pause', label: 'windows updates', state: 'paused', stateText: 'paused until 2099-08-17', guidance: 'Windows updates are paused until 2099-08-17. Resume them in Settings > Windows Update.' },
            { id: 'activation', label: 'windows activation', state: 'on', stateText: 'activated', guidance: 'Windows is activated.' },
          ],
          total: 6,
          on: 3,
          off: 2,
          paused: 1,
          notActivated: 0,
          unknown: 0,
          summary: '6 settings · 3 on · 2 off · 1 paused.',
          detail: 'read 6 Windows settings · read-only. nothing is changed.',
          text: 'Ezuryseth Windows settings\n6 settings · 3 on · 2 off · 1 paused.\nread 6 Windows settings · read-only. nothing is changed.\nfast startup: off · Fast Startup is off. Windows does a full start every time. Turn it on in Control Panel > Power Options > Choose what the power buttons do.\nhibernation: off · Hibernation is off. The hibernation file is not on the disk. Turn it on with powercfg /h on in an admin terminal.\nstorage sense: on · Storage Sense is on. Windows can free space on its own.',
          tone: 'warn',
        },
      }),
      getRestorePoints: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          rows: [
            { sequence: 25, description: 'Windows Update', date: '2026-12-22 21:33', type: 17, typeLabel: 'windows update' },
            { sequence: 24, description: 'Ezuryseth pass', date: '2026-12-20 09:12', type: 12, typeLabel: 'settings change' },
          ],
          total: 2,
          latest: { sequence: 25, description: 'Windows Update', date: '2026-12-22 21:33', type: 17, typeLabel: 'windows update' },
          summary: '2 restore points · latest 2026-12-22 21:33 (Windows Update).',
          detail: 'read 2 restore points · read-only. nothing is changed.',
          text: 'Ezuryseth restore points\n2 restore points · latest 2026-12-22 21:33 (Windows Update).\nread 2 restore points · read-only. nothing is changed.\n2026-12-22 21:33 · Windows Update · windows update\n2026-12-20 09:12 · Ezuryseth pass · settings change',
          tone: 'ok',
        },
      }),
      getDriverDates: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          rows: [
            { name: 'AMD Special Tools Driver', provider: 'Advanced Micro Devices', version: '1.7.16.218', date: '2020-05-27', old: true },
            { name: 'FakerInput Device', provider: 'Ryochan7', version: '0.1.0.0', date: '2021-06-03', old: true },
            { name: 'Realtek PCIe GbE Family Controller', provider: 'Realtek', version: '10.75.324.2025', date: '2025-03-24', old: false },
          ],
          total: 26,
          old: 2,
          oldest: { name: 'AMD Special Tools Driver', provider: 'Advanced Micro Devices', version: '1.7.16.218', date: '2020-05-27' },
          summary: '26 third-party drivers · 2 older than 5 years · oldest 2020-05-27 (AMD Special Tools Driver).',
          detail: 'read 26 third-party drivers · the 12 oldest are shown · read-only. nothing is changed.',
          text: 'Ezuryseth driver dates\n26 third-party drivers · 2 older than 5 years · oldest 2020-05-27 (AMD Special Tools Driver).\nread 26 third-party drivers · the 12 oldest are shown · read-only. nothing is changed.\nAMD Special Tools Driver · Advanced Micro Devices · 1.7.16.218 · 2020-05-27\nFakerInput Device · Ryochan7 · 0.1.0.0 · 2021-06-03\nRealtek PCIe GbE Family Controller · Realtek · 10.75.324.2025 · 2025-03-24',
          tone: 'ok',
        },
      }),
      getRecoveryRepair: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          state: 'on',
          stateText: 'on',
          rows: [
            { id: 'dism', title: 'rebuild the windows repair source', command: 'DISM /Online /Cleanup-Image /RestoreHealth', note: 'open an admin command prompt, then run this first. needs internet. takes 5 to 15 minutes.', recovery: false },
            { id: 'sfc', title: 'scan and fix windows files', command: 'sfc /scannow', note: 'run this after DISM. takes 5 to 10 minutes.', recovery: false },
            { id: 'chkdsk-scan', title: 'check the disk while windows runs', command: 'chkdsk C: /scan', note: 'a quick disk check while windows runs. no restart needed.', recovery: false },
            { id: 'chkdsk-full', title: 'fix disk errors on the next start', command: 'chkdsk C: /f /r', note: 'use it if the disk check finds errors. windows asks to run it at the next start.', recovery: false },
          ],
          stepCount: 4,
          recoveryStep: false,
          summary: 'recovery environment is on · windows reset and repair tools are ready.',
          detail: 'read from ReAgent.xml · read-only. nothing is changed.',
          text: 'Ezuryseth recovery and repair\nrecovery environment is on · windows reset and repair tools are ready.\nread from ReAgent.xml · read-only. nothing is changed.\nrun these in an admin command prompt:\n1. rebuild the windows repair source\n   DISM /Online /Cleanup-Image /RestoreHealth\n   open an admin command prompt, then run this first. needs internet. takes 5 to 15 minutes.\n2. scan and fix windows files\n   sfc /scannow\n   run this after DISM. takes 5 to 10 minutes.\n3. check the disk while windows runs\n   chkdsk C: /scan\n   a quick disk check while windows runs. no restart needed.\n4. fix disk errors on the next start\n   chkdsk C: /f /r\n   use it if the disk check finds errors. windows asks to run it at the next start.',
          tone: 'ok',
        },
      }),
      getHostsFile: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          state: 'ok',
          rows: [
            { ip: '10.0.0.5', hosts: ['cdn.example.com'], hostText: 'cdn.example.com', kind: 'redirected' },
            { ip: '0.0.0.0', hosts: ['ads.example.net'], hostText: 'ads.example.net', kind: 'blocked' },
            { ip: '127.0.0.1', hosts: ['tracker.example.org'], hostText: 'tracker.example.org', kind: 'blocked' },
          ],
          total: 3,
          blocked: 2,
          redirected: 1,
          fileDate: '2026-12-20',
          summary: '3 custom entries · 2 blocked · 1 redirected.',
          detail: 'read 3 custom entries · file changed 2026-12-20 · read-only. nothing is changed.',
          text: 'Ezuryseth hosts file\n3 custom entries · 2 blocked · 1 redirected.\nread 3 custom entries · file changed 2026-12-20 · read-only. nothing is changed.\ncdn.example.com · 10.0.0.5 · redirected\nads.example.net · 0.0.0.0 · blocked\ntracker.example.org · 127.0.0.1 · blocked',
          tone: 'warn',
        },
      }),
      getPendingRestart: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          tone: 'warn',
          total: 2,
          unknown: 0,
          rows: [
            { id: 'files', label: 'file changes', state: 'waiting', stateText: 'waiting', detail: '28,331 file changes wait for the next start, like gamingservicesproxy_19.dll.0 and Un_A.exe.' },
            { id: 'name', label: 'computer name', state: 'waiting', stateText: 'waiting', detail: 'the pc will be named DESKTOP-KAGKOOO at the next start (now DESKTOP-XFACTWJ).' },
            { id: 'update', label: 'windows update', state: 'clear', stateText: 'clear', detail: 'no update is waiting for a restart.' },
            { id: 'servicing', label: 'windows servicing', state: 'clear', stateText: 'clear', detail: 'no servicing change is waiting for a restart.' },
          ],
          summary: '2 restart flags are set: file changes and computer name.',
          detail: 'read from the Windows restart flags · read-only. nothing is changed.',
          text: 'Ezuryseth pending restart\n2 restart flags are set: file changes and computer name.\nread from the Windows restart flags · read-only. nothing is changed.\nfile changes · waiting · 28,331 file changes wait for the next start, like gamingservicesproxy_19.dll.0 and Un_A.exe.\ncomputer name · waiting · the pc will be named DESKTOP-KAGKOOO at the next start (now DESKTOP-XFACTWJ).\nwindows update · clear · no update is waiting for a restart.\nwindows servicing · clear · no servicing change is waiting for a restart.',
        },
      }),
      getShutdownImpact: () => Promise.resolve({
        ok: true,
        data: {
          rows: [
            { name: 'GameInputSvc', friendly: 'GameInput Host Service', totalMs: 4976, addedMs: 976, totalText: '5.0 s', addedText: '1.0 s', slow: true },
          ],
          total: 1,
          addedMs: 976,
          records: 2,
          timeMs: 10170,
          degraded: true,
          slowest: { name: 'GameInputSvc', addedMs: 976, totalMs: 4976, addedText: '1.0 s' },
          startIso: '2026-10-20T04:10:04.9133408Z',
          startLabel: 'oct 19, 23:10',
          startDay: 'oct 19',
          tone: 'warn',
          summary: 'last shutdown 10.2 s · windows flagged it as slow · 1 item logged: GameInputSvc (1.0 s added).',
          detail: 'read from the Windows shutdown log · last shutdown oct 19, 23:10 · read-only. nothing is changed.',
          stats: { last: '10.2 s', average: '10.4 s', slowest: '10.7 s', items: '1' },
          text: 'Ezuryseth shutdown impact\nlast shutdown 10.2 s · windows flagged it as slow · 1 item logged: GameInputSvc (1.0 s added).\nread from the Windows shutdown log · last shutdown oct 19, 23:10 · read-only. nothing is changed.\nGameInputSvc · 1.0 s added · 5.0 s to stop · GameInput Host Service',
        },
      }),
      getMemoryInfo: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          rows: [
            { title: '8 GB · DDR4 DIMM', meta: 'P0 CHANNEL A · DIMM 0 · TEAMGROUP-UD4-3200', state: '3200 MT/s', speedText: '3200 MT/s', slow: false, text: '8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL A · DIMM 0 · TEAMGROUP-UD4-3200' },
            { title: '8 GB · DDR4 DIMM', meta: 'P0 CHANNEL A · DIMM 1 · TEAMGROUP-UD4-3200', state: '3200 MT/s', speedText: '3200 MT/s', slow: false, text: '8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL A · DIMM 1 · TEAMGROUP-UD4-3200' },
            { title: '8 GB · DDR4 DIMM', meta: 'P0 CHANNEL B · DIMM 0 · TEAMGROUP-UD4-3200', state: '3200 MT/s', speedText: '3200 MT/s', slow: false, text: '8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL B · DIMM 0 · TEAMGROUP-UD4-3200' },
            { title: '8 GB · DDR4 DIMM', meta: 'P0 CHANNEL B · DIMM 1 · TEAMGROUP-UD4-3200', state: '3200 MT/s', speedText: '3200 MT/s', slow: false, text: '8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL B · DIMM 1 · TEAMGROUP-UD4-3200' },
          ],
          total: 4,
          totalBytes: 34359738368,
          totalText: '32 GB',
          speed: 3200,
          speedText: '3200 MT/s',
          ratedSpeed: 3200,
          ratedText: '3200 MT/s',
          slow: false,
          channels: 2,
          channelText: 'dual channel',
          sharedChannel: false,
          slotsUsed: 4,
          slotsTotal: 4,
          slotsText: '4 of 4',
          maxText: '128 GB',
          tone: 'ok',
          summary: '32 GB of memory · 4 sticks · 3200 MT/s · dual channel · 4 of 4 slots used.',
          detail: 'read from the Windows memory records · 4 of 4 slots used · max 128 GB · read-only. nothing is changed.',
          stats: { total: '32 GB', sticks: '4', speed: '3200 MT/s', slots: '4 of 4' },
          text: 'Ezuryseth memory\n32 GB of memory · 4 sticks · 3200 MT/s · dual channel · 4 of 4 slots used.\nread from the Windows memory records · 4 of 4 slots used · max 128 GB · read-only. nothing is changed.\n8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL A · DIMM 0 · TEAMGROUP-UD4-3200\n8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL A · DIMM 1 · TEAMGROUP-UD4-3200\n8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL B · DIMM 0 · TEAMGROUP-UD4-3200\n8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL B · DIMM 1 · TEAMGROUP-UD4-3200',
        },
      }),
      getFirmwareInfo: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          board: { maker: 'Gigabyte Technology Co., Ltd.', makerShort: 'Gigabyte', model: 'Z790 AORUS ELITE AX', version: '1.0' },
          bios: { maker: 'American Megatrends International, LLC.', makerShort: 'American Megatrends', version: 'FHc', date: '2023-11-09', ageYears: 3, old: true },
          system: { maker: 'Gigabyte Technology Co., Ltd.', makerShort: 'Gigabyte', model: 'Z790 AORUS ELITE AX', family: 'Z790 MB', type: 'desktop' },
          rows: [
            { id: 'board', label: 'board', detail: 'Gigabyte Technology Co., Ltd. · version 1.0', state: 'Z790 AORUS ELITE AX', old: false },
            { id: 'bios', label: 'bios', detail: 'American Megatrends International, LLC. · version FHc', state: '2023-11-09', old: true },
            { id: 'type', label: 'pc type', detail: 'system family Z790 MB', state: 'desktop', old: false },
          ],
          tone: 'warn',
          stats: { bios: 'FHc', biosDate: '2023-11-09', board: 'Z790 AORUS ELITE AX', type: 'desktop' },
          summary: 'board Gigabyte Z790 AORUS ELITE AX · bios FHc from 2023-11-09 (3 years old) · desktop.',
          detail: 'read from the Windows firmware records · bios by American Megatrends · read-only. nothing is changed.',
          text: 'Ezuryseth firmware\nboard Gigabyte Z790 AORUS ELITE AX · bios FHc from 2023-11-09 (3 years old) · desktop.\nread from the Windows firmware records · bios by American Megatrends · read-only. nothing is changed.\nboard · Gigabyte Technology Co., Ltd. · version 1.0 · Z790 AORUS ELITE AX\nbios · American Megatrends International, LLC. · version FHc · 2023-11-09\npc type · system family Z790 MB · desktop',
        },
      }),
      getProxySettings: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          proxyOn: true,
          server: '10.0.0.5:8080',
          scriptSet: true,
          autoConfig: 'http://proxy.example.com/pac',
          bypass: '*.local;<local>',
          tone: 'warn',
          stats: { proxy: 'on', script: 'set', bypass: '*.local;<local>', status: 'check' },
          rows: [
            { id: 'proxy', label: 'proxy', detail: 'a proxy is set: 10.0.0.5:8080.', state: 'on', warn: true },
            { id: 'script', label: 'setup script', detail: 'a setup script is set: http://proxy.example.com/pac.', state: 'set', warn: true },
            { id: 'bypass', label: 'bypass list', detail: 'names that skip the proxy: *.local;<local>.', state: '*.local;<local>', warn: false },
          ],
          summary: 'a proxy is set: 10.0.0.5:8080 · a setup script is set: http://proxy.example.com/pac.',
          detail: 'read from the Windows internet settings · read-only. nothing is changed.',
          text: 'Ezuryseth proxy\na proxy is set: 10.0.0.5:8080 · a setup script is set: http://proxy.example.com/pac.\nread from the Windows internet settings · read-only. nothing is changed.\nproxy · a proxy is set: 10.0.0.5:8080. · on\nsetup script · a setup script is set: http://proxy.example.com/pac. · set\nbypass list · names that skip the proxy: *.local;<local>. · *.local;<local>',
        },
      }),
      getNetworkInfo: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          connected: true,
          tone: 'warn',
          stats: { adapter: 'Wi-Fi', speed: '866.7 Mbps', address: '192.168.1.24', gateway: '192.168.1.1' },
          rows: [
            { id: 'adapter', label: 'adapter', detail: 'wi-fi · Realtek 8821CE Wireless LAN 802.11ac PCI-E NIC · up.', state: '866.7 Mbps', warn: false },
            { id: 'address', label: 'address', detail: '192.168.1.24/24 · set by the router.', state: 'dhcp', warn: false },
            { id: 'dns', label: 'dns', detail: 'the servers that turn names into addresses.', state: '192.168.1.1, 1.1.1.1', warn: false },
            { id: 'profile', label: 'network profile', detail: 'private network · other devices on this network can see this pc.', state: 'private', warn: false },
            { id: 'wifi', label: 'wi-fi', detail: 'connected to HomeNet · signal 28% (weak).', state: '28%', warn: true },
          ],
          summary: 'wi-fi · 866.7 Mbps · 192.168.1.24 · gateway 192.168.1.1 · dns 192.168.1.1, 1.1.1.1 · signal 28% (weak).',
          detail: 'read from the Windows network settings · read-only. nothing is changed.',
          text: 'Ezuryseth network\nwi-fi · 866.7 Mbps · 192.168.1.24 · gateway 192.168.1.1 · dns 192.168.1.1, 1.1.1.1 · signal 28% (weak).\nread from the Windows network settings · read-only. nothing is changed.\nadapter · wi-fi · Realtek 8821CE Wireless LAN 802.11ac PCI-E NIC · up. · 866.7 Mbps\naddress · 192.168.1.24/24 · set by the router. · dhcp\ndns · the servers that turn names into addresses. · 192.168.1.1, 1.1.1.1\nnetwork profile · private network · other devices on this network can see this pc. · private\nwi-fi · connected to HomeNet · signal 28% (weak). · 28%',
        },
      }),
      getPageFile: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          tone: 'ok',
          stats: { size: '48 GB', inUse: '3.7 GB', peak: '13.6 GB', managed: 'custom' },
          rows: [
            { id: 'pagefile', label: 'page file', detail: 'C:\\pagefile.sys · the hidden file windows uses when ram is full.', state: '48 GB', warn: false },
            { id: 'inuse', label: 'in use', detail: '3.7 GB of 48 GB in use right now.', state: '8%', warn: false },
            { id: 'peak', label: 'peak', detail: 'the most the page file has used since the last start.', state: '13.6 GB', warn: false },
            { id: 'managed', label: 'managed by', detail: 'a custom size is set in windows: 48 GB to 96 GB.', state: 'custom', warn: false },
          ],
          summary: 'page file 48 GB · 3.7 GB in use · peak 13.6 GB · custom size from 48 GB to 96 GB.',
          detail: 'read from the Windows page file settings · read-only. nothing is changed.',
          text: 'Ezuryseth page file\npage file 48 GB · 3.7 GB in use · peak 13.6 GB · custom size from 48 GB to 96 GB.\nread from the Windows page file settings · read-only. nothing is changed.\npage file · C:\\pagefile.sys · the hidden file windows uses when ram is full. · 48 GB\nin use · 3.7 GB of 48 GB in use right now. · 8%\npeak · the most the page file has used since the last start. · 13.6 GB\nmanaged by · a custom size is set in windows: 48 GB to 96 GB. · custom',
        },
      }),
      getSharingCheck: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          tone: 'warn',
          stats: { remote: 'on', shares: '1', smb1: 'on', status: 'check' },
          rows: [
            { id: 'remote', label: 'remote desktop', detail: 'remote desktop is on · other devices can sign in to this pc with a password.', state: 'on', warn: true },
            { id: 'shares', label: 'shared folders', detail: '1 folder is shared: Documents.', state: '1', warn: true },
            { id: 'smb1', label: 'smb1', detail: 'the old smb1 file sharing is on. windows recommends leaving it off.', state: 'on', warn: true },
          ],
          summary: 'remote desktop is on · 1 shared folder: Documents · smb1 is on.',
          detail: 'read from the Windows sharing settings · read-only. nothing is changed.',
          text: 'Ezuryseth sharing\nremote desktop is on · 1 shared folder: Documents · smb1 is on.\nread from the Windows sharing settings · read-only. nothing is changed.\nremote desktop · remote desktop is on · other devices can sign in to this pc with a password. · on\nshared folders · 1 folder is shared: Documents. · 1\nsmb1 · the old smb1 file sharing is on. windows recommends leaving it off. · on',
        },
      }),
      getSleepCheck: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          tone: 'warn',
          stats: { sleep: 's3', hibernate: 'off', fastStartup: 'off', wakeTimers: 'on', status: 'check' },
          rows: [
            { id: 'states', label: 'sleep states', detail: 'standby (s3) is available · modern standby (s0) is not supported.', state: 's3', warn: false },
            { id: 'hibernate', label: 'hibernate', detail: 'hibernation is off · the hibernation file is not on the disk.', state: 'off', warn: false },
            { id: 'faststartup', label: 'fast startup', detail: 'fast startup is off · windows does a full start every time.', state: 'off', warn: false },
            { id: 'sleepafter', label: 'sleep after', detail: 'the pc never sleeps on its own.', state: 'never', warn: false },
            { id: 'waketimers', label: 'wake timers', detail: 'wake timers are on · apps and windows can wake this pc from sleep.', state: 'on', warn: true },
            { id: 'wakedevices', label: 'wake devices', detail: '8 devices can wake this pc: HID Keyboard Device (001), HID-compliant mouse (004), HID Keyboard Device (021) and 5 more.', state: '8', warn: false },
          ],
          summary: 'sleep s3 · hibernate off · fast startup off · wake timers on.',
          detail: 'read from the Windows sleep settings · read-only. nothing is changed.',
          text: 'Ezuryseth sleep\nsleep s3 · hibernate off · fast startup off · wake timers on.\nread from the Windows sleep settings · read-only. nothing is changed.\nsleep states · standby (s3) is available · modern standby (s0) is not supported. · s3\nhibernate · hibernation is off · the hibernation file is not on the disk. · off\nfast startup · fast startup is off · windows does a full start every time. · off\nsleep after · the pc never sleeps on its own. · never\nwake timers · wake timers are on · apps and windows can wake this pc from sleep. · on\nwake devices · 8 devices can wake this pc: HID Keyboard Device (001), HID-compliant mouse (004), HID Keyboard Device (021) and 5 more. · 8',
        },
      }),
      getTimeCheck: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          tone: 'ok',
          stats: { timeZone: 'utc-06:00', daylight: 'on', sync: 'ntp', server: '0.pool.ntp.org', status: 'clean' },
          rows: [
            { id: 'timezone', label: 'time zone', detail: 'the clock is set to central standard time (utc-06:00).', state: 'utc-06:00', warn: false },
            { id: 'daylight', label: 'daylight saving', detail: 'daylight saving is on · the clock moves one hour in spring and fall.', state: 'on', warn: false },
            { id: 'sync', label: 'time sync', detail: 'time sync is on · windows sets the clock from the time server.', state: 'ntp', warn: false },
            { id: 'server', label: 'time server', detail: '4 servers: 0.pool.ntp.org, 1.pool.ntp.org, 2.pool.ntp.org and 1 more.', state: '4', warn: false },
            { id: 'service', label: 'time service', detail: 'the windows time service starts on demand.', state: 'demand', warn: false },
            { id: 'bios', label: 'bios clock', detail: 'the bios clock uses local time.', state: 'off', warn: false },
          ],
          summary: 'time zone utc-06:00 central standard time · daylight saving on · time sync ntp · server 0.pool.ntp.org.',
          detail: 'read from the Windows time settings · read-only. nothing is changed.',
          text: 'Ezuryseth time\ntime zone utc-06:00 central standard time · daylight saving on · time sync ntp · server 0.pool.ntp.org.\nread from the Windows time settings · read-only. nothing is changed.\ntime zone · the clock is set to central standard time (utc-06:00). · utc-06:00\ndaylight saving · daylight saving is on · the clock moves one hour in spring and fall. · on\ntime sync · time sync is on · windows sets the clock from the time server. · ntp\ntime server · 4 servers: 0.pool.ntp.org, 1.pool.ntp.org, 2.pool.ntp.org and 1 more. · 4\ntime service · the windows time service starts on demand. · demand\nbios clock · the bios clock uses local time. · off',
        },
      }),
      getCrashDumpCheck: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          tone: 'ok',
          stats: { dumpType: 'small', autoRestart: 'on', minidumps: '0', dumpFile: 'none', status: 'clean' },
          rows: [
            { id: 'type', label: 'dump type', detail: 'windows saves a small memory dump when the pc blue screens.', state: 'small', warn: false },
            { id: 'restart', label: 'auto restart', detail: 'the pc restarts by itself after a blue screen.', state: 'on', warn: false },
            { id: 'minidumps', label: 'minidumps', detail: 'no minidump is saved in c:\\windows\\minidump yet.', state: '0', warn: false },
            { id: 'dumpfile', label: 'dump file', detail: 'the full dump goes to c:\\windows\\memory.dmp · not there yet.', state: 'none', warn: false },
            { id: 'overwrite', label: 'overwrite', detail: 'a new dump replaces the old one.', state: 'on', warn: false },
          ],
          summary: 'crash dump small · auto restart on · 0 minidumps · dump file none.',
          detail: 'read from the Windows crash dump settings · read-only. nothing is changed.',
          text: 'Ezuryseth crash dump\ncrash dump small · auto restart on · 0 minidumps · dump file none.\nread from the Windows crash dump settings · read-only. nothing is changed.\ndump type · windows saves a small memory dump when the pc blue screens. · small\nauto restart · the pc restarts by itself after a blue screen. · on\nminidumps · no minidump is saved in c:\\windows\\minidump yet. · 0\ndump file · the full dump goes to c:\\windows\\memory.dmp · not there yet. · none\noverwrite · a new dump replaces the old one. · on',
        },
      }),
      getPowerCheck: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          tone: 'warn',
          stats: { plan: 'ultimate performance', displayOff: 'never', cpuMax: '100%', usbSuspend: 'off', status: 'check' },
          rows: [
            { id: 'plan', label: 'power plan', detail: 'ultimate performance is the active power plan.', state: 'ultimate performance', warn: false },
            { id: 'displayoff', label: 'display off', detail: 'the screen never turns off by itself.', state: 'never', warn: true },
            { id: 'diskoff', label: 'disk off', detail: 'the hard disk never turns off by itself.', state: 'never', warn: false },
            { id: 'cpumax', label: 'cpu max', detail: 'the cpu can use up to 100% on ac and battery.', state: '100%', warn: false },
            { id: 'cpumin', label: 'cpu min', detail: 'the cpu stays at 100% on ac · it never slows down.', state: '100%', warn: true },
            { id: 'usb', label: 'usb suspend', detail: 'usb devices stay awake on ac and can sleep on battery.', state: 'off', warn: false },
            { id: 'pcie', label: 'pcie link', detail: 'pcie link power management is off on ac and maximum on battery.', state: 'off', warn: false },
          ],
          summary: 'power plan ultimate performance · display off never · cpu max 100% · usb suspend off.',
          detail: 'read from the Windows power settings · read-only. nothing is changed.',
          text: 'Ezuryseth power\npower plan ultimate performance · display off never · cpu max 100% · usb suspend off.\nread from the Windows power settings · read-only. nothing is changed.\npower plan · ultimate performance is the active power plan. · ultimate performance\ndisplay off · the screen never turns off by itself. · never\ndisk off · the hard disk never turns off by itself. · never\ncpu max · the cpu can use up to 100% on ac and battery. · 100%\ncpu min · the cpu stays at 100% on ac · it never slows down. · 100%\nusb suspend · usb devices stay awake on ac and can sleep on battery. · off\npcie link · pcie link power management is off on ac and maximum on battery. · off',
        },
      }),
      getPrivacyCheck: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          tone: 'ok',
          stats: { telemetry: 'security', ads: 'off', activity: 'off', location: 'off', status: 'clean' },
          rows: [
            { id: 'telemetry', label: 'telemetry', detail: 'windows sends security data only · the lowest level.', state: 'security', warn: false },
            { id: 'ads', label: 'advertising id', detail: 'apps cannot use an advertising id for ads.', state: 'off', warn: false },
            { id: 'activity', label: 'activity history', detail: 'windows does not publish your activity to the timeline.', state: 'off', warn: false },
            { id: 'location', label: 'location', detail: 'apps cannot use the location.', state: 'off', warn: false },
            { id: 'tailored', label: 'tailored experiences', detail: 'windows does not use your diagnostic data for tailored tips and ads.', state: 'off', warn: false },
            { id: 'suggested', label: 'suggested apps', detail: 'windows does not install suggested apps on its own.', state: 'off', warn: false },
          ],
          summary: 'telemetry security · advertising id off · activity history off · location off.',
          detail: 'read from the Windows privacy settings · read-only. nothing is changed.',
          text: 'Ezuryseth privacy\ntelemetry security · advertising id off · activity history off · location off.\nread from the Windows privacy settings · read-only. nothing is changed.\ntelemetry · windows sends security data only · the lowest level. · security\nadvertising id · apps cannot use an advertising id for ads. · off\nactivity history · windows does not publish your activity to the timeline. · off\nlocation · apps cannot use the location. · off\ntailored experiences · windows does not use your diagnostic data for tailored tips and ads. · off\nsuggested apps · windows does not install suggested apps on its own. · off',
        },
      }),
      getDefenderCheck: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          tone: 'warn',
          stats: { realTime: 'off', signatures: '1 day ago', exclusions: '52', lastScan: 'today', status: 'check' },
          rows: [
            { id: 'realtime', label: 'real-time protection', detail: 'real-time protection is off · windows is not checking files as they open.', state: 'off', warn: true },
            { id: 'signatures', label: 'signatures', detail: 'signatures 1.467.132.0 · updated 1 day ago.', state: '1 day ago', warn: false },
            { id: 'quickscan', label: 'last quick scan', detail: 'the last quick scan ended today.', state: 'today', warn: false },
            { id: 'fullscan', label: 'last full scan', detail: 'no full scan is on record.', state: 'never', warn: false },
            { id: 'exclusions', label: 'exclusions', detail: '52 items are excluded from Defender: 21 folders, 1 extension, 29 processes and 1 address.', state: '52', warn: true },
            { id: 'pua', label: 'pua protection', detail: 'pua protection is off · windows does not block potentially unwanted apps.', state: 'off', warn: true },
            { id: 'tamper', label: 'tamper protection', detail: 'tamper protection is off · apps can change the Defender settings.', state: 'off', warn: true },
          ],
          summary: 'real-time off · signatures 1 day ago · 52 exclusions · last scan today.',
          detail: 'read from the Windows Defender status · read-only. nothing is changed.',
          text: 'Ezuryseth defender\nreal-time off · signatures 1 day ago · 52 exclusions · last scan today.\nread from the Windows Defender status · read-only. nothing is changed.\nreal-time protection · real-time protection is off · windows is not checking files as they open. · off\nsignatures · signatures 1.467.132.0 · updated 1 day ago. · 1 day ago\nlast quick scan · the last quick scan ended today. · today\nlast full scan · no full scan is on record. · never\nexclusions · 52 items are excluded from Defender: 21 folders, 1 extension, 29 processes and 1 address. · 52\npua protection · pua protection is off · windows does not block potentially unwanted apps. · off\ntamper protection · tamper protection is off · apps can change the Defender settings. · off',
        },
      }),
      getServicesCheck: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          tone: 'ok',
          stats: { running: '5', stopped: '4', disabled: '3', automatic: '5', status: 'clean' },
          rows: [
            { id: 'update', label: 'windows update', detail: 'stopped · starts automatically. keeps windows and defender up to date.', state: 'stopped', warn: false },
            { id: 'bits', label: 'background transfers', detail: 'stopped · starts on demand. downloads updates in the background.', state: 'stopped', warn: false },
            { id: 'delivery', label: 'delivery optimization', detail: 'running · starts on demand. shares update files with other pcs.', state: 'running', warn: false },
            { id: 'spooler', label: 'print spooler', detail: 'stopped · starts on demand. sends print jobs to your printers.', state: 'stopped', warn: false },
            { id: 'search', label: 'windows search', detail: 'disabled · does not start. indexes files for search.', state: 'disabled', warn: false },
            { id: 'sysmain', label: 'sysmain', detail: 'disabled · does not start. preloads apps into memory.', state: 'disabled', warn: false },
            { id: 'audio', label: 'windows audio', detail: 'running · starts automatically. plays sound on this pc.', state: 'running', warn: false },
            { id: 'time', label: 'windows time', detail: 'stopped · starts on demand. keeps the clock in sync.', state: 'stopped', warn: false },
            { id: 'dns', label: 'dns client', detail: 'running · starts automatically. looks up web addresses.', state: 'running', warn: false },
            { id: 'firewall', label: 'windows firewall', detail: 'running · starts automatically. blocks unwanted network traffic.', state: 'running', warn: false },
            { id: 'eventlog', label: 'windows event log', detail: 'running · starts automatically. records system events.', state: 'running', warn: false },
            { id: 'telemetry', label: 'telemetry', detail: 'disabled · does not start. sends usage data to microsoft.', state: 'disabled', warn: false },
          ],
          summary: '5 running · 4 stopped · 3 disabled.',
          detail: 'read from the Windows services · read-only. nothing is changed.',
          text: 'Ezuryseth services\n5 running · 4 stopped · 3 disabled.\nread from the Windows services · read-only. nothing is changed.\nwindows update · stopped · starts automatically. keeps windows and defender up to date. · stopped\nbackground transfers · stopped · starts on demand. downloads updates in the background. · stopped\ndelivery optimization · running · starts on demand. shares update files with other pcs. · running\nprint spooler · stopped · starts on demand. sends print jobs to your printers. · stopped\nwindows search · disabled · does not start. indexes files for search. · disabled\nsysmain · disabled · does not start. preloads apps into memory. · disabled\nwindows audio · running · starts automatically. plays sound on this pc. · running\nwindows time · stopped · starts on demand. keeps the clock in sync. · stopped\ndns client · running · starts automatically. looks up web addresses. · running\nwindows firewall · running · starts automatically. blocks unwanted network traffic. · running\nwindows event log · running · starts automatically. records system events. · running\ntelemetry · disabled · does not start. sends usage data to microsoft. · disabled',
        },
      }),
      getPathCheck: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          tone: 'warn',
          stats: { user: '6', machine: '5', missing: '2', duplicates: '1', status: 'check' },
          rows: [
            { id: 'user', label: 'user path', detail: '6 entries \u00b7 1 missing.', state: 'check', warn: true },
            { id: 'machine', label: 'machine path', detail: '5 entries \u00b7 1 missing.', state: 'check', warn: true },
            { id: 'missing', label: 'missing folders', detail: 'C:\\Program Files\\My App; C:\\Gone\\Old', state: 'missing', warn: true },
            { id: 'duplicates', label: 'duplicates', detail: 'C:\\Tools\\bin (2\u00d7)', state: 'duplicate', warn: true },
            { id: 'quoted', label: 'quoted entries', detail: '"C:\\Program Files\\My App"', state: 'quoted', warn: true },
            { id: 'relative', label: 'relative entries', detail: 'bin', state: 'relative', warn: true },
            { id: 'unknown', label: 'unknown variables', detail: '%NOPE%\\x', state: 'unknown', warn: true },
            { id: 'length', label: 'path length', detail: '1,234 chars \u00b7 under the 2,047 limit.', state: 'ok', warn: false },
          ],
          summary: '6 user entries \u00b7 5 machine entries \u00b7 2 missing \u00b7 1 duplicate \u00b7 1 quoted \u00b7 1 relative \u00b7 1 unknown variable.',
          detail: 'read from the user and machine PATH \u00b7 read-only. nothing is changed.',
          text: 'Ezuryseth path\n6 user entries \u00b7 5 machine entries \u00b7 2 missing \u00b7 1 duplicate \u00b7 1 quoted \u00b7 1 relative \u00b7 1 unknown variable.\nread from the user and machine PATH \u00b7 read-only. nothing is changed.\nuser path \u00b7 6 entries \u00b7 1 missing. \u00b7 check\nmachine path \u00b7 5 entries \u00b7 1 missing. \u00b7 check\nmissing folders \u00b7 C:\\Program Files\\My App; C:\\Gone\\Old \u00b7 missing\nduplicates \u00b7 C:\\Tools\\bin (2\u00d7) \u00b7 duplicate\nquoted entries \u00b7 "C:\\Program Files\\My App" \u00b7 quoted\nrelative entries \u00b7 bin \u00b7 relative\nunknown variables \u00b7 %NOPE%\\x \u00b7 unknown\npath length \u00b7 1,234 chars \u00b7 under the 2,047 limit. \u00b7 ok',
        },
      }),
      getFeaturesCheck: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          tone: 'warn',
          stats: { enabled: '16', legacy: '2', virtual: '0', media: '2', status: 'check' },
          rows: [
            { id: 'directplay', label: 'directplay', detail: 'the old game networking layer. only old games need it.', state: 'legacy', warn: true },
            { id: 'legacy', label: 'legacy components', detail: 'old directx and directplay parts. only old games need them.', state: 'legacy', warn: true },
            { id: 'media', label: 'media features', detail: 'plays media files and the legacy media player. 2 parts are on.', state: 'media', warn: false },
            { id: 'netfx3', label: '.net framework 3.5', detail: 'runs older .net apps.', state: 'on', warn: false },
            { id: 'netfx4', label: '.net framework 4.8', detail: 'runs modern .net framework apps.', state: 'on', warn: false },
            { id: 'camera', label: 'camera', detail: 'lets apps use the camera.', state: 'on', warn: false },
            { id: 'printing', label: 'printing features', detail: 'print to pdf, xps and shared printers. 3 parts are on.', state: 'on', warn: false },
            { id: 'msrdc', label: 'remote differential compression', detail: 'syncs changed file blocks over the network.', state: 'on', warn: false },
            { id: 'smbdirect', label: 'smb direct', detail: 'moves files over smb with rdma.', state: 'on', warn: false },
            { id: 'wcf', label: 'wcf services', detail: 'runs wcf services for .net apps. 2 parts are on.', state: 'on', warn: false },
            { id: 'search', label: 'windows search', detail: 'indexes files for search.', state: 'on', warn: false },
            { id: 'workfolders', label: 'work folders client', detail: 'syncs work files with a server.', state: 'on', warn: false },
          ],
          summary: '16 features on \u00b7 2 legacy \u00b7 0 virtual \u00b7 2 media.',
          detail: 'read from the Windows optional features \u00b7 read-only. nothing is changed.',
          text: 'Ezuryseth features\n16 features on \u00b7 2 legacy \u00b7 0 virtual \u00b7 2 media.\nread from the Windows optional features \u00b7 read-only. nothing is changed.\ndirectplay \u00b7 the old game networking layer. only old games need it. \u00b7 legacy\nlegacy components \u00b7 old directx and directplay parts. only old games need them. \u00b7 legacy\nmedia features \u00b7 plays media files and the legacy media player. 2 parts are on. \u00b7 media\n.net framework 3.5 \u00b7 runs older .net apps. \u00b7 on\n.net framework 4.8 \u00b7 runs modern .net framework apps. \u00b7 on\ncamera \u00b7 lets apps use the camera. \u00b7 on\nprinting features \u00b7 print to pdf, xps and shared printers. 3 parts are on. \u00b7 on\nremote differential compression \u00b7 syncs changed file blocks over the network. \u00b7 on\nsmb direct \u00b7 moves files over smb with rdma. \u00b7 on\nwcf services \u00b7 runs wcf services for .net apps. 2 parts are on. \u00b7 on\nwindows search \u00b7 indexes files for search. \u00b7 on\nwork folders client \u00b7 syncs work files with a server. \u00b7 on',
        },
      }),
      getWifiProfiles: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          tone: 'warn',
          stats: { saved: '6', secure: '3', weak: '3', auto: '3', status: 'check' },
          rows: [
            { id: 'wifi:coffee shop', label: 'Coffee Shop', detail: 'open \u00b7 no password \u00b7 connects automatically.', state: 'open', warn: true },
            { id: 'wifi:old router', label: 'Old Router', detail: 'wep \u00b7 old and broken \u00b7 connects manually.', state: 'wep', warn: true },
            { id: 'wifi:cabin', label: 'Cabin', detail: 'old wpa \u00b7 uses tkip \u00b7 connects manually.', state: 'old wpa', warn: true },
            { id: 'wifi:home net', label: 'HomeNet', detail: 'wpa3-personal \u00b7 connects automatically.', state: 'secure', warn: false },
            { id: 'wifi:office guest', label: 'Office Guest', detail: 'wpa2-enterprise \u00b7 connects manually.', state: 'secure', warn: false },
            { id: 'wifi:studio 5g', label: 'Studio-5G', detail: 'wpa2-personal \u00b7 connects automatically.', state: 'secure', warn: false },
          ],
          summary: '6 saved networks \u00b7 3 secure \u00b7 3 weak \u00b7 3 auto connect.',
          detail: 'read from the saved Wi-Fi profiles \u00b7 read-only. nothing is changed.',
          text: 'Ezuryseth wi-fi profiles\n6 saved networks \u00b7 3 secure \u00b7 3 weak \u00b7 3 auto connect.\nread from the saved Wi-Fi profiles \u00b7 read-only. nothing is changed.\nCoffee Shop \u00b7 open \u00b7 no password \u00b7 connects automatically. \u00b7 open\nOld Router \u00b7 wep \u00b7 old and broken \u00b7 connects manually. \u00b7 wep\nCabin \u00b7 old wpa \u00b7 uses tkip \u00b7 connects manually. \u00b7 old wpa\nHomeNet \u00b7 wpa3-personal \u00b7 connects automatically. \u00b7 secure\nOffice Guest \u00b7 wpa2-enterprise \u00b7 connects manually. \u00b7 secure\nStudio-5G \u00b7 wpa2-personal \u00b7 connects automatically. \u00b7 secure',
        },
      }),
      getAccountsCheck: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          readable: true,
          tone: 'warn',
          stats: { accounts: '5', admins: '2', enabled: '4', risks: '1', status: 'check' },
          rows: [
            { id: 'account:administrator', label: 'Administrator', detail: 'built-in administrator \u00b7 password set 6 months ago \u00b7 last sign-in 1 day ago.', state: 'admin', warn: true },
            { id: 'account:robloxfix', label: 'RobloxFix', detail: 'administrator \u00b7 password set 5 months ago \u00b7 last sign-in 5 months ago.', state: 'admin', warn: false },
            { id: 'account:codexsandboxoffline', label: 'CodexSandboxOffline', detail: 'standard user \u00b7 password set 3 months ago \u00b7 last sign-in 3 months ago.', state: 'user', warn: false },
            { id: 'account:codexsandboxonline', label: 'CodexSandboxOnline', detail: 'standard user \u00b7 password set 3 months ago \u00b7 never signed in.', state: 'user', warn: false },
            { id: 'account:guest', label: 'Guest', detail: 'the guest account is off.', state: 'off', warn: false },
            { id: 'auto-sign-in', label: 'auto sign-in', detail: 'auto sign-in is off. windows asks for the password at start.', state: 'off', warn: false },
          ],
          summary: '5 local accounts \u00b7 4 enabled \u00b7 2 admins \u00b7 1 risk.',
          detail: 'read from the local user accounts and sign-in settings \u00b7 read-only. nothing is changed.',
          text: 'Ezuryseth accounts\n5 local accounts \u00b7 4 enabled \u00b7 2 admins \u00b7 1 risk.\nread from the local user accounts and sign-in settings \u00b7 read-only. nothing is changed.\nAdministrator \u00b7 built-in administrator \u00b7 password set 6 months ago \u00b7 last sign-in 1 day ago. \u00b7 admin\nRobloxFix \u00b7 administrator \u00b7 password set 5 months ago \u00b7 last sign-in 5 months ago. \u00b7 admin\nCodexSandboxOffline \u00b7 standard user \u00b7 password set 3 months ago \u00b7 last sign-in 3 months ago. \u00b7 user\nCodexSandboxOnline \u00b7 standard user \u00b7 password set 3 months ago \u00b7 never signed in. \u00b7 user\nGuest \u00b7 the guest account is off. \u00b7 off\nauto sign-in \u00b7 auto sign-in is off. windows asks for the password at start. \u00b7 off',
        },
      }),
      scanDuplicates: () => Promise.resolve({
        ok: true,
        data: {
          scanned: 1400,
          candidates: 14,
          hashed: 12,
          skipped: 6,
          truncated: false,
          totalGroups: 2,
          totalWasted: 3.2 * GB,
          groups: [
            {
              size: 1.6 * GB,
              wasted: 1.6 * GB,
              files: [
                { path: 'C:/Users/Alice/Downloads/backup.iso', name: 'backup.iso', size: 1.6 * GB },
                { path: 'C:/Users/Alice/Documents/backup copy.iso', name: 'backup copy.iso', size: 1.6 * GB },
              ],
            },
            {
              size: 800 * 1024 * 1024,
              wasted: 1.6 * GB,
              files: [
                { path: 'C:/Users/Alice/Desktop/clip.mp4', name: 'clip.mp4', size: 800 * 1024 * 1024 },
                { path: 'C:/Users/Alice/Downloads/clip-copy.mp4', name: 'clip-copy.mp4', size: 800 * 1024 * 1024 },
                { path: 'C:/Users/Alice/AppData/Local/Temp/clip-temp.mp4', name: 'clip-temp.mp4', size: 800 * 1024 * 1024 },
              ],
            },
          ],
        },
      }),
      scanLargeFiles: () => Promise.resolve({
        ok: true,
        data: {
          scanned: 1200,
          truncated: false,
          files: [
            { path: 'C:/Users/Alice/Downloads/backup.iso', name: 'backup.iso', size: 2147483648, ageDays: 10, modifiedAt: '2026-12-01T10:00:00.000Z' },
            { path: 'C:/Users/Alice/Downloads/old.zip', name: 'old.zip', size: 104857600, ageDays: 40, modifiedAt: '2026-11-01T10:00:00.000Z' },
            { path: 'C:/Users/Alice/Documents/thesis.pdf', name: 'thesis.pdf', size: 314572800, ageDays: 25, modifiedAt: '2026-11-15T10:00:00.000Z' },
            { path: 'C:/Users/Alice/Desktop/clip.mp4', name: 'clip.mp4', size: 1073741824, ageDays: 2, modifiedAt: '2026-12-14T10:00:00.000Z' },
            { path: 'C:/Users/Alice/AppData/Local/Temp/cache.bin', name: 'cache.bin', size: 52428800, ageDays: 30, modifiedAt: '2026-11-10T10:00:00.000Z' },
          ],
        },
      }),
      showLargeFile: () => Promise.resolve({ ok: true, data: null }),
      getHistory: () => Promise.resolve({
        ok: true,
        data: [
          { id: 'a', date: new Date().toISOString(), profileName: 'Standard optimization', freedBytes: 734003200, deletedFiles: 1240, failedFiles: 2, durationMs: 8400, status: 'ok' },
          { id: 'b', date: new Date(Date.now() - 86400000).toISOString(), profileName: 'Standard optimization', freedBytes: 125829120, deletedFiles: 300, failedFiles: 0, durationMs: 5000, status: 'ok' },
        ],
      }),
      getAgentStatus: () => Promise.resolve({
        ok: true,
        data: {
          hit_rate: 1,
          wins: 2,
          tries: 2,
          per_kind: {},
          blocked: [],
          last: { ts: '2026-12-29T21:30:00.000Z', kind: 'refresh_test_cache', context: 'npm test', score: 0.5, ok: true, detail: 'npm test: 868 pass · 4 skipped · 0 fail (872 tests)' },
          report_line: 'agent: refresh the test cache · hit rate 100% (2/2) · 0 blocked',
        },
      }),
      copyText: (text) => { window.__copied = text; return Promise.resolve({ ok: true }); },
      passDigest: () => Promise.resolve(''),
      onAutoStatus: () => () => {},
      onUpdateStatus: () => () => {},
      window: { minimize() {}, toggleMaximize() {}, close() {}, onState: () => () => {} },
    }, {
      get(target, key) {
        if (key in target) return target[key];
        return empty;
      },
    });
  };
}

async function main() {
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  fs.mkdirSync(OUT, { recursive: true });
  const server = await serve();
  const browser = await chromium.launch({
    headless: true,
    windowsHide: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    for (const size of SIZES) {
      const page = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), version);
      await page.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await page.waitForFunction(() => !document.querySelector('#optimizePcBtn')?.disabled);
      // The app scrolls inside .main; a full-page photo needs the column to
      // flow, or the shot stops at the first viewport.
      await page.addStyleTag({
        content: '.main{overflow:visible!important;height:auto!important;flex:none!important;max-height:none!important}'
          + 'body{height:auto!important;overflow:visible!important}',
      });
      await page.waitForTimeout(250);
      const layout = await page.evaluate(() => {
        const doc = document.documentElement;
        const over = [];
        for (const el of document.querySelectorAll('main, section, .card, header, .titlebar')) {
          const r = el.getBoundingClientRect();
          if (r.right > window.innerWidth + 1) over.push(`${el.tagName}.${el.className}:${Math.round(r.right)}`);
        }
        return { scrollWidth: doc.scrollWidth, height: doc.scrollHeight, over };
      });
      assert.equal(errors.length, 0, `${size.file}: page errors: ${errors.join('; ')}`);
      assert.ok(layout.scrollWidth <= size.width, `${size.file}: sideways scroll ${layout.scrollWidth} > ${size.width}`);
      assert.deepEqual(layout.over, [], `${size.file}: elements leave the viewport: ${layout.over.join(', ')}`);
      await page.screenshot({ path: path.join(OUT, size.file), fullPage: true });
      console.log(`render: ${size.file} · ${size.width}x${size.height} · page ${layout.height} px tall · no sideways scroll`);
      await page.close();
    }

    // The confirmation dialog carries the browser cache picks: one shot with
    // the dialog open shows them inside the frame, not clipped by the modal.
    const dialogPage = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const dialogErrors = [];
    dialogPage.on('pageerror', (error) => dialogErrors.push(error.message));
    await dialogPage.addInitScript(stubBridge(), version);
    await dialogPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await dialogPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
    await dialogPage.evaluate(() => document.querySelector('#quickDialog').showModal());
    await dialogPage.waitForSelector('#cachePicks', { state: 'visible' });
    await dialogPage.waitForTimeout(250);
    const dialogBox = await dialogPage.evaluate(() => {
      const box = (sel) => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      };
      return {
        dialog: box('#quickDialog'), picks: box('#cachePicks'),
        viewport: { width: window.innerWidth, height: window.innerHeight },
        chips: document.querySelectorAll('#cachePicks [data-cache-pick]').length,
      };
    });
    assert.equal(dialogErrors.length, 0, `dialog render: page errors: ${dialogErrors.join('; ')}`);
    assert.equal(dialogBox.chips, 4, 'dialog render: the four browser chips are in the dialog');
    assert.ok(dialogBox.dialog.left >= 0 && dialogBox.dialog.right <= dialogBox.viewport.width
      && dialogBox.dialog.top >= 0 && dialogBox.dialog.bottom <= dialogBox.viewport.height,
    `dialog render: the dialog leaves the viewport: ${JSON.stringify(dialogBox.dialog)}`);
    assert.ok(dialogBox.picks.left >= dialogBox.dialog.left && dialogBox.picks.right <= dialogBox.dialog.right
      && dialogBox.picks.top >= dialogBox.dialog.top && dialogBox.picks.bottom <= dialogBox.dialog.bottom,
    'dialog render: the cache picks leave the dialog');
    await dialogPage.screenshot({ path: path.join(OUT, 'ezuryseth-dialog-1366x768.png') });
    console.log('render: ezuryseth-dialog-1366x768.png · dialog with the browser cache picks inside the viewport');
    await dialogPage.close();

    // The saved pass dialog opens from a recent pass row: one shot shows the
    // facts, the copyable line and the buttons inside the frame.
    const passPage = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const passErrors = [];
    passPage.on('pageerror', (error) => passErrors.push(error.message));
    await passPage.addInitScript(stubBridge(), version);
    await passPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await passPage.waitForSelector('#passRecentList .pass-recent-row');
    await passPage.locator('#passRecentList .pass-recent-row').first().click();
    await passPage.waitForSelector('#passDetail[open]');
    await passPage.waitForTimeout(220);
    const passBox = await passPage.evaluate(() => {
      const box = (sel) => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      };
      return {
        dialog: box('#passDetail'), line: box('#passDetailLine'),
        viewport: { width: window.innerWidth, height: window.innerHeight },
        facts: document.querySelectorAll('#passDetailFacts > div').length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    assert.equal(passErrors.length, 0, `pass dialog render: page errors: ${passErrors.join('; ')}`);
    assert.equal(passBox.facts, 7, 'pass dialog render: seven fact rows');
    assert.ok(passBox.dialog.left >= 0 && passBox.dialog.right <= passBox.viewport.width
      && passBox.dialog.top >= 0 && passBox.dialog.bottom <= passBox.viewport.height,
    `pass dialog render: the dialog leaves the viewport: ${JSON.stringify(passBox.dialog)}`);
    assert.ok(passBox.line.left >= passBox.dialog.left && passBox.line.right <= passBox.dialog.right
      && passBox.line.bottom <= passBox.dialog.bottom,
    'pass dialog render: the copyable line leaves the dialog');
    assert.equal(passBox.overflow, 0, 'pass dialog render: no sideways scroll');
    await passPage.screenshot({ path: path.join(OUT, 'ezuryseth-pass-detail-1366x768.png') });
    console.log('render: ezuryseth-pass-detail-1366x768.png · saved pass dialog inside the viewport');
    await passPage.close();

    // The update popover opens over the page from the header pill: it must
    // stay inside the viewport at 1366 and show the short changelog.
    const popPage = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const popErrors = [];
    popPage.on('pageerror', (error) => popErrors.push(error.message));
    // The pill only shows when a newer release exists, so this page stubs one.
    await popPage.addInitScript(stubBridge(), {
      version,
      updateState: {
        state: 'available', currentVersion: version, version: version, percent: 0,
        message: `Version ${version} is available.`,
        notes: 'Ports summary line · Simple and Advanced views',
        notesList: ['Ports summary line', 'Simple and Advanced views'],
        canCheck: false, canDownload: true, canInstall: false,
      },
    });
    await popPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await popPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
    await popPage.waitForFunction((v) => document.querySelector('#updatePillLabel')?.textContent === `v${v} ready`, version);
    await popPage.click('#updatePill');
    await popPage.waitForSelector('#updatePop', { state: 'visible' });
    await popPage.waitForTimeout(220);
    const popBox = await popPage.evaluate(() => {
      const r = document.querySelector('#updatePop').getBoundingClientRect();
      return {
        box: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
        viewport: { width: window.innerWidth, height: window.innerHeight },
        bullets: document.querySelectorAll('#updatePopNotes li').length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    assert.equal(popErrors.length, 0, `popover render: page errors: ${popErrors.join('; ')}`);
    assert.ok(popBox.bullets >= 1, 'popover render: the short changelog is visible');
    assert.ok(popBox.box.left >= 0 && popBox.box.right <= popBox.viewport.width
      && popBox.box.top >= 0 && popBox.box.bottom <= popBox.viewport.height,
    `popover render: the popover leaves the viewport: ${JSON.stringify(popBox.box)}`);
    assert.equal(popBox.overflow, 0, 'popover render: no sideways scroll');
    await popPage.screenshot({ path: path.join(OUT, 'ezuryseth-update-pop-1366x768.png') });
    console.log('render: ezuryseth-update-pop-1366x768.png · update popover inside the viewport with the short changelog');
    await popPage.close();

    // The RGB skin keeps the dark surfaces and moves the accent hue: the
    // render documents the skin and checks the hue animation is alive.
    const rgbPage = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const rgbErrors = [];
    rgbPage.on('pageerror', (error) => rgbErrors.push(error.message));
    await rgbPage.addInitScript(stubBridge(), version);
    await rgbPage.emulateMedia({ reducedMotion: 'no-preference' });
    await rgbPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await rgbPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
    await rgbPage.click('#themeToggle');
    const rgbState = await rgbPage.evaluate(async () => {
      const style = getComputedStyle(document.documentElement);
      const first = style.getPropertyValue('--lime').trim();
      await new Promise((resolve) => setTimeout(resolve, 700));
      const second = getComputedStyle(document.documentElement).getPropertyValue('--lime').trim();
      return { theme: document.documentElement.dataset.theme, animation: style.animationName, first, second };
    });
    assert.equal(rgbErrors.length, 0, `rgb render: page errors: ${rgbErrors.join('; ')}`);
    assert.equal(rgbState.theme, 'rgb');
    assert.ok(rgbState.animation.includes('ez-rgb-hue'), `rgb render: hue animation is not running (${rgbState.animation})`);
    assert.notEqual(rgbState.first, rgbState.second, 'rgb render: hue did not move');
    await rgbPage.screenshot({ path: path.join(OUT, 'ezuryseth-rgb-1366x768.png') });
    console.log('render: ezuryseth-rgb-1366x768.png · rgb skin with a moving hue');
    await rgbPage.close();

    // Themes panel and installed programs: open Advanced, pick rgb, scan the
    // read-only program list and keep both cards inside the frame at four sizes.
    for (const size of [
      { width: 1366, height: 768, file: 'ezuryseth-themes-1366x768.png' },
      { width: 1280, height: 800, file: 'ezuryseth-themes-1280x800.png' },
      { width: 1024, height: 768, file: 'ezuryseth-themes-1024x768.png' },
      { width: 390, height: 844, file: 'ezuryseth-themes-390x844.png' },
    ]) {
      const themePage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const themeErrors = [];
      themePage.on('pageerror', (error) => themeErrors.push(error.message));
      await themePage.addInitScript(stubBridge(), version);
      await themePage.emulateMedia({ reducedMotion: 'no-preference' });
      await themePage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await themePage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await themePage.locator('#modeToggle').click();
      await themePage.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
      await themePage.locator('#advancedPanel summary').click();
      await themePage.waitForSelector('#advancedPanel[open] #installedAppsScan');
      await themePage.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
      await themePage.locator('#themePicks button[data-theme-pick="rgb"]').click();
      await themePage.waitForFunction(() => document.documentElement.dataset.theme === 'rgb');
      await themePage.locator('#installedAppsScan').click();
      await themePage.waitForSelector('#installedAppsList .installed-app-row');
      const themeLayout = await themePage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          theme: box('#themePanel'),
          apps: box('#installedAppsTool'),
          width: window.innerWidth,
          rows: document.querySelectorAll('#installedAppsList .installed-app-row').length,
          animation: getComputedStyle(document.querySelector('.theme-strip-track')).animationName,
        };
      });
      assert.equal(themeErrors.length, 0, `${size.file}: page errors: ${themeErrors.join('; ')}`);
      assert.equal(themeLayout.rows, 3, `${size.file}: the three program rows are listed`);
      assert.ok(themeLayout.animation.includes('ez-theme-strip'), `${size.file}: rgb strip is not running`);
      assert.ok(themeLayout.overflow <= 0, `${size.file}: sideways scroll ${themeLayout.overflow}`);
      assert.ok(themeLayout.theme.right <= themeLayout.width, `${size.file}: theme panel leaves the window`);
      assert.ok(themeLayout.apps.right <= themeLayout.width, `${size.file}: program card leaves the window`);
      await themePage.waitForTimeout(220);
      await themePage.locator('#themePanel').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · themes panel with the rgb skin inside the frame`);
      await themePage.close();
    }

    // Setup history trend: open Check my setup, run a second check and keep the
    // two flat bars, summary and clear button in frame at desktop and phone sizes.
    for (const size of [
      { width: 1366, height: 768, file: 'ezuryseth-setup-history-1366x768.png' },
      { width: 1280, height: 800, file: 'ezuryseth-setup-history-1280x800.png' },
      { width: 1024, height: 768, file: 'ezuryseth-setup-history-1024x768.png' },
      { width: 390, height: 844, file: 'ezuryseth-setup-history-390x844.png' },
    ]) {
      const historyPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const historyErrors = [];
      historyPage.on('pageerror', (error) => historyErrors.push(error.message));
      await historyPage.addInitScript(stubBridge(), version);
      await historyPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await historyPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await historyPage.click('#doctorOpen');
      await historyPage.waitForSelector('#doctorPanel:not([hidden]) .doctor-history-bar');
      await historyPage.click('#doctorRun');
      await historyPage.waitForFunction(() => document.querySelectorAll('.doctor-history-bar').length === 2);
      const historyLayout = await historyPage.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        bars: document.querySelectorAll('.doctor-history-bar').length,
        summary: document.querySelector('#doctorHistorySummary')?.textContent || '',
        clearVisible: !!document.querySelector('#doctorHistoryClear')?.getClientRects().length,
        line: document.querySelector('#doctorLine')?.textContent || '',
        lineVisible: !!document.querySelector('#doctorCopyLine')?.getClientRects().length,
        compareVisible: !!document.querySelector('#doctorCompare')?.getClientRects().length,
        compare: document.querySelector('#doctorCompareSummary')?.textContent || '',
        windowsRow: document.querySelector('#doctorRows')?.textContent || '',
      }));
      assert.equal(historyErrors.length, 0, `${size.file}: page errors: ${historyErrors.join('; ')}`);
      assert.equal(historyLayout.bars, 2, `${size.file}: two history bars`);
      assert.match(historyLayout.summary, /^last 2 checks/, `${size.file}: history summary`);
      assert.equal(historyLayout.clearVisible, true, `${size.file}: clear button is visible`);
      assert.match(historyLayout.line, /^ezuryseth setup · /, `${size.file}: setup summary line`);
      assert.equal(historyLayout.lineVisible, true, `${size.file}: copy line is visible`);
      assert.equal(historyLayout.compareVisible, true, `${size.file}: compare section is visible`);
      assert.match(historyLayout.compare, /unchanged/, `${size.file}: compare summary`);
      assert.match(historyLayout.windowsRow, /Windows 11 25H2/, `${size.file}: the Windows build row is in the panel`);
      assert.match(historyLayout.windowsRow, /Healthy: the C drive is an SSD/, `${size.file}: the drive health row is in the panel`);
      assert.ok(historyLayout.overflow <= 0, `${size.file}: sideways scroll ${historyLayout.overflow}`);
      await historyPage.waitForTimeout(2600);
      await historyPage.locator('#doctorPanel').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · setup history trend inside the panel`);
      await historyPage.close();
    }

    // Round 71: the setup panel names startup apps and offers the HTML export,
    // and the large files card keeps its folder chips, sort and count in frame.
    for (const size of [
      { width: 1366, height: 768, file: 'ezuryseth-setup-html-1366x768.png' },
      { width: 1280, height: 800, file: 'ezuryseth-setup-html-1280x800.png' },
      { width: 1024, height: 768, file: 'ezuryseth-setup-html-1024x768.png' },
      { width: 390, height: 844, file: 'ezuryseth-setup-html-390x844.png' },
    ]) {
      const setupPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const setupErrors = [];
      setupPage.on('pageerror', (error) => setupErrors.push(error.message));
      await setupPage.addInitScript(stubBridge(), version);
      await setupPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await setupPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await setupPage.click('#doctorOpen');
      await setupPage.waitForSelector('#doctorStartup:not([hidden])');
      await setupPage.locator('#doctorStartup summary').click();
      await setupPage.waitForSelector('#doctorStartup[open] #doctorStartupList li', { state: 'visible' });
      const setupLayout = await setupPage.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        htmlButton: !!document.querySelector('#doctorSaveHtml')?.getClientRects().length,
        startup: document.querySelector('#doctorStartupSummary')?.textContent || '',
        items: document.querySelectorAll('#doctorStartupList li').length,
      }));
      assert.equal(setupErrors.length, 0, `${size.file}: page errors: ${setupErrors.join('; ')}`);
      assert.equal(setupLayout.htmlButton, true, `${size.file}: save html is visible`);
      assert.match(setupLayout.startup, /^2 enabled · 1 disabled/, `${size.file}: startup summary`);
      assert.equal(setupLayout.items, 3, `${size.file}: startup list`);
      assert.ok(setupLayout.overflow <= 0, `${size.file}: sideways scroll ${setupLayout.overflow}`);
      await setupPage.waitForTimeout(1800);
      await setupPage.locator('#doctorPanel').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · setup html export and startup detail inside the panel`);
      await setupPage.close();
    }

    for (const size of [
      { width: 1366, height: 768, file: 'ezuryseth-large-files-1366x768.png' },
      { width: 390, height: 844, file: 'ezuryseth-large-files-390x844.png' },
    ]) {
      const filesPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const filesErrors = [];
      filesPage.on('pageerror', (error) => filesErrors.push(error.message));
      await filesPage.addInitScript(stubBridge(), version);
      await filesPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await filesPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await filesPage.waitForSelector('#largeFilesScan');
      await filesPage.locator('#largeFilesScan').click();
      await filesPage.waitForSelector('#largeFilesList li');
      await filesPage.locator('#largeFilesAreas button[data-area="downloads"]').click();
      const filesLayout = await filesPage.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        rows: document.querySelectorAll('#largeFilesList li').length,
        chips: Array.from(document.querySelectorAll('#largeFilesAreas .large-file-chip')).map((chip) => chip.textContent),
        count: document.querySelector('#largeFilesCount')?.textContent || '',
        box: document.querySelector('#largeFiles')?.getBoundingClientRect(),
      }));
      assert.equal(filesErrors.length, 0, `${size.file}: page errors: ${filesErrors.join('; ')}`);
      assert.equal(filesLayout.rows, 2, `${size.file}: filtered rows`);
      assert.deepEqual(filesLayout.chips, ['all 5', 'downloads 2', 'documents 1', 'desktop 1', 'temp 1'], `${size.file}: chips`);
      assert.match(filesLayout.count, /^downloads · 2 of 5 files · sorted by largest$/, `${size.file}: count line`);
      assert.ok(filesLayout.box && filesLayout.box.left >= 0 && filesLayout.box.right <= size.width + 1, `${size.file}: card stays in frame`);
      assert.ok(filesLayout.overflow <= 0, `${size.file}: sideways scroll ${filesLayout.overflow}`);
      await filesPage.locator('#largeFiles').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · large files filter and sort inside the card`);
      await filesPage.close();
    }

    // Round 73: disk breakdown and skip folders in the storage card, at
    // 1920, 1440 and phone width.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-storage-breakdown-1920x1080.png', dupFile: 'ezuryseth-duplicate-files-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-storage-breakdown-1440x900.png', dupFile: 'ezuryseth-duplicate-files-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-storage-breakdown-390x844.png', dupFile: 'ezuryseth-duplicate-files-390x844.png' },
    ]) {
      const bdPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const bdErrors = [];
      bdPage.on('pageerror', (error) => bdErrors.push(error.message));
      await bdPage.addInitScript(stubBridge(), version);
      await bdPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await bdPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await bdPage.waitForSelector('#storageBreakdownScan');
      await bdPage.locator('#storageBreakdownScan').click();
      await bdPage.waitForSelector('#storageBreakdownBars:not([hidden]) .breakdown-row');
      const bdLayout = await bdPage.evaluate(() => {
        const card = document.querySelector('#storageCard')?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          rows: document.querySelectorAll('#storageBreakdownBars .breakdown-row').length,
          count: document.querySelector('#storageBreakdownCount')?.textContent || '',
          chips: document.querySelectorAll('#scanSkipChips .keep-chip').length,
          card: card ? { left: card.left, right: card.right } : null,
        };
      });
      assert.equal(bdErrors.length, 0, `${size.file}: page errors: ${bdErrors.join('; ')}`);
      assert.equal(bdLayout.rows, 7, `${size.file}: seven breakdown rows`);
      assert.ok(bdLayout.count.length > 0, `${size.file}: breakdown count line`);
      assert.equal(bdLayout.chips, 1, `${size.file}: saved skip chip is visible`);
      assert.ok(bdLayout.overflow <= 0, `${size.file}: sideways scroll ${bdLayout.overflow}`);
      assert.ok(bdLayout.card && bdLayout.card.left >= 0 && bdLayout.card.right <= size.width + 1, `${size.file}: storage card stays in frame`);
      await bdPage.waitForTimeout(240);
      await bdPage.locator('#storageCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · disk breakdown and skip folders inside the storage card`);
      await bdPage.waitForSelector('#storageDuplicatesScan');
      await bdPage.locator('#storageDuplicatesScan').click();
      await bdPage.waitForSelector('#storageDuplicatesList:not([hidden]) .duplicate-row');
      const dupLayout = await bdPage.evaluate(() => {
        const card = document.querySelector('#storageCard')?.getBoundingClientRect();
        const block = document.querySelector('#storageDuplicates')?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          rows: document.querySelectorAll('#storageDuplicatesList .duplicate-row').length,
          count: document.querySelector('#storageDuplicatesCount')?.textContent || '',
          delta: document.querySelector('#storageBreakdownDelta')?.textContent || '',
          card: card ? { left: card.left, right: card.right } : null,
          block: block ? { left: block.left, right: block.right } : null,
        };
      });
      assert.equal(bdErrors.length, 0, `${size.dupFile}: page errors: ${bdErrors.join('; ')}`);
      assert.equal(dupLayout.rows, 2, `${size.dupFile}: two duplicate groups`);
      assert.match(dupLayout.count, /^2 groups · .*wasted · hashed 12 files · 6 skipped$/);
      assert.match(dupLayout.delta, /^first saved scan/);
      assert.ok(dupLayout.overflow <= 0, `${size.dupFile}: sideways scroll ${dupLayout.overflow}`);
      assert.ok(dupLayout.card && dupLayout.card.left >= 0 && dupLayout.card.right <= size.width + 1, `${size.dupFile}: storage card stays in frame`);
      assert.ok(dupLayout.block && dupLayout.block.right <= size.width + 1, `${size.dupFile}: duplicates stay in frame`);
      await bdPage.waitForTimeout(240);
      await bdPage.locator('#storageDuplicates').screenshot({ path: path.join(OUT, size.dupFile) });
      console.log(`render: ${size.dupFile} · duplicate files and breakdown delta inside the storage card`);
      await bdPage.close();
    }

    // Round 75: listening ports card in Advanced & restore at 1920, 1440 and
    // phone width.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-ports-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-ports-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-ports-390x844.png' },
    ]) {
      const portPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const portErrors = [];
      portPage.on('pageerror', (error) => portErrors.push(error.message));
      await portPage.addInitScript(stubBridge(), version);
      await portPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await portPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await portPage.locator('#modeToggle').click();
      await portPage.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
      await portPage.locator('#advancedPanel summary').click();
      await portPage.waitForSelector('#advancedPanel[open] #portsScan');
      await portPage.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
      await portPage.locator('#portsScan').click();
      await portPage.waitForSelector('#portsList .port-row');
      await portPage.locator('#portsScopes button[data-port-scope="exposed"]').click();
      await portPage.waitForFunction(() => document.querySelectorAll('#portsList .port-row').length === 2);
      const portLayout = await portPage.evaluate(() => {
        const card = document.querySelector('#portsTool')?.getBoundingClientRect();
        const row = document.querySelector('#portsList .port-row')?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          rows: document.querySelectorAll('#portsList .port-row').length,
          badge: document.querySelector('#portsBadge')?.textContent || '',
          chips: Array.from(document.querySelectorAll('#portsScopes button')).map((chip) => chip.textContent),
          card: card ? { left: card.left, right: card.right } : null,
          row: row ? { left: row.left, right: row.right } : null,
        };
      });
      assert.equal(portErrors.length, 0, `${size.file}: page errors: ${portErrors.join('; ')}`);
      assert.equal(portLayout.rows, 2, `${size.file}: exposed rows`);
      assert.equal(portLayout.badge, '4 ports', `${size.file}: badge`);
      assert.deepEqual(portLayout.chips, ['all 4', 'exposed 2', 'loopback 2'], `${size.file}: scope chips`);
      assert.ok(portLayout.card && portLayout.card.left >= 0 && portLayout.card.right <= size.width + 1, `${size.file}: ports card stays in frame`);
      assert.ok(portLayout.row && portLayout.row.right <= size.width + 1, `${size.file}: port row stays in frame`);
      assert.ok(portLayout.overflow <= 0, `${size.file}: sideways scroll ${portLayout.overflow}`);
      await portPage.waitForTimeout(240);
      await portPage.locator('#portsTool').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · listening ports card inside the frame`);
      await portPage.close();
    }

    // Round 77: the ports summary line above the list and the Simple/Advanced
    // switch in the title bar at 1920, 1440 and phone width.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-ports-1049-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-ports-1049-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-ports-1049-390x844.png' },
    ]) {
      const sumPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const sumErrors = [];
      sumPage.on('pageerror', (error) => sumErrors.push(error.message));
      await sumPage.addInitScript(stubBridge(), version);
      await sumPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await sumPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await sumPage.waitForSelector('#modeToggle');
      await sumPage.locator('.titlebar').screenshot({ path: path.join(OUT, size.file.replace('ports-1049', 'mode-1049')) });
      await sumPage.locator('#modeToggle').click();
      await sumPage.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
      await sumPage.locator('#advancedPanel summary').click();
      await sumPage.waitForSelector('#advancedPanel[open] #portsScan');
      await sumPage.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
      await sumPage.locator('#portsScan').click();
      await sumPage.waitForSelector('#portsList .port-row');
      const sumLayout = await sumPage.evaluate(() => {
        const card = document.querySelector('#portsTool')?.getBoundingClientRect();
        const summary = document.querySelector('#portsSummary')?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          text: document.querySelector('#portsSummary')?.textContent || '',
          hidden: document.querySelector('#portsSummary')?.hidden,
          card: card ? { left: card.left, right: card.right } : null,
          summary: summary ? { left: summary.left, right: summary.right } : null,
        };
      });
      assert.equal(sumErrors.length, 0, `${size.file}: page errors: ${sumErrors.join('; ')}`);
      assert.equal(sumLayout.hidden, false, `${size.file}: summary visible`);
      assert.equal(sumLayout.text, '4 ports · 2 exposed · 2 loopback · 4 well known', `${size.file}: summary text`);
      assert.ok(sumLayout.card && sumLayout.card.left >= 0 && sumLayout.card.right <= size.width + 1, `${size.file}: ports card stays in frame`);
      assert.ok(sumLayout.summary && sumLayout.summary.right <= size.width + 1, `${size.file}: summary stays in frame`);
      assert.ok(sumLayout.overflow <= 0, `${size.file}: sideways scroll ${sumLayout.overflow}`);
      await sumPage.waitForTimeout(240);
      await sumPage.locator('#portsTool').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · ports summary line inside the frame`);
      await sumPage.close();
    }

    // Round 78: the open button on a loopback http port in the listening ports
    // card at 1920, 1440 and phone width.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-port-open-1050-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-port-open-1050-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-port-open-1050-390x844.png' },
    ]) {
      const openPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const openErrors = [];
      openPage.on('pageerror', (error) => openErrors.push(error.message));
      await openPage.addInitScript(stubBridge(), version);
      await openPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await openPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await openPage.locator('#modeToggle').click();
      await openPage.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
      await openPage.locator('#advancedPanel summary').click();
      await openPage.waitForSelector('#advancedPanel[open] #portsScan');
      await openPage.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
      await openPage.locator('#portsScan').click();
      await openPage.waitForSelector('#portsList .port-row');
      const openLayout = await openPage.evaluate(() => {
        const card = document.querySelector('#portsTool')?.getBoundingClientRect();
        const btn = document.querySelector('#portsList .port-open');
        const b = btn ? btn.getBoundingClientRect() : null;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          buttons: [...document.querySelectorAll('#portsList .port-open')].map((x) => x.dataset.url),
          card: card ? { left: card.left, right: card.right } : null,
          btn: b ? { right: b.right } : null,
        };
      });
      assert.equal(openErrors.length, 0, `${size.file}: page errors: ${openErrors.join('; ')}`);
      assert.deepEqual(openLayout.buttons, ['http://localhost:3000'], `${size.file}: only the loopback http port has an open button`);
      assert.ok(openLayout.card && openLayout.card.left >= 0 && openLayout.card.right <= size.width + 1, `${size.file}: ports card stays in frame`);
      assert.ok(openLayout.btn && openLayout.btn.right <= size.width + 1, `${size.file}: open button stays in frame`);
      assert.ok(openLayout.overflow <= 0, `${size.file}: sideways scroll ${openLayout.overflow}`);
      await openPage.waitForTimeout(240);
      await openPage.locator('#portsTool').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · port open button inside the frame`);
      await openPage.close();
    }

    // Round 79: the copy button next to open on a loopback http port in the
    // listening ports card at 1920, 1440 and phone width.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-port-copy-1051-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-port-copy-1051-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-port-copy-1051-390x844.png' },
    ]) {
      const copyPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const copyErrors = [];
      copyPage.on('pageerror', (error) => copyErrors.push(error.message));
      await copyPage.addInitScript(stubBridge(), version);
      await copyPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await copyPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await copyPage.locator('#modeToggle').click();
      await copyPage.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
      await copyPage.locator('#advancedPanel summary').click();
      await copyPage.waitForSelector('#advancedPanel[open] #portsScan');
      await copyPage.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
      await copyPage.locator('#portsScan').click();
      await copyPage.waitForSelector('#portsList .port-row');
      const copyLayout = await copyPage.evaluate(() => {
        const card = document.querySelector('#portsTool')?.getBoundingClientRect();
        const btn = document.querySelector('#portsList .port-copy');
        const b = btn ? btn.getBoundingClientRect() : null;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          buttons: [...document.querySelectorAll('#portsList .port-copy')].map((x) => x.dataset.url),
          card: card ? { left: card.left, right: card.right } : null,
          btn: b ? { right: b.right } : null,
        };
      });
      assert.equal(copyErrors.length, 0, `${size.file}: page errors: ${copyErrors.join('; ')}`);
      assert.deepEqual(copyLayout.buttons, ['http://localhost:3000'], `${size.file}: only the loopback http port has a copy button`);
      assert.ok(copyLayout.card && copyLayout.card.left >= 0 && copyLayout.card.right <= size.width + 1, `${size.file}: ports card stays in frame`);
      assert.ok(copyLayout.btn && copyLayout.btn.right <= size.width + 1, `${size.file}: copy button stays in frame`);
      assert.ok(copyLayout.overflow <= 0, `${size.file}: sideways scroll ${copyLayout.overflow}`);
      await copyPage.locator('#portsList .port-copy').click();
      await copyPage.waitForFunction(() => document.querySelector('#portsList .port-copy')?.textContent === 'copied');
      await copyPage.waitForTimeout(240);
      await copyPage.locator('#portsTool').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · port copy button inside the frame`);
      await copyPage.close();
    }

    // Round 80: saved port profile chip (counts running ports, marks rows) and
    // the report button in the listening ports card at 1920, 1440 and 390.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-port-profile-1052-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-port-profile-1052-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-port-profile-1052-390x844.png' },
    ]) {
      const profPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const profErrors = [];
      profPage.on('pageerror', (error) => profErrors.push(error.message));
      await profPage.addInitScript(stubBridge(), version);
      await profPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await profPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await profPage.locator('#modeToggle').click();
      await profPage.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
      await profPage.locator('#advancedPanel summary').click();
      await profPage.waitForSelector('#advancedPanel[open] #portsScan');
      await profPage.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
      await profPage.locator('#portsScan').click();
      await profPage.waitForSelector('#portsList .port-row');
      await profPage.locator('#portsProfile').click();
      await profPage.waitForSelector('#portsProfiles .port-profile');
      const profLayout = await profPage.evaluate(() => {
        const card = document.querySelector('#portsTool')?.getBoundingClientRect();
        const chip = document.querySelector('#portsProfiles .port-profile')?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          chip: document.querySelector('#portsProfiles .port-profile')?.textContent,
          hits: document.querySelectorAll('#portsList .port-row.profile-hit').length,
          card: card ? { left: card.left, right: card.right } : null,
          chipBox: chip ? { left: chip.left, right: chip.right } : null,
        };
      });
      assert.equal(profErrors.length, 0, `${size.file}: page errors: ${profErrors.join('; ')}`);
      assert.equal(profLayout.chip, 'Profile 1 4/4', `${size.file}: profile chip counts the running ports`);
      assert.equal(profLayout.hits, 4, `${size.file}: saved port rows are marked`);
      assert.ok(profLayout.card && profLayout.card.left >= 0 && profLayout.card.right <= size.width + 1, `${size.file}: ports card stays in frame`);
      assert.ok(profLayout.chipBox && profLayout.chipBox.right <= size.width + 1, `${size.file}: profile chip stays in frame`);
      assert.ok(profLayout.overflow <= 0, `${size.file}: sideways scroll ${profLayout.overflow}`);
      await profPage.waitForTimeout(240);
      await profPage.locator('#portsTool').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · saved port profile chip inside the frame`);
      await profPage.close();
    }

    // Round 82: watched ports (pinned ports with live state chips and the
    // watch toggle on each row) in the listening ports card at 1920, 1440
    // and phone width.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-port-watch-1550-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-port-watch-1550-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-port-watch-1550-390x844.png' },
    ]) {
      const watchPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const watchErrors = [];
      watchPage.on('pageerror', (error) => watchErrors.push(error.message));
      await watchPage.addInitScript(stubBridge(), version);
      await watchPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await watchPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await watchPage.locator('#modeToggle').click();
      await watchPage.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
      await watchPage.locator('#advancedPanel summary').click();
      await watchPage.waitForSelector('#advancedPanel[open] #portsScan');
      await watchPage.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
      await watchPage.locator('#portsScan').click();
      await watchPage.waitForSelector('#portsList .port-row');
      await watchPage.locator('#portsList .port-watch[data-watch="3000"]').click();
      await watchPage.locator('#portsList .port-watch[data-watch="27036"]').click();
      await watchPage.waitForSelector('#portsWatch .port-watch-chip');
      const watchLayout = await watchPage.evaluate(() => {
        const card = document.querySelector('#portsTool')?.getBoundingClientRect();
        const chips = [...document.querySelectorAll('#portsWatch .port-watch-chip')];
        const last = chips[chips.length - 1]?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          chips: chips.map((chip) => chip.querySelector('.port-chip')?.textContent),
          pressed: document.querySelectorAll('#portsList .port-watch[aria-pressed="true"]').length,
          card: card ? { left: card.left, right: card.right } : null,
          chipRight: last ? last.right : 0,
        };
      });
      assert.equal(watchErrors.length, 0, `${size.file}: page errors: ${watchErrors.join('; ')}`);
      assert.deepEqual(watchLayout.chips, ['watching :3000 · open (node)', 'watching :27036 · open (steam)'], `${size.file}: watched chips`);
      assert.equal(watchLayout.pressed, 2, `${size.file}: two rows marked watching`);
      assert.ok(watchLayout.card && watchLayout.card.left >= 0 && watchLayout.card.right <= size.width + 1, `${size.file}: ports card stays in frame`);
      assert.ok(watchLayout.chipRight <= size.width + 1, `${size.file}: watch chip stays in frame`);
      assert.ok(watchLayout.overflow <= 0, `${size.file}: sideways scroll ${watchLayout.overflow}`);
      await watchPage.waitForTimeout(240);
      await watchPage.locator('#portsTool').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · watched ports chips inside the frame`);
      await watchPage.close();
    }

    // Round 84: process details card with the full parent chain at 1920, 1440
    // and phone width.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-port-chain-1570-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-port-chain-1570-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-port-chain-1570-390x844.png' },
    ]) {
      const detailPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const detailErrors = [];
      detailPage.on('pageerror', (error) => detailErrors.push(error.message));
      await detailPage.addInitScript(stubBridge(), version);
      await detailPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await detailPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await detailPage.locator('#modeToggle').click();
      await detailPage.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
      await detailPage.locator('#advancedPanel summary').click();
      await detailPage.waitForSelector('#advancedPanel[open] #portsScan');
      await detailPage.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
      await detailPage.locator('#portsScan').click();
      await detailPage.waitForSelector('#portsList .port-info[data-pid="4321"]');
      await detailPage.locator('#portsList .port-info[data-pid="4321"]').click();
      await detailPage.waitForSelector('#portsDetail:not([hidden]) #portsDetailGrid dd[data-field="command"]');
      const detailLayout = await detailPage.evaluate(() => {
        const card = document.querySelector('#portsDetail')?.getBoundingClientRect();
        const tool = document.querySelector('#portsTool')?.getBoundingClientRect();
        const fields = [...document.querySelectorAll('#portsDetailGrid dd')].map((dd) => ({ field: dd.dataset.field, right: dd.getBoundingClientRect().right }));
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          title: document.querySelector('#portsDetailTitle')?.textContent,
          count: fields.length,
          maxRight: Math.max(...fields.map((item) => item.right)),
          card: card ? { left: card.left, right: card.right } : null,
          tool: tool ? { left: tool.left, right: tool.right } : null,
          pressed: document.querySelector('#portsList .port-info[data-pid="4321"]')?.getAttribute('aria-pressed'),
          chain: document.querySelector('#portsDetailGrid dd[data-field="chain"]')?.textContent || '',
          labels: [...document.querySelectorAll('#portsDetailGrid dt')].map((dt) => dt.textContent),
        };
      });
      assert.equal(detailErrors.length, 0, `${size.file}: page errors: ${detailErrors.join('; ')}`);
      assert.equal(detailLayout.title, 'node :3000 · pid 4321', `${size.file}: details title`);
      assert.equal(detailLayout.count, 8, `${size.file}: eight detail rows`);
      assert.deepEqual(detailLayout.labels, ['process', 'pid', 'owner', 'path', 'command', 'parent', 'chain', 'started'], `${size.file}: chain sits after parent`);
      assert.equal(detailLayout.chain, 'node.exe (4321) ← pwsh.exe (1200) ← explorer.exe (800) ← userinit.exe (300)', `${size.file}: ancestor chain text`);
      assert.equal(detailLayout.pressed, 'true', `${size.file}: info button stays pressed`);
      assert.ok(detailLayout.card && detailLayout.card.left >= 0 && detailLayout.card.right <= size.width + 1, `${size.file}: details card stays in frame`);
      assert.ok(detailLayout.maxRight <= size.width + 1, `${size.file}: every detail field stays in frame`);
      assert.ok(detailLayout.overflow <= 0, `${size.file}: sideways scroll ${detailLayout.overflow}`);
      await detailPage.waitForTimeout(240);
      await detailPage.locator('#portsTool').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · process details card inside the frame`);
      await detailPage.close();
    }

    // Round 76: the header update pill and its changelog popover at 1920,
    // 1440 and phone width.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-update-pill-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-update-pill-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-update-pill-390x844.png' },
    ]) {
      const upPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const upErrors = [];
      upPage.on('pageerror', (error) => upErrors.push(error.message));
      await upPage.addInitScript(stubBridge(), version);
      await upPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await upPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await upPage.waitForFunction(() => document.querySelector('#updatePillLabel')?.textContent === 'up to date');
      // The page paints the stubbed state; the popover is then filled with an
      // available update so the render shows the changelog and the action.
      await upPage.evaluate(() => {
        const status = {
          state: 'available', currentVersion: '1.44.0', version: '1.45.0', percent: 0,
          message: 'Version 1.45.0 is available.', checkedAt: Date.now() - 5 * 60000,
          notes: 'Short changelog', notesList: ['Visible update pill with short changelog', 'Faster scan', 'Fixed layout'],
          canCheck: false, canDownload: true, canInstall: false,
        };
        const pill = document.querySelector('#updatePill');
        pill.dataset.state = 'available';
        pill.hidden = false;
        document.querySelector('#updatePillLabel').textContent = 'v1.45.0 ready';
        document.querySelector('#updatePopStatus').textContent = status.message;
        const meta = document.querySelector('#updatePopMeta');
        meta.textContent = 'last checked 5 min ago · update 1.45.0';
        meta.hidden = false;
        const notes = document.querySelector('#updatePopNotes');
        notes.textContent = '';
        const title = document.createElement('b');
        title.className = 'update-notes-title';
        title.textContent = "what's new";
        const list = document.createElement('ul');
        for (const line of status.notesList) {
          const item = document.createElement('li');
          item.textContent = line;
          list.appendChild(item);
        }
        notes.append(title, list);
        notes.hidden = false;
        const action = document.querySelector('#updatePopAction');
        action.textContent = 'download';
        action.disabled = false;
      });
      await upPage.locator('#updatePill').click();
      await upPage.waitForSelector('#updatePop:not([hidden])');
      const upLayout = await upPage.evaluate(() => {
        const pill = document.querySelector('#updatePill')?.getBoundingClientRect();
        const pop = document.querySelector('#updatePop')?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          pill: pill ? { left: pill.left, right: pill.right } : null,
          pop: pop ? { left: pop.left, right: pop.right } : null,
          label: document.querySelector('#updatePillLabel')?.textContent || '',
        };
      });
      assert.equal(upErrors.length, 0, `${size.file}: page errors: ${upErrors.join('; ')}`);
      assert.ok(upLayout.pill && upLayout.pill.left >= 0 && upLayout.pill.right <= size.width + 1, `${size.file}: update pill stays in frame`);
      assert.ok(upLayout.pop && upLayout.pop.left >= 0 && upLayout.pop.right <= size.width + 1, `${size.file}: update popover stays in frame`);
      assert.ok(upLayout.overflow <= 0, `${size.file}: sideways scroll ${upLayout.overflow}`);
      await upPage.waitForTimeout(240);
      await upPage.screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · update pill and changelog popover inside the frame`);
      await upPage.close();
    }

  } finally {
    // Round 76: listening ports sort chips and CSV export in Advanced &
    // restore at 1920, 1440 and phone width.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-ports-sort-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-ports-sort-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-ports-sort-390x844.png' },
    ]) {
      const sortPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const sortErrors = [];
      sortPage.on('pageerror', (error) => sortErrors.push(error.message));
      await sortPage.addInitScript(stubBridge(), version);
      await sortPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await sortPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await sortPage.locator('#modeToggle').click();
      await sortPage.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
      await sortPage.locator('#advancedPanel summary').click();
      await sortPage.waitForSelector('#advancedPanel[open] #portsScan');
      await sortPage.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
      await sortPage.locator('#portsScan').click();
      await sortPage.waitForSelector('#portsList .port-row');
      await sortPage.locator('#portsSort button[data-port-sort="risk"]').click();
      await sortPage.waitForFunction(() => document.querySelector('#portsSort button[data-port-sort="risk"]')?.getAttribute('aria-pressed') === 'true');
      const sortLayout = await sortPage.evaluate(() => {
        const card = document.querySelector('#portsTool')?.getBoundingClientRect();
        const sort = document.querySelector('#portsSort')?.getBoundingClientRect();
        const row = document.querySelector('#portsList .port-row')?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          rows: Array.from(document.querySelectorAll('#portsList .port-row strong')).map((node) => node.textContent),
          chips: Array.from(document.querySelectorAll('#portsSort button')).map((chip) => chip.textContent),
          csvDisabled: document.querySelector('#portsCsv')?.disabled,
          card: card ? { left: card.left, right: card.right } : null,
          sort: sort ? { left: sort.left, right: sort.right } : null,
          row: row ? { left: row.left, right: row.right } : null,
        };
      });
      assert.equal(sortErrors.length, 0, `${size.file}: page errors: ${sortErrors.join('; ')}`);
      assert.deepEqual(sortLayout.chips, ['default order', 'exposed first', 'process a\u2013z'], `${size.file}: sort chips`);
      assert.equal(sortLayout.rows[0], 'System :445', `${size.file}: exposed first row`);
      assert.equal(sortLayout.rows[1], 'steam :27036', `${size.file}: exposed second row`);
      assert.equal(sortLayout.csvDisabled, false, `${size.file}: csv enabled`);
      assert.ok(sortLayout.card && sortLayout.card.left >= 0 && sortLayout.card.right <= size.width + 1, `${size.file}: ports card stays in frame`);
      assert.ok(sortLayout.sort && sortLayout.sort.right <= size.width + 1, `${size.file}: sort chips stay in frame`);
      assert.ok(sortLayout.row && sortLayout.row.right <= size.width + 1, `${size.file}: port row stays in frame`);
      assert.ok(sortLayout.overflow <= 0, `${size.file}: sideways scroll ${sortLayout.overflow}`);
      await sortPage.waitForTimeout(240);
      await sortPage.locator('#portsTool').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · listening ports sort chips and csv button inside the frame`);
      await sortPage.close();
    }

    // The update card with a verified download: the four-stage rail shows
    // download / verify / ready done and restart as the current step.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-update-steps-1530-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-update-steps-1530-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-update-steps-1530-390x844.png' },
    ]) {
      const stepPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const stepErrors = [];
      stepPage.on('pageerror', (error) => stepErrors.push(error.message));
      await stepPage.addInitScript(stubBridge(), {
        version,
        updateState: {
          state: 'downloaded', currentVersion: version, version: version, percent: 100,
          message: `Version ${version} is ready. Restart to install it.`,
          notes: 'update stages rail',
          notesList: ['update stages rail'],
          canCheck: false, canDownload: false, canInstall: true,
        },
      });
      await stepPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await stepPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await stepPage.waitForFunction((v) => document.querySelector('#updatePillLabel')?.textContent === 'restart to update', version);
      await stepPage.click('#updatePill');
      await stepPage.waitForSelector('#updatePop', { state: 'visible' });
      await stepPage.waitForSelector('#updateSteps:not([hidden])');
      const stepLayout = await stepPage.evaluate(() => {
        const pop = document.querySelector('#updatePop')?.getBoundingClientRect();
        const steps = document.querySelector('#updateSteps')?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          states: [...document.querySelectorAll('#updateSteps li')].map((li) => `${li.dataset.step}:${li.dataset.state}`),
          pop: pop ? { left: pop.left, top: pop.top, right: pop.right, bottom: pop.bottom } : null,
          steps: steps ? { left: steps.left, right: steps.right } : null,
          viewport: { width: window.innerWidth, height: window.innerHeight },
        };
      });
      assert.equal(stepErrors.length, 0, `${size.file}: page errors: ${stepErrors.join('; ')}`);
      assert.deepEqual(stepLayout.states, ['download:done', 'verify:done', 'ready:done', 'restart:now'], `${size.file}: step states`);
      assert.ok(stepLayout.pop && stepLayout.pop.left >= 0 && stepLayout.pop.right <= size.width + 1 && stepLayout.pop.top >= 0 && stepLayout.pop.bottom <= size.height + 1, `${size.file}: update popover stays in frame`);
      assert.ok(stepLayout.steps && stepLayout.steps.left >= 0 && stepLayout.steps.right <= size.width + 1, `${size.file}: step rail stays in frame`);
      assert.ok(stepLayout.overflow <= 0, `${size.file}: sideways scroll ${stepLayout.overflow}`);
      await stepPage.waitForTimeout(240);
      await stepPage.locator('#updatePop').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · update stages rail inside the frame`);
      await stepPage.close();
    }

    // Settings backup (1.61.0): copy and restore buttons sit in the last pass
    // card and stay inside it at desktop and phone widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-settings-backup-1610-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-settings-backup-1610-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-settings-backup-1610-390x844.png' },
    ]) {
      const backupPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const backupErrors = [];
      backupPage.on('pageerror', (error) => backupErrors.push(error.message));
      await backupPage.addInitScript(stubBridge(), version);
      await backupPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await backupPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      const backupLayout = await backupPage.evaluate(() => {
        const card = document.querySelector('#passReceipt')?.getBoundingClientRect();
        const copy = document.querySelector('#copySettingsBackup');
        const restore = document.querySelector('#restoreSettingsBackup');
        const copyBox = copy?.getBoundingClientRect();
        const restoreBox = restore?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          copyText: copy?.textContent || '',
          restoreText: restore?.textContent || '',
          card: card ? { left: card.left, right: card.right } : null,
          copy: copyBox ? { left: copyBox.left, right: copyBox.right, top: copyBox.top, bottom: copyBox.bottom } : null,
          restore: restoreBox ? { left: restoreBox.left, right: restoreBox.right, top: restoreBox.top, bottom: restoreBox.bottom } : null,
          handlers: [typeof window.fps?.exportSettings, typeof window.fps?.restoreSettings],
        };
      });
      assert.equal(backupErrors.length, 0, `${size.file}: page errors: ${backupErrors.join('; ')}`);
      assert.equal(backupLayout.copyText, 'copy settings backup', `${size.file}: copy label`);
      assert.equal(backupLayout.restoreText, 'restore settings', `${size.file}: restore label`);
      assert.ok(backupLayout.card && backupLayout.card.left >= 0 && backupLayout.card.right <= size.width + 1, `${size.file}: pass card stays in frame`);
      for (const box of [backupLayout.copy, backupLayout.restore]) {
        assert.ok(box && box.left >= backupLayout.card.left - 1 && box.right <= backupLayout.card.right + 1, `${size.file}: backup button stays inside the card`);
      }
      assert.ok(backupLayout.overflow <= 0, `${size.file}: sideways scroll ${backupLayout.overflow}`);
      // On a phone the pass card is taller than the window: scroll the two
      // backup buttons into view so the capture shows them.
      await backupPage.locator('#restoreSettingsBackup').scrollIntoViewIfNeeded();
      await backupPage.waitForTimeout(200);
      await backupPage.locator('#passReceipt').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · settings backup buttons inside the pass card`);
      await backupPage.close();
    }

    // Stability and Windows boot cards (1.66.0): one click reads the event log
    // and the boot record; both cards stay inside the frame at three widths.
    for (const size of [
      { width: 1920, height: 1080, stability: 'ezuryseth-stability-1660-1920x1080.png', boot: 'ezuryseth-boot-1660-1920x1080.png' },
      { width: 1440, height: 900, stability: 'ezuryseth-stability-1660-1440x900.png', boot: 'ezuryseth-boot-1660-1440x900.png' },
      { width: 390, height: 844, stability: 'ezuryseth-stability-1660-390x844.png', boot: 'ezuryseth-boot-1660-390x844.png' },
    ]) {
      const eventPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const eventErrors = [];
      eventPage.on('pageerror', (error) => eventErrors.push(error.message));
      await eventPage.addInitScript(stubBridge(), version);
      await eventPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await eventPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await eventPage.locator('#stabilityLoad').click();
      await eventPage.waitForFunction(() => /unexpected restarts/.test(document.querySelector('#stabilityState')?.textContent || ''));
      await eventPage.locator('#bootLoad').click();
      await eventPage.waitForFunction(() => document.querySelector('#bootState')?.textContent === 'last boot: 1 min 5 s');
      await eventPage.waitForTimeout(200);
      const eventLayout = await eventPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          stability: box('#stabilityCard'),
          boot: box('#bootCard'),
          rows: document.querySelectorAll('#stabilityList li').length,
          bars: document.querySelectorAll('#bootBars .startup-bar').length,
        };
      });
      assert.equal(eventErrors.length, 0, `${size.stability}: page errors: ${eventErrors.join('; ')}`);
      assert.equal(eventLayout.rows, 5, `${size.stability}: stability rows`);
      assert.equal(eventLayout.bars, 3, `${size.stability}: boot bars`);
      assert.ok(eventLayout.stability.left >= 0 && eventLayout.stability.right <= size.width + 1, `${size.stability}: stability card leaves the frame`);
      assert.ok(eventLayout.boot.left >= 0 && eventLayout.boot.right <= size.width + 1, `${size.boot}: boot card leaves the frame`);
      assert.ok(eventLayout.overflow <= 0, `${size.stability}: sideways scroll ${eventLayout.overflow}`);
      await eventPage.locator('#stabilityCard').screenshot({ path: path.join(OUT, size.stability) });
      await eventPage.locator('#bootCard').screenshot({ path: path.join(OUT, size.boot) });
      console.log(`render: ${size.stability} and ${size.boot} · stability and boot cards inside the frame`);
      await eventPage.close();
    }

    // Device check and Windows updates cards (1.68.0): one click reads the
    // device list and the update list; both cards stay inside the frame at
    // three widths.
    for (const size of [
      { width: 1920, height: 1080, devices: 'ezuryseth-devices-1680-1920x1080.png', updates: 'ezuryseth-win-updates-1680-1920x1080.png' },
      { width: 1440, height: 900, devices: 'ezuryseth-devices-1680-1440x900.png', updates: 'ezuryseth-win-updates-1680-1440x900.png' },
      { width: 390, height: 844, devices: 'ezuryseth-devices-1680-390x844.png', updates: 'ezuryseth-win-updates-1680-390x844.png' },
    ]) {
      const cardPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const cardErrors = [];
      cardPage.on('pageerror', (error) => cardErrors.push(error.message));
      await cardPage.addInitScript(stubBridge(), version);
      await cardPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await cardPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await cardPage.locator('#deviceLoad').click();
      await cardPage.waitForFunction(() => /device needs attention/.test(document.querySelector('#deviceState')?.textContent || ''));
      await cardPage.locator('#winUpdateLoad').click();
      await cardPage.waitForFunction(() => /last update: KB5127690/.test(document.querySelector('#winUpdateState')?.textContent || ''));
      await cardPage.waitForTimeout(200);
      const cardLayout = await cardPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          devices: box('#deviceCard'),
          updates: box('#winUpdateCard'),
          deviceRows: document.querySelectorAll('#deviceList li').length,
          updateRows: document.querySelectorAll('#winUpdateList li').length,
        };
      });
      assert.equal(cardErrors.length, 0, `${size.devices}: page errors: ${cardErrors.join('; ')}`);
      assert.equal(cardLayout.deviceRows, 1, `${size.devices}: device rows`);
      assert.equal(cardLayout.updateRows, 4, `${size.updates}: update rows`);
      assert.ok(cardLayout.devices.left >= 0 && cardLayout.devices.right <= size.width + 1, `${size.devices}: device card leaves the frame`);
      assert.ok(cardLayout.updates.left >= 0 && cardLayout.updates.right <= size.width + 1, `${size.updates}: update card leaves the frame`);
      assert.ok(cardLayout.overflow <= 0, `${size.devices}: sideways scroll ${cardLayout.overflow}`);
      await cardPage.locator('#deviceCard').screenshot({ path: path.join(OUT, size.devices) });
      await cardPage.locator('#winUpdateCard').screenshot({ path: path.join(OUT, size.updates) });
      console.log(`render: ${size.devices} and ${size.updates} · device and update cards inside the frame`);
      await cardPage.close();
    }

    // System space block (1.70.0): one click reads the big Windows files and
    // folders; the block stays inside the storage card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-system-space-1700-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-system-space-1700-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-system-space-1700-390x844.png' },
    ]) {
      const spacePage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const spaceErrors = [];
      spacePage.on('pageerror', (error) => spaceErrors.push(error.message));
      await spacePage.addInitScript(stubBridge(), version);
      await spacePage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await spacePage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await spacePage.locator('#storageSystemSpaceScan').click();
      await spacePage.waitForFunction(() => document.querySelectorAll('#storageSystemSpaceList li').length === 11);
      await spacePage.waitForTimeout(200);
      const spaceLayout = await spacePage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          card: box('#storageCard'),
          block: box('#storageSystemSpace'),
          rows: document.querySelectorAll('#storageSystemSpaceList li').length,
          summary: document.querySelector('#storageSystemSpaceCount')?.textContent || '',
        };
      });
      assert.equal(spaceErrors.length, 0, `${size.file}: page errors: ${spaceErrors.join('; ')}`);
      assert.equal(spaceLayout.rows, 11, `${size.file}: system space rows`);
      assert.match(spaceLayout.summary, /18 GB counted/, `${size.file}: system space summary`);
      assert.ok(spaceLayout.block.left >= spaceLayout.card.left - 1 && spaceLayout.block.right <= spaceLayout.card.right + 1, `${size.file}: system space block leaves the storage card`);
      assert.ok(spaceLayout.card.left >= 0 && spaceLayout.card.right <= size.width + 1, `${size.file}: storage card leaves the frame`);
      assert.ok(spaceLayout.overflow <= 0, `${size.file}: sideways scroll ${spaceLayout.overflow}`);
      // The block is taller than the window at 1440 and 390 px. Unclip the
      // scroll container and hide the sticky nav, skip link and toast so the
      // screenshot shows the whole block and nothing on top of it.
      await spacePage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await spacePage.waitForTimeout(200);
      await spacePage.locator('#storageSystemSpace').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · system space block inside the storage card`);
      await spacePage.close();
    }

    // Logon tasks card (1.71.0): one click reads the third-party tasks that
    // run at logon or boot; the card stays inside the startup section at
    // three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-logon-tasks-1710-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-logon-tasks-1710-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-logon-tasks-1710-390x844.png' },
    ]) {
      const logonPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const logonErrors = [];
      logonPage.on('pageerror', (error) => logonErrors.push(error.message));
      await logonPage.addInitScript(stubBridge(), version);
      await logonPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await logonPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await logonPage.locator('#logonLoad').click();
      await logonPage.waitForFunction(() => document.querySelectorAll('#logonList li').length === 5);
      await logonPage.waitForTimeout(200);
      const logonLayout = await logonPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          section: box('#startupSection'),
          card: box('#logonCard'),
          rows: document.querySelectorAll('#logonList li').length,
          summary: document.querySelector('#logonState')?.textContent || '',
        };
      });
      assert.equal(logonErrors.length, 0, `${size.file}: page errors: ${logonErrors.join('; ')}`);
      assert.equal(logonLayout.rows, 5, `${size.file}: logon task rows`);
      assert.match(logonLayout.summary, /5 logon tasks/, `${size.file}: logon task summary`);
      assert.ok(logonLayout.card.left >= logonLayout.section.left - 1 && logonLayout.card.right <= logonLayout.section.right + 1, `${size.file}: logon card leaves the startup section`);
      assert.ok(logonLayout.card.left >= 0 && logonLayout.card.right <= size.width + 1, `${size.file}: logon card leaves the frame`);
      assert.ok(logonLayout.overflow <= 0, `${size.file}: sideways scroll ${logonLayout.overflow}`);
      await logonPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await logonPage.waitForTimeout(200);
      await logonPage.locator('#logonCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · logon tasks card inside the startup section`);
      await logonPage.close();
    }

    // Security card (1.72.0): one click reads six Windows security settings;
    // the card stays inside the PC health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-security-1720-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-security-1720-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-security-1720-390x844.png' },
    ]) {
      const securityPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const securityErrors = [];
      securityPage.on('pageerror', (error) => securityErrors.push(error.message));
      await securityPage.addInitScript(stubBridge(), version);
      await securityPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await securityPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await securityPage.locator('#securityLoad').click();
      await securityPage.waitForFunction(() => document.querySelectorAll('#securityList li').length === 6);
      await securityPage.waitForTimeout(200);
      const securityLayout = await securityPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#securityCard'),
          rows: document.querySelectorAll('#securityList li').length,
          summary: document.querySelector('#securityState')?.textContent || '',
          tone: document.querySelector('#securityCard')?.dataset.tone || '',
        };
      });
      assert.equal(securityErrors.length, 0, `${size.file}: page errors: ${securityErrors.join('; ')}`);
      assert.equal(securityLayout.rows, 6, `${size.file}: security rows`);
      assert.match(securityLayout.summary, /4 of 6 checks are on/, `${size.file}: security summary`);
      assert.equal(securityLayout.tone, 'warn', `${size.file}: security tone`);
      assert.ok(securityLayout.card.left >= securityLayout.health.left - 1 && securityLayout.card.right <= securityLayout.health.right + 1, `${size.file}: security card leaves the PC health card`);
      assert.ok(securityLayout.card.left >= 0 && securityLayout.card.right <= size.width + 1, `${size.file}: security card leaves the frame`);
      assert.ok(securityLayout.overflow <= 0, `${size.file}: sideways scroll ${securityLayout.overflow}`);
      await securityPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await securityPage.waitForTimeout(200);
      await securityPage.locator('#securityCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · security card inside the PC health card`);
      await securityPage.close();
    }

    // Windows settings card (1.73.0): one click reads six Windows settings;
    // the card stays inside the PC health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-windows-settings-1730-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-windows-settings-1730-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-windows-settings-1730-390x844.png' },
    ]) {
      const settingsPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const settingsErrors = [];
      settingsPage.on('pageerror', (error) => settingsErrors.push(error.message));
      await settingsPage.addInitScript(stubBridge(), version);
      await settingsPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await settingsPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await settingsPage.locator('#winSettingsLoad').click();
      await settingsPage.waitForFunction(() => document.querySelectorAll('#winSettingsList li').length === 6);
      await settingsPage.waitForTimeout(200);
      const settingsLayout = await settingsPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#winSettingsCard'),
          rows: document.querySelectorAll('#winSettingsList li').length,
          summary: document.querySelector('#winSettingsState')?.textContent || '',
          tone: document.querySelector('#winSettingsCard')?.dataset.tone || '',
        };
      });
      assert.equal(settingsErrors.length, 0, `${size.file}: page errors: ${settingsErrors.join('; ')}`);
      assert.equal(settingsLayout.rows, 6, `${size.file}: settings rows`);
      assert.match(settingsLayout.summary, /6 settings · 3 on · 2 off · 1 paused\./, `${size.file}: settings summary`);
      assert.equal(settingsLayout.tone, 'warn', `${size.file}: settings tone`);
      assert.ok(settingsLayout.card.left >= settingsLayout.health.left - 1 && settingsLayout.card.right <= settingsLayout.health.right + 1, `${size.file}: settings card leaves the PC health card`);
      assert.ok(settingsLayout.card.left >= 0 && settingsLayout.card.right <= size.width + 1, `${size.file}: settings card leaves the frame`);
      assert.ok(settingsLayout.overflow <= 0, `${size.file}: sideways scroll ${settingsLayout.overflow}`);
      await settingsPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await settingsPage.waitForTimeout(200);
      await settingsPage.locator('#winSettingsCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · windows settings card inside the PC health card`);
      await settingsPage.close();
    }

    // Restore points card (1.74.0): one click reads the System Restore points;
    // the card stays inside the PC health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-restore-points-1740-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-restore-points-1740-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-restore-points-1740-390x844.png' },
    ]) {
      const restorePage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const restoreErrors = [];
      restorePage.on('pageerror', (error) => restoreErrors.push(error.message));
      await restorePage.addInitScript(stubBridge(), version);
      await restorePage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await restorePage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await restorePage.locator('#restoreLoad').click();
      await restorePage.waitForFunction(() => document.querySelectorAll('#restoreList li').length === 2);
      await restorePage.waitForTimeout(200);
      const restoreLayout = await restorePage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#restoreCard'),
          rows: document.querySelectorAll('#restoreList li').length,
          summary: document.querySelector('#restoreState')?.textContent || '',
          tone: document.querySelector('#restoreCard')?.dataset.tone || '',
        };
      });
      assert.equal(restoreErrors.length, 0, `${size.file}: page errors: ${restoreErrors.join('; ')}`);
      assert.equal(restoreLayout.rows, 2, `${size.file}: restore rows`);
      assert.match(restoreLayout.summary, /2 restore points · latest 2026-12-22 21:33 \(Windows Update\)\./, `${size.file}: restore summary`);
      assert.equal(restoreLayout.tone, 'ok', `${size.file}: restore tone`);
      assert.ok(restoreLayout.card.left >= restoreLayout.health.left - 1 && restoreLayout.card.right <= restoreLayout.health.right + 1, `${size.file}: restore card leaves the PC health card`);
      assert.ok(restoreLayout.card.left >= 0 && restoreLayout.card.right <= size.width + 1, `${size.file}: restore card leaves the frame`);
      assert.ok(restoreLayout.overflow <= 0, `${size.file}: sideways scroll ${restoreLayout.overflow}`);
      await restorePage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await restorePage.waitForTimeout(200);
      await restorePage.locator('#restoreCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · restore points card inside the PC health card`);
      await restorePage.close();
    }

    // Driver dates card (1.75.0): one click reads the third-party drivers;
    // the card stays inside the PC health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-driver-dates-1750-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-driver-dates-1750-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-driver-dates-1750-390x844.png' },
    ]) {
      const driverPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const driverErrors = [];
      driverPage.on('pageerror', (error) => driverErrors.push(error.message));
      await driverPage.addInitScript(stubBridge(), version);
      await driverPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await driverPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await driverPage.locator('#driverLoad').click();
      await driverPage.waitForFunction(() => document.querySelectorAll('#driverList li').length === 3);
      await driverPage.waitForTimeout(200);
      const driverLayout = await driverPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#driverCard'),
          rows: document.querySelectorAll('#driverList li').length,
          summary: document.querySelector('#driverState')?.textContent || '',
          tone: document.querySelector('#driverCard')?.dataset.tone || '',
        };
      });
      assert.equal(driverErrors.length, 0, `${size.file}: page errors: ${driverErrors.join('; ')}`);
      assert.equal(driverLayout.rows, 3, `${size.file}: driver rows`);
      assert.match(driverLayout.summary, /26 third-party drivers · 2 older than 5 years · oldest 2020-05-27 \(AMD Special Tools Driver\)\./, `${size.file}: driver summary`);
      assert.equal(driverLayout.tone, 'ok', `${size.file}: driver tone`);
      assert.ok(driverLayout.card.left >= driverLayout.health.left - 1 && driverLayout.card.right <= driverLayout.health.right + 1, `${size.file}: driver card leaves the PC health card`);
      assert.ok(driverLayout.card.left >= 0 && driverLayout.card.right <= size.width + 1, `${size.file}: driver card leaves the frame`);
      assert.ok(driverLayout.overflow <= 0, `${size.file}: sideways scroll ${driverLayout.overflow}`);
      await driverPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await driverPage.waitForTimeout(200);
      await driverPage.locator('#driverCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · driver dates card inside the PC health card`);
      await driverPage.close();
    }

    // Recovery and repair card (1.76.0): one click reads the recovery
    // environment state and lists the four repair steps; the card stays
    // inside the PC health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-recovery-repair-1760-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-recovery-repair-1760-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-recovery-repair-1760-390x844.png' },
    ]) {
      const repairPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const repairErrors = [];
      repairPage.on('pageerror', (error) => repairErrors.push(error.message));
      await repairPage.addInitScript(stubBridge(), version);
      await repairPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await repairPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await repairPage.locator('#repairLoad').click();
      await repairPage.waitForFunction(() => document.querySelectorAll('#repairList li').length === 4);
      await repairPage.waitForTimeout(200);
      const repairLayout = await repairPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#repairCard'),
          rows: document.querySelectorAll('#repairList li').length,
          summary: document.querySelector('#repairState')?.textContent || '',
          tone: document.querySelector('#repairCard')?.dataset.tone || '',
        };
      });
      assert.equal(repairErrors.length, 0, `${size.file}: page errors: ${repairErrors.join('; ')}`);
      assert.equal(repairLayout.rows, 4, `${size.file}: repair rows`);
      assert.match(repairLayout.summary, /recovery environment is on · windows reset and repair tools are ready\./, `${size.file}: repair summary`);
      assert.equal(repairLayout.tone, 'ok', `${size.file}: repair tone`);
      assert.ok(repairLayout.card.left >= repairLayout.health.left - 1 && repairLayout.card.right <= repairLayout.health.right + 1, `${size.file}: repair card leaves the PC health card`);
      assert.ok(repairLayout.card.left >= 0 && repairLayout.card.right <= size.width + 1, `${size.file}: repair card leaves the frame`);
      assert.ok(repairLayout.overflow <= 0, `${size.file}: sideways scroll ${repairLayout.overflow}`);
      await repairPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await repairPage.waitForTimeout(200);
      await repairPage.locator('#repairCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · recovery and repair card inside the PC health card`);
      await repairPage.close();
    }

    // Hosts file card (1.77.0): one click reads the custom hosts entries,
    // redirected lines first; the card stays inside the PC health card at
    // three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-hosts-file-1770-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-hosts-file-1770-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-hosts-file-1770-390x844.png' },
    ]) {
      const hostsPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const hostsErrors = [];
      hostsPage.on('pageerror', (error) => hostsErrors.push(error.message));
      await hostsPage.addInitScript(stubBridge(), version);
      await hostsPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await hostsPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await hostsPage.locator('#hostsLoad').click();
      await hostsPage.waitForFunction(() => document.querySelectorAll('#hostsList li').length === 3);
      await hostsPage.waitForTimeout(200);
      const hostsLayout = await hostsPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#hostsCard'),
          rows: document.querySelectorAll('#hostsList li').length,
          summary: document.querySelector('#hostsState')?.textContent || '',
          tone: document.querySelector('#hostsCard')?.dataset.tone || '',
        };
      });
      assert.equal(hostsErrors.length, 0, `${size.file}: page errors: ${hostsErrors.join('; ')}`);
      assert.equal(hostsLayout.rows, 3, `${size.file}: hosts rows`);
      assert.match(hostsLayout.summary, /3 custom entries · 2 blocked · 1 redirected\./, `${size.file}: hosts summary`);
      assert.equal(hostsLayout.tone, 'warn', `${size.file}: hosts tone`);
      assert.ok(hostsLayout.card.left >= hostsLayout.health.left - 1 && hostsLayout.card.right <= hostsLayout.health.right + 1, `${size.file}: hosts card leaves the PC health card`);
      assert.ok(hostsLayout.card.left >= 0 && hostsLayout.card.right <= size.width + 1, `${size.file}: hosts card leaves the frame`);
      assert.ok(hostsLayout.overflow <= 0, `${size.file}: sideways scroll ${hostsLayout.overflow}`);
      await hostsPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await hostsPage.waitForTimeout(200);
      await hostsPage.locator('#hostsCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · hosts file card inside the PC health card`);
      await hostsPage.close();
    }

    // Startup impact card (1.78.0): one click reads the slow items Windows
    // logged at the last start; the card stays inside the startup section at
    // three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-startup-impact-1780-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-startup-impact-1780-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-startup-impact-1780-390x844.png' },
    ]) {
      const impactPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const impactErrors = [];
      impactPage.on('pageerror', (error) => impactErrors.push(error.message));
      await impactPage.addInitScript(stubBridge(), version);
      await impactPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await impactPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await impactPage.locator('#impactLoad').click();
      await impactPage.waitForFunction(() => document.querySelectorAll('#impactList li').length === 8);
      await impactPage.waitForTimeout(200);
      const impactLayout = await impactPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          section: box('#startupSection'),
          card: box('#impactCard'),
          rows: document.querySelectorAll('#impactList li').length,
          summary: document.querySelector('#impactState')?.textContent || '',
          tone: document.querySelector('#impactCard')?.dataset.tone || '',
        };
      });
      assert.equal(impactErrors.length, 0, `${size.file}: page errors: ${impactErrors.join('; ')}`);
      assert.equal(impactLayout.rows, 8, `${size.file}: startup impact rows`);
      assert.match(impactLayout.summary, /10 items logged at the last start · 5 took over 5 s longer/, `${size.file}: startup impact summary`);
      assert.equal(impactLayout.tone, 'ok', `${size.file}: startup impact tone`);
      assert.ok(impactLayout.card.left >= impactLayout.section.left - 1 && impactLayout.card.right <= impactLayout.section.right + 1, `${size.file}: impact card leaves the startup section`);
      assert.ok(impactLayout.card.left >= 0 && impactLayout.card.right <= size.width + 1, `${size.file}: impact card leaves the frame`);
      assert.ok(impactLayout.overflow <= 0, `${size.file}: sideways scroll ${impactLayout.overflow}`);
      await impactPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await impactPage.waitForTimeout(200);
      await impactPage.locator('#impactCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · startup impact card inside the startup section`);
      await impactPage.close();
    }

    // Pending restart card (1.79.0): one click reads the flags Windows sets
    // when it wants a restart; the card stays inside the PC health card at
    // three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-pending-restart-1790-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-pending-restart-1790-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-pending-restart-1790-390x844.png' },
    ]) {
      const restartPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const restartErrors = [];
      restartPage.on('pageerror', (error) => restartErrors.push(error.message));
      await restartPage.addInitScript(stubBridge(), version);
      await restartPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await restartPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await restartPage.locator('#restartLoad').click();
      await restartPage.waitForFunction(() => document.querySelectorAll('#restartList li').length === 4);
      await restartPage.waitForTimeout(200);
      const restartLayout = await restartPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#restartCard'),
          rows: document.querySelectorAll('#restartList li').length,
          summary: document.querySelector('#restartState')?.textContent || '',
          tone: document.querySelector('#restartCard')?.dataset.tone || '',
        };
      });
      assert.equal(restartErrors.length, 0, `${size.file}: page errors: ${restartErrors.join('; ')}`);
      assert.equal(restartLayout.rows, 4, `${size.file}: restart rows`);
      assert.match(restartLayout.summary, /2 restart flags are set: file changes and computer name\./, `${size.file}: restart summary`);
      assert.equal(restartLayout.tone, 'warn', `${size.file}: restart tone`);
      assert.ok(restartLayout.card.left >= restartLayout.health.left - 1 && restartLayout.card.right <= restartLayout.health.right + 1, `${size.file}: restart card leaves the PC health card`);
      assert.ok(restartLayout.card.left >= 0 && restartLayout.card.right <= size.width + 1, `${size.file}: restart card leaves the frame`);
      assert.ok(restartLayout.overflow <= 0, `${size.file}: sideways scroll ${restartLayout.overflow}`);
      await restartPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await restartPage.waitForTimeout(200);
      await restartPage.locator('#restartCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · pending restart card inside the PC health card`);
      await restartPage.close();
    }

    // Shutdown impact card (1.80.0): one click reads the last shutdown time
    // and the items that slowed it down; the card stays inside the startup
    // section at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-shutdown-impact-1800-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-shutdown-impact-1800-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-shutdown-impact-1800-390x844.png' },
    ]) {
      const shutdownPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const shutdownErrors = [];
      shutdownPage.on('pageerror', (error) => shutdownErrors.push(error.message));
      await shutdownPage.addInitScript(stubBridge(), version);
      await shutdownPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await shutdownPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await shutdownPage.locator('#shutdownLoad').click();
      await shutdownPage.waitForFunction(() => document.querySelectorAll('#shutdownList li').length === 1);
      await shutdownPage.waitForTimeout(200);
      const shutdownLayout = await shutdownPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          section: box('#startupSection'),
          card: box('#shutdownCard'),
          rows: document.querySelectorAll('#shutdownList li').length,
          summary: document.querySelector('#shutdownState')?.textContent || '',
          tone: document.querySelector('#shutdownCard')?.dataset.tone || '',
        };
      });
      assert.equal(shutdownErrors.length, 0, `${size.file}: page errors: ${shutdownErrors.join('; ')}`);
      assert.equal(shutdownLayout.rows, 1, `${size.file}: shutdown rows`);
      assert.match(shutdownLayout.summary, /last shutdown 10\.2 s · windows flagged it as slow/, `${size.file}: shutdown summary`);
      assert.equal(shutdownLayout.tone, 'warn', `${size.file}: shutdown tone`);
      assert.ok(shutdownLayout.card.left >= shutdownLayout.section.left - 1 && shutdownLayout.card.right <= shutdownLayout.section.right + 1, `${size.file}: shutdown card leaves the startup section`);
      assert.ok(shutdownLayout.card.left >= 0 && shutdownLayout.card.right <= size.width + 1, `${size.file}: shutdown card leaves the frame`);
      assert.ok(shutdownLayout.overflow <= 0, `${size.file}: sideways scroll ${shutdownLayout.overflow}`);
      await shutdownPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await shutdownPage.waitForTimeout(200);
      await shutdownPage.locator('#shutdownCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · shutdown impact card inside the startup section`);
      await shutdownPage.close();
    }

    // Memory card (1.81.0): one click reads the memory sticks, speed, channels
    // and slots; the card stays inside the PC health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-memory-1810-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-memory-1810-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-memory-1810-390x844.png' },
    ]) {
      const memoryPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const memoryErrors = [];
      memoryPage.on('pageerror', (error) => memoryErrors.push(error.message));
      await memoryPage.addInitScript(stubBridge(), version);
      await memoryPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await memoryPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await memoryPage.locator('#memoryLoad').click();
      await memoryPage.waitForFunction(() => document.querySelectorAll('#memoryList li').length === 4);
      await memoryPage.waitForTimeout(200);
      const memoryLayout = await memoryPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#memoryCard'),
          rows: document.querySelectorAll('#memoryList li').length,
          summary: document.querySelector('#memoryState')?.textContent || '',
          tone: document.querySelector('#memoryCard')?.dataset.tone || '',
        };
      });
      assert.equal(memoryErrors.length, 0, `${size.file}: page errors: ${memoryErrors.join('; ')}`);
      assert.equal(memoryLayout.rows, 4, `${size.file}: memory rows`);
      assert.match(memoryLayout.summary, /32 GB of memory · 4 sticks · 3200 MT\/s · dual channel · 4 of 4 slots used\./, `${size.file}: memory summary`);
      assert.equal(memoryLayout.tone, 'ok', `${size.file}: memory tone`);
      assert.ok(memoryLayout.card.left >= memoryLayout.health.left - 1 && memoryLayout.card.right <= memoryLayout.health.right + 1, `${size.file}: memory card leaves the PC health card`);
      assert.ok(memoryLayout.card.left >= 0 && memoryLayout.card.right <= size.width + 1, `${size.file}: memory card leaves the frame`);
      assert.ok(memoryLayout.overflow <= 0, `${size.file}: sideways scroll ${memoryLayout.overflow}`);
      await memoryPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await memoryPage.waitForTimeout(200);
      await memoryPage.locator('#memoryCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · memory card inside the PC health card`);
      await memoryPage.close();
    }

    // Firmware card (1.82.0): one click reads the board, the BIOS version and
    // date and the PC type; the card stays inside the PC health card at three
    // widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-firmware-1820-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-firmware-1820-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-firmware-1820-390x844.png' },
    ]) {
      const firmwarePage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const firmwareErrors = [];
      firmwarePage.on('pageerror', (error) => firmwareErrors.push(error.message));
      await firmwarePage.addInitScript(stubBridge(), version);
      await firmwarePage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await firmwarePage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await firmwarePage.locator('#firmwareLoad').click();
      await firmwarePage.waitForFunction(() => document.querySelectorAll('#firmwareList li').length === 3);
      await firmwarePage.waitForTimeout(200);
      const firmwareLayout = await firmwarePage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#firmwareCard'),
          rows: document.querySelectorAll('#firmwareList li').length,
          summary: document.querySelector('#firmwareState')?.textContent || '',
          tone: document.querySelector('#firmwareCard')?.dataset.tone || '',
        };
      });
      assert.equal(firmwareErrors.length, 0, `${size.file}: page errors: ${firmwareErrors.join('; ')}`);
      assert.equal(firmwareLayout.rows, 3, `${size.file}: firmware rows`);
      assert.match(firmwareLayout.summary, /board Gigabyte Z790 AORUS ELITE AX · bios FHc from 2023-11-09 \(3 years old\) · desktop\./, `${size.file}: firmware summary`);
      assert.equal(firmwareLayout.tone, 'warn', `${size.file}: firmware tone`);
      assert.ok(firmwareLayout.card.left >= firmwareLayout.health.left - 1 && firmwareLayout.card.right <= firmwareLayout.health.right + 1, `${size.file}: firmware card leaves the PC health card`);
      assert.ok(firmwareLayout.card.left >= 0 && firmwareLayout.card.right <= size.width + 1, `${size.file}: firmware card leaves the frame`);
      assert.ok(firmwareLayout.overflow <= 0, `${size.file}: sideways scroll ${firmwareLayout.overflow}`);
      await firmwarePage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await firmwarePage.waitForTimeout(200);
      await firmwarePage.locator('#firmwareCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · firmware card inside the PC health card`);
      await firmwarePage.close();
    }

    // Proxy card (1.83.0): one click reads the proxy switch, the setup script
    // and the bypass list; the card stays inside the PC health card at three
    // widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-proxy-1830-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-proxy-1830-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-proxy-1830-390x844.png' },
    ]) {
      const proxyPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const proxyErrors = [];
      proxyPage.on('pageerror', (error) => proxyErrors.push(error.message));
      await proxyPage.addInitScript(stubBridge(), version);
      await proxyPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await proxyPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await proxyPage.locator('#proxyLoad').click();
      await proxyPage.waitForFunction(() => document.querySelectorAll('#proxyList li').length === 3);
      await proxyPage.waitForTimeout(200);
      const proxyLayout = await proxyPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#proxyCard'),
          rows: document.querySelectorAll('#proxyList li').length,
          summary: document.querySelector('#proxyState')?.textContent || '',
          tone: document.querySelector('#proxyCard')?.dataset.tone || '',
        };
      });
      assert.equal(proxyErrors.length, 0, `${size.file}: page errors: ${proxyErrors.join('; ')}`);
      assert.equal(proxyLayout.rows, 3, `${size.file}: proxy rows`);
      assert.match(proxyLayout.summary, /a proxy is set: 10\.0\.0\.5:8080 · a setup script is set: http:\/\/proxy\.example\.com\/pac\./, `${size.file}: proxy summary`);
      assert.equal(proxyLayout.tone, 'warn', `${size.file}: proxy tone`);
      assert.ok(proxyLayout.card.left >= proxyLayout.health.left - 1 && proxyLayout.card.right <= proxyLayout.health.right + 1, `${size.file}: proxy card leaves the PC health card`);
      assert.ok(proxyLayout.card.left >= 0 && proxyLayout.card.right <= size.width + 1, `${size.file}: proxy card leaves the frame`);
      assert.ok(proxyLayout.overflow <= 0, `${size.file}: sideways scroll ${proxyLayout.overflow}`);
      await proxyPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await proxyPage.waitForTimeout(200);
      await proxyPage.locator('#proxyCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · proxy card inside the PC health card`);
      await proxyPage.close();
    }

    // Network card (1.84.0): one click reads the active adapter, the address,
    // the gateway, the DNS servers, the network profile and the Wi-Fi state;
    // the card stays inside the PC health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-network-1840-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-network-1840-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-network-1840-390x844.png' },
    ]) {
      const networkPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const networkErrors = [];
      networkPage.on('pageerror', (error) => networkErrors.push(error.message));
      await networkPage.addInitScript(stubBridge(), version);
      await networkPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await networkPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await networkPage.locator('#networkLoad').click();
      await networkPage.waitForFunction(() => document.querySelectorAll('#networkList li').length === 5);
      await networkPage.waitForTimeout(200);
      const networkLayout = await networkPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#networkCard'),
          rows: document.querySelectorAll('#networkList li').length,
          summary: document.querySelector('#networkState')?.textContent || '',
          tone: document.querySelector('#networkCard')?.dataset.tone || '',
        };
      });
      assert.equal(networkErrors.length, 0, `${size.file}: page errors: ${networkErrors.join('; ')}`);
      assert.equal(networkLayout.rows, 5, `${size.file}: network rows`);
      assert.match(networkLayout.summary, /signal 28% \(weak\)/, `${size.file}: network summary`);
      assert.equal(networkLayout.tone, 'warn', `${size.file}: network tone`);
      assert.ok(networkLayout.card.left >= networkLayout.health.left - 1 && networkLayout.card.right <= networkLayout.health.right + 1, `${size.file}: network card leaves the PC health card`);
      assert.ok(networkLayout.card.left >= 0 && networkLayout.card.right <= size.width + 1, `${size.file}: network card leaves the frame`);
      assert.ok(networkLayout.overflow <= 0, `${size.file}: sideways scroll ${networkLayout.overflow}`);
      await networkPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await networkPage.waitForTimeout(200);
      await networkPage.locator('#networkCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · network card inside the PC health card`);
      await networkPage.close();
    }

    // Page file card (1.85.0): one click reads the page file size, the use,
    // the peak and the size setting; the card stays inside the PC health card
    // at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-pagefile-1850-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-pagefile-1850-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-pagefile-1850-390x844.png' },
    ]) {
      const pageFilePage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const pageFileErrors = [];
      pageFilePage.on('pageerror', (error) => pageFileErrors.push(error.message));
      await pageFilePage.addInitScript(stubBridge(), version);
      await pageFilePage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await pageFilePage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await pageFilePage.locator('#pageFileLoad').click();
      await pageFilePage.waitForFunction(() => document.querySelectorAll('#pageFileList li').length === 4);
      await pageFilePage.waitForTimeout(200);
      const pageFileLayout = await pageFilePage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#pageFileCard'),
          rows: document.querySelectorAll('#pageFileList li').length,
          summary: document.querySelector('#pageFileState')?.textContent || '',
          tone: document.querySelector('#pageFileCard')?.dataset.tone || '',
        };
      });
      assert.equal(pageFileErrors.length, 0, `${size.file}: page errors: ${pageFileErrors.join('; ')}`);
      assert.equal(pageFileLayout.rows, 4, `${size.file}: page file rows`);
      assert.match(pageFileLayout.summary, /custom size from 48 GB to 96 GB/, `${size.file}: page file summary`);
      assert.equal(pageFileLayout.tone, 'ok', `${size.file}: page file tone`);
      assert.ok(pageFileLayout.card.left >= pageFileLayout.health.left - 1 && pageFileLayout.card.right <= pageFileLayout.health.right + 1, `${size.file}: page file card leaves the PC health card`);
      assert.ok(pageFileLayout.card.left >= 0 && pageFileLayout.card.right <= size.width + 1, `${size.file}: page file card leaves the frame`);
      assert.ok(pageFileLayout.overflow <= 0, `${size.file}: sideways scroll ${pageFileLayout.overflow}`);
      await pageFilePage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await pageFilePage.waitForTimeout(200);
      await pageFilePage.locator('#pageFileCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · page file card inside the PC health card`);
      await pageFilePage.close();
    }

    // Sharing card (1.86.0): one click reads the Remote Desktop switch, the
    // shared folders and the old SMB1 file sharing; the card stays inside the
    // PC health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-sharing-1860-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-sharing-1860-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-sharing-1860-390x844.png' },
    ]) {
      const sharingPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const sharingErrors = [];
      sharingPage.on('pageerror', (error) => sharingErrors.push(error.message));
      await sharingPage.addInitScript(stubBridge(), version);
      await sharingPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await sharingPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await sharingPage.locator('#sharingLoad').click();
      await sharingPage.waitForFunction(() => document.querySelectorAll('#sharingList li').length === 3);
      await sharingPage.waitForTimeout(200);
      const sharingLayout = await sharingPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#sharingCard'),
          rows: document.querySelectorAll('#sharingList li').length,
          summary: document.querySelector('#sharingState')?.textContent || '',
          tone: document.querySelector('#sharingCard')?.dataset.tone || '',
        };
      });
      assert.equal(sharingErrors.length, 0, `${size.file}: page errors: ${sharingErrors.join('; ')}`);
      assert.equal(sharingLayout.rows, 3, `${size.file}: sharing rows`);
      assert.match(sharingLayout.summary, /remote desktop is on/, `${size.file}: sharing summary`);
      assert.equal(sharingLayout.tone, 'warn', `${size.file}: sharing tone`);
      assert.ok(sharingLayout.card.left >= sharingLayout.health.left - 1 && sharingLayout.card.right <= sharingLayout.health.right + 1, `${size.file}: sharing card leaves the PC health card`);
      assert.ok(sharingLayout.card.left >= 0 && sharingLayout.card.right <= size.width + 1, `${size.file}: sharing card leaves the frame`);
      assert.ok(sharingLayout.overflow <= 0, `${size.file}: sideways scroll ${sharingLayout.overflow}`);
      await sharingPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await sharingPage.waitForTimeout(200);
      await sharingPage.locator('#sharingCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · sharing card inside the PC health card`);
      await sharingPage.close();
    }

    // Sleep card (1.87.0): one click reads the sleep states, hibernation,
    // fast startup, the sleep timeout, the wake timers and the wake devices;
    // the card stays inside the PC health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-sleep-1870-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-sleep-1870-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-sleep-1870-390x844.png' },
    ]) {
      const sleepPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const sleepErrors = [];
      sleepPage.on('pageerror', (error) => sleepErrors.push(error.message));
      await sleepPage.addInitScript(stubBridge(), version);
      await sleepPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await sleepPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await sleepPage.locator('#sleepLoad').click();
      await sleepPage.waitForFunction(() => document.querySelectorAll('#sleepList li').length === 6);
      await sleepPage.waitForTimeout(200);
      const sleepLayout = await sleepPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#sleepCard'),
          rows: document.querySelectorAll('#sleepList li').length,
          summary: document.querySelector('#sleepState')?.textContent || '',
          tone: document.querySelector('#sleepCard')?.dataset.tone || '',
        };
      });
      assert.equal(sleepErrors.length, 0, `${size.file}: page errors: ${sleepErrors.join('; ')}`);
      assert.equal(sleepLayout.rows, 6, `${size.file}: sleep rows`);
      assert.match(sleepLayout.summary, /wake timers on/, `${size.file}: sleep summary`);
      assert.equal(sleepLayout.tone, 'warn', `${size.file}: sleep tone`);
      assert.ok(sleepLayout.card.left >= sleepLayout.health.left - 1 && sleepLayout.card.right <= sleepLayout.health.right + 1, `${size.file}: sleep card leaves the PC health card`);
      assert.ok(sleepLayout.card.left >= 0 && sleepLayout.card.right <= size.width + 1, `${size.file}: sleep card leaves the frame`);
      assert.ok(sleepLayout.overflow <= 0, `${size.file}: sideways scroll ${sleepLayout.overflow}`);
      await sleepPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await sleepPage.waitForTimeout(200);
      await sleepPage.locator('#sleepCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · sleep card inside the PC health card`);
      await sleepPage.close();
    }

    // Time card (1.88.0): one click reads the time zone, the daylight saving,
    // the time sync, the time server, the time service and the BIOS clock;
    // the card stays inside the PC health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-time-1880-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-time-1880-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-time-1880-390x844.png' },
    ]) {
      const timePage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const timeErrors = [];
      timePage.on('pageerror', (error) => timeErrors.push(error.message));
      await timePage.addInitScript(stubBridge(), version);
      await timePage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await timePage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await timePage.locator('#timeLoad').click();
      await timePage.waitForFunction(() => document.querySelectorAll('#timeList li').length === 6);
      await timePage.waitForTimeout(200);
      const timeLayout = await timePage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#timeCard'),
          rows: document.querySelectorAll('#timeList li').length,
          summary: document.querySelector('#timeState')?.textContent || '',
          tone: document.querySelector('#timeCard')?.dataset.tone || '',
        };
      });
      assert.equal(timeErrors.length, 0, `${size.file}: page errors: ${timeErrors.join('; ')}`);
      assert.equal(timeLayout.rows, 6, `${size.file}: time rows`);
      assert.match(timeLayout.summary, /time sync ntp/, `${size.file}: time summary`);
      assert.equal(timeLayout.tone, 'ok', `${size.file}: time tone`);
      assert.ok(timeLayout.card.left >= timeLayout.health.left - 1 && timeLayout.card.right <= timeLayout.health.right + 1, `${size.file}: time card leaves the PC health card`);
      assert.ok(timeLayout.card.left >= 0 && timeLayout.card.right <= size.width + 1, `${size.file}: time card leaves the frame`);
      assert.ok(timeLayout.overflow <= 0, `${size.file}: sideways scroll ${timeLayout.overflow}`);
      await timePage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await timePage.waitForTimeout(200);
      await timePage.locator('#timeCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · time card inside the PC health card`);
      await timePage.close();
    }

    // Crash dump card (1.89.0): one click reads the dump type, the auto
    // restart switch, the minidump folder, the dump file and the overwrite
    // switch; the card stays inside the PC health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-crashdump-1890-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-crashdump-1890-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-crashdump-1890-390x844.png' },
    ]) {
      const crashPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const crashErrors = [];
      crashPage.on('pageerror', (error) => crashErrors.push(error.message));
      await crashPage.addInitScript(stubBridge(), version);
      await crashPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await crashPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await crashPage.locator('#crashDumpLoad').click();
      await crashPage.waitForFunction(() => document.querySelectorAll('#crashDumpList li').length === 5);
      await crashPage.waitForTimeout(200);
      const crashLayout = await crashPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#crashDumpCard'),
          rows: document.querySelectorAll('#crashDumpList li').length,
          summary: document.querySelector('#crashDumpState')?.textContent || '',
          tone: document.querySelector('#crashDumpCard')?.dataset.tone || '',
        };
      });
      assert.equal(crashErrors.length, 0, `${size.file}: page errors: ${crashErrors.join('; ')}`);
      assert.equal(crashLayout.rows, 5, `${size.file}: crash dump rows`);
      assert.match(crashLayout.summary, /crash dump small/, `${size.file}: crash dump summary`);
      assert.equal(crashLayout.tone, 'ok', `${size.file}: crash dump tone`);
      assert.ok(crashLayout.card.left >= crashLayout.health.left - 1 && crashLayout.card.right <= crashLayout.health.right + 1, `${size.file}: crash dump card leaves the PC health card`);
      assert.ok(crashLayout.card.left >= 0 && crashLayout.card.right <= size.width + 1, `${size.file}: crash dump card leaves the frame`);
      assert.ok(crashLayout.overflow <= 0, `${size.file}: sideways scroll ${crashLayout.overflow}`);
      await crashPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await crashPage.waitForTimeout(200);
      await crashPage.locator('#crashDumpCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · crash dump card inside the PC health card`);
      await crashPage.close();
    }

    // Power card (1.90.0): one click reads the active power plan, the
    // display timeout, the disk timeout, the cpu state, usb suspend and the
    // pcie link; the card stays inside the PC health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-power-1900-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-power-1900-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-power-1900-390x844.png' },
    ]) {
      const powerPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const powerErrors = [];
      powerPage.on('pageerror', (error) => powerErrors.push(error.message));
      await powerPage.addInitScript(stubBridge(), version);
      await powerPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await powerPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await powerPage.locator('#powerLoad').click();
      await powerPage.waitForFunction(() => document.querySelectorAll('#powerList li').length === 7);
      await powerPage.waitForTimeout(200);
      const powerLayout = await powerPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#powerCard'),
          rows: document.querySelectorAll('#powerList li').length,
          summary: document.querySelector('#powerState')?.textContent || '',
          tone: document.querySelector('#powerCard')?.dataset.tone || '',
        };
      });
      assert.equal(powerErrors.length, 0, `${size.file}: page errors: ${powerErrors.join('; ')}`);
      assert.equal(powerLayout.rows, 7, `${size.file}: power rows`);
      assert.match(powerLayout.summary, /power plan ultimate performance/, `${size.file}: power summary`);
      assert.equal(powerLayout.tone, 'warn', `${size.file}: power tone`);
      assert.ok(powerLayout.card.left >= powerLayout.health.left - 1 && powerLayout.card.right <= powerLayout.health.right + 1, `${size.file}: power card leaves the PC health card`);
      assert.ok(powerLayout.card.left >= 0 && powerLayout.card.right <= size.width + 1, `${size.file}: power card leaves the frame`);
      assert.ok(powerLayout.overflow <= 0, `${size.file}: sideways scroll ${powerLayout.overflow}`);
      await powerPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await powerPage.waitForTimeout(200);
      await powerPage.locator('#powerCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · power card inside the PC health card`);
      await powerPage.close();
    }

    // Privacy card (1.91.0): one click reads the telemetry level, the
    // advertising id, the activity history, the location, the tailored
    // experiences and the suggested apps; the card stays inside the PC
    // health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-privacy-1910-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-privacy-1910-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-privacy-1910-390x844.png' },
    ]) {
      const privacyPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const privacyErrors = [];
      privacyPage.on('pageerror', (error) => privacyErrors.push(error.message));
      await privacyPage.addInitScript(stubBridge(), version);
      await privacyPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await privacyPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await privacyPage.locator('#privacyLoad').click();
      await privacyPage.waitForFunction(() => document.querySelectorAll('#privacyList li').length === 6);
      await privacyPage.waitForTimeout(200);
      const privacyLayout = await privacyPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#privacyCard'),
          rows: document.querySelectorAll('#privacyList li').length,
          summary: document.querySelector('#privacyState')?.textContent || '',
          tone: document.querySelector('#privacyCard')?.dataset.tone || '',
        };
      });
      assert.equal(privacyErrors.length, 0, `${size.file}: page errors: ${privacyErrors.join('; ')}`);
      assert.equal(privacyLayout.rows, 6, `${size.file}: privacy rows`);
      assert.match(privacyLayout.summary, /telemetry security/, `${size.file}: privacy summary`);
      assert.equal(privacyLayout.tone, 'ok', `${size.file}: privacy tone`);
      assert.ok(privacyLayout.card.left >= privacyLayout.health.left - 1 && privacyLayout.card.right <= privacyLayout.health.right + 1, `${size.file}: privacy card leaves the PC health card`);
      assert.ok(privacyLayout.card.left >= 0 && privacyLayout.card.right <= size.width + 1, `${size.file}: privacy card leaves the frame`);
      assert.ok(privacyLayout.overflow <= 0, `${size.file}: sideways scroll ${privacyLayout.overflow}`);
      await privacyPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await privacyPage.waitForTimeout(200);
      await privacyPage.locator('#privacyCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · privacy card inside the PC health card`);
      await privacyPage.close();
    }

    // Defender card (1.92.0): one click reads the real-time protection, the
    // signatures, the last scans, the exclusions, the PUA protection and the
    // tamper protection; the card stays inside the PC health card at three
    // widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-defender-1920-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-defender-1920-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-defender-1920-390x844.png' },
    ]) {
      const defenderPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const defenderErrors = [];
      defenderPage.on('pageerror', (error) => defenderErrors.push(error.message));
      await defenderPage.addInitScript(stubBridge(), version);
      await defenderPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await defenderPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await defenderPage.locator('#defenderLoad').click();
      await defenderPage.waitForFunction(() => document.querySelectorAll('#defenderList li').length === 7);
      await defenderPage.waitForTimeout(200);
      const defenderLayout = await defenderPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#defenderCard'),
          rows: document.querySelectorAll('#defenderList li').length,
          summary: document.querySelector('#defenderState')?.textContent || '',
          tone: document.querySelector('#defenderCard')?.dataset.tone || '',
        };
      });
      assert.equal(defenderErrors.length, 0, `${size.file}: page errors: ${defenderErrors.join('; ')}`);
      assert.equal(defenderLayout.rows, 7, `${size.file}: defender rows`);
      assert.match(defenderLayout.summary, /real-time off/, `${size.file}: defender summary`);
      assert.equal(defenderLayout.tone, 'warn', `${size.file}: defender tone`);
      assert.ok(defenderLayout.card.left >= defenderLayout.health.left - 1 && defenderLayout.card.right <= defenderLayout.health.right + 1, `${size.file}: defender card leaves the PC health card`);
      assert.ok(defenderLayout.card.left >= 0 && defenderLayout.card.right <= size.width + 1, `${size.file}: defender card leaves the frame`);
      assert.ok(defenderLayout.overflow <= 0, `${size.file}: sideways scroll ${defenderLayout.overflow}`);
      await defenderPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await defenderPage.waitForTimeout(200);
      await defenderPage.locator('#defenderCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · defender card inside the PC health card`);
      await defenderPage.close();
    }

    // Services card (1.93.0): one click reads the state and the start type
    // of twelve key Windows services; the card stays inside the PC health
    // card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-services-1930-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-services-1930-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-services-1930-390x844.png' },
    ]) {
      const servicesPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const servicesErrors = [];
      servicesPage.on('pageerror', (error) => servicesErrors.push(error.message));
      await servicesPage.addInitScript(stubBridge(), version);
      await servicesPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await servicesPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await servicesPage.locator('#servicesLoad').click();
      await servicesPage.waitForFunction(() => document.querySelectorAll('#servicesList li').length === 12);
      await servicesPage.waitForTimeout(200);
      const servicesLayout = await servicesPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#servicesCard'),
          rows: document.querySelectorAll('#servicesList li').length,
          summary: document.querySelector('#servicesState')?.textContent || '',
          tone: document.querySelector('#servicesCard')?.dataset.tone || '',
        };
      });
      assert.equal(servicesErrors.length, 0, `${size.file}: page errors: ${servicesErrors.join('; ')}`);
      assert.equal(servicesLayout.rows, 12, `${size.file}: services rows`);
      assert.match(servicesLayout.summary, /5 running/, `${size.file}: services summary`);
      assert.equal(servicesLayout.tone, 'ok', `${size.file}: services tone`);
      assert.ok(servicesLayout.card.left >= servicesLayout.health.left - 1 && servicesLayout.card.right <= servicesLayout.health.right + 1, `${size.file}: services card leaves the PC health card`);
      assert.ok(servicesLayout.card.left >= 0 && servicesLayout.card.right <= size.width + 1, `${size.file}: services card leaves the frame`);
      assert.ok(servicesLayout.overflow <= 0, `${size.file}: sideways scroll ${servicesLayout.overflow}`);
      await servicesPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await servicesPage.waitForTimeout(200);
      await servicesPage.locator('#servicesCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} · services card inside the PC health card`);
      await servicesPage.close();
    }

    // Path card (1.94.0): one click reads the user and machine PATH and checks
    // every folder; the card stays inside the PC health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-path-1940-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-path-1940-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-path-1940-390x844.png' },
    ]) {
      const pathPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const pathErrors = [];
      pathPage.on('pageerror', (error) => pathErrors.push(error.message));
      await pathPage.addInitScript(stubBridge(), version);
      await pathPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await pathPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await pathPage.locator('#pathLoad').click();
      await pathPage.waitForFunction(() => document.querySelectorAll('#pathList li').length === 8);
      await pathPage.waitForTimeout(200);
      const pathLayout = await pathPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#pathCard'),
          rows: document.querySelectorAll('#pathList li').length,
          summary: document.querySelector('#pathState')?.textContent || '',
          tone: document.querySelector('#pathCard')?.dataset.tone || '',
        };
      });
      assert.equal(pathErrors.length, 0, `${size.file}: page errors: ${pathErrors.join('; ')}`);
      assert.equal(pathLayout.rows, 8, `${size.file}: path rows`);
      assert.match(pathLayout.summary, /2 missing/, `${size.file}: path summary`);
      assert.equal(pathLayout.tone, 'warn', `${size.file}: path tone`);
      assert.ok(pathLayout.card.left >= pathLayout.health.left - 1 && pathLayout.card.right <= pathLayout.health.right + 1, `${size.file}: path card leaves the PC health card`);
      assert.ok(pathLayout.card.left >= 0 && pathLayout.card.right <= size.width + 1, `${size.file}: path card leaves the frame`);
      assert.ok(pathLayout.overflow <= 0, `${size.file}: sideways scroll ${pathLayout.overflow}`);
      await pathPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await pathPage.waitForTimeout(200);
      await pathPage.locator('#pathCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} \u00b7 path card inside the PC health card`);
      await pathPage.close();
    }

    // Features card (1.95.0): one click reads the optional Windows features
    // that are on and groups them by family; the card stays inside the PC
    // health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-features-1950-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-features-1950-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-features-1950-390x844.png' },
    ]) {
      const featuresPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const featuresErrors = [];
      featuresPage.on('pageerror', (error) => featuresErrors.push(error.message));
      await featuresPage.addInitScript(stubBridge(), version);
      await featuresPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await featuresPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await featuresPage.locator('#featuresLoad').click();
      await featuresPage.waitForFunction(() => document.querySelectorAll('#featuresList li').length === 12);
      await featuresPage.waitForTimeout(200);
      const featuresLayout = await featuresPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#featuresCard'),
          rows: document.querySelectorAll('#featuresList li').length,
          summary: document.querySelector('#featuresState')?.textContent || '',
          tone: document.querySelector('#featuresCard')?.dataset.tone || '',
        };
      });
      assert.equal(featuresErrors.length, 0, `${size.file}: page errors: ${featuresErrors.join('; ')}`);
      assert.equal(featuresLayout.rows, 12, `${size.file}: features rows`);
      assert.match(featuresLayout.summary, /2 legacy/, `${size.file}: features summary`);
      assert.equal(featuresLayout.tone, 'warn', `${size.file}: features tone`);
      assert.ok(featuresLayout.card.left >= featuresLayout.health.left - 1 && featuresLayout.card.right <= featuresLayout.health.right + 1, `${size.file}: features card leaves the PC health card`);
      assert.ok(featuresLayout.card.left >= 0 && featuresLayout.card.right <= size.width + 1, `${size.file}: features card leaves the frame`);
      assert.ok(featuresLayout.overflow <= 0, `${size.file}: sideways scroll ${featuresLayout.overflow}`);
      await featuresPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await featuresPage.waitForTimeout(200);
      await featuresPage.locator('#featuresCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} \u00b7 features card inside the PC health card`);
      await featuresPage.close();
    }

    // Wi-Fi profiles card (1.96.0): one click reads the saved Wi-Fi networks
    // and names the security type and connection mode; the card stays inside
    // the PC health card at three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-wifi-1960-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-wifi-1960-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-wifi-1960-390x844.png' },
    ]) {
      const wifiPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const wifiErrors = [];
      wifiPage.on('pageerror', (error) => wifiErrors.push(error.message));
      await wifiPage.addInitScript(stubBridge(), version);
      await wifiPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await wifiPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await wifiPage.locator('#wifiLoad').click();
      await wifiPage.waitForFunction(() => document.querySelectorAll('#wifiList li').length === 6);
      await wifiPage.waitForTimeout(200);
      const wifiLayout = await wifiPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#wifiCard'),
          rows: document.querySelectorAll('#wifiList li').length,
          summary: document.querySelector('#wifiState')?.textContent || '',
          tone: document.querySelector('#wifiCard')?.dataset.tone || '',
        };
      });
      assert.equal(wifiErrors.length, 0, `${size.file}: page errors: ${wifiErrors.join('; ')}`);
      assert.equal(wifiLayout.rows, 6, `${size.file}: wifi rows`);
      assert.match(wifiLayout.summary, /3 weak/, `${size.file}: wifi summary`);
      assert.equal(wifiLayout.tone, 'warn', `${size.file}: wifi tone`);
      assert.ok(wifiLayout.card.left >= wifiLayout.health.left - 1 && wifiLayout.card.right <= wifiLayout.health.right + 1, `${size.file}: wifi card leaves the PC health card`);
      assert.ok(wifiLayout.card.left >= 0 && wifiLayout.card.right <= size.width + 1, `${size.file}: wifi card leaves the frame`);
      assert.ok(wifiLayout.overflow <= 0, `${size.file}: sideways scroll ${wifiLayout.overflow}`);
      await wifiPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await wifiPage.waitForTimeout(200);
      await wifiPage.locator('#wifiCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} \u00b7 wifi card inside the PC health card`);
      await wifiPage.close();
    }

    // Accounts card (1.97.0): one click reads the local accounts, the admins
    // and the sign-in risks; the card stays inside the PC health card at
    // three widths.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-accounts-1970-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-accounts-1970-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-accounts-1970-390x844.png' },
    ]) {
      const accountsPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const accountsErrors = [];
      accountsPage.on('pageerror', (error) => accountsErrors.push(error.message));
      await accountsPage.addInitScript(stubBridge(), version);
      await accountsPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await accountsPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await accountsPage.locator('#accountsLoad').click();
      await accountsPage.waitForFunction(() => document.querySelectorAll('#accountsList li').length === 6);
      await accountsPage.waitForTimeout(200);
      const accountsLayout = await accountsPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          card: box('#accountsCard'),
          rows: document.querySelectorAll('#accountsList li').length,
          summary: document.querySelector('#accountsState')?.textContent || '',
          tone: document.querySelector('#accountsCard')?.dataset.tone || '',
        };
      });
      assert.equal(accountsErrors.length, 0, `${size.file}: page errors: ${accountsErrors.join('; ')}`);
      assert.equal(accountsLayout.rows, 6, `${size.file}: accounts rows`);
      assert.match(accountsLayout.summary, /1 risk/, `${size.file}: accounts summary`);
      assert.equal(accountsLayout.tone, 'warn', `${size.file}: accounts tone`);
      assert.ok(accountsLayout.card.left >= accountsLayout.health.left - 1 && accountsLayout.card.right <= accountsLayout.health.right + 1, `${size.file}: accounts card leaves the PC health card`);
      assert.ok(accountsLayout.card.left >= 0 && accountsLayout.card.right <= size.width + 1, `${size.file}: accounts card leaves the frame`);
      assert.ok(accountsLayout.overflow <= 0, `${size.file}: sideways scroll ${accountsLayout.overflow}`);
      await accountsPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await accountsPage.waitForTimeout(200);
      await accountsPage.locator('#accountsCard').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} \u00b7 accounts card inside the PC health card`);
      await accountsPage.close();
    }

    // Repo agent row (1.98.0): one line with the last decision, the hit rate
    // and the blocked count; the row stays inside the PC health card at three
    // widths and shows the line from the saved memory.
    for (const size of [
      { width: 1920, height: 1080, file: 'ezuryseth-agent-1980-1920x1080.png' },
      { width: 1440, height: 900, file: 'ezuryseth-agent-1980-1440x900.png' },
      { width: 390, height: 844, file: 'ezuryseth-agent-1980-390x844.png' },
    ]) {
      const agentPage = await browser.newPage({ viewport: { width: size.width, height: size.height } });
      const agentErrors = [];
      agentPage.on('pageerror', (error) => agentErrors.push(error.message));
      await agentPage.addInitScript(stubBridge(), version);
      await agentPage.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
      await agentPage.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
      await agentPage.waitForFunction(() => /^agent: refresh the test cache/.test(document.querySelector('#agentLine')?.textContent || ''));
      await agentPage.waitForTimeout(200);
      const agentLayout = await agentPage.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health: box('#performanceCard'),
          row: box('#agentRow'),
          line: document.querySelector('#agentLine')?.textContent || '',
          tone: document.querySelector('#agentRow')?.dataset.tone || '',
          state: document.querySelector('#agentRow')?.dataset.state || '',
        };
      });
      assert.equal(agentErrors.length, 0, `${size.file}: page errors: ${agentErrors.join('; ')}`);
      assert.match(agentLayout.line, /^agent: refresh the test cache \u00b7 hit rate 100% \(2\/2\) \u00b7 0 blocked$/, `${size.file}: agent line`);
      assert.equal(agentLayout.tone, 'ok', `${size.file}: agent tone`);
      assert.equal(agentLayout.state, 'ready', `${size.file}: agent state`);
      assert.ok(agentLayout.row.left >= agentLayout.health.left - 1 && agentLayout.row.right <= agentLayout.health.right + 1, `${size.file}: agent row leaves the PC health card`);
      assert.ok(agentLayout.row.left >= 0 && agentLayout.row.right <= size.width + 1, `${size.file}: agent row leaves the frame`);
      assert.ok(agentLayout.overflow <= 0, `${size.file}: sideways scroll ${agentLayout.overflow}`);
      await agentPage.addStyleTag({ content: '.section-nav, .skip-link, .toast, #bootStatus { display: none !important; } #main { overflow: visible !important; height: auto !important; max-height: none !important; } html, body { height: auto !important; overflow: visible !important; }' });
      await agentPage.waitForTimeout(200);
      await agentPage.locator('#agentRow').screenshot({ path: path.join(OUT, size.file) });
      console.log(`render: ${size.file} \u00b7 repo agent row inside the PC health card`);
      await agentPage.close();
    }

    await browser.close();
    server.close();
  }
}

main().catch((error) => {
  console.error(`render-pages: ${error.message}`);
  process.exit(1);
});
