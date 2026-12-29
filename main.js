'use strict';

const mainStartedAt = Date.now();
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const { app, BrowserWindow, Menu, ipcMain, shell, clipboard, dialog, screen, powerMonitor } = require('electron');
const { isTrustedIpcSender } = require('./src/ipc-trust');
const { createDeviceProfileCache } = require('./src/device-cache');
const { createDiagLog } = require('./src/diag-log');
const { createOperationLock } = require('./src/operation-lock');
const { createScanCache } = require('./src/scan-cache');
const {
  classifyDevice,
  detectDeviceProfile,
  deviceLabel,
  parseWindowsBuild,
} = require('./src/device-profile');
const { readBatteryHealth } = require('./src/battery-health');
const { readBatteryReport } = require('./src/battery-report');
const { readBuildSignature } = require('./src/build-signature');
const { sanitizeWindowState } = require('./src/window-state');

const { runOptimization, clearShaderCaches } = require('./src/optimizer');
const { normalizeCachePicks, normalizeTempPick } = require('./src/cache-picks');
const { normalizeRemindDays } = require('./src/reminder');
const { normalizeKeepList } = require('./src/keep-list');
const { normalizePortWatch } = require('./src/port-watch');
const { scanLargeFiles } = require('./src/large-files');
const { scanBreakdown } = require('./src/storage-breakdown');
const { scanDuplicates } = require('./src/duplicates');
const { normalizeScanSkip } = require('./src/scan-skip');
const { createRestorePoint, restorePointStep } = require('./src/restore-point');
const { readRebootPending } = require('./src/reboot-pending');
const { readPowerPlan } = require('./src/power-plan');
const { readSystemFacts } = require('./src/system-facts');
const { readWindowsVersion } = require('./src/windows-version');
const { readDriveHealth } = require('./src/drive-health');
const { estimateCleanup } = require('./src/cleanup-estimate');
const { measureRecycleBin, emptyRecycleBin } = require('./src/recycle-bin');
const { readStability } = require('./src/stability-report');
const { readBootTimes } = require('./src/boot-times');
const { readStartupImpact } = require('./src/startup-impact');
const { readLogonTasks } = require('./src/logon-tasks');
const { readSecurityCheck } = require('./src/security-check');
const { readWindowsSettings } = require('./src/windows-settings');
const { readRestorePoints } = require('./src/restore-points');
const { readDriverDates } = require('./src/driver-dates');
const { readRecoveryRepair } = require('./src/recovery-repair');
const { readHostsFile } = require('./src/hosts-file');
const { readPendingRestart } = require('./src/pending-restart');
const { readShutdownImpact } = require('./src/shutdown-impact');
const { readMemoryInfo } = require('./src/memory-info');
const { readFirmwareInfo } = require('./src/firmware-info');
const { readProxySettings } = require('./src/proxy-settings');
const { readNetworkInfo } = require('./src/network-info');
const { readPageFile } = require('./src/page-file');
const { readSharingCheck } = require('./src/sharing-check');
const { readSleepCheck } = require('./src/sleep-check');
const { readTimeCheck } = require('./src/time-check');
const { readCrashDumpCheck } = require('./src/crash-dump-check');
const { readPowerCheck } = require('./src/power-check');
const { readPrivacyCheck } = require('./src/privacy-check');
const { readDefenderCheck } = require('./src/defender-check');
const { readServicesCheck } = require('./src/services-check');
const { readPathCheck } = require('./src/path-check');
const { readFeaturesCheck } = require('./src/features-check');
const { readWifiProfiles } = require('./src/wifi-profiles');
const { readAccountsCheck } = require('./src/accounts-check');
const { readDeviceProblems } = require('./src/device-problems');
const { readUpdateHistory } = require('./src/update-history');
const { measureSystemSpace } = require('./src/system-space');
const { readInstalledApps } = require('./src/installed-apps');
const { readListeningPorts } = require('./src/listening-ports');
const { readPortDetails } = require('./src/port-details');
const { repairListeners } = require('./src/repair-listeners');
const {
  REGISTRY_TWEAKS,
  buildRegistryArguments,
  runProcess: runRegistryProcess,
} = require('./src/system-tweaks');
const { runFullOptimization } = require('./src/full-optimization');
const { optimizeMemory } = require('./src/memory-optimizer');
const {
  applyNetworkTweaks,
  readNetworkTweaksBackup,
  restoreNetworkTweaks,
} = require('./src/network-tweaks');
const { auditNetwork, applyTcpProfile, restoreTcpProfile } = require('./src/network-audit');
const {
  applyDnsProvider,
  benchmarkDns,
  readDnsBackup,
  restoreDns,
} = require('./src/dns-resolver');
const { listStorageVolumes, trimStorageVolumes } = require('./src/storage-optimize');
const {
  applyPowerTweaks,
  readPowerTweaksState,
  restorePowerTweaks,
} = require('./src/power-tweaks');
const {
  applyPowerThrottling,
  readPowerThrottlingState,
  restorePowerThrottling,
} = require('./src/power-throttling');
const {
  applyUltimatePerformance,
  readUltimatePerformanceState,
  restoreUltimatePerformance,
} = require('./src/ultimate-performance');
const { measureConnection } = require('./src/latency');
const { AutoOptimizer } = require('./src/auto-optimizer');
const { listStartupApps, setStartupAppEnabled } = require('./src/startup-apps');
const {
  backupTaskbarLayout,
  readTaskbarLayout,
  restoreTaskbarLayout,
} = require('./src/taskbar-layout');
const { applyServiceTweaks, restoreServiceBackup, getServiceState } = require('./src/service-tweaks');
const { listTopProcesses } = require('./src/process-list');
const { auditSystem } = require('./src/system-audit');
const { getTweakAudit } = require('./src/tweak-audit');
const { buildPerformanceScore } = require('./src/performance-score');
const { classifyBottleneck, createGpuLoadCache } = require('./src/gpu-load');
const { readWindowsGpuInfo } = require('./src/gpu-hardware');
const {
  SNAPSHOT_FILE_NAME,
  archiveSnapshotFile,
  clearSnapshot,
  ensureSnapshotFile,
  inspectSnapshot,
  restoreSystemSnapshot,
  runWithSnapshotGate,
  snapshotStateSummary,
} = require('./src/windows-rollback');
const { downloadPercent, formatSpeed, formatEta, speedSample, shortDigest } = require('./src/update-feed');
const { backupText, parseBackup } = require('./src/settings-backup');
const { passDigest } = require('./src/pass-digest');
const { estimatePreviewText } = require('./src/estimate-preview');
const githubUpdate = require('./src/github-update');
const stagedUpdate = require('./src/update-state');
const installPlan = require('./src/install-plan');
const { cacheSuccess } = require('./src/release-history');
const repoAgent = require('./src/agent');
const Store = require('./src/store');

const APP_NAME = 'Ezuryseth';
const WINDOW_SHOW_FALLBACK_MS = 6000;
const AUDIT_CACHE_TTL_MS = 10 * 60 * 1000;
const GPU_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CPU_SAMPLE_WINDOWS = 3;
const CPU_SAMPLE_WINDOW_MS = 120;
// The battery state changes while the app stays open; the chassis does not.
const DEVICE_PROFILE_TTL_MS = 60 * 1000;
const LEGACY_USER_DATA_NAMES = ['FPS Booster Pro', 'fps-booster-pro'];
// A full optimization report is a few thousand characters. The old 2000 cap
// cut the copied text in silence while the window still said "Copied".
const CLIPBOARD_MAX_CHARS = 512 * 1024;
const LEGACY_USER_DATA_ITEMS = [
  'settings.json',
  'windows-rollback.json',
  'startup-apps.json',
];

app.setName(APP_NAME);
Menu.setApplicationMenu(null);

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`Ezuryseth ${app.getVersion()}`);
  console.log('Usage: Ezuryseth [options]');
  console.log('');
  console.log('Options:');
  console.log('  -h, --help          show this help and exit');
  console.log('  --version           show the version and exit');
  console.log('  --smoke-test        open the window, check it loads and exit');
  console.log('  --smoke-tweak       apply and restore the transparency check');
  console.log('  --minimized         start hidden for an automated check');
  console.log('  --test-offscreen    show an off-screen window for an automated check');
  console.log('  --startup-probe     print cold start timings and exit');
  console.log('  --updated           finish a portable update and remove the old file');
  console.log('  --agent-run         run one repo agent cycle and exit');
  console.log('  --agent-status      print the repo agent status and exit');
  console.log('  --dry-run           with --agent-run: report without writing or learning');
  console.log('  --json              with --agent-run or --agent-status: print JSON');
  process.exit(0);
}

if (process.argv.includes('--version')) {
  console.log(`Ezuryseth ${app.getVersion()}`);
  process.exit(0);
}

if (process.argv.includes('--agent-status')) {
  const summary = repoAgent.status();
  if (process.argv.includes('--json')) console.log(JSON.stringify(summary, null, 2));
  else console.log(summary.report_line);
  process.exit(0);
}

if (process.argv.includes('--agent-run')) {
  const report = repoAgent.run_cycle({ dryRun: process.argv.includes('--dry-run') });
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(report.report_line);
    if (report.result) console.log(`${report.result.ok ? 'ok' : 'failed'} · ${report.result.detail}`);
  }
  process.exit(0);
}

const isSmokeTest = process.argv.includes('--smoke-test');
const isSmokeTweak = process.argv.includes('--smoke-tweak');
const isMinimizedTest = process.argv.includes('--minimized');
const isOffscreenTest = process.argv.includes('--test-offscreen');
const isStartupProbe = process.argv.includes('--startup-probe');
const isUnattendedTest = isMinimizedTest || isOffscreenTest || isStartupProbe;
const hasSingleInstanceLock = isSmokeTest || isStartupProbe ? true : app.requestSingleInstanceLock();
const probeCreatedAt = typeof process.getCreationTime === 'function' ? process.getCreationTime() : null;
const probeMarks = { readyToShowAt: null, didFinishLoadAt: null, mainLoadedAt: Date.now(), requiresMs: Date.now() - mainStartedAt };

let mainWindow = null;
let store = null;
let autoOptimizer = null;
let auditCache = null;
let smokeTweakState = null;
let smokeTweakTimer = null;
let gpuCache = null;
let quitting = false;
let quitCleanupDone = false;

function cacheFilePath(name) {
  return path.join(app.getPath('userData'), name);
}

const AUDIT_CACHE_VERSION = 2;

function getAuditCache() {
  if (!auditCache) {
    auditCache = createScanCache({
      filePath: cacheFilePath('windows-audit-cache.json'),
      ttlMs: AUDIT_CACHE_TTL_MS,
    });
  }
  return auditCache;
}

function getGpuCache() {
  if (!gpuCache) {
    gpuCache = createScanCache({
      filePath: cacheFilePath('gpu-cache.json'),
      ttlMs: GPU_CACHE_TTL_MS,
    });
  }
  return gpuCache;
}

function invalidateAuditCache() {
  if (!auditCache) return;
  void auditCache.clear().catch((error) => console.warn('Audit cache:', error.message));
}

