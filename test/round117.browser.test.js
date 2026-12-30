'use strict';

// Round 117 end to end in the real page with a stubbed Electron bridge: the
// repo agent row shows the saved line, runs one cycle, paints the blocked
// warning, handles the error paths, keeps the ink and rose colors in dark and
// light and stays inside the PC health card at 1920, 1440 and 390 px.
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

const STATUS_READY = {
  hit_rate: 1,
  wins: 2,
  tries: 2,
  per_kind: { refresh_test_cache: { wins: 2, losses: 0, tries: 2, rate: 0.75, last: '2026-12-29T21:30:00.000Z' } },
  blocked: [],
  last: {
    ts: '2026-12-29T21:30:00.000Z',
    kind: 'refresh_test_cache',
    context: 'npm test',
    score: 0.5,
    ok: true,
    detail: 'npm test: 868 pass · 4 skipped · 0 fail (872 tests)',
  },
  history_count: 2,
  valid: true,
  exists: true,
  memory_path: '.agent/memory.json',
  report_line: 'agent: refresh the test cache · hit rate 100% (2/2) · 0 blocked',
};

const STATUS_BLOCKED = {
  hit_rate: 0.5,
  wins: 1,
  tries: 2,
  per_kind: { refresh_renders: { wins: 1, losses: 1, tries: 2, rate: 0.5, last: '2026-12-29T21:10:00.000Z' } },
  blocked: [{ kind: 'refresh_renders', context: 'docs/renders', failures: 2, since: '2026-12-29T21:00:00.000Z' }],
  last: {
    ts: '2026-12-29T21:10:00.000Z',
    kind: 'refresh_renders',
    context: 'docs/renders',
    score: 0.2375,
    ok: false,
    detail: 'render-pages failed (exit 1): browser closed',
  },
  history_count: 2,
  valid: true,
  exists: true,
  memory_path: '.agent/memory.json',
  report_line: 'agent: rebuild the page renders · hit rate 50% (1/2) · 1 blocked',
};

const REPORT_RUN = {
  chosen: { id: 'refresh_test_cache:npm test', kind: 'refresh_test_cache', context: 'npm test', title: 'refresh the test cache' },
  result: { ok: true, changed: true, detail: 'npm test: 868 pass · 4 skipped · 0 fail (872 tests)' },
  memory: { hit_rate: 1, wins: 2, tries: 2, per_kind: {}, blocked: [] },
  report_line: 'agent: refresh the test cache · hit rate 100% (2/2) · 0 blocked',
};

