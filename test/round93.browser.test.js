'use strict';

// Round 93 end to end in the real page with a stubbed Electron bridge: the
// restore points card lists the System Restore points with date, description
// and type, copies a plain summary, warns when there are none and stays
// inside the PC health card at 1920, 1440 and 390 px.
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
    window.__restoreCalls = 0;
    window.__restoreFail = false;
    window.__restoreEmpty = false;
    window.__restore = {
      available: true,
      readable: true,
      rows: [
        { sequence: 25, description: 'Windows Update', date: '2026-12-22 21:33', type: 17, typeLabel: 'windows update' },
        { sequence: 24, description: 'Ezuryseth pass', date: '2026-12-20 09:12', type: 12, typeLabel: 'settings change' },
      ],
      total: 2,
      latest: { sequence: 25, description: 'Windows Update', date: '2026-12-22 21:33', type: 17, typeLabel: 'windows update' },
      summary: '2 restore points · latest 2026-12-22 21:33 (Windows Update).',
      detail: 'read 2 restore points · read-only. nothing is changed.',
      text: 'Ezuryseth restore points\n2 restore points · latest 2026-12-22 21:33 (Windows Update).\nread 2 restore points · read-only. nothing is changed.\n2026-12-22 21:33 · Windows Update · windows update\n2026-12-20 09:12 · Ezuryseth pass · settings change',
      tone: 'ok',
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.74.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getRestorePoints: () => {
        window.__restoreCalls += 1;
        if (window.__restoreFail) return Promise.resolve({ ok: false, error: 'Windows did not return the restore points.' });
        if (window.__restoreEmpty) {
          return ok({
            available: true,
            readable: true,
            rows: [],
            total: 0,
            latest: null,
            summary: 'no restore points found.',
            detail: 'read-only. System Protection may be off. Open Control Panel > System > System Protection to check it.',
            text: 'Ezuryseth restore points\nno restore points found.\nread-only. System Protection may be off. Open Control Panel > System > System Protection to check it.',
            tone: 'warn',
          });
        }
        return ok(JSON.parse(JSON.stringify(window.__restore)));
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

test('the restore points card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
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

      await page.waitForSelector('#restoreLoad');
      assert.equal(await page.locator('#restoreState').textContent(), 'not read yet');
      assert.equal(await page.locator('#restoreList').isHidden(), true);
      assert.equal(await page.locator('#restoreCopy').isDisabled(), true);
      assert.equal(await page.locator('#restoreLoad').textContent(), 'check restore points');

      await page.locator('#restoreLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#restoreList li').length === 2);
      assert.equal(await page.locator('#restoreLoad').textContent(), 'check again');
      assert.equal(await page.locator('#restoreState').textContent(), '2 restore points · latest 2026-12-22 21:33 (Windows Update).');
      assert.equal(await page.locator('#restoreDetail').textContent(), 'read 2 restore points · read-only. nothing is changed.');
      assert.equal(await page.locator('#restoreCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#restoreList').isVisible(), true);
      assert.equal(await page.locator('#restoreList li').count(), 2);
      const first = page.locator('#restoreList li').first();
      assert.match(await first.textContent(), /^Windows Update2026-12-22 21:33 · windows update#25$/);
      const second = page.locator('#restoreList li').nth(1);
      assert.match(await second.textContent(), /^Ezuryseth pass2026-12-20 09:12 · settings change#24$/);
      assert.equal(await page.locator('#restoreCopy').isDisabled(), false);
      await page.locator('#restoreCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth restore points'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth restore points\n2 restore points · latest 2026-12-22 21:33 \(Windows Update\)\.\n/);
      assert.match(await page.locator('#toast').textContent(), /Restore points summary copied/);
      assert.equal(await page.evaluate(() => window.__restoreCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#restoreCard');
        const list = box('#restoreList');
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
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: restore card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: restore card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: restore list leaves the card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__restoreEmpty = true; });
        await page.locator('#restoreLoad').click();
        await page.waitForFunction(() => document.querySelector('#restoreState')?.textContent === 'no restore points found.');
        assert.equal(await page.locator('#restoreList').isHidden(), true);
        assert.equal(await page.locator('#restoreCard').getAttribute('data-tone'), 'warn');
        assert.match(await page.locator('#restoreDetail').textContent(), /System Protection may be off/);
        assert.equal(await page.locator('#restoreCopy').isDisabled(), false);

        await page.evaluate(() => { window.__restoreEmpty = false; window.__restoreFail = true; });
        await page.locator('#restoreLoad').click();
        await page.waitForFunction(() => /did not return the restore points/.test(document.querySelector('#restoreState')?.textContent || ''));
        assert.equal(await page.locator('#restoreList').isHidden(), true);
        assert.equal(await page.locator('#restoreCopy').isDisabled(), true);
        assert.match(await page.locator('#restoreDetail').textContent(), /could not be read/);
        assert.match(await page.locator('#toast').textContent(), /did not return the restore points/i);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
