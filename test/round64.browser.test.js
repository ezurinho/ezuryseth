'use strict';

// Round 64 end to end in the real page with a stubbed Electron bridge: the
// keep list chips save and remove, the restore point toggle saves, the dialog
// labels are lowercase, the large file scan lists top files and opens one in
// its folder, and the PC health card shows the week trend from daily samples.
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
    window.__savedPrefs = [];
    window.__shownFiles = [];
    window.__prefs = { keepList: ['*.log'], restorePointPick: false, tempPick: true };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.40.3' }),
      getPrefs: () => ok(window.__prefs),
      savePrefs: (patch) => {
        window.__savedPrefs.push(patch);
        window.__prefs = { ...window.__prefs, ...patch };
        return ok(window.__prefs);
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
      scanLargeFiles: () => ok({
        scanned: 1200, truncated: false, durationMs: 40,
        files: [
          { path: 'C:\\Users\\Administrator\\Downloads\\backup.zip', name: 'backup.zip', size: 2147483648, ageDays: 21 },
          { path: 'C:\\Users\\Administrator\\Videos\\clip.mp4', name: 'clip.mp4', size: 1073741824, ageDays: 3 },
        ],
      }),
      showLargeFile: (payload) => { window.__shownFiles.push(payload); return ok({ shown: true }); },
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

test('keep list, restore point, large files and week trend work end to end', { timeout: 90000 }, async () => {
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
    await page.addInitScript(() => {
      const now = new Date();
      const prior = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
      const key = `${prior.getFullYear()}-${String(prior.getMonth() + 1).padStart(2, '0')}-${String(prior.getDate()).padStart(2, '0')}`;
      localStorage.setItem('ezuryseth.healthDays.v1', JSON.stringify([{ day: key, score: 80 }]));
    });
    await page.addInitScript(stubBridge());
    await page.goto(url, { waitUntil: 'domcontentloaded' });

    // ---- open the dialog first: keep list chips live inside it ----
    await page.evaluate(() => document.querySelector('#quickDialog').showModal());
    await page.waitForSelector('#quickDialog[open]');

    // ---- keep list: loaded chip, add by button, add by Enter, remove ----
    await page.waitForSelector('#keepListChips .keep-chip');
    assert.equal(await page.locator('#keepListChips .keep-chip').count(), 1);
    assert.equal(await page.locator('#keepListChips .keep-chip span').first().textContent(), '*.log');
    await page.fill('#keepListInput', '  Dev-Cache  ');
    await page.click('#keepListAdd');
    await page.waitForFunction(() => document.querySelectorAll('#keepListChips .keep-chip').length === 2);
    assert.equal(await page.locator('#keepListChips .keep-chip span').nth(1).textContent(), 'dev-cache');
    assert.deepEqual(await page.evaluate(() => window.__savedPrefs.at(-1)), { keepList: ['*.log', 'dev-cache'] });
    await page.fill('#keepListInput', '*.tmp');
    await page.press('#keepListInput', 'Enter');
    await page.waitForFunction(() => document.querySelectorAll('#keepListChips .keep-chip').length === 3);
    await page.locator('#keepListChips .keep-chip').nth(0).locator('button').click();
    await page.waitForFunction(() => document.querySelectorAll('#keepListChips .keep-chip').length === 2);
    assert.deepEqual(await page.evaluate(() => window.__savedPrefs.at(-1)), { keepList: ['dev-cache', '*.tmp'] });
    await page.fill('#keepListInput', '../bad');
    await page.click('#keepListAdd');
    assert.match(await page.locator('#keepListNote').textContent(), /no "\.\."/i);
    assert.equal(await page.locator('#keepListChips .keep-chip').count(), 2);

    // ---- dialog: lowercase labels, restore point toggle saves ----
    assert.deepEqual(await page.locator('#quickDialog .quick-dialog-details dt').allTextContents(), ['plan', 'device', 'windows', 'ram', 'pc score']);
    assert.equal(await page.locator('#quickDialogCancel').textContent(), 'cancel');
    assert.equal(await page.locator('#restorePointPick').isChecked(), false);
    await page.check('#restorePointPick');
    await page.waitForFunction(() => window.__savedPrefs.some((patch) => patch.restorePointPick === true));
    assert.match(await page.locator('#restorePointNote').textContent(), /Checkpoint-Computer/);
    assert.equal(await page.locator('#quickDialogKicker, .quick-dialog-kicker').first().textContent(), 'quick confirmation');
    await page.click('#quickDialogCancel');
    await page.waitForFunction(() => !document.querySelector('#quickDialog').open);

    // ---- large files: scan button, rows, show in folder, lowercase ----
    assert.equal(await page.locator('#largeFilesList').isHidden(), true);
    await page.click('#largeFilesScan');
    await page.waitForSelector('#largeFilesList:not([hidden]) .large-file-row');
    const rows = page.locator('#largeFilesList .large-file-row');
    assert.equal(await rows.count(), 2);
    assert.match(await rows.nth(0).textContent(), /backup\.zip/);
    assert.match(await rows.nth(0).textContent(), /2 GB · 21 d old/);
    assert.match(await rows.nth(1).textContent(), /clip\.mp4/);
    assert.match(await page.locator('#largeFilesNote').textContent(), /Read-only, never deletes/);
    assert.equal(await page.locator('#largeFilesScan').textContent(), 'scan again');
    await rows.nth(0).locator('.large-file-open').click();
    await page.waitForFunction(() => window.__shownFiles.length === 1);
    assert.deepEqual(await page.evaluate(() => window.__shownFiles), ['C:\\Users\\Administrator\\Downloads\\backup.zip']);

    // ---- PC health week trend: one sample per day, delta vs the week before ----
    await page.waitForSelector('#scoreWeek:not([hidden])');
    assert.equal(await page.locator('#scoreWeek').getAttribute('data-prior'), '80');
    assert.equal(await page.locator('#scoreWeek').getAttribute('data-today'), '83');
    assert.match(await page.locator('#scoreWeek').textContent(), /\+3 since last week/);
    const days = await page.evaluate(() => JSON.parse(localStorage.getItem('ezuryseth.healthDays.v1')));
    assert.equal(days.length, 2, 'prior sample plus today, one per local day');
    assert.equal(days.at(-1).score, 83);

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