function invalidateGpuCache() {
  gpuInfoPromise = null;
  if (!gpuCache) return;
  void gpuCache.clear().catch((error) => console.warn('GPU cache:', error.message));
}
let staticInfoPromise = null;
let buildSignaturePromise = null;
// Short-lived storage scan for the setup drive health row (see the handler).
const DRIVE_HEALTH_TTL_MS = 60000;
let driveHealthScan = null;
let driveHealthScanAt = 0;

let gpuInfoPromise = null;
let adminPromise = null;
let deviceProfiles = null;
let diagLog = null;

const SMOKE_TWEAK = REGISTRY_TWEAKS.find((tweak) => tweak.id === 'transparency');
const SMOKE_TWEAK_RESTORE_MS = 20000;

function parseRegistryDword(stdout, name) {
  const pattern = new RegExp(`^\\s*${name}\\s+REG_DWORD\\s+(0x[0-9a-f]+|\\d+)$`, 'mi');
  const match = String(stdout || '').match(pattern);
  return match ? Number.parseInt(match[1], match[1].startsWith('0x') ? 16 : 10) : null;
}

async function readSmokeTweak() {
  if (!SMOKE_TWEAK) throw new Error('The transparency tweak definition is missing.');
  const result = await runRegistryProcess('reg', ['query', SMOKE_TWEAK.key, '/v', SMOKE_TWEAK.name]);
  if (!result.ok) return { exists: false, value: null };
  return { exists: true, value: parseRegistryDword(result.stdout, SMOKE_TWEAK.name) };
}

async function applySmokeTweak() {
  if (!SMOKE_TWEAK) throw new Error('The transparency tweak definition is missing.');
  const before = await readSmokeTweak();
  const applied = await runRegistryProcess('reg', buildRegistryArguments(SMOKE_TWEAK));
  if (!applied.ok) throw new Error(`Could not apply the transparency tweak: ${applied.stderr || applied.code}`);
  const after = await readSmokeTweak();
  if (after.value !== 0) throw new Error('The transparency tweak did not write value 0.');
  smokeTweakState = {
    active: true,
    status: 'applied',
    label: SMOKE_TWEAK.label,
    key: SMOKE_TWEAK.key,
    name: SMOKE_TWEAK.name,
    value: 0,
    before,
    restoreSeconds: Math.round(SMOKE_TWEAK_RESTORE_MS / 1000),
  };
  smokeTweakTimer = setTimeout(() => {
    restoreSmokeTweak().catch((error) => console.error('Smoke tweak restore failed:', error.message));
  }, SMOKE_TWEAK_RESTORE_MS);
}

function restoreSmokeTweakSync() {
  if (!smokeTweakState || smokeTweakState.status !== 'applied' || !SMOKE_TWEAK) return;
  const { before } = smokeTweakState;
  try {
    if (before && before.exists) {
      const value = Number.isInteger(before.value) ? before.value : 1;
      require('node:child_process').execFileSync('reg', [
        'add', SMOKE_TWEAK.key, '/v', SMOKE_TWEAK.name, '/t', 'REG_DWORD', '/d', String(value), '/f',
      ]);
    } else {
      require('node:child_process').execFileSync('reg', [
        'delete', SMOKE_TWEAK.key, '/v', SMOKE_TWEAK.name, '/f',
      ], { stdio: 'ignore' });
    }
    smokeTweakState = { ...smokeTweakState, status: 'restored' };
  } catch (error) {
    console.error('Smoke tweak restore failed:', error.message);
  }
}

async function restoreSmokeTweak() {
  if (!smokeTweakState || smokeTweakState.status !== 'applied' || !SMOKE_TWEAK) return;
  if (smokeTweakTimer) {
    clearTimeout(smokeTweakTimer);
    smokeTweakTimer = null;
  }
  const { before } = smokeTweakState;
  let result;
  if (before && before.exists) {
    const value = Number.isInteger(before.value) ? before.value : 1;
    result = await runRegistryProcess('reg', [
      'add', SMOKE_TWEAK.key, '/v', SMOKE_TWEAK.name, '/t', 'REG_DWORD', '/d', String(value), '/f',
    ]);
  } else {
    result = await runRegistryProcess('reg', ['delete', SMOKE_TWEAK.key, '/v', SMOKE_TWEAK.name, '/f']);
    if (result.code === 1) result = { ok: true };
  }
  if (!result.ok) throw new Error('Could not restore the transparency value.');
  const after = await readSmokeTweak();
  const expected = before && before.exists ? before.value : null;
  if (after.value !== expected) throw new Error('The transparency value did not return to its first state.');
  smokeTweakState = { ...smokeTweakState, status: 'restored', value: expected };
}

function createWindow() {
  const savedWindow = sanitizeWindowState(
    store ? store.get().windowState : null,
    typeof screen.getAllDisplays === 'function' ? screen.getAllDisplays() : []
  );
  mainWindow = new BrowserWindow({
    width: savedWindow.width,
    height: savedWindow.height,
    minWidth: 1000,
    minHeight: 720,
    show: false,
    ...(savedWindow.x !== null ? { x: savedWindow.x, y: savedWindow.y } : {}),
    ...(isUnattendedTest ? { x: -32000, y: -32000, skipTaskbar: true } : {}),
    frame: false,
    backgroundColor: '#0b0d11',
    title: APP_NAME,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html')).catch((error) => {
    console.error('Could not load the application window:', error);
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    console.error(`Renderer failed to load (${errorCode}): ${errorDescription} · ${validatedURL}`);
    if (isSmokeTest) {
      app.exit(1);
      return;
    }
    if (isUnattendedTest) return;
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
    dialog.showErrorBox(
      'Ezuryseth could not load',
      'The application window failed to load. Close the app and start it again.'
    );
  });

  // A renderer that died on load used to be reloaded, and reported again, on
  // every crash: an endless loop of modal boxes. Reload once; a second crash
  // before the page has loaded asks for a restart instead of trying again.
  let crashReloads = 0;
  // A successful load ends the episode: a later, unrelated crash gets its own
  // reload instead of a restart prompt for the rest of the session.
  mainWindow.webContents.on('did-finish-load', () => { crashReloads = 0; });
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    const reason = details && details.reason ? String(details.reason) : 'unknown';
    const exitCode = details && Number.isFinite(details.exitCode) ? details.exitCode : -1;
    if (diagLog) diagLog.write('error', 'renderer crashed', `${reason} · exit ${exitCode}`);
    console.error('Renderer process exited:', reason, exitCode);
    if (isSmokeTest) {
      app.exit(1);
      return;
    }
    if (isUnattendedTest) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.show();
    if (crashReloads >= 1) {
      dialog.showErrorBox(
        'Ezuryseth needs a restart',
        'The interface process stopped again. Close the app and start it again.'
      );
      return;
    }
    crashReloads += 1;
    dialog.showErrorBox(
      'Ezuryseth needs to reload',
      'The interface process stopped unexpectedly. The window will reload once.'
    );
    mainWindow.reload();
  });

  // The window used to open at 1280x920 on every start, whatever the user had
  // chosen. Save the normal bounds on close and restore them next time.
  mainWindow.on('close', () => {
    if (isSmokeTest || isUnattendedTest || !store) return;
    try {
      const bounds = typeof mainWindow.getNormalBounds === 'function'
        ? mainWindow.getNormalBounds()
        : typeof mainWindow.getBounds === 'function'
          ? mainWindow.getBounds()
          : null;
      if (!bounds || !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) return;
      store.set({
        windowState: {
          width: Math.round(bounds.width),
          height: Math.round(bounds.height),
          x: Math.round(bounds.x),
          y: Math.round(bounds.y),
          maximized: typeof mainWindow.isMaximized === 'function' && mainWindow.isMaximized(),
        },
      });
    } catch (error) {
      console.warn('Window state:', error.message);
    }
  });

  if (savedWindow.maximized && !isUnattendedTest) mainWindow.maximize();

  // ready-to-show is the normal path. If the renderer never paints, the timer
  // still reveals the window so the app cannot sit hidden with no way in.
  let showFallback = null;
  const revealWindow = () => {
    if (showFallback) {
      clearTimeout(showFallback);
      showFallback = null;
    }
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (isStartupProbe) {
      probeMarks.readyToShowAt = probeMarks.readyToShowAt || Date.now();
      mainWindow.setSkipTaskbar(true);
      mainWindow.showInactive();
      return;
    }
    if (isSmokeTest) return;
    if (isMinimizedTest) {
      // Keep test runs out of the user's way: off-screen, hidden and without a
      // taskbar entry. This is quieter than minimizing, which can still flash.
      mainWindow.setSkipTaskbar(true);
      mainWindow.hide();
      return;
    }
    if (isOffscreenTest) {
      // The interface test needs a live renderer. Showing an off-screen window
      // avoids Chromium's hidden-page throttling while staying out of the way.
      mainWindow.setSkipTaskbar(true);
      mainWindow.showInactive();
      return;
    }
    mainWindow.show();
  };

  mainWindow.once('ready-to-show', revealWindow);
  if (!isSmokeTest && !isMinimizedTest) {
    showFallback = setTimeout(() => {
      console.warn(`The window did not report ready-to-show in ${WINDOW_SHOW_FALLBACK_MS} ms; showing it now.`);
      revealWindow();
    }, WINDOW_SHOW_FALLBACK_MS);
    // The app keeps the process alive. A test with a fake window should not.
    if (typeof showFallback.unref === 'function') showFallback.unref();
  }

  if (isSmokeTest) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(() => app.exit(0), 1500);
    });
  }

  if (isStartupProbe) {
    mainWindow.webContents.once('did-finish-load', async () => {
      probeMarks.didFinishLoadAt = Date.now();
      let marks = {};
      for (let attempt = 0; attempt < 20; attempt += 1) {
        try {
          marks = await mainWindow.webContents.executeJavaScript('window.__ezurysethBoot || {}');
        } catch {
          marks = {};
        }
        if (marks && marks.coreReady) break;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      const now = Date.now();
      const since = (stamp) => (probeCreatedAt && stamp ? stamp - probeCreatedAt : null);
      console.log(`STARTUP_PROBE ${JSON.stringify({
        totalMs: probeCreatedAt ? now - probeCreatedAt : null,
        mainLoadedMs: since(probeMarks.mainLoadedAt),
        requiresMs: probeMarks.requiresMs,
        readyToShowMs: since(probeMarks.readyToShowAt),
        didFinishLoadMs: since(probeMarks.didFinishLoadAt),
        coreReadyMs: since(probeMarks.didFinishLoadAt) !== null && marks.coreReady
          ? since(probeMarks.didFinishLoadAt) + marks.coreReady
          : null,
        marks,
      })}`);
      app.exit(0);
    });
  }

  const notifyState = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send('window:state', { maximized: mainWindow.isMaximized() });
  };

  mainWindow.on('maximize', notifyState);
  mainWindow.on('unmaximize', notifyState);
  // Coming back to the window is a natural moment to look for a new release;
  // the helper rate-limits it to one check a minute.
  mainWindow.on('focus', () => {
    checkUpdateOnFocus();
  });
  mainWindow.on('closed', () => {
    if (showFallback) {
      clearTimeout(showFallback);
      showFallback = null;
    }
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function broadcastAutoStatus(status) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('auto:status', status);
}

function createAutoOptimizer() {
  return new AutoOptimizer({
    trimMemory: async () => optimizeMemory({ isAdmin: await getAdminStatus() }),
    onStatus: broadcastAutoStatus,
  });
}

function migrateLegacyUserData() {
  const current = app.getPath('userData');
  const appData = app.getPath('appData');
  if (!current || !appData) return;

  for (const legacyName of LEGACY_USER_DATA_NAMES) {
    const legacy = path.join(appData, legacyName);
    if (legacy === current || !fs.existsSync(legacy)) continue;

    try {
      fs.mkdirSync(current, { recursive: true });
      for (const item of LEGACY_USER_DATA_ITEMS) {
        const source = path.join(legacy, item);
        const destination = path.join(current, item);
        if (!fs.existsSync(source) || fs.existsSync(destination)) continue;
        fs.cpSync(source, destination, { recursive: true, force: false, errorOnExist: false });
      }
    } catch (error) {
      console.warn(`Could not migrate ${legacyName} data: ${error.message}`);
    }
  }
}

const EXCLUSIVE_IPC_OPERATIONS = new Map([
  ['optimize:run', 'an optimization'],
  ['optimize:full', 'the full optimization'],
  ['system:rollback', 'a Windows rollback'],
  ['system:rollback-archive', 'rollback maintenance'],
  ['services:apply', 'the service profile'],
  ['services:restore', 'the service restore'],
  ['startup:set', 'a startup change'],
  ['taskbar:backup', 'the taskbar layout backup'],
  ['taskbar:restore', 'the taskbar layout restore'],
  ['cache:clear-shaders', 'the shader cache repair'],
  ['memory:optimize', 'the memory trim'],
  ['network:optimize', 'the network optimization'],
  ['network:tweaks-restore', 'the network tune-up restore'],
  ['network:tcp-apply', 'the TCP profile'],
  ['network:tcp-restore', 'the TCP restore'],
  ['dns:apply', 'the DNS change'],
  ['dns:restore', 'the DNS restore'],
  ['storage:trim', 'the SSD TRIM'],
  ['storage:recycle-empty', 'empty the Recycle Bin'],
  ['power:apply', 'the USB/PCIe power change'],
  ['power:restore', 'the USB/PCIe restore'],
  ['experimental:power-throttling-apply', 'the power-throttling change'],
  ['experimental:power-throttling-restore', 'the power-throttling restore'],
  ['experimental:ultimate-performance-apply', 'the Ultimate Performance change'],
  ['experimental:ultimate-performance-restore', 'the Ultimate Performance restore'],
  ['auto:set-enabled', 'the auto-optimize change'],
]);
const operationLock = createOperationLock();

function createIpcHandler(channel, fn, getWindow = () => mainWindow) {
  return async (event, ...args) => {
    if (!isTrustedIpcSender(event, getWindow())) {
      if (diagLog) diagLog.write('warn', 'ipc rejected', channel);
      return { ok: false, error: 'Untrusted IPC sender.' };
    }
    const operation = EXCLUSIVE_IPC_OPERATIONS.get(channel);
    try {
      const data = operation
        ? await operationLock.run(operation, () => fn(...args))
        : await fn(...args);
      if (operation) invalidateAuditCache();
      return { ok: true, data };
    } catch (error) {
      if (operation) invalidateAuditCache();
      const message = error instanceof Error ? error.message : String(error);
      if (diagLog) diagLog.write('error', `ipc ${channel}`, message);
      return { ok: false, error: message };
    }
  };
}

let repairCancelled = false;

function handle(channel, fn) {
  ipcMain.handle(channel, createIpcHandler(channel, fn));
}

// Exposed for the handler test. Production calls it without arguments and
// gets the real IPC bus, window and GitHub client.
function registerReleaseHistoryIpc(options = {}) {
  const bus = options.ipcMain || ipcMain;
  const getWindow = options.getWindow || (() => mainWindow);
  const listReleases = options.listReleases || (() => githubUpdate.listReleases());
  const read = cacheSuccess(() => listReleases().then((releases) => ({ releases })));
  bus.handle('app:release-history', createIpcHandler('app:release-history', read, getWindow));
  return read;
}

function detectAdmin() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(false);
    const whoami = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'whoami.exe');
    execFile(
      whoami,
      ['/groups', '/fo', 'csv', '/nh'],
      { windowsHide: true, timeout: 3000, maxBuffer: 512 * 1024 },
      (error, stdout) => {
        // High (12288) or System (16384) integrity means the process is elevated.
        resolve(!error && /S-1-16-(12288|16384)\b/i.test(String(stdout)));
      }
    );
  });
}

