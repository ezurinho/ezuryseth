'use strict';

// Offline proof of the whole update path: check GitHub, download the setup,
// check its size and SHA-256, stage it, then start the hidden install command.
// Every network answer and every child process is a local mock.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');

const INSTALLED = '1.65.0';
const NEXT = '1.66.0';
const SETUP_NAME = `Ezuryseth-Setup-${NEXT}.exe`;
const SETUP_URL = `https://github.com/ezurinho/ezuryseth/releases/download/v${NEXT}/${SETUP_NAME}`;
const API_URL = 'https://api.github.com/repos/ezurinho/ezuryseth/releases/latest';

function sandbox(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `ezuryseth-flow-${name}-`));
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function releaseFor(payload, patch = {}) {
  const digest = sha256(payload);
  return {
    tag_name: `v${NEXT}`,
    html_url: `https://github.com/ezurinho/ezuryseth/releases/tag/v${NEXT}`,
    body: '- faster update check\n- safer install\n',
    assets: [
      {
        name: SETUP_NAME,
        size: payload.length,
        state: 'uploaded',
        digest: `sha256:${digest}`,
        browser_download_url: SETUP_URL,
      },
      {
        name: `Ezuryseth-Portable-${NEXT}.exe`,
        size: payload.length,
        state: 'uploaded',
        digest: `sha256:${digest}`,
        browser_download_url: `https://github.com/ezurinho/ezuryseth/releases/download/v${NEXT}/Ezuryseth-Portable-${NEXT}.exe`,
      },
    ],
    ...patch,
  };
}

function jsonResponse(value) {
  return { ok: true, status: 200, json: async () => value };
}

function fileResponse(payload, url) {
  return {
    ok: true,
    status: 200,
    url,
    headers: {
      get: (name) => (String(name).toLowerCase() === 'content-length' ? String(payload.length) : null),
    },
    body: Readable.toWeb(Readable.from([payload])),
  };
}

