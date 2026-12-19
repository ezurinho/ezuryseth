'use strict';

// Round 75 end to end in the real page with a stubbed Electron bridge: the
// read-only listening ports card scans, filters by scope and text, copies the
// visible rows and stays inside desktop and phone widths.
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
    const GB = 1024 * 1024 * 1024;
    window.__copied = [];
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.44.0' }),
      getPrefs: () => ok({ keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getSmokeTweak: () => Promise.resolve(null),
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
      getBattery: () => ok({
        available: true, error: false, state: 'On battery', detail: 'Full charge is 90%.',
        percent: 82, health: 90, cycles: 120, minutes: 130,
      }),
      getDiskInfo: () => ok({ root: 'C:\\\\', total: 500 * GB, free: 200 * GB, freePercent: 40 }),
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
  // Simple is the default view; the tools panel lives in Advanced.
  await page.locator('#modeToggle').click();
  await page.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
  await page.locator('#advancedPanel summary').click();
  await page.waitForSelector('#advancedPanel[open] #portsScan');
  // The tools chunk loads lazily on open; wait until its listeners are wired.
  await page.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
}

test('listening ports scans, filters, copies and fits desktop and phone widths', { timeout: 120000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge());
      await openAdvanced(page, url);

      assert.equal(await page.locator('#portsList .port-row').count(), 0);
      assert.match(await page.locator('#portsList').textContent(), /press scan ports/i);
      await page.locator('#portsScan').click();
      await page.waitForSelector('#portsList .port-row');

      assert.equal(await page.locator('#portsList .port-row').count(), 4);
      assert.equal(await page.locator('#portsBadge').textContent(), '4 ports');
      assert.match(await page.locator('#portsStatus').textContent(), /^4 listening ports · 2 reachable from the network · 2 loopback\. 4 shown\. TCP listeners from Windows\. The scan changes nothing\. Repair all closes exposed listeners held by ordinary user processes, never Windows services\. No admin rights are needed\.$/);
      assert.deepEqual(
        await page.locator('#portsList .port-row').allTextContents(),
        ['System :445smbpid 4 · 0.0.0.0exposedwatchinfo', 'node :3000devpid 4321 · 127.0.0.1loopbackwatchinfoopencopy', 'steam :27036steampid 9012 · 0.0.0.0exposedwatchinfo', 'postgres :5432postgrespid 555 · ::1loopbackwatchinfo']
      );
      assert.equal(await page.locator('#portsScan').textContent(), 'scan again');
      assert.deepEqual(
        await page.locator('#portsScopes button').allTextContents(),
        ['all 4', 'exposed 2', 'loopback 2']
      );

      await page.fill('#portsFilter', 'node');
      await page.waitForFunction(() => document.querySelectorAll('#portsList .port-row').length === 1);
      assert.match(await page.locator('#portsStatus').textContent(), /1 of 4 shown/);
      await page.fill('#portsFilter', '');
      await page.waitForFunction(() => document.querySelectorAll('#portsList .port-row').length === 4);

      await page.locator('#portsScopes button[data-port-scope="exposed"]').click();
      await page.waitForFunction(() => document.querySelectorAll('#portsList .port-row').length === 2);
      assert.equal(await page.locator('#portsScopes button[data-port-scope="exposed"]').getAttribute('aria-pressed'), 'true');
      assert.match(await page.locator('#portsList').textContent(), /System :445/);
      assert.match(await page.locator('#portsList').textContent(), /steam :27036/);
      await page.locator('#portsCopy').click();
      await page.waitForFunction(() => window.__copied.length === 1);
      const copied = await page.evaluate(() => window.__copied[0]);
      assert.match(copied, /^ezuryseth listening ports · 2 shown/);
      assert.match(copied, /System :445 · 0\.0\.0\.0 · pid 4 · exposed/);
      assert.match(copied, /steam :27036 · 0\.0\.0\.0 · pid 9012 · exposed/);
      assert.doesNotMatch(copied, /node :3000/);

      await page.fill('#portsFilter', 'postgres');
      await page.waitForSelector('#portsList .startup-empty');
      assert.match(await page.locator('#portsList').textContent(), /No listening port matches the filter/);
      assert.equal(await page.locator('#portsCopy').isDisabled(), true);
      await page.fill('#portsFilter', '');
      await page.locator('#portsScopes button[data-port-scope="all"]').click();
      await page.waitForFunction(() => document.querySelectorAll('#portsList .port-row').length === 4);

      const box = await page.evaluate(() => {
        const card = document.querySelector('#portsTool').getBoundingClientRect();
        const row = document.querySelector('#portsList .port-row').getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          cardRight: card.right,
          rowRight: row.right,
          width: window.innerWidth,
        };
      });
      assert.ok(box.overflow <= 0, `${viewport.width}: sideways scroll ${box.overflow}`);
      assert.ok(box.cardRight <= box.width, `${viewport.width}: ports card leaves the window`);
      assert.ok(box.rowRight <= box.width, `${viewport.width}: port row leaves the window`);
      assert.deepEqual(errors, [], `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
