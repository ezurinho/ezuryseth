'use strict';

// Round 83 end to end in the real page with a stubbed Electron bridge:
// the info button on a listening port row reads the process behind the port
// (name, pid, owner, path, command line, parent, start time) into the
// details card, copy buttons work, a finished process shows the reason
// without stale rows, and the card fits at 1920, 1440 and 390 px.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');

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
  const defaults = [
    { address: '0.0.0.0', port: 445, pid: 4, process: 'System', exposed: true, scope: 'exposed' },
    { address: '127.0.0.1', port: 3000, pid: 4321, process: 'node', exposed: false, scope: 'loopback' },
    { address: '0.0.0.0', port: 27036, pid: 9012, process: 'steam', exposed: true, scope: 'exposed' },
  ];
  const details = {
    4321: {
      available: true, readable: true, detail: '', pid: 4321, name: 'node.exe',
      path: 'C:\\Program Files\\nodejs\\node.exe',
      commandLine: 'node server.js --port 3000',
      parentPid: 1200, parentName: 'pwsh.exe', user: 'ezur', startedAt: '2026-12-19T08:15:02Z',
    },
    4: { available: true, readable: false, pid: 4, detail: 'That process is no longer running.' },
  };
  const ok = (data) => Promise.resolve({ ok: true, data });
  window.__copied = [];
  window.addEventListener('error', (event) => (window.__thrown = (window.__thrown || []).concat(String(event.message || ''))));
  window.fps = new Proxy({
    getInfo: () => ok({ isAdmin: true, version: '1.56.0' }),
    getPrefs: () => ok({ portWatch: [], portProfiles: [] }),
    savePrefs: () => ok({}),
    getSmokeTweak: () => Promise.resolve(null),
    getUpdateState: () => ok({
      state: 'up-to-date', currentVersion: '1.56.0', version: '1.56.0', percent: 0,
      message: 'This build is current.', notes: '', notesList: [],
      canCheck: true, canDownload: false, canInstall: false,
    }),
    getListeningPorts: () => ok({
      available: true, readable: true, count: defaults.length, exposed: 2, loopback: 1,
      processes: 3, truncated: false, detail: `${defaults.length} listening ports.`,
      ports: defaults.map((item) => ({ ...item })),
    }),
    getPortDetails: (payload) => {
      const id = Number(payload && payload.pid);
      window.__lastDetailsPid = id;
      return ok(details[id] || { available: true, readable: false, pid: id, detail: 'That process is no longer running.' });
    },
    copyText: (text) => { window.__copied.push(String(text)); return ok(null); },
    getBattery: () => ok({ available: true, percent: 82, health: 90, cycles: 1, minutes: 130 }),
    getHistory: () => ok([]),
    onAutoStatus: () => () => {},
    onUpdateStatus: () => () => {},
    window: { minimize() {}, toggleMaximize() {}, close() {}, onState: () => () => {} },
  }, {
    get(target, key) {
      if (key in target) return target[key];
      return () => Promise.resolve({ ok: true, data: null });
    },
  });
}

async function openAdvanced(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#modeToggle');
  await page.locator('#modeToggle').click();
  await page.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
  await page.locator('#advancedPanel summary').click();
  await page.waitForSelector('#advancedPanel[open] #portsScan');
  await page.waitForFunction(() => /^(\d+ KB|—)$/.test(document.querySelector('#startupLazy')?.textContent || '') || document.querySelector('#startupLazy')?.textContent === '');
}

const waitToast = (page, text) => page.waitForFunction(
  (wanted) => (document.querySelector('#toast')?.textContent || '') === wanted,
  text
);

