'use strict';

// The advanced panel is a separate script now. This test loads the real page
// with only the Electron bridge stubbed and checks three things: the chunk is
// absent from the launch path, one open loads it once, and the startup card
// reads real marks and resource sizes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');

function serve() {
  const server = http.createServer((req, res) => {
    if (req.url === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const type = file.endsWith('.js')
      ? 'text/javascript'
      : file.endsWith('.css')
        ? 'text/css'
        : file.endsWith('.html')
          ? 'text/html'
          : 'application/octet-stream';
    res.writeHead(200, { 'content-type': type });
    res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function stubBridge() {
  const empty = () => Promise.resolve({});
  window.fps = new Proxy(
    {
      getInfo: () => Promise.resolve({ ok: true, data: { isAdmin: false, version: '1.38.51' } }),
      getSmokeTweak: () => Promise.resolve(null),
      getBattery: () => Promise.resolve({ ok: true, data: { available: false, state: 'AC power' } }),
      getBatteryReport: () => Promise.resolve({ ok: false, error: 'No battery.' }),
      getBuildSignature: () => Promise.resolve({ ok: true, data: { available: true, state: 'Signed' } }),
      getReleaseHistory: () => Promise.resolve({ ok: true, data: { releases: [] } }),
      getTweakAudit: () => Promise.resolve({ ok: true, data: { total: 0, purposes: [], groups: [], items: [] } }),
      getHistory: () => Promise.resolve([]),
      onAutoStatus: () => () => {},
      onUpdateStatus: () => () => {},
      window: { minimize() {}, toggleMaximize() {}, close() {}, onState: () => () => {} },
    },
    {
      get(target, key) {
        return key in target ? target[key] : empty;
      },
    }
  );
}

test('advanced chunk stays off the launch path and loads once on open', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  const chunkRequests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('request', (request) => {
    if (request.url().endsWith('/advanced.js')) chunkRequests.push(request.url());
  });
  try {
    await page.addInitScript(stubBridge);
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#startupBudget[data-state="ready"]');

    assert.equal(chunkRequests.length, 0, 'advanced.js loaded before the panel opened');
    assert.match(await page.locator('#startupRenderer').textContent(), /^\d+ ms$/);
    assert.equal(await page.locator('#startupLazy').textContent(), 'on open');
    assert.equal(await page.locator('#startupBars .startup-bar').count(), 1);
    assert.match(await page.locator('#startupBars').getAttribute('aria-label'), /median \d+ milliseconds/i);

    // Simple is the default view; the tools panel lives in Advanced.
    await page.locator('#modeToggle').click();
    await page.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
    await page.locator('#advancedPanel summary').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
    assert.equal(chunkRequests.length, 1, 'the chunk did not load exactly once');
    assert.match(await page.locator('#startupLazy').textContent(), /^\d+ KB$/);
    assert.match(await page.locator('#startupBytes').textContent(), /^\d+ KB$/);
    assert.equal(await page.locator('#advancedPanel').getAttribute('open'), '');

    await page.locator('#advancedPanel summary').click();
    await page.locator('#advancedPanel summary').click();
    await page.waitForTimeout(300);
    assert.equal(chunkRequests.length, 1, 'a second open loaded the chunk again');
    assert.deepEqual(errors, [], `console errors: ${errors.join(' | ')}`);
  } finally {
    await browser.close();
    server.close();
  }
});
