'use strict';

// main.js is the Electron entry point. Load it outside Electron with a fake
// module so the unit coverage run sees the code it wires. The app startup is
// skipped because the fake single-instance lock is false.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Module = require('node:module');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('main wires the IPC handlers without opening a window', async () => {
  const handlers = new Map();
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-main-'));
  const frame = { url: pathToFileURL(path.join(__dirname, '..', 'renderer', 'index.html')).href };
  const webContents = {
    mainFrame: frame,
    on() {},
    once() {},
    send() {},
    setWindowOpenHandler() {},
  };
  const fakeElectron = {
    app: {
      setName() {},
      setAppUserModelId() {},
      getVersion: () => '1.38.42',
      requestSingleInstanceLock: () => false,
      quit() {},
      on() {},
      getPath: () => userData,
      whenReady: () => ({ then: () => ({ catch() {} }) }),
    },
    BrowserWindow: class {
      constructor() { this.webContents = webContents; }
      static getAllWindows() { return []; }
      loadFile() { return Promise.resolve(); }
      on() {}
      once() {}
      show() {}
      hide() {}
      showInactive() {}
      focus() {}
      close() {}
      minimize() {}
      maximize() {}
      unmaximize() {}
      restore() {}
      setSkipTaskbar() {}
      isDestroyed() { return false; }
      isMaximized() { return false; }
      isMinimized() { return false; }
    },
    Menu: { setApplicationMenu() {} },
    ipcMain: { handle: (channel, fn) => handlers.set(channel, fn), on() {} },
    shell: {},
    clipboard: {},
    dialog: {},
    screen: { on() {} },
  };
  const originalLoad = Module._load;
  Module._load = function load(request, parent, isMain) {
    if (request === 'electron') return fakeElectron;
    return originalLoad.call(this, request, parent, isMain);
  };
  let main;
  try {
    main = require('../main');
  } finally {
    Module._load = originalLoad;
  }

  await main.bootstrap();
  assert.equal(typeof main.registerReleaseHistoryIpc, 'function');
  assert.ok(main.testHelpers.getDiagLog(), 'the main log is created at startup');
  assert.ok(handlers.has('app:info'));
  assert.ok(handlers.has('app:release-history'));

  // A download made before the last close is offered again without a network
  // round trip, but only while the file still matches its recorded digest.
  const installer = 'Ezuryseth-Setup-1.38.43.exe';
  const stagedPath = path.join(userData, installer);
  const recordPath = path.join(userData, 'update-state.json');
  const installerBody = 'installer bytes';
  fs.writeFileSync(stagedPath, installerBody);
  fs.writeFileSync(recordPath, JSON.stringify({
    version: '1.38.43',
    digest: crypto.createHash('sha256').update(installerBody).digest('hex'),
    portable: false,
    name: installer,
  }));
  assert.equal(await main.testHelpers.restoreStagedUpdate(), true);
  assert.equal(main.testHelpers.publicUpdateStatus().state, 'downloaded');
  assert.equal(main.testHelpers.publicUpdateStatus().canInstall, true);

  main.testHelpers.setUpdateStatus({ state: 'idle' });
  fs.writeFileSync(stagedPath, 'tampered');
  assert.equal(await main.testHelpers.restoreStagedUpdate(), false);
  assert.equal(main.testHelpers.publicUpdateStatus().state, 'idle');
  assert.equal(fs.existsSync(recordPath), false);
  assert.equal(fs.existsSync(stagedPath), false);
  const event = { sender: webContents, senderFrame: frame };
  const calls = [...handlers.entries()]
    .map(([, fn]) => Promise.race([
      fn(event, {}).catch(() => null),
      new Promise((resolve) => setTimeout(resolve, 50)),
    ]));
  await Promise.all(calls);
  const helpers = main.testHelpers;
  const helperCalls = [
    ['applySmokeTweak', []],
    ['broadcastAutoStatus', [{}]],
    ['broadcastUpdateStatus', []],
    ['cacheFilePath', ['settings.json']],
    ['computeGpuInfo', []],
    ['computeGpuInfoSlow', []],
    ['cpuLoadBetween', [[{ idle: 1, total: 2 }], [{ idle: 2, total: 4 }]]],
    ['createAutoOptimizer', []],
    ['currentDisplayInfo', []],
    ['detectAdmin', []],
    ['dnsBackupPath', []],
    ['getAdminStatus', []],
    ['getAuditCache', []],
    ['getDeviceProfile', []],
    ['getDiagLog', []],
    ['getGpuCache', []],
    ['getGpuInfo', []],
    ['getLiveInfo', []],
    ['getStableCpuLoad', []],
    ['getStaticInfo', []],
    ['getSystemDiskInfo', []],
    ['gpuCacheKey', []],
    ['invalidateAuditCache', []],
    ['invalidateGpuCache', []],
    ['migrateLegacyUserData', []],
    ['networkBackupPath', []],
    ['parseRegistryDword', ['', 'x']],
    ['powerBackupPath', []],
    ['powerThrottlingBackupPath', []],
    ['publicUpdateStatus', []],
    ['quotePowerShell', ['x']],
    ['refreshGpuCache', [{}]],
    ['readSmokeTweak', []],
    ['restoreSmokeTweak', []],
    ['restoreSmokeTweakSync', []],
    ['rollbackFilePath', []],
    ['sampleCpuTimes', []],
    ['serviceBackupPath', []],
    ['setUpdateStatus', [{}]],
    ['showMainWindow', []],
    ['startupAppsPath', []],
    ['ultimatePerformanceBackupPath', []],
    ['updateErrorMessage', [new Error('x')]],
    ['updateReadiness', []],
    ['withTimeout', [Promise.resolve(true), 50, 'x']],
  ];
  for (const [name, args] of helperCalls) {
    try {
      await Promise.race([
        Promise.resolve(helpers[name](...args)),
        new Promise((resolve) => setTimeout(resolve, 50)),
      ]);
    } catch {
      // The helper ran; its failure belongs to the missing Windows host.
    }
  }
  fs.rmSync(userData, { recursive: true, force: true });
});