test('port info shows the real process details, copies fields, and reports a finished process', { timeout: 200000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge);
      await openAdvanced(page, url);
      assert.equal(await page.locator('#portsDetail').isHidden(), true, 'no details card before asking');

      await page.locator('#portsScan').click();
      await page.waitForSelector('#portsList .port-info[data-pid="4321"]');
      await page.locator('#portsList .port-info[data-pid="4321"]').click();
      await page.waitForSelector('#portsDetail:not([hidden]) #portsDetailGrid dd[data-field="command"]');
      const shown = await page.evaluate(() => ({
        title: document.querySelector('#portsDetailTitle')?.textContent,
        rows: Object.fromEntries([...document.querySelectorAll('#portsDetailGrid dd')].map((dd) => [dd.dataset.field, dd.textContent])),
        order: [...document.querySelectorAll('#portsDetailGrid dt')].map((dt) => dt.textContent),
        pressed: document.querySelector('#portsList .port-info[data-pid="4321"]')?.getAttribute('aria-pressed'),
        statusHidden: document.querySelector('#portsDetailStatus')?.hidden,
        pid: window.__lastDetailsPid,
        copyPathDisabled: document.querySelector('#portsDetailCopyPath')?.disabled,
        copyCmdDisabled: document.querySelector('#portsDetailCopyCmd')?.disabled,
      }));
      assert.equal(shown.title, 'node :3000 · pid 4321');
      assert.deepEqual(shown.order, ['process', 'pid', 'owner', 'path', 'command', 'parent', 'started']);
      assert.deepEqual(shown.rows, {
        process: 'node.exe',
        pid: '4321',
        owner: 'ezur',
        path: 'C:\\Program Files\\nodejs\\node.exe',
        command: 'node server.js --port 3000',
        parent: 'pwsh.exe · pid 1200',
        started: shown.rows.started,
      });
      assert.ok(shown.rows.started.length > 4, 'start time is shown in local form');
      assert.equal(shown.pressed, 'true');
      assert.equal(shown.statusHidden, true);
      assert.equal(shown.pid, 4321);
      assert.equal(shown.copyPathDisabled, false);
      assert.equal(shown.copyCmdDisabled, false);

      await page.locator('#portsDetailCopyPath').click();
      await waitToast(page, 'Copied the path.');
      await page.locator('#portsDetailCopyCmd').click();
      await waitToast(page, 'Copied the command line.');
      assert.deepEqual(await page.evaluate(() => window.__copied), ['C:\\Program Files\\nodejs\\node.exe', 'node server.js --port 3000']);

      // The card stays inside the frame at every width.
      const layout = await page.evaluate(() => {
        const card = document.querySelector('#portsDetail')?.getBoundingClientRect();
        const dd = document.querySelector('#portsDetailGrid dd[data-field="command"]')?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          card: card ? { left: card.left, right: card.right } : null,
          dd: dd ? { left: dd.left, right: dd.right } : null,
          width: window.innerWidth,
        };
      });
      assert.ok(layout.card && layout.card.left >= 0 && layout.card.right <= layout.width + 1, `${viewport.width}: details card stays in frame`);
      assert.ok(layout.dd && layout.dd.right <= layout.width + 1, `${viewport.width}: command line stays in frame`);
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);

      // A second row whose pid already exited: reason shown, no stale rows, the grid is cleared.
      await page.locator('#portsList .port-info[data-pid="4"]').click();
      await page.waitForFunction(() => document.querySelector('#portsDetailTitle')?.textContent === 'System :445 · pid 4');
      await page.waitForFunction(() => document.querySelector('#portsDetailStatus')?.textContent === 'That process is no longer running.');
      const gone = await page.evaluate(() => ({
        rows: document.querySelectorAll('#portsDetailGrid dd').length,
        tone: document.querySelector('#portsDetailStatus')?.dataset.state,
        pressed: document.querySelector('#portsList .port-info[data-pid="4"]')?.getAttribute('aria-pressed'),
        copyDisabled: document.querySelector('#portsDetailCopyPath')?.disabled && document.querySelector('#portsDetailCopyCmd')?.disabled,
      }));
      assert.deepEqual(gone, { rows: 0, tone: 'warn', pressed: 'false', copyDisabled: true });

      await page.locator('#portsDetailClose').click();
      assert.equal(await page.locator('#portsDetail').isHidden(), true, 'close hides the card');
      assert.deepEqual(errors, [], `${viewport.width}: page errors`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