function loadMain({ version = INSTALLED } = {}) {
  const root = sandbox('main');
  const userData = path.join(root, 'userData');
  const tempDir = path.join(root, 'temp');
  const appsDir = path.join(root, 'Apps');
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(tempDir, { recursive: true });
  fs.mkdirSync(appsDir, { recursive: true });
  const exePath = path.join(appsDir, 'Ezuryseth.exe');
  const spawns = [];
  const quits = [];

  const fakeElectron = {
    app: {
      isPackaged: true,
      setName() {},
      setAppUserModelId() {},
      getVersion: () => version,
      requestSingleInstanceLock: () => false,
      quit: () => { quits.push(Date.now()); },
      on() {},
      getPath: (name) => {
        if (name === 'userData') return userData;
        if (name === 'temp') return tempDir;
        if (name === 'exe') return exePath;
        return userData;
      },
      whenReady: () => ({ then: () => ({ catch() {} }) }),
    },
    BrowserWindow: class {
      static getAllWindows() { return []; }
      isDestroyed() { return false; }
    },
    Menu: { setApplicationMenu() {} },
    ipcMain: { handle() {}, on() {} },
    shell: {},
    clipboard: { writeText() {} },
    dialog: { showErrorBox() {} },
    screen: { on() {} },
    powerMonitor: { on() {} },
  };
  const fakeChild = {
    execFile: () => {},
    execFileSync: () => Buffer.from(''),
    execSync: () => Buffer.from(''),
    spawn: (command, args, options) => {
      spawns.push({ command, args, options });
      return { unref() {} };
    },
    spawnSync: () => ({ status: 0, stdout: '', stderr: '' }),
  };

  const originalLoad = Module._load;
  Module._load = function load(request, parent, isMain) {
    if (request === 'electron') return fakeElectron;
    if (request === 'node:child_process' || request === 'child_process') return fakeChild;
    return originalLoad.call(this, request, parent, isMain);
  };
  const mainPath = require.resolve('../main');
  delete require.cache[mainPath];
  let main;
  try {
    main = require('../main');
  } finally {
    Module._load = originalLoad;
  }
  quits.length = 0;

  return {
    main,
    root,
    userData,
    tempDir,
    exePath,
    spawns,
    quits,
    cleanup() {
      delete require.cache[mainPath];
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

function mockFetch(getRelease, getPayload) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const text = String(url);
    calls.push({ url: text, options });
    if (text === API_URL) {
      const release = getRelease();
      if (release instanceof Error) throw release;
      return jsonResponse(release);
    }
    if (text === SETUP_URL) {
      const payload = getPayload();
      if (payload instanceof Error) throw payload;
      return fileResponse(payload, text);
    }
    throw new Error(`unexpected fetch: ${text}`);
  };
  return { fetchImpl, calls };
}

test('check, download, verify and install run offline with mocks', async () => {
  delete process.env.FPSBOOSTER_DISABLE_UPDATES;
  delete process.env.PORTABLE_EXECUTABLE_FILE;
  delete process.env.EZURYSETH_E2E_INSTALLED_VERSION;
  const payload = crypto.randomBytes(48 * 1024);
  const digest = sha256(payload);
  const release = releaseFor(payload);
  const { fetchImpl, calls } = mockFetch(() => release, () => payload);
  const originalFetch = global.fetch;
  global.fetch = fetchImpl;
  const app = loadMain();
  try {
    const available = await app.main.testHelpers.checkForUpdates(true);
    assert.equal(available.state, 'available');
    assert.equal(available.version, NEXT);
    assert.equal(available.canDownload, true);
    assert.deepEqual(available.notesList, ['faster update check', 'safer install']);
    assert.equal(calls[0].url, API_URL);

    const downloaded = await app.main.testHelpers.downloadUpdate();
    assert.equal(downloaded.state, 'downloaded');
    assert.equal(downloaded.canInstall, true);
    assert.match(downloaded.message, new RegExp(`SHA-256 ${digest.slice(0, 8)}… verified`));
    const staged = path.join(app.tempDir, SETUP_NAME);
    assert.deepEqual(fs.readFileSync(staged), payload);
    const record = JSON.parse(fs.readFileSync(path.join(app.userData, 'update-state.json'), 'utf8'));
    assert.equal(record.version, NEXT);
    assert.equal(record.digest, digest);
    assert.equal(record.bytes, payload.length);
    assert.equal(record.portable, false);
    assert.equal(record.name, SETUP_NAME);

    const started = await app.main.testHelpers.installUpdate();
    assert.deepEqual(started, { installing: true });
    assert.equal(app.main.testHelpers.publicUpdateStatus().state, 'installing');
    assert.equal(app.main.testHelpers.publicUpdateStatus().canInstall, false);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(app.spawns.length, 1);
    const spawn = app.spawns[0];
    assert.equal(spawn.command, process.env.ComSpec || 'cmd.exe');
    assert.deepEqual(spawn.args.slice(0, 3), ['/d', '/s', '/c']);
    assert.match(spawn.args[3], /^ping -n 3 127\.0\.0\.1 >nul & start "" /);
    assert.ok(spawn.args[3].includes(SETUP_NAME));
    assert.ok(spawn.args[3].includes('"/S"'));
    assert.ok(spawn.args[3].includes('/D='));
    assert.deepEqual(spawn.options, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      windowsVerbatimArguments: true,
    });

    await assert.rejects(app.main.testHelpers.installUpdate(), /not been downloaded/);
    assert.equal(app.spawns.length, 1, 'a second install click does not start a second command');
    await new Promise((resolve) => setTimeout(resolve, 450));
    assert.equal(app.quits.length, 1, 'the app quits after the hidden command starts');
  } finally {
    global.fetch = originalFetch;
    app.cleanup();
  }
});

test('a restored staged update is checked again before the swap', async () => {
  const payload = crypto.randomBytes(16 * 1024);
  const digest = sha256(payload);
  const app = loadMain();
  try {
    const staged = path.join(app.tempDir, SETUP_NAME);
    fs.writeFileSync(staged, payload);
    fs.writeFileSync(path.join(app.userData, 'update-state.json'), JSON.stringify({
      version: NEXT,
      digest,
      bytes: payload.length,
      portable: false,
      name: SETUP_NAME,
    }));
    assert.equal(await app.main.testHelpers.restoreStagedUpdate(), true);
    assert.equal(app.main.testHelpers.publicUpdateStatus().state, 'downloaded');

    fs.writeFileSync(staged, Buffer.alloc(payload.length, 7));
    await assert.rejects(app.main.testHelpers.installUpdate(), /missing or damaged/);
    assert.equal(app.spawns.length, 0, 'a damaged restored file never reaches the installer');
    assert.equal(fs.existsSync(staged), false);
    assert.equal(fs.existsSync(path.join(app.userData, 'update-state.json')), false);
    const status = app.main.testHelpers.publicUpdateStatus();
    assert.equal(status.state, 'error');
    assert.equal(status.canCheck, true);
    assert.equal(status.canDownload, false);
    assert.match(status.message, /Check for updates again/);
  } finally {
    app.cleanup();
  }
});

