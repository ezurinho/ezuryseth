'use strict';

// Round 113 end to end in the real page with a stubbed Electron bridge: the
// path card shows the user and machine PATH rows, copies a plain summary,
// handles the warn, clean, long and error paths and stays inside the PC
// health card at 1920, 1440 and 390 px.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const { buildPathReport } = require('../src/path-check');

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

const ENV = { SystemRoot: 'C:\\Windows', USERPROFILE: 'C:\\Users\\ana' };

function folderSet(list) {
  const set = new Set(list.map((item) => item.replace(/[\\/]+$/, '').toLowerCase()));
  return (folder) => set.has(String(folder).replace(/[\\/]+$/, '').toLowerCase());
}

const REAL_USER = 'C:\\Users\\ana\\AppData\\Local\\Microsoft\\WindowsApps;C:\\Tools\\bin;C:\\Tools\\bin\\;"C:\\Program Files\\My App";bin;%NOPE%\\x';
const REAL_MACHINE = '%SystemRoot%\\system32;%SystemRoot%;C:\\Windows\\System32\\Wbem;C:\\Program Files\\Git\\cmd;C:\\Gone\\Old';
const REAL_EXISTS = folderSet([
  'C:\\Users\\ana\\AppData\\Local\\Microsoft\\WindowsApps',
  'C:\\Tools\\bin',
  'C:\\Windows\\system32',
  'C:\\Windows',
  'C:\\Windows\\System32\\Wbem',
  'C:\\Program Files\\Git\\cmd',
]);
const CLEAN_USER = 'C:\\Users\\ana\\AppData\\Local\\Microsoft\\WindowsApps;C:\\Tools\\bin';
const CLEAN_MACHINE = 'C:\\Windows\\system32;C:\\Windows;C:\\Program Files\\Git\\cmd';
const LONG_MACHINE = Array.from({ length: 60 }, (_, i) => `C:\\Folder${String(i).padStart(2, '0')}${'x'.repeat(30)}`).join(';');