function getAdminStatus() {
  if (!adminPromise) adminPromise = detectAdmin();
  return adminPromise;
}

function getDeviceProfile() {
  if (!deviceProfiles) {
    deviceProfiles = createDeviceProfileCache({
      detect: () => detectDeviceProfile().catch((error) => {
        console.warn('Device profile:', error.message);
        return classifyDevice();
      }),
      ttlMs: DEVICE_PROFILE_TTL_MS,
    });
  }
  return deviceProfiles.get();
}

// The profile cache lives for a minute. Windows knows the instant the laptop
// changes power source, so refresh at once instead of waiting for the window.
function watchPowerSource() {
  if (!powerMonitor || typeof powerMonitor.on !== 'function') return false;
  const refresh = (label) => {
    if (deviceProfiles) deviceProfiles.clear();
    if (diagLog) diagLog.write('info', 'power source', label);
  };
  powerMonitor.on('on-ac', () => refresh('on AC'));
  powerMonitor.on('on-battery', () => refresh('on battery'));
  return true;
}

function rollbackFilePath() {
  return path.join(app.getPath('userData'), SNAPSHOT_FILE_NAME);
}
function startupAppsPath() {
  return path.join(app.getPath('userData'), 'startup-apps.json');
}

function serviceBackupPath() {
  return path.join(app.getPath('userData'), 'service-backup.json');
}

function networkBackupPath() {
  return path.join(app.getPath('userData'), 'network-backup.json');
}

function networkTweaksBackupPath() {
  return path.join(app.getPath('userData'), 'network-tweaks-backup.json');
}

function dnsBackupPath() {
  return path.join(app.getPath('userData'), 'dns-backup.json');
}

function powerBackupPath() {
  return path.join(app.getPath('userData'), 'power-backup.json');
}

function powerThrottlingBackupPath() {
  return path.join(app.getPath('userData'), 'power-throttling-backup.json');
}

function ultimatePerformanceBackupPath() {
  return path.join(app.getPath('userData'), 'ultimate-performance-backup.json');
}

async function ensureWindowsSnapshot() {
  return ensureSnapshotFile(rollbackFilePath());
}

function quotePowerShell(value) {
  const text = String(value);
  if (/[\r\n]/.test(text)) throw new Error('The path contains invalid characters.');
  return `'${text.replace(/'/g, "''")}'`;
}

function restoreSingleInstanceLock() {
  const locked = app.requestSingleInstanceLock();
  if (!locked) app.quit();
  return locked;
}

