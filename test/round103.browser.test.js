'use strict';

// Round 103 end to end in the real page with a stubbed Electron bridge: the
// network card shows the active adapter, the address, the DNS servers, the
// network profile and the Wi-Fi state, copies a plain summary, handles the
// warn, offline and error paths and stays inside the PC health card at 1920,
// 1440 and 390 px.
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

const NETWORK_WIFI = {
  available: true,
  readable: true,
  connected: true,
  tone: 'ok',
  stats: { adapter: 'Wi-Fi', speed: '866.7 Mbps', address: '192.168.1.24', gateway: '192.168.1.1' },
  rows: [
    { id: 'adapter', label: 'adapter', detail: 'wi-fi · Realtek 8821CE Wireless LAN 802.11ac PCI-E NIC · up.', state: '866.7 Mbps', warn: false },
    { id: 'address', label: 'address', detail: '192.168.1.24/24 · set by the router.', state: 'dhcp', warn: false },
    { id: 'dns', label: 'dns', detail: 'the servers that turn names into addresses.', state: '192.168.1.1, 1.1.1.1', warn: false },
    { id: 'profile', label: 'network profile', detail: 'private network · other devices on this network can see this pc.', state: 'private', warn: false },
    { id: 'wifi', label: 'wi-fi', detail: 'connected to HomeNet · signal 78%.', state: '78%', warn: false },
  ],
  summary: 'wi-fi · 866.7 Mbps · 192.168.1.24 · gateway 192.168.1.1 · dns 192.168.1.1, 1.1.1.1.',
  detail: 'read from the Windows network settings · read-only. nothing is changed.',
  text: 'Ezuryseth network\nwi-fi · 866.7 Mbps · 192.168.1.24 · gateway 192.168.1.1 · dns 192.168.1.1, 1.1.1.1.\nread from the Windows network settings · read-only. nothing is changed.\nadapter · wi-fi · Realtek 8821CE Wireless LAN 802.11ac PCI-E NIC · up. · 866.7 Mbps\naddress · 192.168.1.24/24 · set by the router. · dhcp\ndns · the servers that turn names into addresses. · 192.168.1.1, 1.1.1.1\nnetwork profile · private network · other devices on this network can see this pc. · private\nwi-fi · connected to HomeNet · signal 78%. · 78%',
};

const NETWORK_WEAK = {
  available: true,
  readable: true,
  connected: true,
  tone: 'warn',
  stats: { adapter: 'Wi-Fi', speed: '65 Mbps', address: '192.168.1.24', gateway: '192.168.1.1' },
  rows: [
    { id: 'adapter', label: 'adapter', detail: 'wi-fi · Realtek 8821CE Wireless LAN 802.11ac PCI-E NIC · up.', state: '65 Mbps', warn: false },
    { id: 'address', label: 'address', detail: '192.168.1.24/24 · set by the router.', state: 'dhcp', warn: false },
    { id: 'dns', label: 'dns', detail: 'the servers that turn names into addresses.', state: '192.168.1.1', warn: false },
    { id: 'profile', label: 'network profile', detail: 'public network · this pc is hidden from other devices.', state: 'public', warn: false },
    { id: 'wifi', label: 'wi-fi', detail: 'connected to HomeNet · signal 28% (weak).', state: '28%', warn: true },
  ],
  summary: 'wi-fi · 65 Mbps · 192.168.1.24 · gateway 192.168.1.1 · dns 192.168.1.1 · signal 28% (weak).',
  detail: 'read from the Windows network settings · read-only. nothing is changed.',
  text: 'Ezuryseth network\nwi-fi · 65 Mbps · 192.168.1.24 · gateway 192.168.1.1 · dns 192.168.1.1 · signal 28% (weak).\nread from the Windows network settings · read-only. nothing is changed.\nadapter · wi-fi · Realtek 8821CE Wireless LAN 802.11ac PCI-E NIC · up. · 65 Mbps\naddress · 192.168.1.24/24 · set by the router. · dhcp\ndns · the servers that turn names into addresses. · 192.168.1.1\nnetwork profile · public network · this pc is hidden from other devices. · public\nwi-fi · connected to HomeNet · signal 28% (weak). · 28%',
};

