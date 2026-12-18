'use strict';

// Round 72 end to end in the real page with a stubbed Electron bridge: the
// themes panel picks dark, light and rgb directly, the rgb strip animates and
// stops under reduced motion, and the installed programs tool scans, filters,
// copies the list and stays inside the frame at desktop and phone widths.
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

function stubBridge() {
  return () => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = [];
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.44.0' }),
      getPrefs: () => ok({ keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getSmokeTweak: () => Promise.resolve(null),
      getBattery: () => ok({
        available: true, error: false, state: 'On battery', detail: 'Full charge is 90%.',
        percent: 82, health: 90, cycles: 120, minutes: 130,
      }),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * GB, free: 200 * GB, freePercent: 40 }),
      getPerformanceScore: () => ok({
        score: 83, grade: 'Good', summary: 'The main parts answer quickly.',
        categories: [{ id: 'cpu', label: 'CPU', available: true, score: 83, detail: 'Ready.' }],
        checkedAt: new Date().toISOString(),
      }),
      getHistory: () => ok([]),
      getInstalledApps: () => ok({
        available: true,
        readable: true,
        count: 3,
        sized: 2,
        totalSize: 3 * GB,
        truncated: false,
        detail: '3 programs, about 3 GB estimated.',
        apps: [
          { name: 'Big Editor', version: '4.2', publisher: 'Editor Co', installDate: '2026-04-01', size: 2 * GB },
          { name: 'Small Player', version: '1.0', publisher: 'Player Co', installDate: '', size: GB },
          { name: 'No Size Tool', version: '', publisher: '', installDate: '', size: 0 },
        ],
      }),
      copyText: (text) => { window.__copied.push(text); return ok(null); },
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

async function openAdvanced(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  // Simple is the default view; the tools panel lives in Advanced.
  await page.locator('#modeToggle').click();
  await page.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
  await page.locator('#advancedPanel summary').click();
  await page.waitForSelector('#advancedPanel[open] #installedAppsScan');
  await page.waitForSelector('#themePicks button[data-theme-pick]');
  // The tools chunk loads lazily on open; wait until its listeners are wired.
  await page.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
}

test('the themes panel picks each skin and the rgb strip moves unless motion is reduced', { timeout: 90000 }, async () => {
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
    await page.addInitScript(stubBridge());
    await openAdvanced(page, url);

    // Dark is the default and the panel names it.
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    assert.equal(await page.locator('#themeBadge').textContent(), 'dark');
    assert.equal(await page.locator('#themePicks button[data-theme-pick="dark"]').getAttribute('aria-checked'), 'true');

    // Picking rgb sets the skin, saves the choice and starts the short strip.
    await page.locator('#themePicks button[data-theme-pick="rgb"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'rgb');
    assert.equal(await page.evaluate(() => localStorage.getItem('ezuryseth-theme')), 'rgb');
    assert.equal(await page.locator('#themeBadge').textContent(), 'rgb');
    assert.equal(await page.locator('#themePicks button[data-theme-pick="rgb"]').getAttribute('aria-checked'), 'true');
    const strip = await page.evaluate(async () => {
      const track = document.querySelector('.theme-strip-track');
      const style = getComputedStyle(track);
      const before = style.transform;
      await new Promise((resolve) => setTimeout(resolve, 400));
      return { animation: style.animationName, before, after: getComputedStyle(track).transform };
    });
    assert.ok(strip.animation.includes('ez-theme-strip'), `strip animation is not running (${strip.animation})`);
    assert.notEqual(strip.before, strip.after, 'the rgb strip did not move');

    // The header toggle and the panel stay in step.
    await page.click('#themeToggle');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
    assert.equal(await page.locator('#themeBadge').textContent(), 'light');
    await page.locator('#themePicks button[data-theme-pick="dark"]').click();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    assert.equal(await page.locator('#themeToggle').getAttribute('data-theme'), 'dark');

    // Reduced motion stops the strip.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('#themePicks button[data-theme-pick="rgb"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'rgb');
    const reduced = await page.evaluate(() => getComputedStyle(document.querySelector('.theme-strip-track')).animationName);
    assert.equal(reduced, 'none');
    assert.deepEqual(errors, [], `page errors: ${errors.join('; ')}`);
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
});

test('installed programs scans, filters, copies and fits every width', { timeout: 90000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    for (const viewport of [
      { width: 1366, height: 768 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 360, height: 640 },
    ]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge());
      await openAdvanced(page, url);

      assert.equal(await page.locator('#installedAppsCopy').isDisabled(), true);
      await page.locator('#installedAppsScan').click();
      await page.waitForSelector('#installedAppsList .installed-app-row');
      assert.equal(await page.locator('#installedAppsList .installed-app-row').count(), 3);
      assert.equal(await page.locator('#installedAppsBadge').textContent(), '3 programs');
      const firstRow = page.locator('#installedAppsList .installed-app-row').first();
      assert.match(await firstRow.textContent(), /Big Editor/);
      assert.match(await firstRow.textContent(), /2 GB/);
      assert.match(await page.locator('#installedAppsStatus').textContent(), /3 programs, about 3 GB estimated\. 3 shown\. 2 of 3 carry a size\./);
      assert.match(await page.locator('#installedAppsList .installed-app-row').nth(2).textContent(), /No Size Tool/);

      // Filter narrows the rows and the status says how many of the list show.
      await page.fill('#installedAppsFilter', 'editor');
      await page.waitForFunction(() => document.querySelectorAll('#installedAppsList .installed-app-row').length === 1);
      assert.match(await page.locator('#installedAppsStatus').textContent(), /1 of 3 shown/);
      await page.fill('#installedAppsFilter', 'nothing-matches');
      await page.waitForSelector('#installedAppsList .startup-empty');
      assert.match(await page.locator('#installedAppsList').textContent(), /No program matches the filter/);

      // Copy list takes the filtered rows and stays enabled while they exist.
      await page.fill('#installedAppsFilter', 'editor');
      await page.waitForFunction(() => document.querySelectorAll('#installedAppsList .installed-app-row').length === 1);
      assert.equal(await page.locator('#installedAppsCopy').isDisabled(), false);
      await page.locator('#installedAppsCopy').click();
      await page.waitForFunction(() => window.__copied.length === 1);
      const copied = await page.evaluate(() => window.__copied[0]);
      assert.match(copied, /^ezuryseth installed programs · 1 shown/);
      assert.match(copied, /Big Editor 4\.2 · 2 GB/);

      // No sideways scroll and the rows stay inside the window.
      await page.fill('#installedAppsFilter', '');
      await page.waitForFunction(() => document.querySelectorAll('#installedAppsList .installed-app-row').length === 3);
      const box = await page.evaluate(() => {
        const row = document.querySelector('#installedAppsList .installed-app-row').getBoundingClientRect();
        const panel = document.querySelector('#themePanel').getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          rowRight: row.right,
          panelRight: panel.right,
          width: window.innerWidth,
        };
      });
      assert.ok(box.overflow <= 0, `${viewport.width}: sideways scroll ${box.overflow}`);
      assert.ok(box.rowRight <= box.width, `${viewport.width}: program row leaves the window`);
      assert.ok(box.panelRight <= box.width, `${viewport.width}: theme panel leaves the window`);
      assert.deepEqual(errors, [], `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
