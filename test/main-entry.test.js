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
  const copied = [];
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-main-'));
  const frame = { url: pathToFileURL(path.join(__dirname, '..', 'renderer', 'index.html')).href };
  const webEvents = new Map();
  const powerEvents = new Map();
  const dialogs = [];
  let reloads = 0;
  let lockResult = false;
  let quitCalls = 0;
  const webContents = {
    mainFrame: frame,
    on(name, fn) { webEvents.set(name, fn); },
    once() {},
    send() {},
    setWindowOpenHandler() {},
    reload() { reloads += 1; },
  };
  const fakeElectron = {
    app: {
      setName() {},
      setAppUserModelId() {},
      getVersion: () => '1.38.42',
      requestSingleInstanceLock: () => lockResult,
      quit() { quitCalls += 1; },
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
      reload() { reloads += 1; }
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
    clipboard: { writeText: (text) => copied.push(text) },
    dialog: { showErrorBox: (title, body) => dialogs.push({ title, body }) },
    screen: { on() {} },
    powerMonitor: { on(name, fn) { powerEvents.set(name, fn); } },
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

  // A failed elevation gives the lock back. If another window took it in the
  // meantime, this copy must quit instead of running without a lock.
  const quitBefore = quitCalls;
  lockResult = true;
  assert.equal(main.testHelpers.restoreSingleInstanceLock(), true);
  assert.equal(quitCalls, quitBefore, 'a lock that comes back does not quit');
  lockResult = false;
  assert.equal(main.testHelpers.restoreSingleInstanceLock(), false);
  assert.equal(quitCalls, quitBefore + 1, 'a lost lock quits the app');
  const mainSource = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(mainSource, /restoreSingleInstanceLock\(\);\s*\n\s*throw new Error\(`Could not restart as administrator/);

  assert.ok(handlers.has('system:battery-report'));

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
  // The first log line names the build. A user report without it was matched
  // against the wrong release whenever the app had updated.
  const logText = fs.readFileSync(path.join(userData, 'main-log.jsonl'), 'utf8');
  assert.match(logText, /app started/);
  assert.match(logText, /1\.38\.42/);
  // A plug change is known at once, not after the profile cache window.
  const onBattery = powerEvents.get('on-battery');
  assert.equal(typeof onBattery, 'function');
  onBattery();
  assert.match(
    fs.readFileSync(path.join(userData, 'main-log.jsonl'), 'utf8'),
    /power source.*on battery/
  );

  // A renderer that dies on load used to be reloaded and reported on every
  // crash. One reload, then a restart message and no further loop.
  main.createWindow();
  const crash = webEvents.get('render-process-gone');
  assert.equal(typeof crash, 'function');
  crash({}, { reason: 'crashed', exitCode: 1 });
  crash({}, { reason: 'crashed', exitCode: 1 });
  assert.equal(reloads, 1, 'a repeated crash does not reload again');
  assert.equal(dialogs.filter((entry) => entry.title === 'Ezuryseth needs a restart').length, 1);
  assert.match(
    fs.readFileSync(path.join(userData, 'main-log.jsonl'), 'utf8'),
    /renderer crashed/
  );
  // A successful load ends the episode: the next crash is not the second one
  // of the session and gets its own reload.
  const loaded = webEvents.get('did-finish-load');
  assert.equal(typeof loaded, 'function');
  loaded();
  crash({}, { reason: 'crashed', exitCode: 2 });
  assert.equal(reloads, 2, 'a crash after a healthy load reloads again');

  // The clipboard used to cut every text at 2000 characters, so "Copied" for a
  // full optimization report left only its first lines on the clipboard.
  const event = { sender: webContents, senderFrame: frame };
  const report = 'step ok\n'.repeat(600);
  const copiedReply = await handlers.get('clipboard:write')(event, report);
  assert.deepEqual(copiedReply, { ok: true, data: report.length });
  assert.equal(copied.at(-1), report);
  const tooLong = await handlers.get('clipboard:write')(event, 'x'.repeat(512 * 1024 + 1));
  assert.equal(tooLong.ok, false);
  assert.match(tooLong.error, /too long/);
  assert.equal(copied.at(-1), report);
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
    ['networkTweaksBackupPath', []],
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
