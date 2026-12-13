'use strict';

// The elevation card is a renderer UI, not a DOM built by the test. This
// serves the real page, stubs only the Electron bridge, seeds history and
// presses the visible export button in Chromium.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const KEY = 'ezuryseth.elevationHistory.v1';
const rows = [
  { at: null, result: 'requested', reason: 'no date saved' },
  { at: 1765500000000, result: 'failed', reason: 'Access is denied, "quoted"' },
  { at: 1765400000000, result: 'requested', reason: 'User pressed Elevate' },
];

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

test('elevation history renders and exports from the real page', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ acceptDownloads: true });
  try {
    await page.addInitScript(() => {
      const empty = () => Promise.resolve({});
      window.fps = new Proxy({
        getInfo: () => Promise.resolve({ ok: true, data: { isAdmin: false, version: 'test' } }),
        getSmokeTweak: () => Promise.resolve(null),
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
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(rows)]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#elevationHistoryRows li');

    assert.equal(await page.locator('#elevationHistoryRows li').count(), 3);
    assert.match(await page.locator('#elevationHistoryRows li').first().textContent(), /unknown date/);
    assert.match(await page.locator('#elevationHistoryRows li').nth(1).textContent(), /failed.*Access is denied/);
    assert.match(await page.locator('#elevationHistoryRows li').nth(1).textContent(), /\((just now|\d+ (min|h|days?) ago)\)/);
    assert.equal(await page.locator('#elevationHistoryRows').textContent().then((text) => text.includes('1970')), false);
    assert.equal(await page.locator('#exportElevationHistory').isEnabled(), true);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#exportElevationHistory'),
    ]);
    const file = await download.path();
    const text = fs.readFileSync(file, 'utf8');
    assert.equal(download.suggestedFilename(), 'ezuryseth-elevation-history.csv');
    assert.match(text, /^"when","result","reason"/);
    assert.match(text, /"failed","Access is denied, ""quoted"""/);
    assert.match(text, /"requested","User pressed Elevate"/);
  } finally {
    await browser.close();
    server.close();
  }
});
