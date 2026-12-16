'use strict';

// Round 68 end to end in the real page with a stubbed Electron bridge: the
// setup check reads the read-only memory and uptime facts and shows them in
// their own rows, and Run again reads them again.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const GB = 1024 * 1024 * 1024;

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
    window.__facts = {
      memory: { available: true, read: true, freePercent: 50, low: false, detail: '8.0 GB free of 16 GB (50%).' },
      uptime: { available: true, read: true, days: 2, long: false, detail: 'Up for 2 days, 4 hours.' },
      checkedAt: '2026-12-16T09:00:00.000Z',
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.40.3' }),
      getPrefs: () => ok({ keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getSystemFacts: () => ok(window.__facts),
      getSmokeTweak: () => Promise.resolve(null),
      getBattery: () => ok({
        available: true, error: false, state: 'On battery', detail: 'Full charge is 90%.',
        percent: 82, health: 90, cycles: 120, minutes: 130,
      }),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * GB, free: 200 * GB, freePercent: 40 }),
      getPerformanceScore: () => ok({
        score: 83, grade: 'Good', summary: 'The main parts answer quickly.',
        categories: [{ id: 'cpu', label: 'CPU', available: true, score: 83, detail: 'Ready.' }],
        checkedAt: new Date().toISOString(),
      }),
      getHistory: () => ok([]),
      copyText: () => ok(null),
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

test('memory and uptime rows read the facts and refresh on run again', { timeout: 90000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    for (const viewport of [{ width: 1366, height: 768 }, { width: 360, height: 640 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge());
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.locator('#doctorOpen').click();
      await page.waitForSelector('#doctorPanel:not([hidden]) #doctorRows dt');
      assert.equal(await page.locator('#doctorRows dt').count(), 15);
      const terms = await page.locator('#doctorRows dt').allTextContents();
      const memoryIndex = terms.indexOf('Memory');
      const uptimeIndex = terms.indexOf('Uptime');
      assert.ok(memoryIndex >= 0, 'the Memory row is present');
      assert.ok(uptimeIndex >= 0, 'the Uptime row is present');
      const memoryRow = page.locator('#doctorRows dd').nth(memoryIndex);
      const uptimeRow = page.locator('#doctorRows dd').nth(uptimeIndex);
      assert.equal(await memoryRow.locator('.doctor-badge').textContent(), 'PASS');
      assert.match(await memoryRow.textContent(), /8\.0 GB free of 16 GB \(50%\)\./);
      assert.equal(await uptimeRow.locator('.doctor-badge').textContent(), 'PASS');
      assert.match(await uptimeRow.textContent(), /Up for 2 days, 4 hours\./);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

      // Tight memory and a long uptime warn; Run again reads the new facts.
      await page.evaluate(() => {
        window.__facts = {
          memory: { available: true, detail: 'Low memory: 6% free, 1.0 GB of 16 GB.' },
          uptime: { available: true, detail: 'Windows has been up for 21 days. A restart clears memory and finishes updates.' },
        };
      });
      await page.click('#doctorRun');
      await page.waitForFunction(() => document.querySelector('#doctorRows')
        ?.textContent.includes('Windows has been up for 21 days.'));
      const updatedMemory = page.locator('#doctorRows dd').nth(memoryIndex);
      const updatedUptime = page.locator('#doctorRows dd').nth(uptimeIndex);
      assert.equal(await updatedMemory.locator('.doctor-badge').textContent(), 'WARN');
      assert.match(await updatedMemory.textContent(), /Low memory: 6% free/);
      assert.equal(await updatedUptime.locator('.doctor-badge').textContent(), 'WARN');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
