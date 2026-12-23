'use strict';

// Round 98 end to end in the real page with a stubbed Electron bridge: the
// pending restart card lists the flags Windows sets when it wants a restart,
// marks the waiting ones, copies a plain summary, handles the clean and error
// paths and stays inside the PC health card at 1920, 1440 and 390 px.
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

const RESTART_WAITING = {
  available: true,
  readable: true,
  tone: 'warn',
  total: 2,
  unknown: 0,
  rows: [
    { id: 'files', label: 'file changes', state: 'waiting', stateText: 'waiting', detail: '28,331 file changes wait for the next start, like gamingservicesproxy_19.dll.0 and Un_A.exe.' },
    { id: 'name', label: 'computer name', state: 'waiting', stateText: 'waiting', detail: 'the pc will be named DESKTOP-KAGKOOO at the next start (now DESKTOP-XFACTWJ).' },
    { id: 'update', label: 'windows update', state: 'clear', stateText: 'clear', detail: 'no update is waiting for a restart.' },
    { id: 'servicing', label: 'windows servicing', state: 'clear', stateText: 'clear', detail: 'no servicing change is waiting for a restart.' },
  ],
  summary: '2 restart flags are set: file changes and computer name.',
  detail: 'read from the Windows restart flags · read-only. nothing is changed.',
  text: 'Ezuryseth pending restart\n2 restart flags are set: file changes and computer name.\nread from the Windows restart flags · read-only. nothing is changed.\nfile changes · waiting · 28,331 file changes wait for the next start, like gamingservicesproxy_19.dll.0 and Un_A.exe.\ncomputer name · waiting · the pc will be named DESKTOP-KAGKOOO at the next start (now DESKTOP-XFACTWJ).\nwindows update · clear · no update is waiting for a restart.\nwindows servicing · clear · no servicing change is waiting for a restart.',
};

const RESTART_CLEAN = {
  available: true,
  readable: true,
  tone: 'ok',
  total: 0,
  unknown: 0,
  rows: [
    { id: 'update', label: 'windows update', state: 'clear', stateText: 'clear', detail: 'no update is waiting for a restart.' },
    { id: 'servicing', label: 'windows servicing', state: 'clear', stateText: 'clear', detail: 'no servicing change is waiting for a restart.' },
    { id: 'files', label: 'file changes', state: 'clear', stateText: 'clear', detail: 'no file change waits for the next start.' },
    { id: 'name', label: 'computer name', state: 'clear', stateText: 'clear', detail: 'the computer name is DESKTOP-KAGKOOO and no rename waits for the next start.' },
  ],
  summary: 'no restart flag is set right now.',
  detail: 'read from the Windows restart flags · read-only. nothing is changed.',
  text: 'Ezuryseth pending restart\nno restart flag is set right now.\nread from the Windows restart flags · read-only. nothing is changed.\nwindows update · clear · no update is waiting for a restart.\nwindows servicing · clear · no servicing change is waiting for a restart.\nfile changes · clear · no file change waits for the next start.\ncomputer name · clear · the computer name is DESKTOP-KAGKOOO and no rename waits for the next start.',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__restartCalls = 0;
    window.__restartFail = false;
    window.__restartMode = 'waiting';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.79.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getPendingRestart: () => {
        window.__restartCalls += 1;
        if (window.__restartFail) return Promise.resolve({ ok: false, error: 'Windows did not return the restart flags.' });
        return ok(JSON.parse(JSON.stringify(window.__restartMode === 'clean' ? payload.clean : payload.waiting)));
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

test('the pending restart card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { waiting: RESTART_WAITING, clean: RESTART_CLEAN };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#restartLoad');
      assert.equal(await page.locator('#restartState').textContent(), 'not read yet');
      assert.equal(await page.locator('#restartList').isHidden(), true);
      assert.equal(await page.locator('#restartCopy').isDisabled(), true);
      assert.equal(await page.locator('#restartLoad').textContent(), 'check restart flags');
      assert.equal(await page.locator('#restartCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#restartCard').getAttribute('data-tone'), 'ok');

      await page.locator('#restartLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#restartList li').length === 4);
      assert.equal(await page.locator('#restartLoad').textContent(), 'check again');
      assert.equal(await page.locator('#restartCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#restartCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#restartState').textContent(), RESTART_WAITING.summary);
      assert.equal(await page.locator('#restartDetail').textContent(), RESTART_WAITING.detail);
      assert.equal(await page.locator('#restartList').isVisible(), true);
      assert.equal(await page.locator('#restartCopy').isDisabled(), false);
      const first = page.locator('#restartList li').first();
      assert.equal(await first.getAttribute('data-state'), 'waiting');
      assert.equal(await first.locator('strong').textContent(), 'file changes');
      assert.equal(await first.locator('small').textContent(), '28,331 file changes wait for the next start, like gamingservicesproxy_19.dll.0 and Un_A.exe.');
      assert.equal(await first.locator('.restart-state').textContent(), 'waiting');
      const second = page.locator('#restartList li').nth(1);
      assert.equal(await second.getAttribute('data-state'), 'waiting');
      assert.equal(await second.locator('strong').textContent(), 'computer name');
      assert.equal(await second.locator('small').textContent(), 'the pc will be named DESKTOP-KAGKOOO at the next start (now DESKTOP-XFACTWJ).');
      const third = page.locator('#restartList li').nth(2);
      assert.equal(await third.getAttribute('data-state'), 'clear');
      assert.equal(await third.locator('strong').textContent(), 'windows update');
      assert.equal(await third.locator('.restart-state').textContent(), 'clear');
      const last = page.locator('#restartList li').last();
      assert.equal(await last.getAttribute('data-state'), 'clear');
      assert.equal(await last.locator('strong').textContent(), 'windows servicing');

      await page.locator('#restartCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth pending restart'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth pending restart\n2 restart flags are set: file changes and computer name\.\n/);
      assert.match(await page.locator('#toast').textContent(), /Restart flags summary copied/);
      assert.equal(await page.evaluate(() => window.__restartCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#restartCard');
        const list = box('#restartList');
        const hosts = document.querySelector('#hostsCard');
        const restart = document.querySelector('#restartCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterHosts: Boolean(hosts.compareDocumentPosition(restart) & follows),
          beforeRelease: Boolean(restart.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: restart card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: restart card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: restart list leaves the card`);
      assert.equal(layout.afterHosts, true, `${viewport.width}: restart card is not after the hosts card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: restart card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__restartMode = 'clean'; });
        await page.locator('#restartLoad').click();
        await page.waitForFunction(() => document.querySelector('#restartState')?.textContent === 'no restart flag is set right now.');
        assert.equal(await page.locator('#restartCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#restartDetail').textContent(), 'read from the Windows restart flags · read-only. nothing is changed.');
        assert.equal(await page.locator('#restartList li').count(), 4);
        assert.equal(await page.locator('#restartList li[data-state="clear"]').count(), 4);
        assert.equal(await page.locator('#restartCopy').isDisabled(), false);

        await page.evaluate(() => { window.__restartFail = true; });
        await page.locator('#restartLoad').click();
        await page.waitForFunction(() => /did not return the restart flags/.test(document.querySelector('#restartState')?.textContent || ''));
        assert.equal(await page.locator('#restartDetail').textContent(), 'the restart flags could not be read. nothing was changed.');
        assert.equal(await page.locator('#restartList').isHidden(), true);
        assert.equal(await page.locator('#restartCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the restart flags/i);
        assert.equal(await page.evaluate(() => window.__restartCalls), 3);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
