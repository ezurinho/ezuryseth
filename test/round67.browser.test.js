'use strict';

// Round 67 end to end in the real page with a stubbed Electron bridge: the
// setup check reads the startup app list and shows its enabled and disabled
// counts in a read-only row.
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
    window.__powerPlan = {
      available: true,
      readable: true,
      name: 'Balanced',
      kind: 'balanced',
      detail: 'Balanced is the active power plan.',
    };
    window.__estimate = {
      bytes: 3145728,
      files: 3,
      kept: 2,
      groups: [
        { id: 'temp', title: 'System temp files', bytes: 1048576, files: 1, targets: 1, kept: 1 },
        { id: 'browsers', title: 'Browser caches', bytes: 2097152, files: 2, targets: 1, kept: 1 },
        { id: 'shader', title: 'Shader and GPU caches', bytes: 0, files: 0, targets: 0, kept: 0 },
      ],
      truncated: false,
      timedOut: false,
      durationMs: 9,
    };
    window.__startupApps = [
      { name: 'One', disabled: false },
      { name: 'Two', disabled: false },
      { name: 'Three', disabled: true },
    ];
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.40.3' }),
      getPrefs: () => ok({ keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getRebootPending: () => ok({ available: true, pending: false, reasons: [] }),
      getPowerPlan: () => ok(window.__powerPlan),
      getStartupApps: () => ok(window.__startupApps),
      estimateCleanup: () => ok(window.__estimate),
      getSmokeTweak: () => Promise.resolve(null),
      getBattery: () => ok({
        available: true, error: false, state: 'On battery', detail: 'Full charge is 90%.',
        percent: 82, health: 90, cycles: 120, minutes: 130,
      }),
      getBatteryReport: () => ok({ available: true, health: 91, history: [] }),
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

test('startup apps row reads the list and updates on run again', { timeout: 90000 }, async () => {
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
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.locator('#doctorOpen').click();
      await page.waitForSelector('#doctorPanel:not([hidden]) #doctorRows dt');
      assert.equal(await page.locator('#doctorRows dt').count(), 15);
      const terms = await page.locator('#doctorRows dt').allTextContents();
      const startupIndex = terms.indexOf('Startup apps');
      assert.ok(startupIndex >= 0, 'the Startup apps row is present');
      const row = page.locator('#doctorRows dd').nth(startupIndex);
      assert.equal(await row.locator('.doctor-badge').textContent(), 'PASS');
      assert.match(await row.textContent(), /2 enabled, 1 disabled\. Review them in Advanced\./);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

      // Many startup entries warn; Run again reads the new list.
      await page.evaluate(() => {
        window.__startupApps = Array.from({ length: 12 }, (_, i) => ({ name: `app${i}`, disabled: false }));
      });
      await page.click('#doctorRun');
      await page.waitForFunction(() => document.querySelector('#doctorRows')
        ?.textContent.includes('Many apps start with Windows: 12 enabled, 0 disabled.'));
      const updated = page.locator('#doctorRows dd').nth(startupIndex);
      assert.equal(await updated.locator('.doctor-badge').textContent(), 'WARN');
      assert.match(await page.locator('#doctorRows').textContent(), /Startup apps/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
