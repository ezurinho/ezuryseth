'use strict';

// Round 115 end to end in the real page with a stubbed Electron bridge: the
// Wi-Fi profiles card shows the saved networks, names the security type and
// the connection mode, copies a plain summary, handles the warn, clean,
// unknown, empty and error paths and stays inside the PC health card at 1920,
// 1440 and 390 px.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const { buildWifiReport } = require('../src/wifi-profiles');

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

const WIFI_REAL = buildWifiReport({
  profiles: [
    { name: 'HomeNet', auto: true, auth: ['wpa3-personal'], ciphers: ['gcmp-256', 'gcmp', 'ccmp'] },
    { name: 'Cafe5G', auto: false, auth: ['wpa3-personal'], ciphers: ['ccmp'] },
  ],
});

const WIFI_CLEAN = buildWifiReport({
  profiles: [
    { name: 'HomeNet', auto: true, auth: ['wpa3-personal'], ciphers: ['ccmp'] },
    { name: 'Office', auto: true, auth: ['wpa2-enterprise'], ciphers: ['ccmp'] },
    { name: 'Studio-5G', auto: false, auth: ['wpa2-personal'], ciphers: ['ccmp'] },
  ],
});

const WIFI_WARN = buildWifiReport({
  profiles: [
    { name: 'HomeNet', auto: true, auth: ['wpa3-personal'], ciphers: ['ccmp'] },
    { name: 'Old Router', auto: false, auth: ['open'], ciphers: ['wep'] },
    { name: 'Coffee Shop', auto: true, auth: ['open'], ciphers: ['none'] },
    { name: 'Cabin', auto: false, auth: ['wpa-personal'], ciphers: ['tkip'] },
  ],
});

const WIFI_UNKNOWN = buildWifiReport({
  profiles: [
    { name: 'HomeNet', auto: true, auth: ['wpa3-personal'], ciphers: ['ccmp'] },
    { name: 'Mystery', auto: true, auth: [], ciphers: [] },
  ],
});

