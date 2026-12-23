'use strict';

// Round 102 end to end in the real page with a stubbed Electron bridge: the
// proxy card shows the proxy switch, the setup script and the bypass list,
// copies a plain summary, handles the warn and error paths and stays inside
// the PC health card at 1920, 1440 and 390 px.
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

const PROXY_CLEAN = {
  available: true,
  readable: true,
  proxyOn: false,
  server: '',
  scriptSet: false,
  autoConfig: '',
  bypass: '*.local',
  tone: 'ok',
  stats: { proxy: 'off', script: 'none', bypass: '*.local', status: 'clean' },
  rows: [
    { id: 'proxy', label: 'proxy', detail: 'no proxy is set.', state: 'off', warn: false },
    { id: 'script', label: 'setup script', detail: 'no setup script is set.', state: 'none', warn: false },
    { id: 'bypass', label: 'bypass list', detail: 'names that skip the proxy: *.local.', state: '*.local', warn: false },
  ],
  summary: 'no proxy is set on this PC.',
  detail: 'read from the Windows internet settings · read-only. nothing is changed.',
  text: 'Ezuryseth proxy\nno proxy is set on this PC.\nread from the Windows internet settings · read-only. nothing is changed.\nproxy · no proxy is set. · off\nsetup script · no setup script is set. · none\nbypass list · names that skip the proxy: *.local. · *.local',
};