const PATH_REAL = buildPathReport({ user: REAL_USER, machine: REAL_MACHINE, env: ENV, exists: REAL_EXISTS });
const PATH_CLEAN = buildPathReport({ user: CLEAN_USER, machine: CLEAN_MACHINE, env: ENV, exists: () => true });
const PATH_LONG = buildPathReport({ user: '', machine: LONG_MACHINE, env: ENV, exists: () => true });

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__pathCalls = 0;
    window.__pathFail = false;
    window.__pathMode = 'real';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.94.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getPathCheck: () => {
        window.__pathCalls += 1;
        if (window.__pathFail) return Promise.resolve({ ok: false, error: 'Windows did not return the PATH values.' });
        const data = payload[window.__pathMode] || payload.real;
        return ok(JSON.parse(JSON.stringify(data)));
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

test('the path card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { real: PATH_REAL, clean: PATH_CLEAN, long: PATH_LONG };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#pathLoad');
      assert.equal(await page.locator('#pathState').textContent(), 'not read yet');
      assert.equal(await page.locator('#pathList').isHidden(), true);
      assert.equal(await page.locator('#pathCopy').isDisabled(), true);
      assert.equal(await page.locator('#pathUser').textContent(), '\u2014');
      assert.equal(await page.locator('#pathMachine').textContent(), '\u2014');
      assert.equal(await page.locator('#pathMissing').textContent(), '\u2014');
      assert.equal(await page.locator('#pathDuplicates').textContent(), '\u2014');
      assert.equal(await page.locator('#pathLoad').textContent(), 'check path');
      assert.equal(await page.locator('#pathCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#pathCard').getAttribute('data-tone'), 'ok');

      await page.locator('#pathLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#pathList li').length === 8);
      assert.equal(await page.locator('#pathLoad').textContent(), 'check again');
      assert.equal(await page.locator('#pathCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#pathCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#pathState').textContent(), PATH_REAL.summary);
      assert.equal(await page.locator('#pathDetail').textContent(), PATH_REAL.detail);
      assert.equal(await page.locator('#pathUser').textContent(), '6');
      assert.equal(await page.locator('#pathMachine').textContent(), '5');
      assert.equal(await page.locator('#pathMissing').textContent(), '2');
      assert.equal(await page.locator('#pathDuplicates').textContent(), '1');
      assert.equal(await page.locator('#pathList').isVisible(), true);
      assert.equal(await page.locator('#pathCopy').isDisabled(), false);
      const first = page.locator('#pathList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'true');
      assert.equal(await first.locator('strong').textContent(), 'user path');
      assert.equal(await first.locator('small').textContent(), '6 entries \u00b7 1 missing.');
      assert.equal(await first.locator('.path-state').textContent(), 'check');
      const missing = page.locator('#pathList li').nth(2);
      assert.equal(await missing.locator('strong').textContent(), 'missing folders');
      assert.equal(await missing.locator('small').textContent(), 'C:\\Program Files\\My App; C:\\Gone\\Old');
      assert.equal(await missing.locator('.path-state').textContent(), 'missing');
      const duplicates = page.locator('#pathList li').nth(3);
      assert.equal(await duplicates.locator('small').textContent(), 'C:\\Tools\\bin (2\u00d7)');
      assert.equal(await duplicates.locator('.path-state').textContent(), 'duplicate');
      const quoted = page.locator('#pathList li').nth(4);
      assert.equal(await quoted.locator('small').textContent(), '"C:\\Program Files\\My App"');
      assert.equal(await quoted.locator('.path-state').textContent(), 'quoted');
      const relative = page.locator('#pathList li').nth(5);
      assert.equal(await relative.locator('small').textContent(), 'bin');
      assert.equal(await relative.locator('.path-state').textContent(), 'relative');
      const unknown = page.locator('#pathList li').nth(6);
      assert.equal(await unknown.locator('small').textContent(), '%NOPE%\\x');
      assert.equal(await unknown.locator('.path-state').textContent(), 'unknown');
      const length = page.locator('#pathList li').nth(7);
      assert.equal(await length.getAttribute('data-warn'), 'false');
      assert.equal(await length.locator('strong').textContent(), 'path length');
      assert.equal(await length.locator('.path-state').textContent(), 'ok');

      await page.locator('#pathCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth path'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth path\n6 user entries \u00b7 5 machine entries \u00b7 2 missing/);
      assert.match(await page.locator('#toast').textContent(), /PATH summary copied/);
      assert.equal(await page.evaluate(() => window.__pathCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#pathCard');
        const list = box('#pathList');
        const services = document.querySelector('#servicesCard');
        const pathCard = document.querySelector('#pathCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          card,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterServices: Boolean(services.compareDocumentPosition(pathCard) & follows),
          beforeRelease: Boolean(pathCard.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: path card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: path card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: path list leaves the card`);
      assert.equal(layout.afterServices, true, `${viewport.width}: path card is not after the services card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: path card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__pathMode = 'clean'; });
        await page.locator('#pathLoad').click();
        await page.waitForFunction(() => /all folders found/.test(document.querySelector('#pathState')?.textContent || ''));
        assert.equal(await page.locator('#pathCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#pathState').textContent(), PATH_CLEAN.summary);
        assert.equal(await page.locator('#pathUser').textContent(), '2');
        assert.equal(await page.locator('#pathMachine').textContent(), '3');
        assert.equal(await page.locator('#pathMissing').textContent(), '0');
        assert.equal(await page.locator('#pathDuplicates').textContent(), '0');
        assert.equal(await page.locator('#pathList li').nth(2).locator('small').textContent(), 'none \u2014 every folder exists.');
        assert.equal(await page.locator('#pathList li').nth(2).locator('.path-state').textContent(), 'ok');
        assert.equal(await page.locator('#pathList li').nth(2).getAttribute('data-warn'), 'false');

        await page.evaluate(() => { window.__pathMode = 'long'; });
        await page.locator('#pathLoad').click();
        await page.waitForFunction(() => /path [\d,]+ chars/.test(document.querySelector('#pathState')?.textContent || ''));
        assert.equal(await page.locator('#pathCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#pathState').textContent(), PATH_LONG.summary);
        assert.equal(await page.locator('#pathList li').nth(7).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#pathList li').nth(7).locator('.path-state').textContent(), 'long');
        assert.match(await page.locator('#pathList li').nth(7).locator('small').textContent(), /over the 2,047 limit\.$/);

        await page.evaluate(() => { window.__pathFail = true; });
        await page.locator('#pathLoad').click();
        await page.waitForFunction(() => /did not return the PATH values/.test(document.querySelector('#pathState')?.textContent || ''));
        assert.equal(await page.locator('#pathDetail').textContent(), 'the PATH values could not be read. nothing was changed.');
        assert.equal(await page.locator('#pathList').isHidden(), true);
        assert.equal(await page.locator('#pathCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the PATH values/i);
        assert.equal(await page.evaluate(() => window.__pathCalls), 4);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
