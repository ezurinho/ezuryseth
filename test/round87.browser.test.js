'use strict';

// Round 87 end to end in the real page with a stubbed Electron bridge: the
// stability card shows restarts, blue screens and recent errors and copies a
// plain summary; the Windows boot card shows the last five starts as bars.
// Both cards stay inside the frame at 1920, 1440 and 390 px.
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
  return () => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__stabilityCalls = 0;
    window.__bootCalls = 0;
    window.__stabilityFail = false;
    window.__bootFail = false;
    window.__bootEmpty = false;
    window.__stability = {
      restarts: [
        { at: '2026-12-18T21:14:00.000Z', code: '0x0000009f', powerButton: false },
        { at: '2026-12-10T10:00:00.000Z', code: '', powerButton: true },
      ],
      bugchecks: [
        { at: '2026-12-18T21:14:00.000Z', code: '0x0000009f' },
        { at: '2026-12-01T08:00:00.000Z', code: '0x000000d1' },
      ],
      errors: { total: 5, capped: false, sources: [{ source: 'Devices-AccessBroker', count: 2 }] },
      summary: '2 unexpected restarts in the last 30 days · last: Dec 18, 9:14 PM · 2 blue screens (0x0000009f).',
      detail: '5 system errors in the last 7 days · top: Devices-AccessBroker (2), Dhcp-Client (1), Service Control Manager (1).',
      events: [
        { at: '2026-12-18T21:14:00.000Z', when: 'Dec 18, 9:14 PM', label: 'unexpected restart · blue screen 0x0000009f' },
        { at: '2026-12-10T10:00:00.000Z', when: 'Dec 10, 10:00 AM', label: 'unexpected restart · power button held' },
        { at: '2026-12-01T08:00:00.000Z', when: 'Dec 1, 8:00 AM', label: 'blue screen 0x000000d1' },
      ],
      text: 'Ezuryseth stability check\n2 unexpected restarts in the last 30 days · last: Dec 18, 9:14 PM · 2 blue screens (0x0000009f).\n5 system errors in the last 7 days · top: Devices-AccessBroker (2), Dhcp-Client (1), Service Control Manager (1).',
      tone: 'warn',
    };
    window.__boots = {
      boots: [
        { at: '2026-10-20T20:00:36.473Z', bootMs: 64747, mainMs: 9747, postMs: 55000, startupApps: 9, degraded: true, label: '1 min 5 s', short: '1m 5s' },
        { at: '2026-10-19T20:03:33.855Z', bootMs: 44470, mainMs: 8970, postMs: 35500, startupApps: 9, degraded: true, label: '44 s', short: '44s' },
        { at: '2026-10-19T03:20:39.648Z', bootMs: 142709, mainMs: 108109, postMs: 34600, startupApps: 16, degraded: false, label: '2 min 23 s', short: '2m 23s' },
      ],
      summary: {
        tone: 'warn',
        title: 'last boot: 1 min 5 s',
        detail: 'last record Oct 20 · average 1 min 24 s over 3 boots · slowest 2 min 23 s · Windows flagged 2 of 3 as slow.',
        hint: 'slow starts: review startup apps in Advanced.',
      },
      stats: { last: '1 min 5 s', average: '1 min 24 s', slowest: '2 min 23 s', flags: '2 of 3' },
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.66.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getStability: () => {
        window.__stabilityCalls += 1;
        if (window.__stabilityFail) return Promise.resolve({ ok: false, error: 'Windows did not return the stability history.' });
        return ok(JSON.parse(JSON.stringify(window.__stability)));
      },
      getBootTimes: () => {
        window.__bootCalls += 1;
        if (window.__bootFail) return Promise.resolve({ ok: false, error: 'Windows did not return the boot history.' });
        if (window.__bootEmpty) {
          return ok({
            boots: [],
            summary: { tone: 'empty', title: 'no boot history found', detail: 'Windows writes a boot record after the next start. Check again later.', hint: '' },
            stats: { last: '—', average: '—', slowest: '—', flags: '—' },
          });
        }
        return ok(JSON.parse(JSON.stringify(window.__boots)));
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

test('stability and boot cards read, paint and copy at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge());
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#stabilityLoad');
      assert.equal(await page.locator('#stabilityState').textContent(), 'not read yet');
      assert.equal(await page.locator('#stabilityCopy').isDisabled(), true);
      assert.equal(await page.locator('#stabilityList').isHidden(), true);
      assert.equal(await page.locator('#bootState').textContent(), 'not read yet');
      assert.equal(await page.locator('#bootLast').textContent(), '—');
      assert.equal(await page.locator('#bootBars .startup-bar').count(), 0);

      // Stability: one click reads the event log and paints the summary, the
      // error line and the recent events.
      await page.locator('#stabilityLoad').click();
      await page.waitForFunction(() => /unexpected restarts/.test(document.querySelector('#stabilityState')?.textContent || ''));
      assert.equal(
        await page.locator('#stabilityState').textContent(),
        '2 unexpected restarts in the last 30 days · last: Dec 18, 9:14 PM · 2 blue screens (0x0000009f).'
      );
      assert.equal(
        await page.locator('#stabilityDetail').textContent(),
        '5 system errors in the last 7 days · top: Devices-AccessBroker (2), Dhcp-Client (1), Service Control Manager (1).'
      );
      assert.equal(await page.locator('#stabilityCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#stabilityLoad').textContent(), 'check again');
      assert.equal(await page.locator('#stabilityList').isVisible(), true);
      assert.equal(await page.locator('#stabilityList li').count(), 3);
      assert.equal(
        await page.locator('#stabilityList li').first().textContent(),
        'Dec 18, 9:14 PMunexpected restart · blue screen 0x0000009f'
      );
      assert.equal(await page.locator('#stabilityCopy').isDisabled(), false);
      await page.locator('#stabilityCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth stability check'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth stability check\n2 unexpected restarts/);
      assert.match(await page.locator('#toast').textContent(), /Stability summary copied/);
      assert.equal(await page.evaluate(() => window.__stabilityCalls), 1);

      // Boot card: one click reads the boot record and paints the bars.
      await page.locator('#bootLoad').click();
      await page.waitForFunction(() => document.querySelector('#bootState')?.textContent === 'last boot: 1 min 5 s');
      assert.equal(
        await page.locator('#bootDetail').textContent(),
        'last record Oct 20 · average 1 min 24 s over 3 boots · slowest 2 min 23 s · Windows flagged 2 of 3 as slow.'
      );
      assert.equal(await page.locator('#bootLast').textContent(), '1 min 5 s');
      assert.equal(await page.locator('#bootAverage').textContent(), '1 min 24 s');
      assert.equal(await page.locator('#bootSlowest').textContent(), '2 min 23 s');
      assert.equal(await page.locator('#bootFlags').textContent(), '2 of 3');
      assert.equal(await page.locator('#bootChartMeta').textContent(), '1 min 24 s average · 3 boots');
      assert.equal(await page.locator('#bootNote').textContent(), 'slow starts: review startup apps in Advanced.');
      assert.equal(await page.locator('#bootCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#bootLoad').textContent(), 'check again');
      assert.equal(await page.locator('#bootBars .startup-bar').count(), 3);
      assert.deepEqual(
        await page.locator('#bootBars .startup-bar b').allTextContents(),
        ['2m 23s', '44s', '1m 5s']
      );
      assert.match(
        await page.locator('#bootBars').getAttribute('aria-label'),
        /^Windows boot time by start: 2 min 23 s, 44 s, 1 min 5 s\.$/
      );
      assert.equal(await page.evaluate(() => window.__bootCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const stability = box('#stabilityCard');
        const boot = box('#bootCard');
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          stability,
          boot,
          listInside: inside(box('#stabilityList'), stability),
          barsInside: inside(box('#bootBars'), boot),
          stabilityVisible: getComputedStyle(document.querySelector('#stabilityCard')).display !== 'none',
          bootVisible: getComputedStyle(document.querySelector('#bootCard')).display !== 'none',
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.stability.left >= 0 && layout.stability.right <= viewport.width + 1, `${viewport.width}: stability card leaves frame`);
      assert.ok(layout.boot.left >= 0 && layout.boot.right <= viewport.width + 1, `${viewport.width}: boot card leaves frame`);
      assert.equal(layout.listInside, true, `${viewport.width}: stability list leaves the card`);
      assert.equal(layout.barsInside, true, `${viewport.width}: boot bars leave the card`);
      assert.equal(layout.stabilityVisible, true, `${viewport.width}: stability card is hidden`);
      assert.equal(layout.bootVisible, true, `${viewport.width}: boot card is hidden`);

      if (viewport.width === 1920) {
        // A failed read shows a plain retry line and keeps copy disabled.
        await page.evaluate(() => { window.__stabilityFail = true; });
        await page.locator('#stabilityLoad').click();
        await page.waitForFunction(() => /did not return the stability history/.test(document.querySelector('#stabilityState')?.textContent || ''));
        assert.equal(await page.locator('#stabilityCopy').isDisabled(), true);
        assert.equal(await page.locator('#stabilityList').isHidden(), true);
        assert.match(await page.locator('#toast').textContent(), /stability history/);

        // A failed boot read shows a plain retry line.
        await page.evaluate(() => { window.__bootFail = true; });
        await page.locator('#bootLoad').click();
        await page.waitForFunction(() => /did not return the boot history/.test(document.querySelector('#bootState')?.textContent || ''));
        assert.equal(await page.locator('#bootLast').textContent(), '—');

        // An empty boot log says so and keeps the placeholder bar text.
        await page.evaluate(() => { window.__bootFail = false; window.__bootEmpty = true; });
        await page.locator('#bootLoad').click();
        await page.waitForFunction(() => document.querySelector('#bootState')?.textContent === 'no boot history found');
        assert.equal(await page.locator('#bootBars .startup-bar').count(), 0);
        assert.match(await page.locator('#bootBars').textContent(), /No boot records found yet/);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
