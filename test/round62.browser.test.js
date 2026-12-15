'use strict';

// Round 62 end to end in the real page with a stubbed Electron bridge: the
// cleanup reminder select saves the interval and survives a reload, and the
// export csv button downloads the saved runs as one quoted csv file.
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

function historyRows() {
  return [
    {
      id: 'a', date: new Date(Date.now() - 9 * 86400000).toISOString(),
      profileName: 'Standard optimization', freedBytes: 734003200, deletedFiles: 1240,
      failedFiles: 2, durationMs: 8400, status: 'ok',
    },
    {
      id: 'b', date: new Date(Date.now() - 20 * 86400000).toISOString(),
      profileName: 'Standard optimization', freedBytes: 125829120, deletedFiles: 300,
      failedFiles: 0, durationMs: 5000, status: 'warn',
    },
  ];
}

function stubBridge() {
  return ({ initialPrefs, rows }) => {
    window.__prefs = { ...initialPrefs };
    window.__savedPrefs = [];
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: false, version: '1.40.3' }),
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
      getHistory: () => ok(rows),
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

test('cleanup reminder and runs csv export work end to end', { timeout: 90000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const basePrefs = { cachePicks: { Chrome: true, Edge: true, Brave: true, Firefox: true }, tempPick: true, remindDays: 7 };
    await page.addInitScript(stubBridge(), { initialPrefs: basePrefs, rows: historyRows() });
    await page.goto(url, { waitUntil: 'domcontentloaded' });

    // ---- Reminder text follows the newest saved pass ----
    await page.waitForSelector('#passRemind[data-state="due"]');
    assert.equal(await page.locator('#remindDays').inputValue(), '7');
    assert.equal(await page.locator('#passRemindNote').textContent(),
      'Cleanup is due · last pass 9 days ago.');

    // ---- Change the interval: saved and the note updates ----
    await page.locator('#remindDays').selectOption('14');
    await page.waitForFunction(() => document.querySelector('#passRemind').dataset.state === 'idle');
    assert.equal(await page.locator('#passRemindNote').textContent(),
      'Next reminder in 5 days · every 14 days.');
    assert.deepEqual(await page.evaluate(() => window.__savedPrefs), [{ remindDays: 14 }]);
    assert.equal(await page.locator('#toast').textContent(), 'Reminder set to every 14 days.');

    // ---- Off is a real state ----
    await page.locator('#remindDays').selectOption('0');
    await page.waitForFunction(() => document.querySelector('#passRemind').dataset.state === 'off');
    assert.equal(await page.locator('#passRemindNote').textContent(), 'Reminder is off.');
    assert.deepEqual(await page.evaluate(() => window.__savedPrefs), [{ remindDays: 14 }, { remindDays: 0 }]);

    // ---- Reload with the saved interval: the select and the note come back ----
    const savedPrefs = { ...basePrefs, remindDays: 14 };
    await page.addInitScript(stubBridge(), { initialPrefs: savedPrefs, rows: historyRows() });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#passRemind[data-state="idle"]');
    assert.equal(await page.locator('#remindDays').inputValue(), '14');
    assert.equal(await page.locator('#passRemindNote').textContent(),
      'Next reminder in 5 days · every 14 days.');
    const box = await page.evaluate(() => {
      const r = document.querySelector('#passRemind').getBoundingClientRect();
      return {
        inside: r.left >= 0 && r.right <= window.innerWidth + 1 && r.height > 0,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        selectLower: getComputedStyle(document.querySelector('#remindDays')).textTransform,
        selectNumeric: getComputedStyle(document.querySelector('#remindDays')).fontVariantNumeric,
      };
    });
    assert.equal(box.inside, true, 'the reminder row stays inside the viewport');
    assert.equal(box.overflow, 0, 'no sideways scroll');
    assert.equal(box.selectLower, 'lowercase');
    assert.match(box.selectNumeric, /tabular-nums/);

    // ---- Export csv: a real download with the two saved runs ----
    await page.waitForFunction(() => document.querySelector('#exportHistory').disabled === false);
    assert.equal(await page.locator('#exportHistory').textContent(), 'export csv');
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#exportHistory').click();
    const download = await downloadPromise;
    assert.match(download.suggestedFilename(), /^ezuryseth-runs-\d{4}-\d{2}-\d{2}\.csv$/);
    const text = fs.readFileSync(await download.path(), 'utf8');
    const lines = text.split('\r\n');
    assert.equal(lines[0], '"when","profile","status","freed_bytes","deleted_files","failed_files","duration_ms"');
    assert.equal(lines.length, 3);
    assert.match(lines[1], /^"[^"]+","Standard optimization","ok","734003200","1240","2","8400"$/);
    assert.match(lines[2], /^"[^"]+","Standard optimization","warn","125829120","300","0","5000"$/);
    assert.equal(await page.locator('#toast').textContent(), 'Exported 2 saved runs.');
    assert.equal(errors.length, 0, `page errors: ${errors.join('; ')}`);

    // ---- No saved pass: export is disabled and the reminder asks for one pass ----
    const empty = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const emptyErrors = [];
    empty.on('pageerror', (error) => emptyErrors.push(error.message));
    await empty.addInitScript(stubBridge(), { initialPrefs: { ...basePrefs, remindDays: 7 }, rows: [] });
    await empty.goto(url, { waitUntil: 'domcontentloaded' });
    await empty.waitForSelector('#passRemind[data-state="never"]');
    assert.equal(await empty.locator('#passRemindNote').textContent(), 'Run one pass to start the reminder.');
    assert.equal(await empty.locator('#exportHistory').isDisabled(), true);
    assert.equal(emptyErrors.length, 0, `page errors: ${emptyErrors.join('; ')}`);
    await empty.close();
  } finally {
    await browser.close();
    server.close();
  }
});
