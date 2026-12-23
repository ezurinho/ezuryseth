'use strict';

// Round 95 end to end in the real page with a stubbed Electron bridge: the
// recovery and repair card reads the recovery environment state, lists the
// repair steps with copy buttons, copies every command, turns amber when the
// recovery environment is off and stays inside the PC health card at 1920,
// 1440 and 390 px.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');

const STEPS = [
  { id: 'dism', title: 'rebuild the windows repair source', command: 'DISM /Online /Cleanup-Image /RestoreHealth', note: 'open an admin command prompt, then run this first. needs internet. takes 5 to 15 minutes.', recovery: false },
  { id: 'sfc', title: 'scan and fix windows files', command: 'sfc /scannow', note: 'run this after DISM. takes 5 to 10 minutes.', recovery: false },
  { id: 'chkdsk-scan', title: 'check the disk while windows runs', command: 'chkdsk C: /scan', note: 'a quick disk check while windows runs. no restart needed.', recovery: false },
  { id: 'chkdsk-full', title: 'fix disk errors on the next start', command: 'chkdsk C: /f /r', note: 'use it if the disk check finds errors. windows asks to run it at the next start.', recovery: false },
];

const RECOVERY_ROW = { id: 'reagentc', title: 'turn the recovery environment back on', command: 'reagentc /enable', note: 'run it in an admin command prompt. if it fails, the recovery image may be missing.', recovery: true };

const ON_REPORT = {
  available: true,
  readable: true,
  state: 'on',
  stateText: 'on',
  tone: 'ok',
  recoveryStep: false,
  stepCount: 4,
  rows: STEPS,
  summary: 'recovery environment is on · windows reset and repair tools are ready.',
  detail: 'read from ReAgent.xml · read-only. nothing is changed.',
  text: 'Ezuryseth recovery and repair\nrecovery environment is on · windows reset and repair tools are ready.\nread from ReAgent.xml · read-only. nothing is changed.\nrun these in an admin command prompt:\n1. rebuild the windows repair source\n   DISM /Online /Cleanup-Image /RestoreHealth\n   open an admin command prompt, then run this first. needs internet. takes 5 to 15 minutes.\n2. scan and fix windows files\n   sfc /scannow\n   run this after DISM. takes 5 to 10 minutes.\n3. check the disk while windows runs\n   chkdsk C: /scan\n   a quick disk check while windows runs. no restart needed.\n4. fix disk errors on the next start\n   chkdsk C: /f /r\n   use it if the disk check finds errors. windows asks to run it at the next start.',
};

