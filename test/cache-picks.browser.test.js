'use strict';

// The real page with the Electron bridge stubbed: the browser cache picks show
// one chip per browser, a click saves the change, and a saved pick comes back
// after a reload.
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
  return (prefs) => {
    window.__prefs = { ...prefs };
    window.__savedPrefs = [];
    const empty = () => Promise.resolve({ ok: true, data: null });
    window.fps = new Proxy({
      getPrefs: () => Promise.resolve({ ok: true, data: window.__prefs }),
      savePrefs: (patch) => {
        window.__savedPrefs.push(patch);
        window.__prefs = { ...window.__prefs, ...patch };
        return Promise.resolve({ ok: true, data: window.__prefs });
      },
      window: { minimize() {}, toggleMaximize() {}, close() {}, onState: () => () => {} },
      onAutoStatus: () => () => {},
      onUpdateStatus: () => () => {},
    }, {
      get(target, key) {
        if (key in target) return target[key];
        return empty;
      },
    });
  };
}

test('the browser cache picks save a change and come back after a reload', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await page.addInitScript(stubBridge(), { cachePicks: { Chrome: true, Edge: true, Brave: true, Firefox: true } });
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    // The picks live in the confirmation dialog, so the user sees them before
    // the pass runs.
    await page.evaluate(() => document.querySelector('#quickDialog').showModal());
    await page.waitForSelector('#cachePicks', { state: 'visible' });

    const boxes = await page.locator('#cachePicks [data-cache-pick]').count();
    assert.equal(boxes, 4, 'one chip per browser');
    const initial = await page.locator('#cachePicks input').evaluateAll((list) => list.map((i) => i.checked));
    assert.deepEqual(initial, [true, true, true, true], 'every browser starts on');
    assert.equal(await page.locator('#cachePicksNote').textContent(),
      'Every browser cache is cleared in the pass.');

    await page.locator('#cachePicks [data-cache-pick="Chrome"]').uncheck();
    await page.waitForFunction(() => document.querySelector('#cachePicksNote').textContent
      === '1 browser keeps its cache in the pass.');
    const saved = await page.evaluate(() => window.__savedPrefs);
    assert.deepEqual(saved, [{ cachePicks: { Chrome: false, Edge: true, Brave: true, Firefox: true } }]);

    // Reload with the saved pick: the page reads it from the bridge.
    await page.addInitScript(stubBridge(), { cachePicks: { Chrome: false, Edge: true, Brave: true, Firefox: true } });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#cachePicks [data-cache-pick="Chrome"]').checked === false);
    const after = await page.locator('#cachePicks input').evaluateAll((list) => list.map((i) => i.checked));
    assert.deepEqual(after, [false, true, true, true], 'the saved pick is kept on the next start');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true,
      'the cache picks do not add a sideways scrollbar');
  } finally {
    await browser.close();
    server.close();
  }
});