test('a broken release tag fails closed instead of saying up to date', async () => {
  const payload = Buffer.from('x');
  const release = releaseFor(payload, { tag_name: 'v1.66' });
  const { fetchImpl } = mockFetch(() => release, () => payload);
  const originalFetch = global.fetch;
  global.fetch = fetchImpl;
  const app = loadMain();
  try {
    await assert.rejects(app.main.testHelpers.checkForUpdates(true), /not safe to install/);
    const status = app.main.testHelpers.publicUpdateStatus();
    assert.equal(status.state, 'error');
    assert.equal(status.canCheck, true);
  } finally {
    global.fetch = originalFetch;
    app.cleanup();
  }
});

test('a pre-release is rejected and never offered', async () => {
  const payload = Buffer.from('x');
  const release = releaseFor(payload, { prerelease: true });
  const { fetchImpl } = mockFetch(() => release, () => payload);
  const originalFetch = global.fetch;
  global.fetch = fetchImpl;
  const app = loadMain();
  try {
    await assert.rejects(app.main.testHelpers.checkForUpdates(true), /not safe to install/);
    assert.equal(app.main.testHelpers.publicUpdateStatus().state, 'error');
  } finally {
    global.fetch = originalFetch;
    app.cleanup();
  }
});

test('a failed re-check keeps the update that is already available', async () => {
  const payload = crypto.randomBytes(1024);
  const release = releaseFor(payload);
  let fail = false;
  const { fetchImpl } = mockFetch(() => (fail ? new Error('network error') : release), () => payload);
  const originalFetch = global.fetch;
  global.fetch = fetchImpl;
  const app = loadMain();
  try {
    const first = await app.main.testHelpers.checkForUpdates(false);
    assert.equal(first.state, 'available');
    fail = true;
    const second = await app.main.testHelpers.checkForUpdates(false);
    assert.equal(second.state, 'available');
    assert.equal(second.version, NEXT);
    assert.equal(second.canDownload, true);
    assert.equal(second.message, `Version ${NEXT} is available.`);
  } finally {
    global.fetch = originalFetch;
    app.cleanup();
  }
});

test('a download with the wrong digest is dropped and can be retried', async () => {
  const payload = crypto.randomBytes(8 * 1024);
  const release = releaseFor(payload);
  release.assets[0].digest = `sha256:${'a'.repeat(64)}`;
  const { fetchImpl } = mockFetch(() => release, () => payload);
  const originalFetch = global.fetch;
  global.fetch = fetchImpl;
  const app = loadMain();
  try {
    await app.main.testHelpers.checkForUpdates(true);
    await assert.rejects(app.main.testHelpers.downloadUpdate(), /integrity check/);
    const status = app.main.testHelpers.publicUpdateStatus();
    assert.equal(status.state, 'error');
    assert.equal(status.canDownload, true);
    const target = path.join(app.tempDir, SETUP_NAME);
    assert.equal(fs.existsSync(target), false);
    assert.equal(fs.existsSync(`${target}.part`), false);
  } finally {
    global.fetch = originalFetch;
    app.cleanup();
  }
});

test('a download whose size does not match the release is dropped', async () => {
  const payload = crypto.randomBytes(8 * 1024);
  const release = releaseFor(payload);
  release.assets[0].size = payload.length + 10;
  const { fetchImpl } = mockFetch(() => release, () => payload);
  const originalFetch = global.fetch;
  global.fetch = fetchImpl;
  const app = loadMain();
  try {
    await app.main.testHelpers.checkForUpdates(true);
    await assert.rejects(app.main.testHelpers.downloadUpdate(), /integrity check/);
    const status = app.main.testHelpers.publicUpdateStatus();
    assert.equal(status.state, 'error');
    assert.equal(status.canDownload, true);
    const target = path.join(app.tempDir, SETUP_NAME);
    assert.equal(fs.existsSync(target), false);
    assert.equal(fs.existsSync(`${target}.part`), false);
  } finally {
    global.fetch = originalFetch;
    app.cleanup();
  }
});
