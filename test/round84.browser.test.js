'use strict';

// Round 84 end to end in the real page with a stubbed Electron bridge:
// the process details card shows the full parent chain (this process, its
// parent, grandparent and so on, nearest first) right after the parent row,
// hides the chain row when the main process did not send one, and the card
// stays inside the frame at 1920, 1440 and 390 px.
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
    { address: '127.0.0.1', port: 3000, pid: 4321, process: 'node', exposed: false, scope: 'loopback' },
    { address: '0.0.0.0', port: 27036, pid: 9012, process: 'steam', exposed: true, scope: 'exposed' },
  ];
  const details = {
    4321: {
      available: true, readable: true, detail: '', pid: 4321, name: 'node.exe',
      path: 'C:\\Program Files\\nodejs\\node.exe',
      commandLine: 'node server.js --port 3000',
      parentPid: 1200, parentName: 'pwsh.exe',
      chain: [
        { name: 'pwsh.exe', pid: 1200 },
        { name: 'explorer.exe', pid: 800 },
        { name: 'userinit.exe', pid: 300 },
      ],
      user: 'ezur', startedAt: '2026-12-19T08:15:02Z',
    },
    // Older or protected rows may come without a chain: no chain row then.
    9012: {
      available: true, readable: true, detail: '', pid: 9012, name: 'steam.exe',
      path: 'C:\\Program Files (x86)\\Steam\\steam.exe',
      commandLine: 'steam.exe -silent',
      parentPid: 700, parentName: 'explorer.exe',
      user: 'ezur', startedAt: '2026-12-19T07:02:40Z',
    },
  };
  const ok = (data) => Promise.resolve({ ok: true, data });
  window.addEventListener('error', (event) => (window.__thrown = (window.__thrown || []).concat(String(event.message || ''))));
  window.fps = new Proxy({
    getInfo: () => ok({ isAdmin: true, version: '1.57.0' }),
    getPrefs: () => ok({ portWatch: [], portProfiles: [] }),
    savePrefs: () => ok({}),
    getSmokeTweak: () => Promise.resolve(null),
    getUpdateState: () => ok({
      state: 'up-to-date', currentVersion: '1.57.0', version: '1.57.0', percent: 0,
      message: 'This build is current.', notes: '', notesList: [],
      canCheck: true, canDownload: false, canInstall: false,
    }),
    getListeningPorts: () => ok({
      available: true, readable: true, count: defaults.length, exposed: 1, loopback: 1,
      processes: 2, truncated: false, detail: `${defaults.length} listening ports.`,
      ports: defaults.map((item) => ({ ...item })),
    }),
    getPortDetails: (payload) => {
      const id = Number(payload && payload.pid);
      return ok(details[id] || { available: true, readable: false, pid: id, detail: 'That process is no longer running.' });
    },
    copyText: () => ok(null),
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

const readCard = (page) => page.evaluate(() => ({
  labels: [...document.querySelectorAll('#portsDetailGrid dt')].map((dt) => dt.textContent),
  rows: Object.fromEntries([...document.querySelectorAll('#portsDetailGrid dd')].map((dd) => [dd.dataset.field, dd.textContent])),
  card: (() => { const r = document.querySelector('#portsDetail')?.getBoundingClientRect(); return r ? { left: r.left, right: r.right } : null; })(),
  maxRight: Math.max(...[...document.querySelectorAll('#portsDetailGrid dd')].map((dd) => dd.getBoundingClientRect().right)),
  overflow: document.documentElement.scrollWidth - window.innerWidth,
  width: window.innerWidth,
}));

test('process details show the full ancestor chain and keep the card inside the frame', { timeout: 200000 }, async () => {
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
      await page.locator('#portsScan').click();
      await page.waitForSelector('#portsList .port-info[data-pid="4321"]');
      await page.locator('#portsList .port-info[data-pid="4321"]').click();
      await page.waitForSelector('#portsDetail:not([hidden]) #portsDetailGrid dd[data-field="chain"]');
      const shown = await readCard(page);
      assert.deepEqual(shown.labels, ['process', 'pid', 'owner', 'path', 'command', 'parent', 'chain', 'started'], `${viewport.width}: chain sits right after parent`);
      assert.equal(shown.rows.parent, 'pwsh.exe · pid 1200');
      assert.equal(shown.rows.chain, 'node.exe (4321) ← pwsh.exe (1200) ← explorer.exe (800) ← userinit.exe (300)');
      assert.ok(shown.card && shown.card.left >= 0 && shown.card.right <= viewport.width + 1, `${viewport.width}: card stays in frame`);
      assert.ok(shown.maxRight <= viewport.width + 1, `${viewport.width}: chain row stays in frame`);
      assert.ok(shown.overflow <= 0, `${viewport.width}: sideways scroll ${shown.overflow}`);

      // A row without a chain keeps the old seven rows: no empty chain row.
      await page.locator('#portsList .port-info[data-pid="9012"]').click();
      await page.waitForSelector('#portsDetail:not([hidden]) #portsDetailGrid dd[data-field="command"]');
      await page.waitForFunction(() => document.querySelector('#portsDetailTitle')?.textContent === 'steam :27036 · pid 9012');
      const plain = await readCard(page);
      assert.deepEqual(plain.labels, ['process', 'pid', 'owner', 'path', 'command', 'parent', 'started'], `${viewport.width}: no chain row without a chain`);
      assert.equal(plain.rows.chain, undefined);
      assert.deepEqual(errors, [], `${viewport.width}: page errors`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
