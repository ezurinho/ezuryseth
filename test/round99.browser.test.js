'use strict';

// Round 99 end to end in the real page with a stubbed Electron bridge: the
// shutdown impact card shows the last Windows shutdown time and the items
// that slowed it down, copies a plain summary, handles the empty and error
// paths and stays inside the startup section at 1920, 1440 and 390 px.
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

const SHUTDOWN_FULL = {
  rows: [
    { name: 'GameInputSvc', friendly: 'GameInput Host Service', totalMs: 4976, addedMs: 976, totalText: '5.0 s', addedText: '1.0 s', slow: true },
    { name: 'OneDrive.exe', friendly: '', totalMs: 1200, addedMs: 200, totalText: '1.2 s', addedText: '0.2 s', slow: false },
  ],
  total: 2,
  addedMs: 1176,
  records: 2,
  timeMs: 10170,
  degraded: true,
  slowest: { name: 'GameInputSvc', addedMs: 976, totalMs: 4976, addedText: '1.0 s' },
  startIso: '2026-10-20T04:10:04.9133408Z',
  startLabel: 'oct 19, 23:10',
  startDay: 'oct 19',
  tone: 'warn',
  summary: 'last shutdown 10.2 s · windows flagged it as slow · 2 items logged · slowest GameInputSvc (1.0 s added).',
  detail: 'read from the Windows shutdown log · last shutdown oct 19, 23:10 · read-only. nothing is changed.',
  stats: { last: '10.2 s', average: '10.4 s', slowest: '10.7 s', items: '2' },
  text: 'Ezuryseth shutdown impact\nlast shutdown 10.2 s · windows flagged it as slow · 2 items logged · slowest GameInputSvc (1.0 s added).\nread from the Windows shutdown log · last shutdown oct 19, 23:10 · read-only. nothing is changed.\nGameInputSvc · 1.0 s added · 5.0 s to stop · GameInput Host Service\nOneDrive.exe · 0.2 s added · 1.2 s to stop',
};