const PROXY_WARN = {
  available: true,
  readable: true,
  proxyOn: true,
  server: '10.0.0.5:8080',
  scriptSet: true,
  autoConfig: 'http://proxy.example.com/pac',
  bypass: '*.local;<local>',
  tone: 'warn',
  stats: { proxy: 'on', script: 'set', bypass: '*.local;<local>', status: 'check' },
  rows: [
    { id: 'proxy', label: 'proxy', detail: 'a proxy is set: 10.0.0.5:8080.', state: 'on', warn: true },
    { id: 'script', label: 'setup script', detail: 'a setup script is set: http://proxy.example.com/pac.', state: 'set', warn: true },
    { id: 'bypass', label: 'bypass list', detail: 'names that skip the proxy: *.local;<local>.', state: '*.local;<local>', warn: false },
  ],
  summary: 'a proxy is set: 10.0.0.5:8080 · a setup script is set: http://proxy.example.com/pac.',
  detail: 'read from the Windows internet settings · read-only. nothing is changed.',
  text: 'Ezuryseth proxy\na proxy is set: 10.0.0.5:8080 · a setup script is set: http://proxy.example.com/pac.\nread from the Windows internet settings · read-only. nothing is changed.\nproxy · a proxy is set: 10.0.0.5:8080. · on\nsetup script · a setup script is set: http://proxy.example.com/pac. · set\nbypass list · names that skip the proxy: *.local;<local>. · *.local;<local>',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__proxyCalls = 0;
    window.__proxyFail = false;
    window.__proxyMode = 'clean';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.83.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getProxySettings: () => {
        window.__proxyCalls += 1;
        if (window.__proxyFail) return Promise.resolve({ ok: false, error: 'Windows did not return the proxy settings.' });
        const data = window.__proxyMode === 'warn' ? payload.warn : payload.clean;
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

test('the proxy card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { clean: PROXY_CLEAN, warn: PROXY_WARN };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#proxyLoad');
      assert.equal(await page.locator('#proxyState').textContent(), 'not read yet');
      assert.equal(await page.locator('#proxyList').isHidden(), true);
      assert.equal(await page.locator('#proxyCopy').isDisabled(), true);
      assert.equal(await page.locator('#proxyProxy').textContent(), '—');
      assert.equal(await page.locator('#proxyScript').textContent(), '—');
      assert.equal(await page.locator('#proxyBypass').textContent(), '—');
      assert.equal(await page.locator('#proxyStatus').textContent(), '—');
      assert.equal(await page.locator('#proxyLoad').textContent(), 'check proxy');
      assert.equal(await page.locator('#proxyCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#proxyCard').getAttribute('data-tone'), 'ok');

      await page.locator('#proxyLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#proxyList li').length === 3);
      assert.equal(await page.locator('#proxyLoad').textContent(), 'check again');
      assert.equal(await page.locator('#proxyCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#proxyCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#proxyState').textContent(), PROXY_CLEAN.summary);
      assert.equal(await page.locator('#proxyDetail').textContent(), PROXY_CLEAN.detail);
      assert.equal(await page.locator('#proxyProxy').textContent(), 'off');
      assert.equal(await page.locator('#proxyScript').textContent(), 'none');
      assert.equal(await page.locator('#proxyBypass').textContent(), '*.local');
      assert.equal(await page.locator('#proxyStatus').textContent(), 'clean');
      assert.equal(await page.locator('#proxyList').isVisible(), true);
      assert.equal(await page.locator('#proxyCopy').isDisabled(), false);
      const first = page.locator('#proxyList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'false');
      assert.equal(await first.locator('strong').textContent(), 'proxy');
      assert.equal(await first.locator('small').textContent(), 'no proxy is set.');
      assert.equal(await first.locator('.proxy-state').textContent(), 'off');
      const second = page.locator('#proxyList li').nth(1);
      assert.equal(await second.getAttribute('data-warn'), 'false');
      assert.equal(await second.locator('strong').textContent(), 'setup script');
      assert.equal(await second.locator('small').textContent(), 'no setup script is set.');
      assert.equal(await second.locator('.proxy-state').textContent(), 'none');
      const third = page.locator('#proxyList li').nth(2);
      assert.equal(await third.getAttribute('data-warn'), 'false');
      assert.equal(await third.locator('strong').textContent(), 'bypass list');
      assert.equal(await third.locator('small').textContent(), 'names that skip the proxy: *.local.');
      assert.equal(await third.locator('.proxy-state').textContent(), '*.local');

      await page.locator('#proxyCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth proxy'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth proxy\nno proxy is set on this PC\./);
      assert.match(await page.locator('#toast').textContent(), /Proxy summary copied/);
      assert.equal(await page.evaluate(() => window.__proxyCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#proxyCard');
        const list = box('#proxyList');
        const firmware = document.querySelector('#firmwareCard');
        const proxy = document.querySelector('#proxyCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterFirmware: Boolean(firmware.compareDocumentPosition(proxy) & follows),
          beforeRelease: Boolean(proxy.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: proxy card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: proxy card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: proxy list leaves the card`);
      assert.equal(layout.afterFirmware, true, `${viewport.width}: proxy card is not after the firmware card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: proxy card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__proxyMode = 'warn'; });
        await page.locator('#proxyLoad').click();
        await page.waitForFunction(() => /a setup script is set/.test(document.querySelector('#proxyState')?.textContent || ''));
        assert.equal(await page.locator('#proxyCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#proxyState').textContent(), PROXY_WARN.summary);
        assert.equal(await page.locator('#proxyProxy').textContent(), 'on');
        assert.equal(await page.locator('#proxyScript').textContent(), 'set');
        assert.equal(await page.locator('#proxyBypass').textContent(), '*.local;<local>');
        assert.equal(await page.locator('#proxyStatus').textContent(), 'check');
        assert.equal(await page.locator('#proxyList li').first().getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#proxyList li').first().locator('.proxy-state').textContent(), 'on');
        assert.equal(await page.locator('#proxyList li').nth(1).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#proxyList li').nth(1).locator('.proxy-state').textContent(), 'set');

        await page.evaluate(() => { window.__proxyFail = true; });
        await page.locator('#proxyLoad').click();
        await page.waitForFunction(() => /did not return the proxy settings/.test(document.querySelector('#proxyState')?.textContent || ''));
        assert.equal(await page.locator('#proxyDetail').textContent(), 'the proxy settings could not be read. nothing was changed.');
        assert.equal(await page.locator('#proxyList').isHidden(), true);
        assert.equal(await page.locator('#proxyCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the proxy settings/i);
        assert.equal(await page.evaluate(() => window.__proxyCalls), 3);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