const WIFI_EMPTY = buildWifiReport({ profiles: [] });

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__wifiCalls = 0;
    window.__wifiFail = false;
    window.__wifiMode = 'real';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.100.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getWifiProfiles: () => {
        window.__wifiCalls += 1;
        if (window.__wifiFail) return Promise.resolve({ ok: false, error: 'Windows did not return the saved Wi-Fi profiles.' });
        const data = payload[window.__wifiMode] || payload.real;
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

test('the Wi-Fi profiles card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = {
      real: WIFI_REAL,
      clean: WIFI_CLEAN,
      warn: WIFI_WARN,
      unknown: WIFI_UNKNOWN,
      empty: WIFI_EMPTY,
    };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#wifiLoad');
      assert.equal(await page.locator('#wifiState').textContent(), 'not read yet');
      assert.equal(await page.locator('#wifiList').isHidden(), true);
      assert.equal(await page.locator('#wifiCopy').isDisabled(), true);
      assert.equal(await page.locator('#wifiSaved').textContent(), '\u2014');
      assert.equal(await page.locator('#wifiSecure').textContent(), '\u2014');
      assert.equal(await page.locator('#wifiWeak').textContent(), '\u2014');
      assert.equal(await page.locator('#wifiAuto').textContent(), '\u2014');
      assert.equal(await page.locator('#wifiLoad').textContent(), 'check wi-fi');
      assert.equal(await page.locator('#wifiCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#wifiCard').getAttribute('data-tone'), 'ok');

      await page.locator('#wifiLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#wifiList li').length === 2);
      assert.equal(await page.locator('#wifiLoad').textContent(), 'check again');
      assert.equal(await page.locator('#wifiCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#wifiCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#wifiState').textContent(), WIFI_REAL.summary);
      assert.equal(await page.locator('#wifiDetail').textContent(), WIFI_REAL.detail);
      assert.equal(await page.locator('#wifiSaved').textContent(), '2');
      assert.equal(await page.locator('#wifiSecure').textContent(), '2');
      assert.equal(await page.locator('#wifiWeak').textContent(), '0');
      assert.equal(await page.locator('#wifiAuto').textContent(), '1');
      assert.equal(await page.locator('#wifiList').isVisible(), true);
      assert.equal(await page.locator('#wifiCopy').isDisabled(), false);
      const first = page.locator('#wifiList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'false');
      assert.equal(await first.locator('strong').textContent(), 'Cafe5G');
      assert.equal(await first.locator('small').textContent(), 'wpa3-personal \u00b7 connects manually.');
      assert.equal(await first.locator('.wifi-state').textContent(), 'secure');
      const second = page.locator('#wifiList li').nth(1);
      assert.equal(await second.locator('strong').textContent(), 'HomeNet');
      assert.equal(await second.locator('small').textContent(), 'wpa3-personal \u00b7 connects automatically.');
      assert.equal(await second.locator('.wifi-state').textContent(), 'secure');

      await page.locator('#wifiCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth wi-fi profiles'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth wi-fi profiles\n2 saved networks \u00b7 2 secure/);
      assert.match(await page.locator('#toast').textContent(), /Wi-Fi summary copied/);
      assert.equal(await page.evaluate(() => window.__wifiCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#wifiCard');
        const list = box('#wifiList');
        const featuresCard = document.querySelector('#featuresCard');
        const wifiCard = document.querySelector('#wifiCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          card,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterFeatures: Boolean(featuresCard.compareDocumentPosition(wifiCard) & follows),
          beforeRelease: Boolean(wifiCard.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: wifi card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: wifi card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: wifi list leaves the card`);
      assert.equal(layout.afterFeatures, true, `${viewport.width}: wifi card is not after the features card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: wifi card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__wifiMode = 'clean'; });
        await page.locator('#wifiLoad').click();
        await page.waitForFunction(() => /3 saved networks/.test(document.querySelector('#wifiState')?.textContent || ''));
        assert.equal(await page.locator('#wifiCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#wifiState').textContent(), WIFI_CLEAN.summary);
        assert.equal(await page.locator('#wifiSaved').textContent(), '3');
        assert.equal(await page.locator('#wifiSecure').textContent(), '3');
        assert.equal(await page.locator('#wifiWeak').textContent(), '0');
        assert.equal(await page.locator('#wifiAuto').textContent(), '2');
        assert.equal(await page.locator('#wifiList li').count(), 3);
        assert.equal(await page.locator('#wifiList li').first().locator('strong').textContent(), 'HomeNet');
        assert.equal(await page.locator('#wifiList li').first().getAttribute('data-warn'), 'false');

        await page.evaluate(() => { window.__wifiMode = 'warn'; });
        await page.locator('#wifiLoad').click();
        await page.waitForFunction(() => /4 saved networks/.test(document.querySelector('#wifiState')?.textContent || ''));
        assert.equal(await page.locator('#wifiCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#wifiState').textContent(), WIFI_WARN.summary);
        assert.equal(await page.locator('#wifiSaved').textContent(), '4');
        assert.equal(await page.locator('#wifiSecure').textContent(), '1');
        assert.equal(await page.locator('#wifiWeak').textContent(), '3');
        assert.equal(await page.locator('#wifiAuto').textContent(), '2');
        assert.equal(await page.locator('#wifiList li').count(), 4);
        const open = page.locator('#wifiList li').first();
        assert.equal(await open.getAttribute('data-warn'), 'true');
        assert.equal(await open.locator('strong').textContent(), 'Coffee Shop');
        assert.equal(await open.locator('small').textContent(), 'open \u00b7 no password \u00b7 connects automatically.');
        assert.equal(await open.locator('.wifi-state').textContent(), 'open');
        const wep = page.locator('#wifiList li').nth(1);
        assert.equal(await wep.locator('strong').textContent(), 'Old Router');
        assert.equal(await wep.locator('small').textContent(), 'wep \u00b7 old and broken \u00b7 connects manually.');
        assert.equal(await wep.locator('.wifi-state').textContent(), 'wep');
        const old = page.locator('#wifiList li').nth(2);
        assert.equal(await old.locator('strong').textContent(), 'Cabin');
        assert.equal(await old.locator('small').textContent(), 'old wpa \u00b7 uses tkip \u00b7 connects manually.');
        assert.equal(await old.locator('.wifi-state').textContent(), 'old wpa');
        const secure = page.locator('#wifiList li').nth(3);
        assert.equal(await secure.locator('strong').textContent(), 'HomeNet');
        assert.equal(await secure.getAttribute('data-warn'), 'false');

        await page.evaluate(() => { window.__wifiMode = 'unknown'; });
        await page.locator('#wifiLoad').click();
        await page.waitForFunction(() => /1 unknown/.test(document.querySelector('#wifiState')?.textContent || ''));
        assert.equal(await page.locator('#wifiCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#wifiState').textContent(), WIFI_UNKNOWN.summary);
        assert.equal(await page.locator('#wifiSaved').textContent(), '2');
        assert.equal(await page.locator('#wifiSecure').textContent(), '1');
        assert.equal(await page.locator('#wifiWeak').textContent(), '0');
        assert.equal(await page.locator('#wifiAuto').textContent(), '2');
        assert.equal(await page.locator('#wifiList li').count(), 2);
        const unknown = page.locator('#wifiList li').first();
        assert.equal(await unknown.locator('strong').textContent(), 'Mystery');
        assert.equal(await unknown.locator('.wifi-state').textContent(), 'unknown');
        assert.equal(await unknown.getAttribute('data-warn'), 'false');

        await page.evaluate(() => { window.__wifiMode = 'empty'; });
        await page.locator('#wifiLoad').click();
        await page.waitForFunction(() => /no saved Wi-Fi network was found/.test(document.querySelector('#wifiState')?.textContent || ''));
        assert.equal(await page.locator('#wifiCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#wifiState').textContent(), 'no saved Wi-Fi network was found.');
        assert.equal(await page.locator('#wifiSaved').textContent(), '0');
        assert.equal(await page.locator('#wifiSecure').textContent(), '0');
        assert.equal(await page.locator('#wifiWeak').textContent(), '0');
        assert.equal(await page.locator('#wifiAuto').textContent(), '0');
        assert.equal(await page.locator('#wifiList').isHidden(), true);
        assert.equal(await page.locator('#wifiCopy').isDisabled(), false);

        await page.evaluate(() => { window.__wifiFail = true; });
        await page.locator('#wifiLoad').click();
        await page.waitForFunction(() => /did not return the saved Wi-Fi profiles/.test(document.querySelector('#wifiState')?.textContent || ''));
        assert.equal(await page.locator('#wifiDetail').textContent(), 'the saved Wi-Fi profiles could not be read. nothing was changed.');
        assert.equal(await page.locator('#wifiList').isHidden(), true);
        assert.equal(await page.locator('#wifiCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the saved Wi-Fi profiles/i);
        assert.equal(await page.evaluate(() => window.__wifiCalls), 6);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
