'use strict';

// Round 94 end to end in the real page with a stubbed Electron bridge: the
// driver dates card lists third-party drivers oldest first with maker,
// version and date, marks old dates, copies a plain summary and stays inside
// the PC health card at 1920, 1440 and 390 px.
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
    window.__copied = '';
    window.__driverCalls = 0;
    window.__driverFail = false;
    window.__drivers = {
      available: true,
      readable: true,
      rows: [
        { name: 'AMD Special Tools Driver', provider: 'Advanced Micro Devices', version: '1.7.16.218', date: '2020-05-27', old: true },
        { name: 'FakerInput Device', provider: 'Ryochan7', version: '0.1.0.0', date: '2021-06-03', old: true },
        { name: 'Realtek PCIe GbE Family Controller', provider: 'Realtek', version: '10.75.324.2025', date: '2025-03-24', old: false },
      ],
      total: 26,
      old: 2,
      oldest: { name: 'AMD Special Tools Driver', provider: 'Advanced Micro Devices', version: '1.7.16.218', date: '2020-05-27' },
      summary: '26 third-party drivers · 2 older than 5 years · oldest 2020-05-27 (AMD Special Tools Driver).',
      detail: 'read 26 third-party drivers · the 12 oldest are shown · read-only. nothing is changed.',
      text: 'Ezuryseth driver dates\n26 third-party drivers · 2 older than 5 years · oldest 2020-05-27 (AMD Special Tools Driver).\nread 26 third-party drivers · the 12 oldest are shown · read-only. nothing is changed.\nAMD Special Tools Driver · Advanced Micro Devices · 1.7.16.218 · 2020-05-27\nFakerInput Device · Ryochan7 · 0.1.0.0 · 2021-06-03\nRealtek PCIe GbE Family Controller · Realtek · 10.75.324.2025 · 2025-03-24',
      tone: 'ok',
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.75.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getDriverDates: () => {
        window.__driverCalls += 1;
        if (window.__driverFail) return Promise.resolve({ ok: false, error: 'Windows did not return the driver list.' });
        return ok(JSON.parse(JSON.stringify(window.__drivers)));
      },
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

test('the driver dates card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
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
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#driverLoad');
      assert.equal(await page.locator('#driverState').textContent(), 'not read yet');
      assert.equal(await page.locator('#driverList').isHidden(), true);
      assert.equal(await page.locator('#driverCopy').isDisabled(), true);
      assert.equal(await page.locator('#driverLoad').textContent(), 'check drivers');

      await page.locator('#driverLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#driverList li').length === 3);
      assert.equal(await page.locator('#driverLoad').textContent(), 'check again');
      assert.equal(await page.locator('#driverState').textContent(), '26 third-party drivers · 2 older than 5 years · oldest 2020-05-27 (AMD Special Tools Driver).');
      assert.equal(await page.locator('#driverDetail').textContent(), 'read 26 third-party drivers · the 12 oldest are shown · read-only. nothing is changed.');
      assert.equal(await page.locator('#driverCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#driverList').isVisible(), true);
      assert.equal(await page.locator('#driverList li').count(), 3);
      const first = page.locator('#driverList li').first();
      assert.equal(await first.getAttribute('data-old'), 'true');
      assert.match(await first.textContent(), /^AMD Special Tools DriverAdvanced Micro Devices · version 1\.7\.16\.2182020-05-27$/);
      const second = page.locator('#driverList li').nth(1);
      assert.equal(await second.getAttribute('data-old'), 'true');
      const third = page.locator('#driverList li').nth(2);
      assert.equal(await third.getAttribute('data-old'), 'false');
      assert.match(await third.textContent(), /^Realtek PCIe GbE Family ControllerRealtek · version 10\.75\.324\.20252025-03-24$/);
      assert.equal(await page.locator('#driverCopy').isDisabled(), false);
      await page.locator('#driverCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth driver dates'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth driver dates\n26 third-party drivers · 2 older than 5 years · oldest 2020-05-27 \(AMD Special Tools Driver\)\.\n/);
      assert.match(await page.locator('#toast').textContent(), /Driver dates summary copied/);
      assert.equal(await page.evaluate(() => window.__driverCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#driverCard');
        const list = box('#driverList');
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: driver card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: driver card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: driver list leaves the card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__driverFail = true; });
        await page.locator('#driverLoad').click();
        await page.waitForFunction(() => /did not return the driver list/.test(document.querySelector('#driverState')?.textContent || ''));
        assert.equal(await page.locator('#driverList').isHidden(), true);
        assert.equal(await page.locator('#driverCopy').isDisabled(), true);
        assert.match(await page.locator('#driverDetail').textContent(), /could not be read/);
        assert.match(await page.locator('#toast').textContent(), /did not return the driver list/i);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
