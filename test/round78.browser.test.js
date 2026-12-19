'use strict';

// Round 78 end to end in the real page with a stubbed Electron bridge: a
// loopback listening port that speaks HTTP gets an "open" button that asks the
// main process for http://localhost:<port>; exposed ports and non-web services
// (postgres here) get no button. The button fits at 1920, 1440 and 390.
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
  return () => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    const current = {
      state: 'up-to-date', currentVersion: '1.53.0', version: '1.53.0', percent: 0,
      message: 'This build is current.', notes: '', notesList: [],
      canCheck: true, canDownload: false, canInstall: false,
    };
    window.__opened = [];
    window.__copied = [];
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.53.0' }),
      getPrefs: () => ok({ keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getSmokeTweak: () => Promise.resolve(null),
      getUpdateState: () => ok(current),
      getListeningPorts: () => ok({
        available: true,
        readable: true,
        count: 4,
        exposed: 2,
        loopback: 2,
        processes: 4,
        truncated: false,
        detail: '4 listening ports · 2 reachable from the network · 2 loopback.',
        ports: [
          { address: '0.0.0.0', port: 445, pid: 4, process: 'System', exposed: true, scope: 'exposed' },
          { address: '127.0.0.1', port: 3000, pid: 4321, process: 'node', exposed: false, scope: 'loopback' },
          { address: '0.0.0.0', port: 27036, pid: 9012, process: 'steam', exposed: true, scope: 'exposed' },
          { address: '::1', port: 5432, pid: 555, process: 'postgres', exposed: false, scope: 'loopback' },
        ],
      }),
      openLocalUrl: (url) => { window.__opened.push(url); return ok(url); },
      getBattery: () => ok({
        available: true, error: false, state: 'On battery', detail: 'Full charge is 90%.',
        percent: 82, health: 90, cycles: 120, minutes: 130,
      }),
      getDiskInfo: () => ok({ root: 'C:\\\\', total: 500 * 1024 ** 3, free: 200 * 1024 ** 3, freePercent: 40 }),
      getPerformanceScore: () => ok({
        score: 83, grade: 'Good', summary: 'The main parts answer quickly.',
        categories: [{ id: 'cpu', label: 'CPU', available: true, score: 83, detail: 'Ready.' }],
        checkedAt: new Date().toISOString(),
      }),
      getHistory: () => ok([]),
      copyText: (text) => { window.__copied.push(text); return ok(null); },
      onAutoStatus: () => () => {},
      onUpdateStatus: () => () => {},
      window: { minimize() {}, toggleMaximize() {}, close() {}, onState: () => () => {} },
    }, {
      get(target, key) {
        if (key in target) return target[key];
        return () => Promise.resolve({ ok: true, data: null });
      },
    });
  };
}

async function openAdvanced(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#modeToggle');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.mode), 'simple');
  await page.locator('#modeToggle').click();
  await page.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
  await page.locator('#advancedPanel summary').click();
  await page.waitForSelector('#advancedPanel[open] #portsScan');
  await page.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
}

test('loopback http ports open in the browser and other ports get no open button', { timeout: 120000 }, async () => {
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
      await page.addInitScript(stubBridge());
      await openAdvanced(page, url);

      await page.locator('#portsScan').click();
      await page.waitForSelector('#portsList .port-row');

      const buttons = await page.evaluate(() => [...document.querySelectorAll('#portsList .port-open')]
        .map((b) => ({ url: b.dataset.url, text: b.textContent, label: b.getAttribute('aria-label') })));
      assert.equal(buttons.length, 1, 'only the loopback http port gets an open button');
      assert.equal(buttons[0].url, 'http://localhost:3000');
      assert.equal(buttons[0].text, 'open');
      assert.equal(buttons[0].label, 'Open http://localhost:3000 in the default browser');

      await page.locator('#portsList .port-open').click();
      await page.waitForFunction(() => window.__opened.length === 1);
      assert.deepEqual(await page.evaluate(() => window.__opened), ['http://localhost:3000']);

      const box = await page.evaluate(() => {
        const row = document.querySelector('#portsList .port-row');
        const btn = document.querySelector('#portsList .port-open');
        const r = row.getBoundingClientRect();
        const b = btn.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          width: window.innerWidth, rowRight: r.right, btnRight: b.right,
          transition: getComputedStyle(btn).transitionDuration,
        };
      });
      assert.ok(box.overflow <= 0, `${viewport.width}: sideways scroll ${box.overflow}`);
      assert.ok(box.rowRight <= box.width, `${viewport.width}: port row leaves the window`);
      assert.ok(box.btnRight <= box.width, `${viewport.width}: open button leaves the window`);
      assert.deepEqual(errors, [], `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
