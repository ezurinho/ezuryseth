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

    // The filter is part of the card: it narrows the visible rows and the
    // export follows them, so a user never downloads rows they cannot see.
    await page.locator('#historyFilter').fill('weekly');
    assert.equal(await page.locator('#historyList .history-item').count(), 1);
    assert.equal(await page.locator('#historyFilterCount').textContent(), '1/2');
    assert.equal(await page.locator('#exportHistory').isEnabled(), true);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#exportHistory').click(),
    ]);
    const text = fs.readFileSync(await download.path(), 'utf8');
    assert.equal(download.suggestedFilename(), 'ezuryseth-history.csv');
    assert.match(text, /^"when","summary","freed_bytes","deleted_files","duration_ms","status"/);
    assert.match(text, /"2026-12-11T09:00:00.000Z","Weekly pass","4096","7","2200","ok"/);
    assert.doesNotMatch(text, /SUM\(A1\)/);

    await page.waitForSelector('#toast.is-visible');
    assert.match(await page.locator('#toast').textContent(), /history saved · 1 run of 2/);

    await page.locator('#historyFilter').fill('no such run');
    assert.equal(await page.locator('#historyList .history-item').count(), 0);
    assert.equal(await page.locator('#historyEmpty').textContent(), 'No runs match this filter.');
    assert.equal(await page.locator('#exportHistory').isDisabled(), true);

    // The filter must not push the header or the card outside a small window.
    for (const width of [1024, 1600]) {
      await page.setViewportSize({ width, height: 800 });
      const head = await page.locator('.history-head').boundingBox();
      const filter = await page.locator('.history-filter').boundingBox();
      assert.ok(head && filter, `the history card is laid out at ${width}px`);
      assert.ok(filter.y >= head.y + head.height - 1, `the filter sits under the head at ${width}px`);
      assert.ok(filter.x + filter.width <= width, `the filter fits at ${width}px`);
    }
  } finally {
    if (browser) await browser.close();
    server.close();
  }
});