function relaunchElevated() {
  return new Promise((resolve, reject) => {
    const executable = process.execPath;
    const appArguments = app.isPackaged ? [] : [app.getAppPath()];
    const argumentList = appArguments.length
      ? ` -ArgumentList @(${appArguments.map(quotePowerShell).join(', ')})`
      : '';
    const script = [
      "$uac = Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System' -Name EnableLUA -ErrorAction SilentlyContinue",
      "if ($null -ne $uac -and [int]$uac.EnableLUA -eq 0) { Write-Output 'UAC_DISABLED'; exit 87 }",
      `Start-Process -FilePath ${quotePowerShell(executable)}${argumentList} -Verb RunAs`,
    ].join('; ');

    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: 60000 },
      (error, stdout, stderr) => {
        if (error) {
          const stderrText = String(stderr || '').trim();
          const stdoutText = String(stdout || '').trim();
          if (String(error.code) === '87' || stdoutText.includes('UAC_DISABLED')) {
            reject(
              new Error(
                `UAC is disabled in Windows. Enable UAC or start ${APP_NAME} as administrator.`
              )
            );
            return;
          }
          reject(new Error(stderrText || error.message || 'Windows rejected the elevation request.'));
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

function getStaticInfo() {
  if (!staticInfoPromise) {
    staticInfoPromise = (async () => {
      const cpus = os.cpus();
      const first = cpus[0] || {};
      const platform = classifyDevice({ release: os.release(), totalmem: os.totalmem() });
      return {
        cpu: {
          brand: String(first.model || '').trim() || 'CPU not detected',
          cores: cpus.length,
          physicalCores: 0,
          speed: Number(first.speed) / 1000 || 0,
        },
        ram: {
          total: Number(os.totalmem()) || 0,
        },
        os: {
          label: `${os.type()} ${os.release()}`.trim(),
          name: platform.windowsName,
          build: platform.windowsBuild,
          isWindows11: platform.isWindows11,
          arch: process.arch,
          hostname: os.hostname(),
        },
        system: {
          manufacturer: '',
          model: '',
        },
      };
    });
  }
  return staticInfoPromise;
}

function withTimeout(promise, milliseconds, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), milliseconds);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function gpuCacheKey() {
  return `${process.platform}|${os.release()}|${process.versions.electron}`;
}

async function computeGpuInfo() {
  if (process.platform === 'win32') {
    try {
      const fast = await readWindowsGpuInfo({ display: currentDisplayInfo() });
      if (fast) return fast;
    } catch {
      // A policy can block reg.exe; keep the WMI path as the fallback.
    }
  }
  return computeGpuInfoSlow();
}

async function computeGpuInfoSlow() {
  const si = require('systeminformation');
  const graphics = await withTimeout(si.graphics(), 8000, 'GPU detection');
  const controllers = Array.isArray(graphics.controllers) ? graphics.controllers : [];
  const displays = Array.isArray(graphics.displays) ? graphics.displays : [];
  const mainDisplay = displays.find((display) => display.main) || displays[0] || {};
  const refreshCandidates = displays
    .map((display) => Number(display.currentRefreshRate) || 0)
    .filter((value) => value > 0);
  const refreshRate = refreshCandidates.length ? Math.max(...refreshCandidates) : 0;
  const vramValues = controllers
    .map((controller) => Number(controller.vram) || 0)
    .filter((value) => value > 0);
  const gpuModels = [...new Set(controllers.map((controller) => controller.model).filter(Boolean))];

  return {
    gpu: {
      model: gpuModels[0] || 'GPU not detected',
      allModels: gpuModels,
      vramGB: vramValues.length ? Math.round(Math.max(...vramValues) / 1024) : 0,
      vendor: controllers[0] ? controllers[0].vendor || '' : '',
    },
    display: {
      width: Number(mainDisplay.currentResX || mainDisplay.resolutionX) || 0,
      height: Number(mainDisplay.currentResY || mainDisplay.resolutionY) || 0,
      refreshRate,
      model: mainDisplay.model || '',
    },
    refreshRate,
  };
}

function currentDisplayInfo() {
  try {
    const primary = screen.getPrimaryDisplay();
    if (!primary) return null;
    const size = primary.size || {};
    return {
      width: Number(size.width) || 0,
      height: Number(size.height) || 0,
      refreshRate: Number(primary.displayFrequency) || 0,
    };
  } catch {
    return null;
  }
}

async function refreshGpuCache(cache) {
  const info = await computeGpuInfo();
  await cache.set({ cacheKey: gpuCacheKey(), info });
  return info;
}

function getGpuInfo() {
  if (!gpuInfoPromise) {
    gpuInfoPromise = (async () => {
      const cache = getGpuCache();
      const cached = await cache.read({ allowStale: true });
      if (cached?.value?.cacheKey === gpuCacheKey() && cached.value.info) {
        if (cached.stale) {
          void refreshGpuCache(cache).catch((error) => console.warn('GPU cache:', error.message));
        }
        const current = currentDisplayInfo();
        if (!current) return cached.value.info;
        const info = cached.value.info;
        return {
          ...info,
          display: {
            ...info.display,
            width: current.width || info.display.width,
            height: current.height || info.display.height,
            refreshRate: current.refreshRate || info.display.refreshRate,
          },
          refreshRate: current.refreshRate || info.refreshRate,
        };
      }
      return refreshGpuCache(cache);
    })().catch((error) => {
      console.warn('Hardware:', error.message);
      return {
        gpu: { model: 'GPU not detected', allModels: [], vramGB: 0, vendor: '' },
        display: { width: 0, height: 0, refreshRate: 0, model: '' },
        refreshRate: 0,
      };
    });
  }
  return gpuInfoPromise;
}

async function loadSystemAudit({ refresh = false } = {}) {
  const cache = getAuditCache();
  const windowsBuild = os.release();
  const isAdmin = await getAdminStatus();
  const cached = await cache.read({ allowStale: true });
  const usable =
    cached?.value?.audit &&
    cached.value.auditVersion === AUDIT_CACHE_VERSION &&
    cached.value.windowsBuild === windowsBuild &&
    cached.value.isAdmin === isAdmin
      ? cached
      : null;

  if (!refresh && usable) {
    return { ...usable.value.audit, stale: usable.stale, cached: true };
  }

  try {
    const audit = await auditSystem({ isAdmin });
    await cache.set({ auditVersion: AUDIT_CACHE_VERSION, windowsBuild, isAdmin, audit });
    return { ...audit, stale: false, cached: false };
  } catch (error) {
    if (usable) {
      return {
        ...usable.value.audit,
        stale: true,
        cached: true,
        warning: error.message,
      };
    }
    throw error;
  }
}

function sampleCpuTimes() {
  let idle = 0;
  let total = 0;
  for (const cpu of os.cpus()) {
    const times = cpu.times;
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  return { idle, total };
}

let previousCpuTimes = sampleCpuTimes();

function cpuLoadBetween(start, end) {
  const idleDelta = end.idle - start.idle;
  const totalDelta = end.total - start.total;
  return totalDelta > 0 ? Math.min(100, Math.max(0, 100 - (idleDelta / totalDelta) * 100)) : 0;
}

function getLiveInfo() {
  const current = sampleCpuTimes();
  const cpuLoad = cpuLoadBetween(previousCpuTimes, current);
  previousCpuTimes = current;
  const memTotal = os.totalmem();
  const memUsed = Math.max(0, memTotal - os.freemem());
  return {
    cpuLoad,
    memUsed,
    memTotal,
    uptime: os.uptime(),
  };
}

/**
 * The dashboard uses the instant delta. The score takes the median of three
 * short 120 ms windows (~360 ms). A 120 ms window still covers several Windows
 * scheduler ticks; longer windows made the score wait without improving the
 * stable median in the local profile. The caller measures before the audit.
 */
async function getStableCpuLoad({
  windows = CPU_SAMPLE_WINDOWS,
  windowMs = CPU_SAMPLE_WINDOW_MS,
} = {}) {
  const samples = [];
  for (let index = 0; index < windows; index += 1) {
    const start = sampleCpuTimes();
    await new Promise((resolve) => setTimeout(resolve, windowMs));
    samples.push(cpuLoadBetween(start, sampleCpuTimes()));
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
}

function getSystemDiskInfo() {
  try {
    const drive = String(process.env.SystemDrive || 'C:').replace(/[\\/]+$/, '');
    const root = `${drive}\\`;
    const stats = fs.statfsSync(root);
    const total = Number(stats.blocks) * Number(stats.bsize);
    const free = Number(stats.bavail) * Number(stats.bsize);
    if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(free) || free < 0) return null;
    return {
      root,
      total,
      free,
      freePercent: (free / total) * 100,
    };
  } catch (error) {
    console.warn('Disk score:', error.message);
    return null;
  }
}

/* ---------------- Auto-updates ---------------- */

const UPDATE_CHECK_DELAY_MS = 7000;
// Automatic re-check while the app stays open, and the minimum gap between
// focus-triggered checks so alt-tabbing does not hammer the GitHub API.
const UPDATE_CHECK_INTERVAL_MS = 10 * 60 * 1000;
const UPDATE_FOCUS_MIN_MS = 60 * 1000;
let updateIntervalTimer = null;
let updateLastCheckAt = 0;

// The packaged end-to-end check starts a build whose code is current and tells
// the updater to treat it as the previous release, so the real release feed
// and the real download path run without publishing an old build first.
function installedVersion() {
  const fake = String(process.env.EZURYSETH_E2E_INSTALLED_VERSION || '').trim();
  return /^\d+\.\d+\.\d+$/.test(fake) ? fake : app.getVersion();
}

let updateStatus = {
  state: 'idle',
  currentVersion: installedVersion(),
  version: null,
  percent: 0,
  message: 'Checking GitHub for a new version…',
  canCheck: false,
  canDownload: false,
  canInstall: false,
  feedConfigured: false,
  portable: false,
  notes: '',
  notesList: [],
  checkedAt: 0,
  releaseUrl: '',
};
let updateCheckTimer = null;
let updaterInitialized = false;

function publicUpdateStatus() {
  return { ...updateStatus, currentVersion: installedVersion() };
}

function broadcastUpdateStatus() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const contents = mainWindow.webContents;
  if (!contents) return;
  if (typeof contents.isDestroyed === 'function' && contents.isDestroyed()) return;
  try {
    contents.send('updates:status', publicUpdateStatus());
  } catch (error) {
    // A window that closes in the middle of a download must not take the
    // main process down with an "Object has been destroyed" throw.
    console.warn('Updates:', error.message);
  }
}

function setUpdateStatus(patch) {
  if (patch && typeof patch.checkedAt === 'number') updateLastCheckAt = patch.checkedAt;
  updateStatus = { ...updateStatus, ...patch, currentVersion: installedVersion() };
  broadcastUpdateStatus();
  return publicUpdateStatus();
}

function updateErrorMessage(error) {
  const raw = error instanceof Error ? error.message : String(error || '');
  if (/stalled|stopped early|aborted|timeout|timed out|abort/i.test(raw)) {
    return 'The update server took too long to answer. Check the connection and try again.';
  }
  if (/HTTP 5\d\d|HTTP 429|HTTP 408/.test(raw)) {
    return 'The update server did not answer. Try again in a moment.';
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::ERR_|network error/i.test(raw)) {
    return 'Could not reach the update server.';
  }
  if (/update check failed with HTTP 404|latest\.yml|Cannot find app-update/i.test(raw)) {
    return 'The update feed has no published version.';
  }
  if (/update download failed with HTTP 404/i.test(raw)) {
    return 'The update file is missing from the release. Try again later.';
  }
  if (/sha512|sha-256|checksum|digest|integrity|size check|larger than expected|does not match the release/i.test(raw)) {
    return 'The update failed the integrity check.';
  }
  if (/left HTTPS|not hosted on this GitHub repository|not a valid version|draft|pre-release|not uploaded|no size|no setup executable|no portable executable|does not match release/i.test(raw)) {
    return 'The update release is not safe to install.';
  }
  return 'Could not check for updates. Try again.';
}

function updateReadiness() {
  if (process.env.FPSBOOSTER_DISABLE_UPDATES === '1') {
    return {
      state: 'disabled',
      message: 'Updates are disabled for this run.',
    };
  }
  if (process.platform !== 'win32') {
    return {
      state: 'unsupported',
      message: 'Automatic updates are only available on Windows.',
    };
  }
  if (!app.isPackaged) {
    return {
      state: 'dev',
      message: 'Automatic updates are enabled in the packaged build.',
    };
  }
  return {
    ok: true,
    portable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
  };
}

let pendingUpdate = null;

function updateStateFile() {
  return cacheFilePath('update-state.json');
}

function rememberStagedUpdate() {
  if (!pendingUpdate || !pendingUpdate.staged || !pendingUpdate.asset) return false;
  try {
    const record = {
      version: pendingUpdate.version,
      digest: pendingUpdate.digest,
      portable: pendingUpdate.portable,
      name: pendingUpdate.asset.name,
    };
    if (Number(pendingUpdate.bytes) > 0) record.bytes = Number(pendingUpdate.bytes);
    return stagedUpdate.writeStagedUpdate(updateStateFile(), record);
  } catch (error) {
    console.warn('Updates:', error.message);
    return false;
  }
}

function forgetStagedUpdate() {
  const saved = stagedUpdate.readStagedUpdate(updateStateFile());
  stagedUpdate.clearStagedUpdate(updateStateFile());
  if (!saved) return;
  const file = stagedUpdate.stagedUpdatePath(saved, {
    tempDirectory: app.getPath('temp'),
    portableExe: process.env.PORTABLE_EXECUTABLE_FILE,
  });
  if (!file) return;
  try {
    fs.rmSync(file, { force: true });
  } catch (error) {
    console.warn('Updates:', error.message);
  }
}

// A download used to die with the window: the next start asked GitHub again and
// downloaded the same file. The record is checked before it is offered, so a
// cleaned temp folder or a damaged file falls back to a fresh download.
async function restoreStagedUpdate() {
  const saved = stagedUpdate.readStagedUpdate(updateStateFile());
  if (!saved) return false;
  const portableExe = process.env.PORTABLE_EXECUTABLE_FILE;
  if (
    saved.portable !== Boolean(portableExe) ||
    !githubUpdate.isNewer(saved.version, installedVersion())
  ) {
    forgetStagedUpdate();
    return false;
  }
  const file = stagedUpdate.stagedUpdatePath(saved, {
    tempDirectory: app.getPath('temp'),
    portableExe,
  });
  let usable = false;
  if (file) {
    try {
      const stat = fs.statSync(file);
      usable = stat.isFile() && stat.size > 0;
      if (usable) await githubUpdate.verifySha256(file, saved.digest, saved.bytes);
    } catch {
      usable = false;
    }
  }
  if (!usable) {
    forgetStagedUpdate();
    return false;
  }

  pendingUpdate = {
    version: saved.version,
    asset: null,
    digest: saved.digest,
    bytes: Number(saved.bytes) || 0,
    portable: saved.portable,
    staged: file,
  };
  setUpdateStatus({
    state: 'downloaded',
    version: saved.version,
    percent: 100,
    message: `Version ${saved.version} is ready. Restart to install it.`,
    canCheck: false,
    canDownload: false,
    canInstall: true,
  });
  return true;
}

function setupAutoUpdater() {
  if (updaterInitialized) return;
  updaterInitialized = true;

  const readiness = updateReadiness();
  if (!readiness.ok) {
    setUpdateStatus({
      state: readiness.state,
      message: readiness.message,
      canCheck: false,
      feedConfigured: false,
      portable: readiness.state === 'portable',
    });
    return;
  }

  // A portable update renames the running file. The old copy is removed on the
  // next start, after the new file has taken its place.
  try {
    githubUpdate.removeOldApp(process.env.PORTABLE_EXECUTABLE_FILE || process.execPath);
  } catch (error) {
    console.warn('Updates:', error.message);
  }

  setUpdateStatus({
    state: 'idle',
    message: 'Check GitHub for a new version.',
    canCheck: true,
    feedConfigured: true,
    portable: readiness.portable,
  });

  if (!isSmokeTest) {
    restoreStagedUpdate()
      .catch((error) => console.warn('Updates:', error.message))
      .finally(() => {
        if (isSmokeTest || updateStatus.state === 'downloaded') return;
        updateCheckTimer = setTimeout(() => {
          checkForUpdates(false).catch(() => {});
        }, UPDATE_CHECK_DELAY_MS);
        startUpdateAutoCheck();
      });
  }
}

async function checkForUpdates(manual) {
  if (updateStatus.state === 'downloaded' || updateStatus.state === 'installing') return publicUpdateStatus();

  const readiness = updateReadiness();
  if (!readiness.ok) {
    setUpdateStatus({
      state: readiness.state,
      message: readiness.message,
      canCheck: false,
      feedConfigured: false,
      portable: readiness.state === 'portable',
    });
    if (manual) throw new Error(readiness.message);
    return publicUpdateStatus();
  }

  if (updateStatus.state === 'checking' || updateStatus.state === 'downloading') {
    return publicUpdateStatus();
  }

  try {
    setUpdateStatus({
      state: 'checking',
      percent: 0,
      message: 'Checking GitHub for a new version…',
      canCheck: false,
      canDownload: false,
      canInstall: false,
      feedConfigured: true,
      portable: readiness.portable,
    });

    const release = await githubUpdate.readRelease();
    const version = githubUpdate.releaseVersion(release);
    if (!githubUpdate.isNewer(version, installedVersion())) {
      pendingUpdate = null;
      forgetStagedUpdate();
      setUpdateStatus({
        state: 'up-to-date',
        version: installedVersion(),
        percent: 0,
        checkedAt: Date.now(),
        releaseUrl: githubUpdate.releasePageUrl(release),
        message: `You are up to date. Installed version: ${installedVersion()}.`,
        canCheck: true,
        canDownload: false,
        canInstall: false,
      });
      return publicUpdateStatus();
    }

    const asset = githubUpdate.releaseAsset(release, readiness.portable);
    pendingUpdate = {
      version,
      asset,
      digest: asset.digest,
      bytes: asset.bytes,
      portable: readiness.portable,
      staged: null,
    };
    setUpdateStatus({
      state: 'available',
      version,
      percent: 0,
      message: `Version ${version} is available.`,
      notes: githubUpdate.releaseNotes(release),
      notesList: githubUpdate.releaseBullets(release),
      checkedAt: Date.now(),
      releaseUrl: githubUpdate.releasePageUrl(release),
      canCheck: false,
      canDownload: true,
      canInstall: false,
    });
  } catch (error) {
    console.warn('Updates:', error);
    const message = updateErrorMessage(error);
    // A failed re-check must not throw away an update that is already known
    // and ready to download. Keep it on the card and let the user retry.
    if (pendingUpdate && pendingUpdate.asset && pendingUpdate.version) {
      setUpdateStatus({
        state: 'available',
        version: pendingUpdate.version,
        percent: 0,
        message: `Version ${pendingUpdate.version} is available.`,
        checkedAt: Date.now(),
        canCheck: false,
        canDownload: true,
        canInstall: false,
      });
      if (manual) throw new Error(message);
      return publicUpdateStatus();
    }
    setUpdateStatus({
      state: 'error',
      message,
      checkedAt: Date.now(),
      canCheck: true,
      canDownload: false,
      canInstall: false,
    });
    if (manual) throw new Error(message);
  }

  return publicUpdateStatus();
}

// Automatic update checks: one on open (after UPDATE_CHECK_DELAY_MS), every
// ten minutes while the app stays open, and when the window regains focus if
// the last check is older than a minute. A downloaded update waits for the
// restart and is never re-checked, and a check already running is never
// started twice.
function updateAutoCheckBusy() {
  return updateStatus.state === 'checking'
    || updateStatus.state === 'downloading'
    || updateStatus.state === 'installing'
    || updateStatus.state === 'downloaded';
}

function startUpdateAutoCheck() {
  if (isSmokeTest) return;
  if (updateIntervalTimer) clearInterval(updateIntervalTimer);
  updateIntervalTimer = setInterval(() => {
    if (updateAutoCheckBusy() || !updateStatus.feedConfigured) return;
    checkForUpdates(false).catch(() => {});
  }, UPDATE_CHECK_INTERVAL_MS);
  if (updateIntervalTimer.unref) updateIntervalTimer.unref();
}

function checkUpdateOnFocus() {
  if (isSmokeTest || updateAutoCheckBusy() || !updateStatus.feedConfigured) return;
  if (Date.now() - updateLastCheckAt < UPDATE_FOCUS_MIN_MS) return;
  checkForUpdates(false).catch(() => {});
}

// Progress used to broadcast on every chunk (thousands of IPC messages per
// second) and each one re-rendered the update card. One status every 150 ms
// keeps the bar smooth without flooding the window.
const UPDATE_PROGRESS_MIN_MS = 150;
let updateProgressAt = 0;
let updateProgressPercent = -1;
let updateSpeedState = { at: 0, bytes: 0, rate: 0 };

async function downloadUpdate() {
  if (!pendingUpdate || !pendingUpdate.asset || (updateStatus.state !== 'available' && updateStatus.state !== 'error')) {
    throw new Error('No update is available to download.');
  }
  if (!pendingUpdate.digest) throw new Error('The update has no digest.');

  const target = pendingUpdate.portable
    ? `${process.env.PORTABLE_EXECUTABLE_FILE}.new`
    : path.join(app.getPath('temp'), pendingUpdate.asset.name);

  updateProgressAt = 0;
  updateProgressPercent = -1;
  updateSpeedState = { at: 0, bytes: 0, rate: 0 };
  try {
    setUpdateStatus({
      state: 'downloading',
      percent: 0,
      message: 'Starting the update download…',
      canCheck: false,
      canDownload: false,
      canInstall: false,
    });

    await githubUpdate.downloadFile(pendingUpdate.asset.url, target, {
      maxBytes: pendingUpdate.bytes,
      onProgress: (value, info) => {
        const percent = downloadPercent(value);
        const now = Date.now();
        if (info && info.received > 0) updateSpeedState = speedSample(updateSpeedState, info.received, now);
        if (updateProgressPercent === percent && now - updateProgressAt < UPDATE_PROGRESS_MIN_MS) return;
        if (updateProgressPercent >= 0 && now - updateProgressAt < UPDATE_PROGRESS_MIN_MS) return;
        updateProgressAt = now;
        updateProgressPercent = percent;
        const size = info && info.total > 0
          ? ` (${Math.round(info.received / 1048576)} of ${Math.round(info.total / 1048576)} MB)`
          : '';
        const speed = formatSpeed(updateSpeedState.rate);
        const eta = info && info.total > 0 ? formatEta(info.total - info.received, updateSpeedState.rate) : '';
        setUpdateStatus({
          state: 'downloading',
          percent,
          message: `Downloading the update… ${percent}%${size}${speed ? ` · ${speed}` : ''}${eta ? ` · ${eta}` : ''}.`,
        });
      },
      onRetry: ({ attempt, retries }) => {
        setUpdateStatus({
          state: 'downloading',
          message: `Download interrupted. Retrying (${attempt + 1} of ${retries})…`,
        });
      },
    });
    try {
      await githubUpdate.verifySha256(target, pendingUpdate.digest, pendingUpdate.bytes);
    } catch (error) {
      // A damaged download is never staged: drop it so the retry starts clean.
      fs.rmSync(target, { force: true });
      fs.rmSync(`${target}.part`, { force: true });
      throw error;
    }
    pendingUpdate.staged = target;
    rememberStagedUpdate();
    const short = shortDigest(pendingUpdate.digest);
    setUpdateStatus({
      state: 'downloaded',
      percent: 100,
      message: `Version ${pendingUpdate.version} is ready${short ? ` (SHA-256 ${short} verified)` : ''}. Restart to install it.`,
      canCheck: false,
      canDownload: false,
      canInstall: true,
    });
  } catch (error) {
    console.warn('Updates:', error);
    const message = updateErrorMessage(error);
    setUpdateStatus({
      state: 'error',
      message,
      canCheck: true,
      canDownload: Boolean(pendingUpdate && pendingUpdate.asset),
      canInstall: false,
    });
    throw new Error(message);
  }

  return publicUpdateStatus();
}

async function installUpdate() {
  if (!pendingUpdate || !pendingUpdate.staged || updateStatus.state !== 'downloaded') {
    throw new Error('The update has not been downloaded yet.');
  }

  // The file on disk is checked again just before the swap: a temp folder
  // cleaned between the download and the restart must not leave the app
  // spawning a missing installer. A restored update carries its digest in
  // pendingUpdate.digest, so this check runs for it too.
  try {
    const stat = fs.statSync(pendingUpdate.staged);
    if (!stat.isFile() || stat.size === 0) throw new Error('missing');
    if (!pendingUpdate.digest) throw new Error('missing digest');
    await githubUpdate.verifySha256(pendingUpdate.staged, pendingUpdate.digest, pendingUpdate.bytes);
  } catch (error) {
    console.warn('Updates:', error);
    const canDownload = Boolean(pendingUpdate && pendingUpdate.asset);
    const message = canDownload
      ? 'The downloaded update file is missing or damaged. Download it again.'
      : 'The downloaded update file is missing or damaged. Check for updates again.';
    forgetStagedUpdate();
    pendingUpdate.staged = null;
    if (!canDownload) pendingUpdate = null;
    setUpdateStatus({
      state: 'error',
      message,
      canCheck: true,
      canDownload,
      canInstall: false,
    });
    throw new Error(message);
  }

  setUpdateStatus({
    state: 'installing',
    message: 'Restarting to install the update…',
    canCheck: false,
    canDownload: false,
    canInstall: false,
  });
  setImmediate(() => {
    try {
      const portableExe = process.env.PORTABLE_EXECUTABLE_FILE;
      if (pendingUpdate.portable) {
        githubUpdate.stagePortable(portableExe, pendingUpdate.staged);
      }
      // The old app must be gone before the installer (or the new portable exe)
      // starts: a single hidden cmd waits two seconds, then starts it with no
      // console. The setup keeps the folder the app already lives in (/D=).
      const plan = installPlan.installPlan({
        portable: Boolean(pendingUpdate.portable),
        staged: pendingUpdate.staged,
        exe: portableExe,
        exePath: app.getPath('exe'),
      });
      const line = installPlan.waitAndStartCommand(plan);
      spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', line], {
        detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true,
      }).unref();
      setTimeout(() => app.quit(), 400);
    } catch (error) {
      console.warn('Updates:', error);
      setUpdateStatus({
        state: 'error',
        message: updateErrorMessage(error),
        canCheck: true,
        canDownload: Boolean(pendingUpdate && pendingUpdate.asset),
        canInstall: false,
      });
    }
  });
  return { installing: true };
}

function copyText(text) {
  const value = String(text == null ? '' : text);
  if (value.length > CLIPBOARD_MAX_CHARS) {
    throw new Error('The text is too long to copy in one piece.');
  }
  clipboard.writeText(value);
  return value.length;
}

function openLocalUrl(url) {
  const value = String(url == null ? '' : url);
  if (!/^http:\/\/(?:localhost|127\.0\.0\.1):\d{1,5}\/?$/.test(value)) {
    throw new Error('Only a local http address can be opened.');
  }
  shell.openExternal(value);
  return value;
}

function sanitizePreferences(input) {
  const safe = {};
  if (!input || typeof input !== 'object') return safe;
  if (typeof input.autoOptimize === 'boolean') safe.autoOptimize = input.autoOptimize;
  if (input.cachePicks && typeof input.cachePicks === 'object') {
    safe.cachePicks = normalizeCachePicks(input.cachePicks);
  }
  if (Object.prototype.hasOwnProperty.call(input, 'tempPick')) {
    safe.tempPick = normalizeTempPick(input.tempPick);
  }
  if (Object.prototype.hasOwnProperty.call(input, 'remindDays')) {
    safe.remindDays = normalizeRemindDays(input.remindDays);
  }
  if (Object.prototype.hasOwnProperty.call(input, 'keepList')) {
    safe.keepList = normalizeKeepList(input.keepList);
  }
  if (Object.prototype.hasOwnProperty.call(input, 'scanSkip')) {
    safe.scanSkip = normalizeScanSkip(input.scanSkip);
  }
  if (Object.prototype.hasOwnProperty.call(input, 'restorePointPick')) {
    safe.restorePointPick = input.restorePointPick === true;
  }
  if (Object.prototype.hasOwnProperty.call(input, 'portProfiles')) {
    safe.portProfiles = normalizePortProfiles(input.portProfiles);
  }
  if (Object.prototype.hasOwnProperty.call(input, 'portWatch')) {
    safe.portWatch = normalizePortWatch(input.portWatch);
  }
  return safe;
}

// One save path for normal preference changes and for a restored backup.
function applyPreferences(prefs) {
  const sanitized = sanitizePreferences(prefs);
  const saved = store.set(sanitized);
  if (autoOptimizer && Object.prototype.hasOwnProperty.call(sanitized, 'autoOptimize')) {
    autoOptimizer.setEnabled(saved.autoOptimize);
    if (saved.autoOptimize) autoOptimizer.tick().catch(() => {});
  }
  return saved;
}

// Saved port profiles: a name and the port numbers it watches. Eight profiles
// of forty ports is plenty and keeps a hand-edited settings file bounded.
function normalizePortProfiles(input) {
  const list = Array.isArray(input) ? input : [];
  const clean = [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const name = String(item.name == null ? '' : item.name).trim().slice(0, 32);
    if (!name) continue;
    if (clean.some((profile) => profile.name.toLowerCase() === name.toLowerCase())) continue;
    const ports = [...new Set((Array.isArray(item.ports) ? item.ports : [])
      .map((value) => Math.trunc(Number(value)))
      .filter((value) => value > 0 && value < 65536))]
      .sort((a, b) => a - b)
      .slice(0, 40);
    if (!ports.length) continue;
    clean.push({ name, ports });
    if (clean.length >= 8) break;
  }
  return clean;
}

const readGpuLoadCached = createGpuLoadCache();

function registerIpc() {
  handle('smoke:tweak-state', () => smokeTweakState);
  handle('app:info', async () => ({
    version: app.getVersion(),
    name: APP_NAME,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    isAdmin: await getAdminStatus(),
    isWindows: process.platform === 'win32',
    settingsWarning: store?.warning || null,
    logPath: diagLog ? diagLog.filePath : null,
  }));

  handle('agent:status', async () => repoAgent.status());
  handle('agent:run', async (payload) => {
    if (!payload || payload.run !== true) throw new Error('The agent run needs an explicit run request.');
    if (app.isPackaged) throw new Error('The repo agent runs from the source checkout.');
    const cli = path.join(__dirname, 'tools', 'agent-cli.mjs');
    if (!fs.existsSync(cli)) throw new Error('The repo agent CLI is not in this build.');
    return new Promise((resolve, reject) => {
      execFile(
        process.execPath,
        [cli, 'run', '--json'],
        {
          cwd: __dirname,
          windowsHide: true,
          timeout: 15 * 60 * 1000,
          maxBuffer: 16 * 1024 * 1024,
          env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        },
        (error, stdout, stderr) => {
          if (error) {
            const tail = String(stderr || stdout || error.message).trim().split('\n').slice(-2).join(' ');
            reject(new Error(tail || error.message));
            return;
          }
          try {
            resolve(JSON.parse(String(stdout || '')));
          } catch (parseError) {
            reject(new Error(`The agent CLI printed invalid JSON: ${parseError.message}`));
          }
        }
      );
    });
  });

  handle('system:static', async () => JSON.parse(JSON.stringify(await getStaticInfo())));
  // Battery and chassis detection can take seconds; the confirmation dialog asks
  // for this only when it opens, so the static hardware card stays instant.
  handle('system:device', async () => {
    const profile = await getDeviceProfile();
    return {
      label: deviceLabel(profile),
      kind: profile.deviceKind,
      onBattery: profile.onBattery,
      lowMemory: profile.lowMemory,
    };
  });
  handle('system:battery', () => readBatteryHealth());
  handle('system:battery-report', () => readBatteryReport());
  handle('app:signature', () => {
    if (!buildSignaturePromise) {
      buildSignaturePromise = readBuildSignature({ executablePath: process.execPath });
    }
    return buildSignaturePromise;
  });
  registerReleaseHistoryIpc();
  handle('system:gpu', () => getGpuInfo());
  handle('system:live', () => getLiveInfo());
  handle('system:disk', () => getSystemDiskInfo());
  handle('system:reboot-pending', () => readRebootPending({ platform: process.platform }));
  handle('system:power-plan', () => readPowerPlan({ platform: process.platform }));
  handle('system:installed-apps', () => readInstalledApps({ platform: process.platform }));
  handle('system:listening-ports', () => readListeningPorts({ platform: process.platform }));
  // Read-only details of the process that owns one listening port: exe path,
  // command line, owner and parent. The renderer sends only a numeric pid.
  handle('system:port-details', (payload) => {
    const id = Number(payload && payload.pid);
    if (!Number.isInteger(id) || id < 1 || id > 4294967295) {
      return { available: true, readable: false, detail: 'A process id is needed to read the details.' };
    }
    return readPortDetails(id, { platform: process.platform });
  });
  // Repair all reads the listener list again in the main process: the renderer
  // only says which pids it wants, and the fresh scan decides what is flagged
  // and killable. Cancel is checked between processes.
  handle('system:repair-listeners', async (payload) => {
    if (process.platform !== 'win32') {
      return { ok: false, platform: process.platform, closed: [], failed: [], skipped: [], cancelled: false, remaining: [], detail: 'Repair is only available on Windows.' };
    }
    repairCancelled = false;
    const scan = await readListeningPorts({ platform: process.platform });
    const pids = payload && Array.isArray(payload.pids) ? payload.pids : null;
    return repairListeners({
      ports: scan && Array.isArray(scan.ports) ? scan.ports : [],
      pids,
      selfPid: process.pid,
      platform: process.platform,
      isCancelled: () => repairCancelled,
    });
  });
  handle('system:repair-cancel', () => {
    repairCancelled = true;
    return { cancelled: true };
  });
  handle('system:facts', () => readSystemFacts());
  handle('system:windows-version', () => readWindowsVersion({ platform: process.platform }));
  handle('system:stability', () => {
    if (process.platform !== 'win32') throw new Error('The event log is only available on Windows.');
    return readStability();
  });
  handle('system:boot-times', () => {
    if (process.platform !== 'win32') throw new Error('The boot log is only available on Windows.');
    return readBootTimes();
  });
  handle('system:startup-impact', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The startup impact check is only available on Windows.');
    }
    return readStartupImpact();
  });
  handle('system:logon-tasks', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The logon task check is only available on Windows.');
    }
    return readLogonTasks();
  });
  handle('system:security-check', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The security check is only available on Windows.');
    }
    return readSecurityCheck();
  });
  handle('system:windows-settings', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The settings check is only available on Windows.');
    }
    return readWindowsSettings();
  });
  handle('system:restore-points', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The restore points check is only available on Windows.');
    }
    return readRestorePoints();
  });
  handle('system:driver-dates', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The driver dates check is only available on Windows.');
    }
    return readDriverDates();
  });
  handle('system:recovery-repair', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The recovery and repair check is only available on Windows.');
    }
    return readRecoveryRepair();
  });
  handle('system:hosts-file', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The hosts file check is only available on Windows.');
    }
    return readHostsFile();
  });
  handle('system:pending-restart', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The pending restart check is only available on Windows.');
    }
    return readPendingRestart();
  });
  handle('system:shutdown-impact', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The shutdown impact check is only available on Windows.');
    }
    return readShutdownImpact();
  });
  handle('system:memory-info', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The memory check is only available on Windows.');
    }
    return readMemoryInfo();
  });
  handle('system:firmware-info', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The firmware check is only available on Windows.');
    }
    return readFirmwareInfo();
  });
  handle('system:proxy-settings', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The proxy check is only available on Windows.');
    }
    return readProxySettings();
  });
  handle('system:network-info', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The network check is only available on Windows.');
    }
    return readNetworkInfo();
  });
  handle('system:page-file', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The page file check is only available on Windows.');
    }
    return readPageFile();
  });
  handle('system:sharing-check', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The sharing check is only available on Windows.');
    }
    return readSharingCheck();
  });
  handle('system:sleep-check', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The sleep check is only available on Windows.');
    }
    return readSleepCheck();
  });
  handle('system:time-check', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The time check is only available on Windows.');
    }
    return readTimeCheck();
  });
  handle('system:crash-dump-check', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The crash dump check is only available on Windows.');
    }
    return readCrashDumpCheck();
  });
  handle('system:power-check', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The power check is only available on Windows.');
    }
    return readPowerCheck();
  });
  handle('system:privacy-check', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The privacy check is only available on Windows.');
    }
    return readPrivacyCheck();
  });
  handle('system:defender-check', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The defender check is only available on Windows.');
    }
    return readDefenderCheck();
  });
  handle('system:services-check', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The services check is only available on Windows.');
    }
    return readServicesCheck();
  });
  handle('system:path-check', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The PATH check is only available on Windows.');
    }
    return readPathCheck();
  });
  handle('system:features-check', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The features check is only available on Windows.');
    }
    return readFeaturesCheck();
  });
  handle('system:wifi-profiles', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The Wi-Fi profiles check is only available on Windows.');
    }
    return readWifiProfiles();
  });
  handle('system:accounts-check', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The accounts check is only available on Windows.');
    }
    return readAccountsCheck();
  });
  handle('system:device-problems', () => {
    if (process.platform !== 'win32') throw new Error('The device check is only available on Windows.');
    return readDeviceProblems();
  });
  handle('system:update-history', () => {
    if (process.platform !== 'win32') throw new Error('The update history is only available on Windows.');
    return readUpdateHistory();
  });
  // The storage scan spawns PowerShell, so the setup row reuses one answer for
  // a minute instead of scanning the same disks again on every Run again.
  handle('system:drive-health', () => {
    if (process.platform !== 'win32') {
      return { available: false, readable: false, detail: 'Not available on this system.' };
    }
    const now = Date.now();
    if (!driveHealthScan || now - driveHealthScanAt > DRIVE_HEALTH_TTL_MS) {
      driveHealthScanAt = now;
      driveHealthScan = listStorageVolumes().catch(() => null);
    }
    return driveHealthScan.then((scan) => readDriveHealth({ list: () => scan }));
  });
  handle('system:bottleneck', async () => {
    const live = getLiveInfo();
    const gpu = await readGpuLoadCached();
    return {
      live,
      gpu,
      verdict: classifyBottleneck({
        gpuLoad: gpu.available ? gpu.utilization : null,
        cpuLoad: live.cpuLoad,
      }),
    };
  });
  handle('system:audit', (payload) => loadSystemAudit({ refresh: payload?.refresh === true }));
  handle('system:tweak-audit', () =>
    getTweakAudit({ windowsBuild: parseWindowsBuild(os.release()) })
  );
  handle('performance:score', async (payload = {}) => {
    const providedLatency = payload?.latency || null;
    const providedAudit =
      payload?.audit && Array.isArray(payload.audit.items) ? payload.audit : null;
    const networkPromise =
      !providedLatency && payload?.measureNetwork === true
        ? measureConnection().catch(() => null)
        : Promise.resolve(providedLatency);

    // Measure CPU headroom before starting any new PowerShell audit, otherwise
    // the audit itself inflates the load it is trying to score.
    const cpuLoad = await getStableCpuLoad();

    const [audit, disk, latency] = await Promise.all([
      providedAudit
        ? Promise.resolve(providedAudit)
        : auditSystem({ isAdmin: await getAdminStatus() }).catch((error) => {
            console.warn('Windows score:', error.message);
            return null;
          }),
      Promise.resolve(getSystemDiskInfo()),
      networkPromise,
    ]);

    const live = getLiveInfo();
    return buildPerformanceScore({
      live: { ...live, cpuLoad },
      audit,
      disk,
      latency,
    });
  });
  handle('system:rollback-state', async () => snapshotStateSummary(rollbackFilePath()));
  handle('system:rollback-archive', async () => {
    const filePath = rollbackFilePath();
    const inspection = inspectSnapshot(filePath);
    if (inspection.status === 'ready') {
      throw new Error('The Windows rollback snapshot is readable and cannot be archived.');
    }
    if (inspection.status === 'missing') {
      throw new Error('No Windows rollback snapshot is available to archive.');
    }
    return archiveSnapshotFile(filePath);
  });
  handle('system:rollback', async () => {
    const filePath = rollbackFilePath();
    const inspection = inspectSnapshot(filePath);
    if (inspection.status === 'corrupt') {
      throw new Error(`${inspection.reason} It was left untouched.`);
    }
    if (inspection.status !== 'ready') {
      throw new Error('No Windows rollback snapshot is available.');
    }
    const snapshot = inspection.snapshot;
    // Pass the real elevation state: the restore refuses a snapshot with
    // system-wide values before changing anything, instead of half-applying it.
    const result = await restoreSystemSnapshot(snapshot, {
      isAdmin: await getAdminStatus(),
    });
    if (result.ok) clearSnapshot(filePath);
    return result;
  });
  handle('services:state', () => getServiceState({ statePath: serviceBackupPath() }));
  handle('services:apply', async () =>
    applyServiceTweaks({ statePath: serviceBackupPath(), isAdmin: await getAdminStatus() })
  );
  handle('services:restore', async () =>
    restoreServiceBackup({ statePath: serviceBackupPath(), isAdmin: await getAdminStatus() })
  );
  handle('system:processes', () => listTopProcesses());
  handle('startup:list', () => listStartupApps({ statePath: startupAppsPath() }));
  handle('startup:set', async (payload) => {
    return setStartupAppEnabled({
      statePath: startupAppsPath(),
      scope: payload?.scope,
      name: payload?.name,
      enabled: payload?.enabled === true,
      isAdmin: await getAdminStatus(),
    });
  });
  handle('taskbar:state', () =>
    readTaskbarLayout({ userDataPath: app.getPath('userData') })
  );
  handle('taskbar:backup', () =>
    backupTaskbarLayout({
      userDataPath: app.getPath('userData'),
      appVersion: app.getVersion(),
    })
  );
  handle('taskbar:restore', async () => {
    const result = await restoreTaskbarLayout({
      userDataPath: app.getPath('userData'),
      restartExplorer: true,
    });
    // The layout is back but the shell may not be. Keep the reason: the
    // renderer asks the user to restart Explorer, and this is the why for a
    // report when the restart keeps failing.
    if (result.explorerRestartError && diagLog) {
      diagLog.write('warn', 'taskbar restore',
        `explorer did not restart: ${result.explorerRestartError}`);
    }
    return result;
  });
  handle('cache:clear-shaders', () => clearShaderCaches());
  handle('memory:optimize', async () => {
    const result = await optimizeMemory({
      isAdmin: await getAdminStatus(),
    });
    if (!result.simulated && autoOptimizer) {
      autoOptimizer.noteManualTrim(result.workingSetFreedBytes);
    }
    return result;
  });
  handle('network:optimize', async () => {
    const isAdmin = await getAdminStatus();
    return applyNetworkTweaks({ isAdmin, statePath: networkTweaksBackupPath() });
  });
  handle('network:tweaks-restore', async () => {
    return restoreNetworkTweaks({
      statePath: networkTweaksBackupPath(),
      isAdmin: await getAdminStatus(),
    });
  });
  handle('network:latency', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The latency test is only available on Windows.');
    }
    return measureConnection();
  });
  handle('network:audit', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The network audit is only available on Windows.');
    }
    const audit = await auditNetwork({ backupPath: networkBackupPath() });
    return { ...audit, tweaksBackup: readNetworkTweaksBackup(networkTweaksBackupPath()) };
  });
  handle('network:tcp-apply', async () => {
    return applyTcpProfile({
      statePath: networkBackupPath(),
      isAdmin: await getAdminStatus(),
    });
  });
  handle('network:tcp-restore', async () => {
    return restoreTcpProfile({
      statePath: networkBackupPath(),
      isAdmin: await getAdminStatus(),
    });
  });
  handle('dns:state', () => ({ backup: readDnsBackup(dnsBackupPath()) }));
  handle('dns:benchmark', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The DNS benchmark is only available on Windows.');
    }
    return benchmarkDns();
  });
  handle('dns:apply', async (payload) => {
    if (process.platform !== 'win32') {
      throw new Error('DNS changes are only available on Windows.');
    }
    return applyDnsProvider({
      providerId: payload?.providerId,
      statePath: dnsBackupPath(),
      isAdmin: await getAdminStatus(),
    });
  });
  handle('dns:restore', async () => {
    if (process.platform !== 'win32') {
      throw new Error('DNS restore is only available on Windows.');
    }
    return restoreDns({
      statePath: dnsBackupPath(),
      isAdmin: await getAdminStatus(),
    });
  });
  handle('storage:state', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The storage scan is only available on Windows.');
    }
    return listStorageVolumes();
  });
  handle('storage:trim', async () => {
    if (process.platform !== 'win32') {
      throw new Error('SSD TRIM is only available on Windows.');
    }
    return trimStorageVolumes({ isAdmin: await getAdminStatus() });
  });
  handle('storage:recycle', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The Recycle Bin card is only available on Windows.');
    }
    return measureRecycleBin();
  });
  handle('storage:recycle-empty', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The Recycle Bin is only available on Windows.');
    }
    // Measure first: an empty bin makes Clear-RecycleBin fail with a path error.
    const before = await measureRecycleBin();
    if (before.count === 0) return { emptied: false, count: 0, bytes: 0 };
    await emptyRecycleBin();
    return { emptied: true, count: before.count, bytes: before.bytes };
  });
  const storageScanRoots = () => {
    const roots = [];
    for (const name of ['downloads', 'documents', 'desktop']) {
      try {
        roots.push(app.getPath(name));
      } catch {
        // A missing known folder is skipped; the scan still runs on the rest.
      }
    }
    roots.push(os.tmpdir());
    return roots;
  };
  handle('storage:large-files', async (payload = {}) => {
    if (process.platform !== 'win32') {
      throw new Error('The large file scan is only available on Windows.');
    }
    return scanLargeFiles({
      roots: storageScanRoots(),
      limit: 20,
      maxDepth: 5,
      timeBudgetMs: 2000,
      skip: normalizeScanSkip(payload?.skip),
    });
  });
  handle('storage:breakdown', async (payload = {}) => {
    if (process.platform !== 'win32') {
      throw new Error('The storage breakdown scan is only available on Windows.');
    }
    return scanBreakdown({
      roots: storageScanRoots(),
      maxDepth: 5,
      timeBudgetMs: 2000,
      skip: normalizeScanSkip(payload?.skip),
    });
  });
  handle('storage:duplicates', async (payload = {}) => {
    if (process.platform !== 'win32') {
      throw new Error('The duplicate file scan is only available on Windows.');
    }
    return scanDuplicates({
      roots: storageScanRoots(),
      maxDepth: 5,
      timeBudgetMs: 1800,
      skip: normalizeScanSkip(payload?.skip),
    });
  });
  handle('storage:system-space', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The system space scan is only available on Windows.');
    }
    return measureSystemSpace();
  });
  handle('cleanup:estimate', async (payload = {}) => {
    return estimateCleanup({
      cachePicks: payload && typeof payload.cachePicks === 'object' ? payload.cachePicks : null,
      tempPick: payload ? payload.tempPick !== false : true,
      keepList: payload ? payload.keepList : [],
      timeBudgetMs: 1500,
      maxEntries: 20000,
    });
  });
  handle('storage:show-file', async (payload = {}) => {
    const raw = payload && typeof payload.path === 'string' ? payload.path.trim() : '';
    if (!raw || !path.isAbsolute(raw)) {
      throw new Error('A file path is needed to show it in the folder.');
    }
    let isFile = false;
    try {
      isFile = (await fs.promises.stat(raw)).isFile();
    } catch {
      isFile = false;
    }
    if (!isFile) throw new Error('That file is no longer on this PC.');
    shell.showItemInFolder(raw);
    return { shown: true };
  });
  handle('power:state', async () => {
    if (process.platform !== 'win32') {
      throw new Error('USB/PCIe power settings are only available on Windows.');
    }
    return readPowerTweaksState({ statePath: powerBackupPath() });
  });
  handle('power:apply', async () => {
    if (process.platform !== 'win32') {
      throw new Error('USB/PCIe power settings are only available on Windows.');
    }
    return applyPowerTweaks({
      statePath: powerBackupPath(),
      isAdmin: await getAdminStatus(),
    });
  });
  handle('power:restore', async () => {
    if (process.platform !== 'win32') {
      throw new Error('USB/PCIe power settings are only available on Windows.');
    }
    return restorePowerTweaks({
      statePath: powerBackupPath(),
      isAdmin: await getAdminStatus(),
    });
  });
  handle('experimental:power-throttling-state', async () => {
    if (process.platform !== 'win32') {
      throw new Error('Power throttling is only available on Windows.');
    }
    return readPowerThrottlingState({ statePath: powerThrottlingBackupPath() });
  });
  handle('experimental:power-throttling-apply', async () => {
    if (process.platform !== 'win32') {
      throw new Error('Power throttling is only available on Windows.');
    }
    return applyPowerThrottling({
      statePath: powerThrottlingBackupPath(),
      isAdmin: await getAdminStatus(),
    });
  });
  handle('experimental:power-throttling-restore', async () => {
    if (process.platform !== 'win32') {
      throw new Error('Power throttling is only available on Windows.');
    }
    return restorePowerThrottling({
      statePath: powerThrottlingBackupPath(),
      isAdmin: await getAdminStatus(),
    });
  });
  handle('experimental:ultimate-performance-state', async () => {
    if (process.platform !== 'win32') {
      throw new Error('Ultimate Performance is only available on Windows.');
    }
    return readUltimatePerformanceState({ statePath: ultimatePerformanceBackupPath() });
  });
  handle('experimental:ultimate-performance-apply', async () => {
    if (process.platform !== 'win32') {
      throw new Error('Ultimate Performance is only available on Windows.');
    }
    return applyUltimatePerformance({
      statePath: ultimatePerformanceBackupPath(),
      isAdmin: await getAdminStatus(),
    });
  });
  handle('experimental:ultimate-performance-restore', async () => {
    if (process.platform !== 'win32') {
      throw new Error('Ultimate Performance is only available on Windows.');
    }
    return restoreUltimatePerformance({
      statePath: ultimatePerformanceBackupPath(),
      isAdmin: await getAdminStatus(),
    });
  });
  handle('prefs:get', () => store.get());
  handle('prefs:save', async (prefs) => applyPreferences(prefs));
  // Settings backup: a plain JSON envelope on the clipboard, restored only
  // after it parses and passes the same sanitizing as a normal save.
  handle('settings:export', () => backupText(store.get()));
  handle('settings:restore', async () => {
    const result = parseBackup(clipboard.readText());
    if (!result.ok) throw new Error(result.error);
    return applyPreferences(result.settings);
  });
  // Pass digest: one short plain-text line per saved pass for the clipboard.
  handle('passes:digest', (history) => passDigest(Array.isArray(history) ? history : []));
  // Cleanup preview: plain-text form of the last read-only measurement.
  handle('cleanup:preview', (result) => estimatePreviewText(result || null));
  handle('auto:state', () => autoOptimizer.snapshot());
  handle('auto:set-enabled', async (enabled) => {
    const next = enabled === true;
    store.set({ autoOptimize: next });
    autoOptimizer.setEnabled(next);
    if (next) autoOptimizer.tick().catch(() => {});
    return autoOptimizer.snapshot();
  });
  handle('clipboard:write', copyText);
  handle('shell:open-local-url', openLocalUrl);

  handle('optimize:run', async (payload = {}) => {
    const [isAdmin, deviceProfile] = await Promise.all([getAdminStatus(), getDeviceProfile()]);
    const restorePointRequested = payload?.restorePoint === true;
    const report = await runWithSnapshotGate({
      ensureSnapshot: ensureWindowsSnapshot,
      run: async () => {
        const restorePoint = restorePointRequested
          ? await createRestorePoint({ isAdmin })
          : null;
        const result = await runOptimization({
          isAdmin,
          deviceProfile,
          cachePicks: store.get().cachePicks,
          tempPick: store.get().tempPick,
          keepList: store.get().keepList,
          networkTweaksStatePath: networkTweaksBackupPath(),
        });
        if (restorePoint) {
          result.steps.unshift(restorePointStep(restorePoint));
          result.summary.restorePoint = restorePoint;
        }
        return result;
      },
    });

    store.set({ lastRunAt: new Date().toISOString() });

    const hasError = report.steps.some((step) => step.status === 'error');
    const hasWarn = report.steps.some((step) => step.status === 'warn');
    store.appendHistory({
      id: crypto.randomUUID(),
      date: new Date().toISOString(),
      profileId: report.profile.id,
      profileName: report.profile.name,
      accent: report.profile.accent,
      freedBytes: report.summary.freedBytes,
      deletedFiles: report.summary.deletedFiles,
      failedFiles: report.summary.failedFiles,
      durationMs: report.durationMs,
      status: hasError ? 'error' : hasWarn ? 'warn' : 'ok',
    });

    return report;
  });

  handle('optimize:full', async () => {
    if (process.platform !== 'win32') {
      throw new Error('The full optimization is only available on Windows.');
    }
    const [isAdmin, deviceProfile] = await Promise.all([getAdminStatus(), getDeviceProfile()]);
    const report = await runFullOptimization({
      isAdmin,
      deviceProfile,
      ensureSnapshot: ensureWindowsSnapshot,
      // A red Windows step restores the snapshot at once, so a half-applied
      // pass never waits for the user to press Restore.
      restoreSnapshot: async () => {
        const filePath = rollbackFilePath();
        const inspection = inspectSnapshot(filePath);
        if (inspection.status !== 'ready') {
          throw new Error('No Windows rollback snapshot is available.');
        }
        const result = await restoreSystemSnapshot(inspection.snapshot, {
          isAdmin: await getAdminStatus(),
        });
        if (result.ok) clearSnapshot(filePath);
        return result;
      },
      networkStatePath: networkBackupPath(),
      networkTweaksStatePath: networkTweaksBackupPath(),
      serviceStatePath: serviceBackupPath(),
      optimizeMemory,
      measureLatency: measureConnection,
    });

    const hasError = report.steps.some((step) => step.status === 'error');
    const hasWarn = report.steps.some((step) => step.status === 'warn');
    store.appendHistory({
      id: crypto.randomUUID(),
      date: new Date().toISOString(),
      profileId: report.profile.id,
      profileName: report.profile.name,
      accent: report.profile.accent,
      freedBytes: report.summary.freedBytes || 0,
      deletedFiles: 0,
      failedFiles: 0,
      durationMs: report.durationMs,
      status: hasError ? 'error' : hasWarn ? 'warn' : 'ok',
    });

    return report;
  });

  handle('history:list', () => store.history());
  handle('history:clear', () => {
    store.clearHistory();
    return [];
  });

  handle('app:relaunch-admin', async () => {
    if (process.platform !== 'win32') {
      throw new Error('Elevation is only available on Windows.');
    }
    if (await getAdminStatus()) return { alreadyAdmin: true, relaunching: false };

    app.releaseSingleInstanceLock();
    try {
      await relaunchElevated();
    } catch (error) {
      restoreSingleInstanceLock();
      throw new Error(`Could not restart as administrator: ${error.message}`);
    }

    setTimeout(() => app.quit(), 400);
    return { alreadyAdmin: false, relaunching: true };
  });

  handle('updates:state', () => publicUpdateStatus());
  handle('updates:check', () => checkForUpdates(true));
  handle('updates:download', () => downloadUpdate());
  handle('updates:install', () => installUpdate());

  ipcMain.on('window:minimize', (event) => {
    if (!isTrustedIpcSender(event, mainWindow) || !mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.minimize();
  });

  ipcMain.on('window:toggle-maximize', (event) => {
    if (!isTrustedIpcSender(event, mainWindow) || !mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });

  ipcMain.on('window:close', (event) => {
    if (!isTrustedIpcSender(event, mainWindow) || !mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.close();
  });
}

async function bootstrap() {
  app.setAppUserModelId('com.ezuryseth.app');
  diagLog = createDiagLog({ filePath: cacheFilePath('main-log.jsonl') });
  // The packaged app has no console. The first log line says which build ran,
  // so a report from a user is not mixed up with an older version.
  diagLog.write('info', 'app started',
    `${app.getVersion()} · Electron ${process.versions.electron} · ${app.isPackaged ? 'packaged' : 'dev'}`);
  migrateLegacyUserData();
  store = new Store(path.join(app.getPath('userData'), 'settings.json'));
  autoOptimizer = createAutoOptimizer();
  registerIpc();

  if (isSmokeTweak) await applySmokeTweak();
  // Start the privilege check while the window loads. The renderer asks for it
  // on its first paint, so this overlaps two slow steps instead of chaining them.
  void getAdminStatus();
  createWindow();
  screen.on('display-added', invalidateGpuCache);
  screen.on('display-removed', invalidateGpuCache);
  watchPowerSource();

  setTimeout(() => {
    try {
      setupAutoUpdater();
    } catch (error) {
      console.warn('Updates:', error.message);
    }
  }, 1200);

  if (store.get().autoOptimize) {
    autoOptimizer.setEnabled(true);
    autoOptimizer.tick().catch(() => {});
  }
}

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(bootstrap).catch((error) => {
    console.error('Startup failed:', error);
    if (diagLog) diagLog.write('error', 'startup failed', error instanceof Error ? error.message : String(error));
    dialog.showErrorBox(
      'Ezuryseth could not start',
      error instanceof Error ? error.message : String(error)
    );
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', (event) => {
    if (quitCleanupDone) return;
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    if (updateCheckTimer) {
      clearTimeout(updateCheckTimer);
      updateCheckTimer = null;
    }
    if (updateIntervalTimer) {
      clearInterval(updateIntervalTimer);
      updateIntervalTimer = null;
    }
    if (autoOptimizer) autoOptimizer.stop();
    if (isSmokeTweak) restoreSmokeTweakSync();
    quitCleanupDone = true;
    app.quit();
  });
}

const testHelpers = {
  applySmokeTweak,
  broadcastAutoStatus,
  broadcastUpdateStatus,
  cacheFilePath,
  checkForUpdates,
  computeGpuInfo,
  computeGpuInfoSlow,
  copyText,
  cpuLoadBetween,
  createAutoOptimizer,
  currentDisplayInfo,
  detectAdmin,
  dnsBackupPath,
  downloadUpdate,
  getAdminStatus,
  getAuditCache,
  getDeviceProfile,
  getDiagLog: () => diagLog,
  installedVersion,
  getGpuCache,
  getGpuInfo,
  getLiveInfo,
  getStableCpuLoad,
  getStaticInfo,
  getSystemDiskInfo,
  gpuCacheKey,
  invalidateAuditCache,
  invalidateGpuCache,
  installUpdate,
  migrateLegacyUserData,
  networkBackupPath,
  networkTweaksBackupPath,
  parseRegistryDword,
  powerBackupPath,
  powerThrottlingBackupPath,
  publicUpdateStatus,
  quotePowerShell,
  refreshGpuCache,
  readSmokeTweak,
  restoreSingleInstanceLock,
  restoreSmokeTweak,
  restoreSmokeTweakSync,
  restoreStagedUpdate,
  rollbackFilePath,
  sampleCpuTimes,
  serviceBackupPath,
  setUpdateStatus,
  showMainWindow,
  startupAppsPath,
  ultimatePerformanceBackupPath,
  updateErrorMessage,
  updateReadiness,
  updateAutoCheckPolicy: () => ({
    delayMs: UPDATE_CHECK_DELAY_MS,
    intervalMs: UPDATE_CHECK_INTERVAL_MS,
    focusMinMs: UPDATE_FOCUS_MIN_MS,
  }),
  checkUpdateOnFocus,
  withTimeout,
};

module.exports = { bootstrap, createWindow, registerIpc, registerReleaseHistoryIpc, testHelpers };
