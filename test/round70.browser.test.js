'use strict';

// Round 70 end to end in the real page with a stubbed Electron bridge: the
// setup check reads the Windows release and the drive health from the two
// read-only probes and shows them in their own rows; Run again reads them
// again and a warning changes the badge without a reload.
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
    window.__windowsVersion = {
      available: true,
      readable: true,
      family: 'windows11',
      name: 'Windows 11 25H2',
      edition: 'Professional',
      build: '26200.10253',
      buildNumber: 26200,
      supported: true,
      endDate: '2027-10-12',
      detail: 'Windows 11 25H2, build 26200.10253. Updates to 2027-10-12.',
    };
    window.__driveHealth = {
      available: true,
      readable: true,
      letter: 'C',
      health: 'Healthy',
      media: 'SSD',
      wear: 4,
      state: 'ok',
      detail: 'Healthy: the C drive is an SSD, 4% wear.',
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.42.0' }),
      getPrefs: () => ok({ keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getWindowsVersion: () => ok(window.__windowsVersion),
      getDriveHealth: () => ok(window.__driveHealth),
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

test('windows build and drive health rows read the probes and refresh on run again', { timeout: 120000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    for (const viewport of [
      { width: 1366, height: 768 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 360, height: 640 },
    ]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge());
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.locator('#doctorOpen').click();
      await page.waitForSelector('#doctorPanel:not([hidden]) #doctorRows dt');
      assert.equal(await page.locator('#doctorRows dt').count(), 17);
      const terms = await page.locator('#doctorRows dt').allTextContents();
      const windowsIndex = terms.indexOf('Windows build');
      const driveIndex = terms.indexOf('Drive health');
      assert.ok(windowsIndex >= 0, 'the Windows build row is present');
      assert.ok(driveIndex >= 0, 'the Drive health row is present');
      const windowsRow = page.locator('#doctorRows dd').nth(windowsIndex);
      const driveRow = page.locator('#doctorRows dd').nth(driveIndex);
      assert.equal(await windowsRow.locator('.doctor-badge').textContent(), 'PASS');
      assert.match(await windowsRow.textContent(), /Windows 11 25H2, build 26200\.10253\./);
      assert.equal(await driveRow.locator('.doctor-badge').textContent(), 'PASS');
      assert.match(await driveRow.textContent(), /Healthy: the C drive is an SSD, 4% wear\./);

      // The panel stays inside the frame at every width, and a row does not
      // overlap the row above it.
      const layout = await page.evaluate(() => {
        const panel = document.querySelector('#doctorPanel').getBoundingClientRect();
        const rows = Array.from(document.querySelectorAll('#doctorRows dd')).map((row) => row.getBoundingClientRect());
        let overlap = 0;
        for (let index = 1; index < rows.length; index += 1) {
          if (rows[index].top < rows[index - 1].bottom - 1) overlap += 1;
        }
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          right: panel.right,
          width: window.innerWidth,
          overlap,
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width} px: sideways scroll ${layout.overflow}`);
      assert.ok(layout.right <= layout.width + 1, `${viewport.width} px: the panel leaves the frame`);
      assert.equal(layout.overlap, 0, `${viewport.width} px: two setup rows overlap`);

      // Windows 10 and a worn drive warn; Run again reads the new probes.
      await page.evaluate(() => {
        window.__windowsVersion = {
          available: true,
          readable: true,
          family: 'windows10',
          name: 'Windows 10 22H2',
          build: '19045.5247',
          supported: false,
          endDate: '2025-10-14',
          detail: 'Windows 10 22H2, build 19045.5247. Support ended 2025-10-14; Windows 11 is the current release.',
        };
        window.__driveHealth = {
          available: true,
          readable: true,
          letter: 'C',
          health: 'Healthy',
          media: 'SSD',
          wear: 84,
          state: 'warn',
          detail: 'The C drive wear is 84%. Plan a replacement.',
        };
      });
      await page.click('#doctorRun');
      await page.waitForFunction(() => document.querySelector('#doctorRows')
        ?.textContent.includes('The C drive wear is 84%.'));
      const updatedWindows = page.locator('#doctorRows dd').nth(windowsIndex);
      const updatedDrive = page.locator('#doctorRows dd').nth(driveIndex);
      assert.equal(await updatedWindows.locator('.doctor-badge').textContent(), 'WARN');
      assert.match(await updatedWindows.textContent(), /Support ended 2025-10-14/);
      assert.equal(await updatedDrive.locator('.doctor-badge').textContent(), 'WARN');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

      // The copyable setup line carries the new row states.
      const line = await page.locator('#doctorLine').textContent();
      assert.match(line, /needs: .*windows build/);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