const SHUTDOWN_EMPTY = {
  rows: [],
  total: 0,
  addedMs: 0,
  records: 0,
  timeMs: 0,
  degraded: false,
  slowest: null,
  startIso: '',
  startLabel: '',
  startDay: '',
  tone: 'ok',
  summary: 'no shutdown records were found.',
  detail: 'read from the Windows shutdown log · read-only. nothing is changed.',
  stats: { last: '—', average: '—', slowest: '—', items: '—' },
  text: 'Ezuryseth shutdown impact\nno shutdown records were found.\nread from the Windows shutdown log · read-only. nothing is changed.',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__shutdownCalls = 0;
    window.__shutdownFail = false;
    window.__shutdownMode = 'full';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.80.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getShutdownImpact: () => {
        window.__shutdownCalls += 1;
        if (window.__shutdownFail) return Promise.resolve({ ok: false, error: 'Windows did not return the shutdown log.' });
        return ok(JSON.parse(JSON.stringify(window.__shutdownMode === 'empty' ? payload.empty : payload.full)));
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

test('the shutdown impact card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { full: SHUTDOWN_FULL, empty: SHUTDOWN_EMPTY };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#shutdownLoad');
      assert.equal(await page.locator('#shutdownState').textContent(), 'not read yet');
      assert.equal(await page.locator('#shutdownList').isHidden(), true);
      assert.equal(await page.locator('#shutdownEmpty').isHidden(), true);
      assert.equal(await page.locator('#shutdownCopy').isDisabled(), true);
      assert.equal(await page.locator('#shutdownLast').textContent(), '—');
      assert.equal(await page.locator('#shutdownAverage').textContent(), '—');
      assert.equal(await page.locator('#shutdownSlowest').textContent(), '—');
      assert.equal(await page.locator('#shutdownItems').textContent(), '—');
      assert.equal(await page.locator('#shutdownLoad').textContent(), 'check shutdown impact');
      assert.equal(await page.locator('#shutdownCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#shutdownCard').getAttribute('data-tone'), 'ok');

      await page.locator('#shutdownLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#shutdownList li').length === 2);
      assert.equal(await page.locator('#shutdownLoad').textContent(), 'check again');
      assert.equal(await page.locator('#shutdownCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#shutdownCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#shutdownState').textContent(), SHUTDOWN_FULL.summary);
      assert.equal(await page.locator('#shutdownDetail').textContent(), SHUTDOWN_FULL.detail);
      assert.equal(await page.locator('#shutdownLast').textContent(), '10.2 s');
      assert.equal(await page.locator('#shutdownAverage').textContent(), '10.4 s');
      assert.equal(await page.locator('#shutdownSlowest').textContent(), '10.7 s');
      assert.equal(await page.locator('#shutdownItems').textContent(), '2');
      assert.equal(await page.locator('#shutdownList').isVisible(), true);
      assert.equal(await page.locator('#shutdownEmpty').isHidden(), true);
      assert.equal(await page.locator('#shutdownCopy').isDisabled(), false);
      const first = page.locator('#shutdownList li').first();
      assert.equal(await first.getAttribute('data-slow'), 'true');
      assert.equal(await first.locator('strong').textContent(), 'GameInputSvc');
      assert.equal(await first.locator('small').textContent(), 'GameInput Host Service · 5.0 s to stop');
      assert.equal(await first.locator('.shutdown-state').textContent(), '+1.0 s');
      const last = page.locator('#shutdownList li').last();
      assert.equal(await last.getAttribute('data-slow'), 'false');
      assert.equal(await last.locator('strong').textContent(), 'OneDrive.exe');
      assert.equal(await last.locator('small').textContent(), '1.2 s to stop');
      assert.equal(await last.locator('.shutdown-state').textContent(), '+0.2 s');

      await page.locator('#shutdownCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth shutdown impact'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth shutdown impact\nlast shutdown 10\.2 s · windows flagged it as slow/);
      assert.match(await page.locator('#toast').textContent(), /Shutdown impact summary copied/);
      assert.equal(await page.evaluate(() => window.__shutdownCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const section = box('#startupSection');
        const card = box('#shutdownCard');
        const list = box('#shutdownList');
        const impact = document.querySelector('#impactCard');
        const shutdown = document.querySelector('#shutdownCard');
        const logon = document.querySelector('#logonCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          section,
          card,
          list,
          cardInside: inside(card, section),
          listInside: inside(list, card),
          afterImpact: Boolean(impact.compareDocumentPosition(shutdown) & follows),
          beforeLogon: Boolean(shutdown.compareDocumentPosition(logon) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: shutdown card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: shutdown card leaves the startup section`);
      assert.equal(layout.listInside, true, `${viewport.width}: shutdown list leaves the card`);
      assert.equal(layout.afterImpact, true, `${viewport.width}: shutdown card is not after the startup impact card`);
      assert.equal(layout.beforeLogon, true, `${viewport.width}: shutdown card is not before the logon tasks card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__shutdownMode = 'empty'; });
        await page.locator('#shutdownLoad').click();
        await page.waitForFunction(() => document.querySelector('#shutdownState')?.textContent === 'no shutdown records were found.');
        assert.equal(await page.locator('#shutdownCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#shutdownDetail').textContent(), 'read from the Windows shutdown log · read-only. nothing is changed.');
        assert.equal(await page.locator('#shutdownList').isHidden(), true);
        assert.equal(await page.locator('#shutdownEmpty').isVisible(), true);
        assert.equal(await page.locator('#shutdownLast').textContent(), '—');
        assert.equal(await page.locator('#shutdownItems').textContent(), '—');
        assert.equal(await page.locator('#shutdownCopy').isDisabled(), false);

        await page.evaluate(() => { window.__shutdownFail = true; });
        await page.locator('#shutdownLoad').click();
        await page.waitForFunction(() => /did not return the shutdown log/.test(document.querySelector('#shutdownState')?.textContent || ''));
        assert.equal(await page.locator('#shutdownDetail').textContent(), 'the shutdown log could not be read. nothing was changed.');
        assert.equal(await page.locator('#shutdownList').isHidden(), true);
        assert.equal(await page.locator('#shutdownEmpty').isHidden(), true);
        assert.equal(await page.locator('#shutdownCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the shutdown log/i);
        assert.equal(await page.evaluate(() => window.__shutdownCalls), 3);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
