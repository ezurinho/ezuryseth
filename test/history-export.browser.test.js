'use strict';

// The History card is a renderer UI. This serves the real page, stubs only the
// Electron bridge, seeds two runs and presses the visible export button in
// headless Chromium.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const runs = [
  {
    date: '2026-12-12T10:00:00.000Z',
    profileName: '=SUM(A1)',
    freedBytes: 2048,
    deletedFiles: 3,
    durationMs: 1500,
    status: 'warn',
  },
  {
    date: '2026-12-11T09:00:00.000Z',
    profileName: 'Weekly pass',
    freedBytes: 4096,
    deletedFiles: 7,
    durationMs: 2200,
  },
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

test('the run history exports from the real page', { timeout: 60000 }, async () => {
  const server = await serve();
  let browser = null;
  try {
    browser = await chromium.launch({
      timeout: 30000,
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    });
    const page = await browser.newPage({ acceptDownloads: true });
    await page.addInitScript((entries) => {
      const empty = () => Promise.resolve({});
      window.fps = new Proxy({
        getInfo: () => Promise.resolve({ ok: true, data: { isAdmin: false, version: 'test' } }),
        getHistory: () => Promise.resolve({ ok: true, data: entries }),
        getSmokeTweak: () => Promise.resolve(null),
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
    }, runs);
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    // History is read when the reader opens Advanced. Open it the same way,
    // then show the detailed section that holds the card.
    await page.evaluate(() => {
      const panel = document.querySelector('#advancedPanel');
      panel.open = true;
      panel.dispatchEvent(new Event('toggle'));
    });
    await page.waitForFunction(
      () => document.querySelectorAll('#historyList .history-item').length === 2
    );

    assert.equal(await page.locator('#historyList .history-item').count(), 2);
    assert.equal(await page.locator('#exportHistory').isEnabled(), true);
    // The card lives inside the advanced panel: a user who opens it can see
    // and press the button, so the test presses it the same way.
    assert.equal(await page.locator('#exportHistory').isVisible(), true);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#exportHistory').click(),
    ]);
    const text = fs.readFileSync(await download.path(), 'utf8');
    assert.equal(download.suggestedFilename(), 'ezuryseth-history.csv');
    assert.match(text, /^"when","summary","freed_bytes","deleted_files","duration_ms","status"/);
    assert.match(text, /"2026-12-12T10:00:00.000Z","'=SUM\(A1\)","2048","3","1500","warn"/);
    assert.match(text, /"2026-12-11T09:00:00.000Z","Weekly pass","4096","7","2200","ok"/);

    await page.waitForSelector('#toast.is-visible');
    assert.match(await page.locator('#toast').textContent(), /history saved · 2 runs/);
  } finally {
    if (browser) await browser.close();
    server.close();
  }
});
