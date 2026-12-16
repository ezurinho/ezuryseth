'use strict';

// Round 66 end to end in the real page with a stubbed Electron bridge: the
// confirmation dialog breaks the cleanup estimate down by folder and names the
// keep list entries, and the setup check shows the read-only power plan row.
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
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.40.3' }),
      getPrefs: () => ok({ keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getRebootPending: () => ok({ available: true, pending: false, reasons: [] }),
      getPowerPlan: () => ok(window.__powerPlan),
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

test('cleanup estimate breakdown and power plan row work end to end', { timeout: 90000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(stubBridge());
    await page.goto(url, { waitUntil: 'domcontentloaded' });

    // ---- cleanup estimate breakdown inside the confirmation dialog ----
    await page.evaluate(() => document.querySelector('#quickDialog').showModal());
    await page.waitForSelector('#cleanupEstimateBtn');
    assert.equal(await page.locator('#cleanupEstimateGroups').isVisible(), false);

    await page.click('#cleanupEstimateBtn');
    await page.waitForFunction(() => document.querySelector('#cleanupEstimateNote')
      ?.textContent === '3 MB in 3 files can be freed by the pass. 2 entries kept by the keep list.');
    assert.equal(await page.locator('#cleanupEstimateGroups').isVisible(), true);
    const rows = await page.locator('#cleanupEstimateGroups li').allTextContents();
    assert.deepEqual(rows, [
      'Browser caches: 2 MB in 2 files',
      'System temp files: 1 MB in 1 file',
    ]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

    // Closing the dialog clears the old breakdown.
    await page.locator('#quickDialogClose').click();
    await page.waitForFunction(() => document.querySelector('#cleanupEstimateGroups')?.hidden === true);
    await page.evaluate(() => document.querySelector('#quickDialog').showModal());
    assert.equal(await page.locator('#cleanupEstimateGroups').isVisible(), false);
    await page.locator('#quickDialogClose').click();

    // ---- power plan row in check my setup ----
    await page.locator('#doctorOpen').click();
    await page.waitForSelector('#doctorPanel:not([hidden]) #doctorRows dt');
    const terms = await page.locator('#doctorRows dt').allTextContents();
    const planIndex = terms.indexOf('Power plan');
    assert.ok(planIndex >= 0, 'the Power plan row is present');
    const planRow = page.locator('#doctorRows dd').nth(planIndex);
    assert.match(await planRow.textContent(), /Balanced is the active power plan\./);
    assert.equal(await planRow.locator('.doctor-badge').getAttribute('data-state'), 'pass');

    // A power saver plan reads WARN after Run again.
    await page.evaluate(() => {
      window.__powerPlan = {
        available: true,
        readable: true,
        name: 'Power saver',
        kind: 'saver',
        detail: 'Power saver is the active power plan. Windows caps the CPU to save power.',
      };
    });
    await page.locator('#doctorRun').click();
    await page.waitForFunction(() => {
      const values = [...document.querySelectorAll('#doctorRows dd')];
      return values.some((dd) => /Power saver is the active power plan/.test(dd.textContent || ''));
    });
    const saverIndex = (await page.locator('#doctorRows dt').allTextContents()).indexOf('Power plan');
    const saverRow = page.locator('#doctorRows dd').nth(saverIndex);
    assert.equal(await saverRow.locator('.doctor-badge').getAttribute('data-state'), 'warn');
    assert.equal(errors.length, 0, errors.join('; '));
  } finally {
    await browser.close();
    server.close();
  }
});
