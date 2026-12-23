'use strict';

// Round 91 end to end in the real page with a stubbed Electron bridge: the
// security card lists six Windows settings with plain guidance, names the
// ones that are off, copies a plain summary and stays inside the PC health
// card at 1920, 1440 and 390 px.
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
    window.__securityCalls = 0;
    window.__securityFail = false;
    window.__security = {
      available: true,
      readable: true,
      rows: [
        { id: 'secure-boot', label: 'secure boot', state: 'off', stateText: 'off', guidance: 'Secure Boot is off. Turn it on in the UEFI firmware settings.' },
        { id: 'memory-integrity', label: 'memory integrity', state: 'off', stateText: 'off', guidance: 'Memory integrity is off. Turn it on in Windows Security > Device security > Core isolation details.' },
        { id: 'firewall', label: 'firewall', state: 'on', stateText: 'on', guidance: 'Windows Firewall is on for domain, private and public networks.' },
        { id: 'defender', label: 'real-time protection', state: 'on', stateText: 'on', guidance: 'Real-time protection is on.' },
        { id: 'uac', label: 'user account control', state: 'on', stateText: 'on', guidance: 'User Account Control is on.' },
        { id: 'smartscreen', label: 'smartscreen', state: 'on', stateText: 'on', guidance: 'SmartScreen is on.' },
      ],
      total: 6,
      on: 4,
      off: 2,
      unknown: 0,
      notSupported: 0,
      summary: '4 of 6 checks are on · 2 need a look.',
      detail: 'read 6 Windows security settings · read-only. nothing is changed.',
      text: 'Ezuryseth security check\n4 of 6 checks are on · 2 need a look.\nread 6 Windows security settings · read-only. nothing is changed.\nsecure boot: off · Secure Boot is off. Turn it on in the UEFI firmware settings.\nmemory integrity: off · Memory integrity is off. Turn it on in Windows Security > Device security > Core isolation details.\nfirewall: on · Windows Firewall is on for domain, private and public networks.',
      tone: 'warn',
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.72.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getSecurityCheck: () => {
        window.__securityCalls += 1;
        if (window.__securityFail) return Promise.resolve({ ok: false, error: 'Windows did not return the security settings.' });
        return ok(JSON.parse(JSON.stringify(window.__security)));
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

test('the security card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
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

      await page.waitForSelector('#securityLoad');
      assert.equal(await page.locator('#securityState').textContent(), 'not read yet');
      assert.equal(await page.locator('#securityList').isHidden(), true);
      assert.equal(await page.locator('#securityCopy').isDisabled(), true);
      assert.equal(await page.locator('#securityLoad').textContent(), 'check security');

      await page.locator('#securityLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#securityList li').length === 6);
      assert.equal(await page.locator('#securityLoad').textContent(), 'check again');
      assert.equal(await page.locator('#securityState').textContent(), '4 of 6 checks are on · 2 need a look.');
      assert.equal(await page.locator('#securityDetail').textContent(), 'read 6 Windows security settings · read-only. nothing is changed.');
      assert.equal(await page.locator('#securityCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#securityList').isVisible(), true);
      assert.equal(await page.locator('#securityList li').count(), 6);
      const first = page.locator('#securityList li').first();
      assert.equal(await first.getAttribute('data-state'), 'off');
      assert.match(await first.textContent(), /^secure bootSecure Boot is off\. Turn it on in the UEFI firmware settings\.off$/);
      const memory = page.locator('#securityList li', { hasText: 'memory integrity' });
      assert.equal(await memory.getAttribute('data-state'), 'off');
      assert.match(await memory.textContent(), /off$/);
      const firewall = page.locator('#securityList li', { hasText: 'firewall' });
      assert.equal(await firewall.getAttribute('data-state'), 'on');
      assert.match(await firewall.textContent(), /^firewallWindows Firewall is on for domain, private and public networks\.on$/);
      assert.equal(await page.locator('#securityCopy').isDisabled(), false);
      await page.locator('#securityCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth security check'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth security check\n4 of 6 checks are on · 2 need a look\.\n/);
      assert.match(await page.locator('#toast').textContent(), /Security summary copied/);
      assert.equal(await page.evaluate(() => window.__securityCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#securityCard');
        const list = box('#securityList');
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
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: security card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: security card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: security list leaves the card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__securityFail = true; });
        await page.locator('#securityLoad').click();
        await page.waitForFunction(() => /did not return the security settings/.test(document.querySelector('#securityState')?.textContent || ''));
        assert.equal(await page.locator('#securityList').isHidden(), true);
        assert.equal(await page.locator('#securityCopy').isDisabled(), true);
        assert.match(await page.locator('#securityDetail').textContent(), /could not be read/);
        assert.match(await page.locator('#toast').textContent(), /did not return the security settings/i);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
