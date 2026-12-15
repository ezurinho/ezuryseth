'use strict';

// Round 63 end to end in the real page with a stubbed Electron bridge: the
// saved passes summary strip, the recent pass rows and the saved pass dialog
// open, copy, close with Escape, the close button and the backdrop, and an
// empty history hides the whole block.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const GB = 1024 * 1024 * 1024;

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

function historyRows() {
  return [
    {
      id: 'a', date: new Date(Date.now() - 9 * 86400000).toISOString(),
      profileName: 'Standard optimization', freedBytes: 734003200, deletedFiles: 1240,
      failedFiles: 2, durationMs: 8400, status: 'ok',
    },
    {
      id: 'b', date: new Date(Date.now() - 20 * 86400000).toISOString(),
      profileName: 'Standard optimization', freedBytes: 125829120, deletedFiles: 300,
      failedFiles: 0, durationMs: 5000, status: 'warn',
    },
  ];
}

function stubBridge() {
  return ({ rows }) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = null;
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: false, version: '1.40.3' }),
      getPrefs: () => ok({ remindDays: 7 }),
      savePrefs: () => ok({}),
      getSmokeTweak: () => Promise.resolve(null),
      getBattery: () => ok({
        available: true, error: false, state: 'On battery', detail: 'Full charge is 90%.',
        percent: 82, health: 90, cycles: 120, minutes: 130,
      }),
      getBatteryReport: () => ok({ available: true, health: 91, history: [] }),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * GB, free: 200 * GB, freePercent: 40 }),
      getHistory: () => ok(rows),
      copyText: (text) => { window.__copied = text; return ok(null); },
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

test('saved passes summary, recent rows and the pass dialog work end to end', { timeout: 90000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(stubBridge(), { rows: historyRows() });
    await page.goto(url, { waitUntil: 'domcontentloaded' });

    // ---- Summary strip: two saved passes, all-time total, average and compare ----
    await page.waitForSelector('#passAverages:not([hidden])');
    assert.equal(await page.locator('#passAvgCount').textContent(), '2');
    assert.equal(await page.locator('#passAvgTotal').textContent(), '820 MB');
    assert.equal(await page.locator('#passAvgValue').textContent(), '410 MB');
    assert.equal(await page.locator('#passAvgDelta').textContent(), '71% above average');

    // ---- Recent pass rows: newest first, clickable, lowercase and tabular ----
    await page.waitForSelector('#passRecent:not([hidden])');
    const rows = page.locator('#passRecentList .pass-recent-row');
    assert.equal(await rows.count(), 2);
    assert.match(await rows.nth(0).textContent(), /700 MB/);
    assert.equal(await rows.nth(0).getAttribute('data-status'), 'ok');
    assert.match(await rows.nth(1).textContent(), /120 MB/);
    assert.equal(await rows.nth(1).getAttribute('data-status'), 'warn');

    // ---- Open the first saved pass: facts, line, copy ----
    await rows.nth(0).click();
    await page.waitForSelector('#passDetail[open]');
    assert.equal(await page.locator('#passDetailTitle').textContent(), 'Clean pass');
    const facts = await page.locator('#passDetailFacts dt').allTextContents();
    assert.deepEqual(facts, ['when', 'profile', 'status', 'freed', 'files deleted', 'files in use', 'duration']);
    const values = await page.locator('#passDetailFacts dd').allTextContents();
    assert.equal(values[1], 'Standard optimization');
    assert.equal(values[2], 'ok');
    assert.equal(values[3], '700 MB');
    assert.equal(values[4], '1,240');
    assert.equal(values[5], '2');
    assert.match(values[6], /^8\.4 s$/);
    const line = await page.locator('#passDetailLine').textContent();
    assert.match(line, /^Saved pass .* · Standard optimization · 700 MB freed · 1,240 files · 2 in use · ok$/);
    assert.doesNotMatch(line, /C:\\|Users\\/i);
    assert.equal(await page.locator('#passDetailClose').evaluate((el) => el === document.activeElement), true);

    await page.locator('#passDetailCopy').click();
    await page.waitForFunction(() => document.querySelector('#passDetailCopy').textContent === 'copied');
    assert.equal(await page.evaluate(() => window.__copied), line);
    assert.equal(await page.locator('#toast').textContent(), 'Saved pass line copied.');

    // ---- Escape closes the dialog and returns focus to the row ----
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#passDetail').open);
    assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('#passRecentList .pass-recent-row')), true);

    // ---- Second pass (warning row): close button closes and returns focus ----
    await rows.nth(1).click();
    await page.waitForSelector('#passDetail[open]');
    assert.equal(await page.locator('#passDetailTitle').textContent(), 'Finished with warnings');
    assert.equal(await page.locator('#passDetailFacts dd').nth(3).textContent(), '120 MB');
    assert.equal(await page.locator('#passDetailCopy').textContent(), 'copy line');
    await page.locator('#passDetailClose').click();
    await page.waitForFunction(() => !document.querySelector('#passDetail').open);

    // ---- Backdrop click closes the dialog ----
    await rows.nth(0).click();
    await page.waitForSelector('#passDetail[open]');
    await page.evaluate(() => {
      document.querySelector('#passDetail').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForFunction(() => !document.querySelector('#passDetail').open);

    // ---- Layout and style contract at 1366 ----
    const box = await page.evaluate(() => {
      const rect = document.querySelector('#passAverages').getBoundingClientRect();
      const row = document.querySelector('#passRecentList .pass-recent-row');
      const style = getComputedStyle(row);
      return {
        inside: rect.left >= 0 && rect.right <= window.innerWidth + 1 && rect.height > 0,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        rowLower: style.textTransform,
        rowNumeric: style.fontVariantNumeric,
        rowTransition: style.transitionDuration,
      };
    });
    assert.equal(box.inside, true, 'the summary strip stays inside the viewport');
    assert.equal(box.overflow, 0, 'no sideways scroll');
    assert.equal(box.rowLower, 'lowercase');
    assert.match(box.rowNumeric, /tabular-nums/);
    assert.match(box.rowTransition, /0\.16s/);

    // ---- Reduced motion turns the row transition off ----
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await page.evaluate(() => {
      const style = getComputedStyle(document.querySelector('#passRecentList .pass-recent-row'));
      return { duration: style.transitionDuration, property: style.transitionProperty };
    });
    assert.ok(reduced.property === 'none' || parseFloat(reduced.duration) === 0,
      `reduced motion keeps a transition (${reduced.property} ${reduced.duration})`);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // ---- Empty history hides the summary strip and the recent rows ----
    const empty = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const emptyErrors = [];
    empty.on('pageerror', (error) => emptyErrors.push(error.message));
    await empty.addInitScript(stubBridge(), { rows: [] });
    await empty.goto(url, { waitUntil: 'domcontentloaded' });
    await empty.waitForFunction(() => document.querySelector('#passWeek')?.dataset.state === 'empty');
    assert.equal(await empty.locator('#passAverages').isHidden(), true);
    assert.equal(await empty.locator('#passRecent').isHidden(), true);
    assert.equal(await empty.locator('#passRecentList .pass-recent-row').count(), 0);
    assert.deepEqual(emptyErrors, []);
    await empty.close();

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
