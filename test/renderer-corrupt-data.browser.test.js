'use strict';

// A stored history can be old, hand-edited or half written. The card and the
// export must survive it, and a full-width formula must stay text.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const KEY = 'ezuryseth.elevationHistory.v1';
// The first entry is the corrupt one: no timestamp, plus a full-width equals
// that Excel reads as a formula. The second one is healthy.
const rows = [
  null,
  { at: 'not a date', result: 'failed', reason: '＝cmd|calc' },
  { at: 1765500000000, result: 'failed', reason: 'Access is denied' },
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

test('a corrupt entry does not break the elevation card or its export', { timeout: 60000 }, async () => {
  const server = await serve();
  let browser = null;
  try {
    browser = await chromium.launch({
      timeout: 30000,
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    });
    const page = await browser.newPage({ acceptDownloads: true });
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

    // The null is gone, the bad date says so, and nothing prints Invalid Date.
    const items = page.locator('#elevationHistoryRows li');
    assert.equal(await items.count(), 2);
    const first = await items.first().textContent();
    assert.match(first, /unknown date · failed/);
    assert.doesNotMatch(await page.locator('#elevationHistoryRows').textContent(), /Invalid Date|undefined/);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#exportElevationHistory'),
    ]);
    const csv = fs.readFileSync(await download.path(), 'utf8');
    // The corrupt date is empty, not 1970, and the full-width formula is text.
    assert.match(csv, /^"when","result","reason"/);
    assert.match(csv, /^"","failed","'＝cmd\|calc"$/m);
    assert.doesNotMatch(csv, /Invalid Date/);

    // The click says what it wrote: a download alone is silent.
    await page.waitForSelector('#toast.is-visible');
    assert.match(await page.locator('#toast').textContent(), /elevation history saved · 2 attempts/);
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
