'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const Module = require('node:module');

(async () => {
  const handlers = new Map();
  const frame = { url: pathToFileURL(path.join(__dirname, '..', '..', 'renderer', 'index.html')).href };
  const webContents = { mainFrame: frame };
  const window = { isDestroyed: () => false, webContents };
  const fakeElectron = {
    app: {
      setName() {},
      getVersion: () => '1.38.41',
      requestSingleInstanceLock: () => false,
      quit() {},
    },
    BrowserWindow: class {},
    Menu: { setApplicationMenu() {} },
    ipcMain: { handle: (channel, fn) => handlers.set(channel, fn), on() {} },
    shell: {},
    clipboard: {},
    dialog: {},
    screen: {},
  };
  const originalLoad = Module._load;
  Module._load = function load(request, parent, isMain) {
    if (request === 'electron') return fakeElectron;
    return originalLoad.call(this, request, parent, isMain);
  };
  let main;
  try {
    main = require('../../main');
  } finally {
    Module._load = originalLoad;
  }

  let calls = 0;
  const releases = [{
    tag_name: 'v1.38.42',
    name: 'v1.38.42',
    published_at: '2026-12-12T00:00:00Z',
    assets: [{ name: 'Ezuryseth-Setup-1.38.42.exe', size: 10, digest: `sha256:${'a'.repeat(64)}` }],
  }];
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) return { ok: false, status: 503, json: async () => null };
    return { ok: true, status: 200, json: async () => releases };
  };
  main.registerReleaseHistoryIpc({
    ipcMain: fakeElectron.ipcMain,
    getWindow: () => window,
    listReleases: () => require('../../src/github-update').listReleases(fetchImpl),
  });
  const handler = handlers.get('app:release-history');
  const event = { sender: webContents, senderFrame: frame };

  const first = await handler(event);
  assert.equal(first.ok, false);
  assert.match(first.error, /HTTP 503/);
  const second = await handler(event);
  assert.equal(second.ok, true);
  assert.equal(second.data.releases[0].version, '1.38.42');
  assert.equal(calls, 2, 'the failed request is not cached');
  const third = await handler(event);
  assert.equal(third.ok, true);
  assert.equal(calls, 2, 'the successful result stays cached');

  const denied = await handler({ sender: {}, senderFrame: {} });
  assert.deepEqual(denied, { ok: false, error: 'Untrusted IPC sender.' });
  console.log('release history handler ok');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
