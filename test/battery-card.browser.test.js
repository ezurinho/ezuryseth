'use strict';

// The real page, with only the Electron bridge stubbed. The battery payload is
// the same shape the main process returns from systeminformation.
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
  return (payload) => {
    const empty = () => Promise.resolve({});
    window.fps = new Proxy({
      getInfo: () => Promise.resolve({ ok: true, data: { isAdmin: false, version: 'test' } }),
      getSmokeTweak: () => Promise.resolve(null),
      getBattery: () => Promise.resolve({ ok: true, data: payload }),
      getHistory: () => Promise.resolve([]),
      onAutoStatus: () => () => {},
      onUpdateStatus: () => () => {},
      window: {
        minimize() {}, toggleMaximize() {}, close() {}, onState: () => () => {},
      },
    }, {
      get(target, key) {
        if (key in target) return target[key];
        return empty;
      },
    });
  };
}

test('battery card shows charge, health, cycles and time left at 390 px', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.addInitScript(stubBridge(), {
      available: true,
      error: false,
      state: 'On battery',
      detail: 'Full charge is 90% of the design capacity.',
      percent: 82,
      health: 90,
      cycles: 120,
      minutes: 130,
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#batteryCard[data-state="ready"]');

    assert.match(await page.locator('#batteryState').textContent(), /On battery/);
    assert.match(await page.locator('#batteryDetail').textContent(), /90% of the design capacity/);
    assert.equal(await page.locator('#batteryCharge').textContent(), '82%');
    assert.equal(await page.locator('#batteryHealth').textContent(), '90%');
    assert.equal(await page.locator('#batteryCycles').textContent(), '120');
    assert.equal(await page.locator('#batteryTime').textContent(), '2 h 10 min');

    const card = await page.locator('#batteryCard').boundingBox();
    assert.ok(card && card.width <= 390, `card is wider than the window: ${card && card.width}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await page.locator('#batteryCard').scrollIntoViewIfNeeded();
    await page.waitForTimeout(100);
    await page.locator('#batteryCard').screenshot({ path: path.join('/tmp', 'ezuryseth-battery-card-390.png') });
  } finally {
    await browser.close();
    server.close();
  }
});

test('a desktop shows AC power and no invented battery numbers', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  try {
    await page.addInitScript(stubBridge(), {
      available: false,
      error: false,
      state: 'AC power',
      detail: 'No battery detected. This PC runs on AC power.',
      percent: null,
      health: null,
      cycles: null,
      minutes: null,
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#batteryCard[data-state="unavailable"]');

    assert.match(await page.locator('#batteryState').textContent(), /AC power/);
    for (const id of ['#batteryCharge', '#batteryHealth', '#batteryCycles', '#batteryTime']) {
      assert.equal(await page.locator(id).textContent(), '—');
    }
  } finally {
    await browser.close();
    server.close();
  }
});
