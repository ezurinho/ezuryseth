'use strict';

// Round 97 end to end in the real page with a stubbed Electron bridge: the
// startup impact card lists the apps Windows logged as slow at the last start,
// marks the slow ones, copies a plain summary, handles the empty and error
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

const IMPACT_FULL = {
  rows: [
    { name: 'MsMpEng.exe', friendly: 'Microsoft Defender Antimalware Service', totalMs: 82342, addedMs: 77342, totalText: '82.3 s', addedText: '77.3 s', slow: true },
    { name: 'MSPCManager.exe', friendly: 'MSPCManager', totalMs: 45100, addedMs: 40100, totalText: '45.1 s', addedText: '40.1 s', slow: true },
    { name: 'Discord.exe', friendly: '', totalMs: 20190, addedMs: 15190, totalText: '20.2 s', addedText: '15.2 s', slow: true },
    { name: 'explorer.exe', friendly: 'Windows Explorer', totalMs: 2812, addedMs: 312, totalText: '2.8 s', addedText: '0.3 s', slow: false },
  ],
  total: 10,
  over: 5,
  tone: 'ok',
  slowest: { name: 'MsMpEng.exe', addedMs: 77342, totalMs: 82342, addedText: '77.3 s' },
  startIso: '2026-10-20T19:58:49.7385988Z',
  startLabel: 'oct 20, 14:58',
  startDay: 'oct 20',
  summary: '10 items logged at the last start · 5 took over 5 s longer than usual · slowest MsMpEng.exe (77.3 s longer).',
  detail: 'read from the Windows startup log · start oct 20, 14:58 · read-only. nothing is changed.',
  stats: { items: '10', over: '5', slowest: '77.3 s', start: 'oct 20' },
  text: 'Ezuryseth startup impact\n10 items logged at the last start · 5 took over 5 s longer than usual · slowest MsMpEng.exe (77.3 s longer).\nread from the Windows startup log · start oct 20, 14:58 · read-only. nothing is changed.\nMsMpEng.exe · 77.3 s longer than usual · 82.3 s to start · Microsoft Defender Antimalware Service\nMSPCManager.exe · 40.1 s longer than usual · 45.1 s to start · MSPCManager\nDiscord.exe · 15.2 s longer than usual · 20.2 s to start\nexplorer.exe · 0.3 s longer than usual · 2.8 s to start · Windows Explorer',
};

