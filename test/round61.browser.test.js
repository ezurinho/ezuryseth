'use strict';

// Round 61 end to end in the real page with a stubbed Electron bridge:
// the system temp chip in the confirmation dialog saves and comes back after a
// reload, and Save report on the battery history card downloads one plain-text
// battery report.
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
  return (prefs) => {
    window.__prefs = { ...prefs };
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
        available: true, error: false, state: 'On battery',
        detail: 'Full charge is 90% of the design capacity.',
        percent: 82, health: 90, cycles: 120, minutes: 130,
      }),
      getBatteryReport: () => ok({
        available: true, health: 91,
        history: [
          { date: '2026-12-11', health: 92.2, designCapacity: 50000, fullChargeCapacity: 46100 },
          { date: '2026-12-12', health: 91.6, designCapacity: 50000, fullChargeCapacity: 45800 },
          { date: '2026-12-13', health: 91, designCapacity: 50000, fullChargeCapacity: 45500 },
        ],
      }),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * GB, free: 200 * GB, freePercent: 40 }),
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
  };
}

test('temp pick and battery report save work end to end', { timeout: 90000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(stubBridge(), { cachePicks: { Chrome: true, Edge: true, Brave: true, Firefox: true }, tempPick: true });
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });

    // ---- System temp chip ----
    await page.evaluate(() => document.querySelector('#quickDialog').showModal());
    await page.waitForSelector('#tempPickGroup', { state: 'visible' });
    assert.equal(await page.locator('#tempPick').isChecked(), true, 'temp cleanup starts on');
    assert.equal(await page.locator('#tempPickNote').textContent(),
      'User and Windows temp files older than 24 hours are cleared in the pass. Newer files stay. Windows Temp needs admin.');
    await page.locator('#tempPick').uncheck();
    await page.waitForFunction(() => document.querySelector('#tempPickNote').textContent
      === 'System temp files stay in place during the pass.');
    const saved = await page.evaluate(() => window.__savedPrefs);
    assert.deepEqual(saved, [{ tempPick: false }], 'the temp pick is saved on change');
    const boxes = await page.locator('#quickDialog').evaluate((dialog) => {
      const rect = dialog.getBoundingClientRect();
      const chip = dialog.querySelector('#tempPickGroup').getBoundingClientRect();
      return { inside: chip.left >= rect.left - 1 && chip.right <= rect.right + 1 && chip.bottom <= rect.bottom + 1 };
    });
    assert.equal(boxes.inside, true, 'the temp chip stays inside the dialog');

    // Reload with the saved pick: the page reads it from the bridge.
    await page.addInitScript(stubBridge(), { cachePicks: { Chrome: true, Edge: true, Brave: true, Firefox: true }, tempPick: false });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#tempPick').checked === false);
    assert.match(await page.locator('#tempPickNote').textContent(), /stay in place/);

    // ---- Battery report save ----
    await page.waitForSelector('#batteryCard[data-state="ready"]');
    await page.waitForFunction(() => document.querySelector('#batteryHistorySave').disabled === false);
    assert.equal(await page.locator('#batteryHistorySave').textContent(), 'save report');
    await page.locator('#batteryHistoryLoad').click();
    await page.waitForSelector('#batteryHistoryCard[data-state="ready"]');
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#batteryHistorySave').click();
    const download = await downloadPromise;
    assert.match(download.suggestedFilename(), /^ezuryseth-battery-\d{4}-\d{2}-\d{2}\.txt$/);
    const text = fs.readFileSync(await download.path(), 'utf8');
    assert.match(text, /^Ezuryseth battery report\nVersion: 1\.40\.3/);
    assert.match(text, /Charge: 82%/);
    assert.match(text, /Health: 90%/);
    assert.match(text, /Cycles: 120/);
    assert.match(text, /Runway: about \d+ cycles to 80% \(90% health, 10% wear, 120 cycles\)/);
    assert.match(text, /3 daily readings from 2026-12-11 to 2026-12-13\. Health 92\.2% to 91% \(down 1\.2 points\)\./);
    assert.doesNotMatch(text, /C:\\|Users\\/i);
    assert.equal(await page.locator('#toast').textContent(), 'Battery report saved to Downloads.');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true,
      'the new controls do not add a sideways scrollbar');
    assert.equal(errors.length, 0, `page errors: ${errors.join('; ')}`);
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
});
