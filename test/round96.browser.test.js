'use strict';

// Round 96 end to end in the real page with a stubbed Electron bridge: the
// hosts file card lists the custom entries, puts redirected lines first,
// turns amber for a redirect, copies the summary, shows the clean state for
// the default file and stays inside the PC health card at 1920, 1440 and
// 390 px.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');

const CUSTOM_REPORT = {
  available: true,
  readable: true,
  state: 'ok',
  tone: 'warn',
  rows: [
    { ip: '10.0.0.5', hosts: ['cdn.example.com'], hostText: 'cdn.example.com', kind: 'redirected' },
    { ip: '0.0.0.0', hosts: ['ads.example.net'], hostText: 'ads.example.net', kind: 'blocked' },
    { ip: '127.0.0.1', hosts: ['tracker.example.org'], hostText: 'tracker.example.org', kind: 'blocked' },
  ],
  total: 3,
  blocked: 2,
  redirected: 1,
  fileDate: '2026-12-20',
  summary: '3 custom entries · 2 blocked · 1 redirected.',
  detail: 'read 3 custom entries · file changed 2026-12-20 · read-only. nothing is changed.',
  text: 'Ezuryseth hosts file\n3 custom entries · 2 blocked · 1 redirected.\nread 3 custom entries · file changed 2026-12-20 · read-only. nothing is changed.\ncdn.example.com · 10.0.0.5 · redirected\nads.example.net · 0.0.0.0 · blocked\ntracker.example.org · 127.0.0.1 · blocked',
};

const CLEAN_REPORT = {
  available: true,
  readable: true,
  state: 'ok',
  tone: 'ok',
  rows: [],
  total: 0,
  blocked: 0,
  redirected: 0,
  fileDate: '2024-04-01',
  summary: 'no custom entries in the hosts file.',
  detail: 'read the hosts file · file changed 2024-04-01 · read-only. nothing is changed.',
  text: 'Ezuryseth hosts file\nno custom entries in the hosts file.\nread the hosts file · file changed 2024-04-01 · read-only. nothing is changed.',
};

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
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__hostsCalls = 0;
    window.__hostsFail = false;
    window.__hosts = payload.custom;
    window.__hostsClean = payload.clean;
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.77.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getHostsFile: () => {
        window.__hostsCalls += 1;
        if (window.__hostsFail) return Promise.resolve({ ok: false, error: 'Windows did not return the hosts file.' });
        return ok(JSON.parse(JSON.stringify(window.__hosts)));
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

test('the hosts file card reads, copies and warns at desktop and phone widths', { timeout: 180000 }, async () => {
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
      await page.addInitScript(stubBridge(), { custom: CUSTOM_REPORT, clean: CLEAN_REPORT });
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#hostsLoad');
      assert.equal(await page.locator('#hostsState').textContent(), 'not read yet');
      assert.equal(await page.locator('#hostsList').isHidden(), true);
      assert.equal(await page.locator('#hostsCopy').isDisabled(), true);
      assert.equal(await page.locator('#hostsLoad').textContent(), 'check hosts');
      assert.equal(await page.locator('#hostsList').evaluate((node) => getComputedStyle(node.parentElement, '::after').content), '"nothing read yet"');

      await page.locator('#hostsLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#hostsList li').length === 3);
      assert.equal(await page.locator('#hostsLoad').textContent(), 'check again');
      assert.equal(await page.locator('#hostsState').textContent(), '3 custom entries · 2 blocked · 1 redirected.');
      assert.equal(await page.locator('#hostsDetail').textContent(), 'read 3 custom entries · file changed 2026-12-20 · read-only. nothing is changed.');
      assert.equal(await page.locator('#hostsCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#hostsList').isVisible(), true);
      const first = page.locator('#hostsList li').first();
      assert.equal(await first.getAttribute('data-kind'), 'redirected');
      assert.equal(await first.locator('strong').textContent(), 'cdn.example.com');
      assert.equal(await first.locator('.hosts-copy span').textContent(), 'redirected to a fixed address');
      assert.equal(await first.locator('.hosts-state').textContent(), '10.0.0.5');
      const second = page.locator('#hostsList li').nth(1);
      assert.equal(await second.getAttribute('data-kind'), 'blocked');
      assert.equal(await second.locator('strong').textContent(), 'ads.example.net');
      assert.equal(await second.locator('.hosts-copy span').textContent(), 'blocked on this PC');
      assert.equal(await second.locator('.hosts-state').textContent(), '0.0.0.0');
      const third = page.locator('#hostsList li').nth(2);
      assert.equal(await third.locator('.hosts-state').textContent(), '127.0.0.1');
      assert.equal(await page.locator('#hostsCopy').isDisabled(), false);
      await page.locator('#hostsCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth hosts file'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth hosts file\n3 custom entries · 2 blocked · 1 redirected\.\nread 3 custom entries · file changed 2026-12-20 · read-only\. nothing is changed\.\ncdn\.example\.com · 10\.0\.0\.5 · redirected\nads\.example\.net · 0\.0\.0\.0 · blocked\ntracker\.example\.org · 127\.0\.0\.1 · blocked$/);
      assert.match(await page.locator('#toast').textContent(), /Hosts file summary copied/);
      assert.equal(await page.evaluate(() => window.__hostsCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#hostsCard');
        const list = box('#hostsList');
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
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: hosts card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: hosts card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: hosts list leaves the card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__hosts = window.__hostsClean; });
        await page.locator('#hostsLoad').click();
        await page.waitForFunction(() => document.querySelector('#hostsState')?.textContent === 'no custom entries in the hosts file.');
        assert.equal(await page.locator('#hostsList').isHidden(), true);
        assert.equal(await page.locator('#hostsCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#hostsDetail').textContent(), 'read the hosts file · file changed 2024-04-01 · read-only. nothing is changed.');
        assert.equal(await page.locator('#hostsList').evaluate((node) => getComputedStyle(node.parentElement, '::after').content), '"nothing to list"');
        assert.equal(await page.locator('#hostsCopy').isDisabled(), false);
        await page.locator('#hostsCopy').click();
        await page.waitForFunction(() => window.__copied.includes('no custom entries in the hosts file.'));

        await page.evaluate(() => { window.__hostsFail = true; });
        await page.locator('#hostsLoad').click();
        await page.waitForFunction(() => /did not return the hosts file/.test(document.querySelector('#hostsState')?.textContent || ''));
        assert.equal(await page.locator('#hostsList').isHidden(), true);
        assert.equal(await page.locator('#hostsCopy').isDisabled(), true);
        assert.equal(await page.locator('#hostsDetail').textContent(), 'the hosts file could not be read. nothing was changed.');
        assert.match(await page.locator('#toast').textContent(), /did not return the hosts file/i);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