const IMPACT_EMPTY = {
  rows: [],
  total: 0,
  over: 0,
  tone: 'ok',
  slowest: null,
  startIso: '',
  startLabel: '',
  startDay: '',
  summary: 'no slow startup items were logged.',
  detail: 'read from the Windows startup log · read-only. nothing is changed.',
  stats: { items: '0', over: '0', slowest: '—', start: '—' },
  text: 'Ezuryseth startup impact\nno slow startup items were logged.\nread from the Windows startup log · read-only. nothing is changed.',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__impactCalls = 0;
    window.__impactFail = false;
    window.__impactMode = 'full';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.78.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getStartupImpact: () => {
        window.__impactCalls += 1;
        if (window.__impactFail) return Promise.resolve({ ok: false, error: 'Windows did not return the startup log.' });
        return ok(JSON.parse(JSON.stringify(window.__impactMode === 'empty' ? payload.empty : payload.full)));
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

test('the startup impact card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { full: IMPACT_FULL, empty: IMPACT_EMPTY };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#impactLoad');
      assert.equal(await page.locator('#impactState').textContent(), 'not read yet');
      assert.equal(await page.locator('#impactList').isHidden(), true);
      assert.equal(await page.locator('#impactEmpty').isHidden(), true);
      assert.equal(await page.locator('#impactCopy').isDisabled(), true);
      assert.equal(await page.locator('#impactCount').textContent(), '—');
      assert.equal(await page.locator('#impactOver').textContent(), '—');
      assert.equal(await page.locator('#impactSlowest').textContent(), '—');
      assert.equal(await page.locator('#impactStart').textContent(), '—');
      assert.equal(await page.locator('#impactLoad').textContent(), 'check startup impact');
      assert.equal(await page.locator('#impactCard').getAttribute('data-state'), 'idle');

      await page.locator('#impactLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#impactList li').length === 4);
      assert.equal(await page.locator('#impactLoad').textContent(), 'check again');
      assert.equal(await page.locator('#impactCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#impactCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#impactState').textContent(), IMPACT_FULL.summary);
      assert.equal(await page.locator('#impactDetail').textContent(), IMPACT_FULL.detail);
      assert.equal(await page.locator('#impactCount').textContent(), '10');
      assert.equal(await page.locator('#impactOver').textContent(), '5');
      assert.equal(await page.locator('#impactSlowest').textContent(), '77.3 s');
      assert.equal(await page.locator('#impactStart').textContent(), 'oct 20');
      assert.equal(await page.locator('#impactList').isVisible(), true);
      assert.equal(await page.locator('#impactEmpty').isHidden(), true);
      assert.equal(await page.locator('#impactCopy').isDisabled(), false);
      const first = page.locator('#impactList li').first();
      assert.equal(await first.getAttribute('data-slow'), 'true');
      assert.equal(await first.locator('strong').textContent(), 'MsMpEng.exe');
      assert.equal(await first.locator('small').textContent(), 'Microsoft Defender Antimalware Service · 82.3 s to start');
      assert.equal(await first.locator('.impact-state').textContent(), '+77.3 s');
      const third = page.locator('#impactList li').nth(2);
      assert.equal(await third.getAttribute('data-slow'), 'true');
      assert.equal(await third.locator('small').textContent(), '20.2 s to start');
      assert.equal(await third.locator('.impact-state').textContent(), '+15.2 s');
      const last = page.locator('#impactList li').last();
      assert.equal(await last.getAttribute('data-slow'), 'false');
      assert.equal(await last.locator('strong').textContent(), 'explorer.exe');
      assert.equal(await last.locator('.impact-state').textContent(), '+0.3 s');

      await page.locator('#impactCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth startup impact'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth startup impact\n10 items logged at the last start · 5 took over 5 s longer than usual/);
      assert.match(await page.locator('#toast').textContent(), /Startup impact summary copied/);
      assert.equal(await page.evaluate(() => window.__impactCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const section = box('#startupSection');
        const card = box('#impactCard');
        const list = box('#impactList');
        const boot = document.querySelector('#bootCard');
        const impact = document.querySelector('#impactCard');
        const logon = document.querySelector('#logonCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          section,
          card,
          list,
          cardInside: inside(card, section),
          listInside: inside(list, card),
          afterBoot: Boolean(boot.compareDocumentPosition(impact) & follows),
          beforeLogon: Boolean(impact.compareDocumentPosition(logon) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: impact card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: impact card leaves the startup section`);
      assert.equal(layout.listInside, true, `${viewport.width}: impact list leaves the card`);
      assert.equal(layout.afterBoot, true, `${viewport.width}: impact card is not after the boot card`);
      assert.equal(layout.beforeLogon, true, `${viewport.width}: impact card is not before the logon card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__impactMode = 'empty'; });
        await page.locator('#impactLoad').click();
        await page.waitForFunction(() => document.querySelector('#impactState')?.textContent === 'no slow startup items were logged.');
        assert.equal(await page.locator('#impactDetail').textContent(), 'read from the Windows startup log · read-only. nothing is changed.');
        assert.equal(await page.locator('#impactList').isHidden(), true);
        assert.equal(await page.locator('#impactEmpty').isVisible(), true);
        assert.equal(await page.locator('#impactCount').textContent(), '0');
        assert.equal(await page.locator('#impactOver').textContent(), '0');
        assert.equal(await page.locator('#impactSlowest').textContent(), '—');
        assert.equal(await page.locator('#impactStart').textContent(), '—');
        assert.equal(await page.locator('#impactCopy').isDisabled(), false);
        assert.equal(await page.locator('#impactCard').getAttribute('data-tone'), 'ok');

        await page.evaluate(() => { window.__impactFail = true; });
        await page.locator('#impactLoad').click();
        await page.waitForFunction(() => /did not return the startup log/.test(document.querySelector('#impactState')?.textContent || ''));
        assert.equal(await page.locator('#impactDetail').textContent(), 'the startup log could not be read. nothing was changed.');
        assert.equal(await page.locator('#impactList').isHidden(), true);
        assert.equal(await page.locator('#impactEmpty').isHidden(), true);
        assert.equal(await page.locator('#impactCopy').isDisabled(), true);
        assert.equal(await page.locator('#impactCount').textContent(), '—');
        assert.match(await page.locator('#toast').textContent(), /did not return the startup log/i);
        assert.equal(await page.evaluate(() => window.__impactCalls), 3);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
