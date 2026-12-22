'use strict';

// Round 86 end to end in the real page with a stubbed Electron bridge: the
// Recycle Bin card measures the bin, shows count, size and the largest item,
// empties only after the second click (the first click only explains and
// cancel backs out), reports the freed space and stays inside the card at
// 1920, 1440 and 390 px.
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
    const MB = 1024 * 1024;
    window.__recycleCalls = [];
    window.__recycle = {
      count: 12,
      bytes: 340 * MB,
      largest: [
        { name: 'setup.exe', bytes: 120 * MB },
        { name: 'clip.mp4', bytes: 80 * MB },
      ],
    };
    window.__recycleFail = false;
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.64.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      copyText: () => ok(null),
      measureRecycleBin: () => {
        window.__recycleCalls.push('measure');
        if (window.__recycleFail) return Promise.resolve({ ok: false, error: 'The Recycle Bin could not be read.' });
        return ok(JSON.parse(JSON.stringify(window.__recycle)));
      },
      emptyRecycleBin: () => {
        window.__recycleCalls.push('empty');
        const before = window.__recycle;
        if (before.count === 0) return ok({ emptied: false, count: 0, bytes: 0 });
        window.__recycle = { count: 0, bytes: 0, largest: [] };
        return ok({ emptied: true, count: before.count, bytes: before.bytes });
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

test('recycle bin card measures, confirms and empties at desktop and phone widths', { timeout: 120000 }, async () => {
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

      await page.waitForSelector('#storageRecycleScan');
      assert.equal(await page.locator('#storageRecycleEmptyBtn').isHidden(), true);
      assert.equal(await page.locator('#storageRecycleCancel').isHidden(), true);
      assert.equal(await page.locator('#storageRecycleCount').isHidden(), true);

      await page.locator('#storageRecycleScan').click();
      await page.waitForFunction(() => !document.querySelector('#storageRecycleCount')?.hidden);
      assert.equal(
        await page.locator('#storageRecycleCount').textContent(),
        '12 items · 340 MB in the Recycle Bin · largest: setup.exe (120 MB)'
      );
      assert.equal(await page.locator('#storageRecycleScan').textContent(), 'check again');
      assert.equal(await page.locator('#storageRecycleEmptyBtn').isVisible(), true);
      assert.equal(await page.locator('#storageRecycleEmptyBtn').textContent(), 'empty recycle bin');
      assert.deepEqual(await page.evaluate(() => window.__recycleCalls), ['measure']);

      // First click only explains; nothing is emptied yet.
      await page.locator('#storageRecycleEmptyBtn').click();
      assert.equal(
        await page.locator('#storageRecycleCount').textContent(),
        'this permanently deletes 12 items (340 MB) from the Recycle Bin. it cannot be undone.'
      );
      assert.equal(await page.locator('#storageRecycleEmptyBtn').textContent(), 'confirm: delete 12 items');
      assert.equal(await page.locator('#storageRecycleCancel').isVisible(), true);
      assert.deepEqual(await page.evaluate(() => window.__recycleCalls), ['measure']);

      // Cancel backs out and restores the summary.
      await page.locator('#storageRecycleCancel').click();
      assert.equal(await page.locator('#storageRecycleCancel').isHidden(), true);
      assert.match(await page.locator('#storageRecycleCount').textContent(), /^12 items · 340 MB in the Recycle Bin/);
      assert.equal(await page.locator('#storageRecycleEmptyBtn').textContent(), 'empty recycle bin');
      assert.deepEqual(await page.evaluate(() => window.__recycleCalls), ['measure']);

      // Second click after the confirm click empties and reports the freed space.
      await page.locator('#storageRecycleEmptyBtn').click();
      await page.locator('#storageRecycleEmptyBtn').click();
      await page.waitForFunction(() => document.querySelector('#storageRecycleCount')?.textContent === 'the Recycle Bin is empty.');
      assert.deepEqual(await page.evaluate(() => window.__recycleCalls), ['measure', 'empty']);
      assert.equal(await page.locator('#storageRecycleEmptyBtn').isHidden(), true);
      assert.equal(await page.locator('#storageRecycleCancel').isHidden(), true);
      assert.match(await page.locator('#toast').textContent(), /Recycle Bin emptied · 340 MB freed/);

      // A fresh check of the now empty bin says so and keeps the danger button hidden.
      await page.locator('#storageRecycleScan').click();
      await page.waitForFunction(() => document.querySelector('#storageRecycleCount')?.textContent === 'the Recycle Bin is empty.');
      assert.equal(await page.locator('#storageRecycleEmptyBtn').isHidden(), true);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          card: box('#storageCard'),
          recycle: box('#storageRecycle'),
          actions: box('#storageRecycleEmptyBtn').right <= box('#storageRecycle').right + 1,
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: card leaves frame`);
      assert.ok(layout.recycle.right <= viewport.width + 1, `${viewport.width}: recycle card leaves frame`);
      assert.equal(layout.actions, true, `${viewport.width}: empty button leaves the card`);

      // Simple mode (the default) still shows the card; the note stays readable.
      const simple = await page.evaluate(() => {
        const card = document.querySelector('#storageRecycle');
        const rect = card.getBoundingClientRect();
        return {
          mode: document.documentElement.dataset.mode,
          visible: getComputedStyle(card).display !== 'none' && rect.width > 0,
        };
      });
      assert.equal(simple.mode, 'simple');
      assert.equal(simple.visible, true, 'Simple shows the Recycle Bin card');

      // A failed read shows a plain retry line instead of a stale count.
      await page.evaluate(() => { window.__recycleFail = true; });
      await page.locator('#storageRecycleScan').click();
      await page.waitForFunction(() => /could not be read/.test(document.querySelector('#storageRecycleCount')?.textContent || ''));
      assert.equal(await page.locator('#storageRecycleEmptyBtn').isHidden(), true);
      assert.match(await page.locator('#toast').textContent(), /Recycle Bin could not be read/);

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