function stubBridge(_payload) {
  return (data) => {
    const ok = (value) => Promise.resolve({ ok: true, data: value });
    window.__agentMode = 'ready';
    window.__agentCalls = 0;
    window.__agentRuns = 0;
    window.__agentFailStatus = false;
    window.__agentFailRun = false;
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.103.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      getAgentStatus: () => {
        window.__agentCalls += 1;
        if (window.__agentFailStatus) return Promise.resolve({ ok: false, error: 'The agent memory could not be read.' });
        return ok(JSON.parse(JSON.stringify(data[window.__agentMode] || data.ready)));
      },
      runAgent: () => {
        window.__agentRuns += 1;
        if (window.__agentFailRun) return Promise.resolve({ ok: false, error: 'The repo agent CLI is not in this build.' });
        return ok(JSON.parse(JSON.stringify(data.run)));
      },
      copyText: () => ok(null),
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

function contrast(colorA, colorB) {
  const parse = (value) => (value.match(/\d+/g) || []).slice(0, 3).map(Number);
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (rgb) => 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
  const a = luminance(parse(colorA));
  const b = luminance(parse(colorB));
  const light = Math.max(a, b);
  const dark = Math.min(a, b);
  return (light + 0.05) / (dark + 0.05);
}

test('the repo agent row reads, runs, warns and keeps its colors at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { ready: STATUS_READY, blocked: STATUS_BLOCKED, run: REPORT_RUN };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForFunction(() => /^agent: refresh the test cache/.test(document.querySelector('#agentLine')?.textContent || ''));
      assert.equal(await page.locator('#agentLine').textContent(), STATUS_READY.report_line);
      assert.equal(await page.locator('#agentRow').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#agentRow').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#agentRun').textContent(), 'run');
      assert.equal(await page.locator('#agentRun').isDisabled(), false);
      assert.equal(await page.evaluate(() => window.__agentCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const row = box('#agentRow');
        const line = box('#agentLine');
        const button = box('#agentRun');
        const release = document.querySelector('#releaseCard');
        const rowEl = document.querySelector('#agentRow');
        const recommendations = document.querySelector('#scoreRecommendations');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          row,
          line,
          button,
          rowInside: inside(row, health),
          lineInside: inside(line, row),
          buttonInside: inside(button, row),
          afterRelease: Boolean(release.compareDocumentPosition(rowEl) & follows),
          beforeRecommendations: Boolean(rowEl.compareDocumentPosition(recommendations) & follows),
          darkBg: getComputedStyle(rowEl).backgroundColor,
          darkColor: getComputedStyle(document.querySelector('#agentLine')).color,
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.row.left >= 0 && layout.row.right <= viewport.width + 1, `${viewport.width}: agent row leaves the frame`);
      assert.equal(layout.rowInside, true, `${viewport.width}: agent row leaves the PC health card`);
      assert.equal(layout.lineInside, true, `${viewport.width}: agent line leaves the row`);
      assert.equal(layout.buttonInside, true, `${viewport.width}: agent button leaves the row`);
      assert.equal(layout.afterRelease, true, `${viewport.width}: agent row is not after the build history card`);
      assert.equal(layout.beforeRecommendations, true, `${viewport.width}: agent row is not before the recommendations`);
      assert.equal(layout.darkBg, 'rgb(27, 31, 42)', `${viewport.width}: dark row background`);
      assert.equal(layout.darkColor, 'rgb(241, 242, 246)', `${viewport.width}: dark line color`);
      assert.ok(contrast(layout.darkBg, layout.darkColor) >= 7, `${viewport.width}: dark contrast`);
      if (viewport.width === 390) {
        assert.ok(layout.line.width <= layout.row.width, 'the line wraps inside the row on a phone');
      }

      await page.locator('#agentRun').click();
      await page.waitForFunction(() => /Agent: npm test: 868 pass/.test(document.querySelector('#toast')?.textContent || ''));
      assert.equal(await page.evaluate(() => window.__agentRuns), 1);
      assert.equal(await page.locator('#agentLine').textContent(), REPORT_RUN.report_line);
      assert.equal(await page.locator('#agentRun').textContent(), 'run');
      assert.equal(await page.locator('#agentRun').isDisabled(), false);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__agentMode = 'blocked'; });
        await page.evaluate(() => window.loadAgentStatus());
        await page.waitForFunction(() => /1 blocked/.test(document.querySelector('#agentLine')?.textContent || ''));
        assert.equal(await page.locator('#agentLine').textContent(), STATUS_BLOCKED.report_line);
        assert.equal(await page.locator('#agentRow').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#agentRow').getAttribute('data-state'), 'ready');

        const light = await page.evaluate(() => {
          document.documentElement.dataset.theme = 'light';
          const row = document.querySelector('#agentRow');
          const line = document.querySelector('#agentLine');
          return {
            bg: getComputedStyle(row).backgroundColor,
            color: getComputedStyle(line).color,
            warnColor: getComputedStyle(line).color,
          };
        });
        assert.equal(light.bg, 'rgb(250, 248, 252)', 'light row background');
        assert.equal(light.warnColor, 'rgb(143, 93, 0)', 'light warn line color');
        assert.ok(contrast(light.bg, light.color) >= 4.5, 'light warn contrast');

        await page.evaluate(() => { window.__agentMode = 'ready'; });
        await page.evaluate(() => window.loadAgentStatus());
        await page.waitForFunction(() => /hit rate 100%/.test(document.querySelector('#agentLine')?.textContent || ''));
        const lightOk = await page.evaluate(() => {
          const row = document.querySelector('#agentRow');
          const line = document.querySelector('#agentLine');
          return { bg: getComputedStyle(row).backgroundColor, color: getComputedStyle(line).color };
        });
        assert.equal(lightOk.bg, 'rgb(250, 248, 252)');
        assert.equal(lightOk.color, 'rgb(29, 26, 35)');
        assert.ok(contrast(lightOk.bg, lightOk.color) >= 7, 'light ok contrast');
        await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });

        await page.evaluate(() => { window.__agentFailStatus = true; });
        await page.evaluate(() => window.loadAgentStatus());
        await page.waitForFunction(() => /could not be read/.test(document.querySelector('#agentLine')?.textContent || ''));
        assert.equal(await page.locator('#agentLine').textContent(), 'agent: the repo memory could not be read.');
        assert.equal(await page.locator('#agentRow').getAttribute('data-state'), 'idle');
        assert.equal(await page.locator('#agentRow').getAttribute('data-tone'), 'ok');

        await page.evaluate(() => { window.__agentFailStatus = false; window.__agentMode = 'ready'; });
        await page.evaluate(() => window.loadAgentStatus());
        await page.waitForFunction(() => /hit rate 100%/.test(document.querySelector('#agentLine')?.textContent || ''));
        await page.evaluate(() => { window.__agentFailRun = true; });
        await page.locator('#agentRun').click();
        await page.waitForFunction(() => /not in this build/.test(document.querySelector('#toast')?.textContent || ''));
        assert.equal(await page.locator('#agentLine').textContent(), 'agent: the cycle could not run.');
        assert.equal(await page.locator('#agentRun').textContent(), 'run');
        assert.equal(await page.locator('#agentRun').isDisabled(), false);
        assert.equal(await page.evaluate(() => window.__agentRuns), 2);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
