'use strict';

// Round 90 end to end in the real page with a stubbed Electron bridge: the
// logon tasks card lists the third-party scheduled tasks that run at logon or
// boot, names hidden and disabled tasks, copies a plain summary and stays
// inside the startup section at 1920, 1440 and 390 px.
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
    window.__logonCalls = 0;
    window.__logonFail = false;
    window.__logon = {
      available: true,
      readable: true,
      rows: [
        { path: '\\Vendor\\BootAgent', builtIn: false, trigger: 'boot', triggerLabel: 'at boot', enabled: true, hidden: false, action: 'exec', commandLine: 'C:\\Program Files\\Vendor\\agent.exe --boot' },
        { path: '\\Vendor\\Hidden', builtIn: false, trigger: 'logon', triggerLabel: 'at logon', enabled: true, hidden: true, action: 'exec', commandLine: 'wscript.exe //B "C:\\Vendor\\sync.vbs"' },
        { path: '\\Vendor\\NoUri', builtIn: false, trigger: 'logon', triggerLabel: 'at logon', enabled: true, hidden: false, action: 'exec', commandLine: 'C:\\Tools\\no-uri.exe' },
        { path: '\\Vendor\\Updater', builtIn: false, trigger: 'logon', triggerLabel: 'at logon', enabled: true, hidden: false, action: 'exec', commandLine: 'C:\\Program Files\\Vendor\\updater.exe /silent' },
        { path: '\\Vendor\\Both', builtIn: false, trigger: 'both', triggerLabel: 'at logon and boot', enabled: false, hidden: true, action: 'com', commandLine: 'COM handler' },
      ],
      total: 5,
      enabled: 4,
      disabled: 1,
      logon: 4,
      boot: 2,
      hidden: 1,
      builtIn: 1,
      scanned: 9,
      skipped: 0,
      truncated: false,
      durationMs: 18,
      summary: '5 logon tasks · 4 enabled · 1 disabled · 1 hidden.',
      detail: 'read 9 task files · 1 built-in task left out.',
      text: 'Ezuryseth logon tasks\n5 logon tasks · 4 enabled · 1 disabled · 1 hidden.\nread 9 task files · 1 built-in task left out.\n\\Vendor\\BootAgent · at boot · enabled · C:\\Program Files\\Vendor\\agent.exe --boot\n\\Vendor\\Hidden · at logon · hidden · wscript.exe //B "C:\\Vendor\\sync.vbs"\n\\Vendor\\Both · at logon and boot · disabled · COM handler',
      tone: 'warn',
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.71.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getLogonTasks: () => {
        window.__logonCalls += 1;
        if (window.__logonFail) return Promise.resolve({ ok: false, error: 'Windows did not return the task list.' });
        return ok(JSON.parse(JSON.stringify(window.__logon)));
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

test('the logon tasks card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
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

      await page.waitForSelector('#logonLoad');
      assert.equal(await page.locator('#logonState').textContent(), 'not read yet');
      assert.equal(await page.locator('#logonList').isHidden(), true);
      assert.equal(await page.locator('#logonEmpty').isHidden(), true);
      assert.equal(await page.locator('#logonCopy').isDisabled(), true);
      assert.equal(await page.locator('#logonCount').textContent(), '—');
      assert.equal(await page.locator('#logonLoad').textContent(), 'check logon tasks');

      await page.locator('#logonLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#logonList li').length === 5);
      assert.equal(await page.locator('#logonLoad').textContent(), 'check again');
      assert.equal(await page.locator('#logonState').textContent(), '5 logon tasks · 4 enabled · 1 disabled · 1 hidden.');
      assert.equal(await page.locator('#logonDetail').textContent(), 'read 9 task files · 1 built-in task left out.');
      assert.equal(await page.locator('#logonCount').textContent(), '5');
      assert.equal(await page.locator('#logonLogon').textContent(), '4');
      assert.equal(await page.locator('#logonBoot').textContent(), '2');
      assert.equal(await page.locator('#logonDisabled').textContent(), '1');
      assert.equal(await page.locator('#logonCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#logonList').isVisible(), true);
      assert.equal(await page.locator('#logonList li').count(), 5);
      const first = page.locator('#logonList li').first();
      assert.equal(await first.getAttribute('data-state'), 'enabled');
      assert.match(await first.textContent(), /^\\Vendor\\BootAgentat boot · C:\\Program Files\\Vendor\\agent\.exe --bootenabled$/);
      const hidden = page.locator('#logonList li', { hasText: '\\Vendor\\Hidden' });
      assert.equal(await hidden.getAttribute('data-state'), 'hidden');
      assert.match(await hidden.textContent(), /hidden$/);
      const both = page.locator('#logonList li', { hasText: '\\Vendor\\Both' });
      assert.equal(await both.getAttribute('data-state'), 'disabled');
      assert.match(await both.textContent(), /at logon and boot · COM handlerdisabled$/);
      assert.equal(await page.locator('#logonCopy').isDisabled(), false);
      await page.locator('#logonCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth logon tasks'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth logon tasks\n5 logon tasks · 4 enabled · 1 disabled · 1 hidden\.\n/);
      assert.match(await page.locator('#toast').textContent(), /Logon tasks summary copied/);
      assert.equal(await page.evaluate(() => window.__logonCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const section = box('#startupSection');
        const card = box('#logonCard');
        const list = box('#logonList');
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          section,
          card,
          list,
          cardInside: inside(card, section),
          listInside: inside(list, card),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: logon card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: logon card leaves the startup section`);
      assert.equal(layout.listInside, true, `${viewport.width}: logon list leaves the card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__logonFail = true; });
        await page.locator('#logonLoad').click();
        await page.waitForFunction(() => /did not return the task list/.test(document.querySelector('#logonState')?.textContent || ''));
        assert.equal(await page.locator('#logonList').isHidden(), true);
        assert.equal(await page.locator('#logonEmpty').isHidden(), true);
        assert.equal(await page.locator('#logonCopy').isDisabled(), true);
        assert.match(await page.locator('#logonDetail').textContent(), /could not be read/);
        assert.match(await page.locator('#toast').textContent(), /did not return the task list/i);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