const NETWORK_OFFLINE = {
  available: true,
  readable: true,
  connected: false,
  tone: 'warn',
  stats: { adapter: '—', speed: '—', address: '—', gateway: '—' },
  rows: [
    { id: 'connection', label: 'connection', detail: 'no adapter has a default route. check the cable, the wi-fi or the router.', state: 'off', warn: true },
  ],
  summary: 'no network connection was found.',
  detail: 'read from the Windows network settings · read-only. nothing is changed.',
  text: 'Ezuryseth network\nno network connection was found.\nread from the Windows network settings · read-only. nothing is changed.\nconnection · no adapter has a default route. check the cable, the wi-fi or the router. · off',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__networkCalls = 0;
    window.__networkFail = false;
    window.__networkMode = 'wifi';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.84.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getNetworkInfo: () => {
        window.__networkCalls += 1;
        if (window.__networkFail) return Promise.resolve({ ok: false, error: 'Windows did not return the network settings.' });
        const data = payload[window.__networkMode] || payload.wifi;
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

test('the network card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { wifi: NETWORK_WIFI, weak: NETWORK_WEAK, offline: NETWORK_OFFLINE };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#networkLoad');
      assert.equal(await page.locator('#networkState').textContent(), 'not read yet');
      assert.equal(await page.locator('#networkList').isHidden(), true);
      assert.equal(await page.locator('#networkCopy').isDisabled(), true);
      assert.equal(await page.locator('#networkAdapter').textContent(), '—');
      assert.equal(await page.locator('#networkSpeed').textContent(), '—');
      assert.equal(await page.locator('#networkAddress').textContent(), '—');
      assert.equal(await page.locator('#networkGateway').textContent(), '—');
      assert.equal(await page.locator('#networkLoad').textContent(), 'check network');
      assert.equal(await page.locator('#networkCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#networkCard').getAttribute('data-tone'), 'ok');

      await page.locator('#networkLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#networkList li').length === 5);
      assert.equal(await page.locator('#networkLoad').textContent(), 'check again');
      assert.equal(await page.locator('#networkCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#networkCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#networkState').textContent(), NETWORK_WIFI.summary);
      assert.equal(await page.locator('#networkDetail').textContent(), NETWORK_WIFI.detail);
      assert.equal(await page.locator('#networkAdapter').textContent(), 'Wi-Fi');
      assert.equal(await page.locator('#networkSpeed').textContent(), '866.7 Mbps');
      assert.equal(await page.locator('#networkAddress').textContent(), '192.168.1.24');
      assert.equal(await page.locator('#networkGateway').textContent(), '192.168.1.1');
      assert.equal(await page.locator('#networkList').isVisible(), true);
      assert.equal(await page.locator('#networkCopy').isDisabled(), false);
      const first = page.locator('#networkList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'false');
      assert.equal(await first.locator('strong').textContent(), 'adapter');
      assert.equal(await first.locator('small').textContent(), 'wi-fi · Realtek 8821CE Wireless LAN 802.11ac PCI-E NIC · up.');
      assert.equal(await first.locator('.network-state').textContent(), '866.7 Mbps');
      const second = page.locator('#networkList li').nth(1);
      assert.equal(await second.locator('strong').textContent(), 'address');
      assert.equal(await second.locator('small').textContent(), '192.168.1.24/24 · set by the router.');
      assert.equal(await second.locator('.network-state').textContent(), 'dhcp');
      const third = page.locator('#networkList li').nth(2);
      assert.equal(await third.locator('strong').textContent(), 'dns');
      assert.equal(await third.locator('small').textContent(), 'the servers that turn names into addresses.');
      assert.equal(await third.locator('.network-state').textContent(), '192.168.1.1, 1.1.1.1');
      const fourth = page.locator('#networkList li').nth(3);
      assert.equal(await fourth.locator('strong').textContent(), 'network profile');
      assert.equal(await fourth.locator('small').textContent(), 'private network · other devices on this network can see this pc.');
      assert.equal(await fourth.locator('.network-state').textContent(), 'private');
      const fifth = page.locator('#networkList li').nth(4);
      assert.equal(await fifth.getAttribute('data-warn'), 'false');
      assert.equal(await fifth.locator('strong').textContent(), 'wi-fi');
      assert.equal(await fifth.locator('small').textContent(), 'connected to HomeNet · signal 78%.');
      assert.equal(await fifth.locator('.network-state').textContent(), '78%');

      await page.locator('#networkCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth network'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth network\nwi-fi · 866\.7 Mbps · 192\.168\.1\.24/);
      assert.match(await page.locator('#toast').textContent(), /Network summary copied/);
      assert.equal(await page.evaluate(() => window.__networkCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#networkCard');
        const list = box('#networkList');
        const proxy = document.querySelector('#proxyCard');
        const network = document.querySelector('#networkCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterProxy: Boolean(proxy.compareDocumentPosition(network) & follows),
          beforeRelease: Boolean(network.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: network card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: network card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: network list leaves the card`);
      assert.equal(layout.afterProxy, true, `${viewport.width}: network card is not after the proxy card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: network card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__networkMode = 'weak'; });
        await page.locator('#networkLoad').click();
        await page.waitForFunction(() => /signal 28% \(weak\)/.test(document.querySelector('#networkState')?.textContent || ''));
        assert.equal(await page.locator('#networkCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#networkState').textContent(), NETWORK_WEAK.summary);
        assert.equal(await page.locator('#networkSpeed').textContent(), '65 Mbps');
        assert.equal(await page.locator('#networkList li').nth(3).locator('.network-state').textContent(), 'public');
        assert.equal(await page.locator('#networkList li').nth(4).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#networkList li').nth(4).locator('.network-state').textContent(), '28%');

        await page.evaluate(() => { window.__networkMode = 'offline'; });
        await page.locator('#networkLoad').click();
        await page.waitForFunction(() => /no network connection was found/.test(document.querySelector('#networkState')?.textContent || ''));
        assert.equal(await page.locator('#networkCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#networkAdapter').textContent(), '—');
        assert.equal(await page.locator('#networkSpeed').textContent(), '—');
        assert.equal(await page.locator('#networkAddress').textContent(), '—');
        assert.equal(await page.locator('#networkGateway').textContent(), '—');
        assert.equal(await page.locator('#networkList li').count(), 1);
        assert.equal(await page.locator('#networkList li').first().getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#networkList li').first().locator('strong').textContent(), 'connection');
        assert.equal(await page.locator('#networkList li').first().locator('.network-state').textContent(), 'off');

        await page.evaluate(() => { window.__networkFail = true; });
        await page.locator('#networkLoad').click();
        await page.waitForFunction(() => /did not return the network settings/.test(document.querySelector('#networkState')?.textContent || ''));
        assert.equal(await page.locator('#networkDetail').textContent(), 'the network settings could not be read. nothing was changed.');
        assert.equal(await page.locator('#networkList').isHidden(), true);
        assert.equal(await page.locator('#networkCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the network settings/i);
        assert.equal(await page.evaluate(() => window.__networkCalls), 4);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
