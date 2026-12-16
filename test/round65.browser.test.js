'use strict';

// Round 65 end to end in the real page with a stubbed Electron bridge: the
// confirmation dialog measures the chosen cleanup folders read-only and the
// setup check shows the pending restart row from the restart flags.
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
    window.__estimateCalls = [];
    window.__rebootPending = {
      available: true,
      pending: true,
      reasons: ['Windows update', 'Pending file rename'],
    };
    window.__prefs = { keepList: ['*.log'], restorePointPick: false, tempPick: true };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.40.3' }),
      getPrefs: () => ok(window.__prefs),
      savePrefs: (patch) => {
        window.__prefs = { ...window.__prefs, ...patch };
        return ok(window.__prefs);
      },
      getRebootPending: () => ok(window.__rebootPending),
      estimateCleanup: (payload) => {
        window.__estimateCalls.push(payload);
        return ok({
          bytes: 3145728, files: 3, groups: [], truncated: false, timedOut: false, durationMs: 12,
        });
      },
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

test('cleanup estimate and pending restart work end to end', { timeout: 90000 }, async () => {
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

    // ---- cleanup estimate inside the confirmation dialog ----
    await page.evaluate(() => document.querySelector('#quickDialog').showModal());
    await page.waitForSelector('#cleanupEstimateBtn');
    assert.equal(await page.locator('#cleanupEstimateBtn').textContent(), 'measure cleanup');
    assert.match(await page.locator('#cleanupEstimateNote').textContent(), /read-only measurement/);
    assert.match(await page.locator('#cleanupEstimateNote').getAttribute('aria-live'), /polite/);

    await page.locator('#cachePicks [data-cache-pick="Chrome"]').uncheck();
    await page.click('#cleanupEstimateBtn');
    await page.waitForFunction(() => document.querySelector('#cleanupEstimateNote')
      ?.textContent === '3 MB in 3 files can be freed by the pass.');
    assert.equal(await page.locator('#cleanupEstimateBtn').textContent(), 'measure again');
    const calls = await page.evaluate(() => window.__estimateCalls);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].cachePicks.Chrome, false);
    assert.equal(calls[0].cachePicks.Edge, true);
    assert.equal(calls[0].tempPick, true);
    assert.deepEqual(calls[0].keepList, ['*.log']);

    // A pick change clears the old number: it described another selection.
    await page.locator('#tempPick').uncheck();
    await page.waitForFunction(() => document.querySelector('#cleanupEstimateNote')
      ?.textContent.includes('read-only measurement'));
    assert.equal(await page.locator('#cleanupEstimateBtn').textContent(), 'measure cleanup');
    await page.click('#cleanupEstimateBtn');
    await page.waitForFunction(() => window.__estimateCalls.length === 2);
    assert.equal((await page.evaluate(() => window.__estimateCalls))[1].tempPick, false);
    await page.click('#quickDialogCancel');
    await page.waitForFunction(() => !document.querySelector('#quickDialog').open);

    // ---- setup check: pending restart row names the reason ----
    await page.click('#doctorOpen');
    await page.waitForSelector('#doctorPanel:not([hidden]) #doctorRows dt');
    assert.equal(await page.locator('#doctorRows dt').count(), 17);
    const terms = await page.locator('#doctorRows dt').allTextContents();
    const restartIndex = terms.indexOf('Pending restart');
    assert.ok(restartIndex >= 0, 'the Pending restart row is present');
    const restartRow = page.locator('#doctorRows dd').nth(restartIndex);
    assert.equal(await restartRow.locator('.doctor-badge').textContent(), 'WARN');
    assert.match(await restartRow.textContent(), /Restart pending: Windows update, Pending file rename/);

    // Run again reads the flags again: a clear system reads PASS.
    await page.evaluate(() => { window.__rebootPending = { available: true, pending: false, reasons: [] }; });
    await page.click('#doctorRun');
    await page.waitForFunction(() => document.querySelector('#doctorRows')
      ?.textContent.includes('No restart pending.'));
    const clearRow = page.locator('#doctorRows dd').nth(restartIndex);
    assert.equal(await clearRow.locator('.doctor-badge').textContent(), 'PASS');

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