const OFF_REPORT = {
  ...ON_REPORT,
  state: 'off',
  stateText: 'off',
  tone: 'warn',
  recoveryStep: true,
  rows: [RECOVERY_ROW, ...STEPS],
  summary: 'recovery environment is off · windows reset and repair tools may not work.',
  text: 'Ezuryseth recovery and repair\nrecovery environment is off · windows reset and repair tools may not work.\nread from ReAgent.xml · read-only. nothing is changed.\nturn the recovery environment back on first: reagentc /enable\nrun it in an admin command prompt. if it fails, the recovery image may be missing.\nrun these in an admin command prompt:\n1. rebuild the windows repair source\n   DISM /Online /Cleanup-Image /RestoreHealth\n   open an admin command prompt, then run this first. needs internet. takes 5 to 15 minutes.',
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
    window.__repairCalls = 0;
    window.__repairFail = false;
    window.__repair = payload.on;
    window.__repairOff = payload.off;
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.76.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getRecoveryRepair: () => {
        window.__repairCalls += 1;
        if (window.__repairFail) return Promise.resolve({ ok: false, error: 'Windows did not return the recovery state.' });
        return ok(JSON.parse(JSON.stringify(window.__repair)));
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

test('the recovery and repair card reads, copies and warns at desktop and phone widths', { timeout: 180000 }, async () => {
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
      await page.addInitScript(stubBridge(), { on: ON_REPORT, off: OFF_REPORT });
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#repairLoad');
      assert.equal(await page.locator('#repairState').textContent(), 'not read yet');
      assert.equal(await page.locator('#repairList').isHidden(), true);
      assert.equal(await page.locator('#repairCopy').isDisabled(), true);
      assert.equal(await page.locator('#repairLoad').textContent(), 'check recovery');

      await page.locator('#repairLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#repairList li').length === 4);
      assert.equal(await page.locator('#repairLoad').textContent(), 'check again');
      assert.equal(await page.locator('#repairState').textContent(), 'recovery environment is on · windows reset and repair tools are ready.');
      assert.equal(await page.locator('#repairDetail').textContent(), 'read from ReAgent.xml · read-only. nothing is changed.');
      assert.equal(await page.locator('#repairCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#repairList').isVisible(), true);
      const first = page.locator('#repairList li').first();
      assert.equal(await first.getAttribute('data-recovery'), 'false');
      assert.equal(await first.locator('strong').textContent(), '1. rebuild the windows repair source');
      assert.equal(await first.locator('code').textContent(), 'DISM /Online /Cleanup-Image /RestoreHealth');
      assert.match(await first.locator('span').textContent(), /^open an admin command prompt, then run this first\./);
      assert.equal(await first.locator('button').textContent(), 'copy');
      const last = page.locator('#repairList li').nth(3);
      assert.equal(await last.locator('strong').textContent(), '4. fix disk errors on the next start');
      assert.equal(await last.locator('code').textContent(), 'chkdsk C: /f /r');
      assert.equal(await page.locator('#repairCopy').isDisabled(), false);
      await page.locator('#repairCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth recovery and repair'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth recovery and repair\nrecovery environment is on · windows reset and repair tools are ready\.\nread from ReAgent\.xml · read-only\. nothing is changed\.\nrun these in an admin command prompt:\n1\. rebuild the windows repair source\n {3}DISM \/Online \/Cleanup-Image \/RestoreHealth\n/);
      assert.match(await page.locator('#toast').textContent(), /Repair steps copied/);
      await first.locator('button').click();
      await page.waitForFunction(() => window.__copied === 'DISM /Online /Cleanup-Image /RestoreHealth');
      assert.match(await page.locator('#toast').textContent(), /Repair command copied/);
      assert.equal(await page.evaluate(() => window.__repairCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#repairCard');
        const list = box('#repairList');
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
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: repair card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: repair card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: repair list leaves the card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__repair = window.__repairOff; });
        await page.locator('#repairLoad').click();
        await page.waitForFunction(() => document.querySelectorAll('#repairList li').length === 5);
        assert.equal(await page.locator('#repairCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#repairState').textContent(), 'recovery environment is off · windows reset and repair tools may not work.');
        const recovery = page.locator('#repairList li').first();
        assert.equal(await recovery.getAttribute('data-recovery'), 'true');
        assert.equal(await recovery.locator('strong').textContent(), 'turn the recovery environment back on');
        assert.equal(await recovery.locator('code').textContent(), 'reagentc /enable');
        assert.equal(await page.locator('#repairList li').nth(1).locator('strong').textContent(), '1. rebuild the windows repair source');
        await recovery.locator('button').click();
        await page.waitForFunction(() => window.__copied === 'reagentc /enable');
        assert.match(await page.locator('#toast').textContent(), /Repair command copied/);
        await page.locator('#repairCopy').click();
        await page.waitForFunction(() => window.__copied.includes('turn the recovery environment back on first: reagentc /enable'));

        await page.evaluate(() => { window.__repairFail = true; });
        await page.locator('#repairLoad').click();
        await page.waitForFunction(() => /did not return the recovery state/.test(document.querySelector('#repairState')?.textContent || ''));
        assert.equal(await page.locator('#repairList').isHidden(), true);
        assert.equal(await page.locator('#repairCopy').isDisabled(), true);
        assert.equal(await page.locator('#repairDetail').textContent(), 'the recovery state could not be read. nothing was changed.');
        assert.match(await page.locator('#toast').textContent(), /did not return the recovery state/i);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
