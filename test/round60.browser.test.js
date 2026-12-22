'use strict';

// Round 60 end to end in the real page with a stubbed Electron bridge:
// the RGB skin moves its hue and stops under reduced motion, the update pill
// opens a popover with the short changelog and its action, and Save report
// downloads one plain-text file.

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
  window.__calls = [];
  const empty = () => Promise.resolve({ ok: true, data: {} });
  const ok = (data) => Promise.resolve({ ok: true, data });
  window.fps = new Proxy({
    getInfo: () => ok({ isAdmin: true, version: '1.40.3' }),
    getUpdateState: () => ok({
      state: 'available', version: '1.41.0', currentVersion: '1.40.3',
      percent: 0, message: 'Version 1.41.0 is available.',
      notes: 'Panel opens dark · Faster start',
      notesList: ['Panel opens dark', 'Faster start', 'Smaller installer'],
      canCheck: false, canDownload: true, canInstall: false,
    }),
    checkForUpdates: () => { window.__calls.push('checkForUpdates'); return ok({}); },
    downloadUpdate: () => { window.__calls.push('downloadUpdate'); return ok({}); },
    installUpdate: () => { window.__calls.push('installUpdate'); return ok({}); },
    getSmokeTweak: () => Promise.resolve(null),
    getDiskInfo: () => ok({ root: 'C:\\', total: 500 * GB, free: 120 * GB, freePercent: 24 }),
    getSystemAudit: () => ok({ checkedAt: '2026-12-14T10:00:00Z', items: [] }),
    getPerformanceScore: () => ok({
      score: 82, grade: 'Good', summary: 'The main parts answer quickly.',
      categories: [{ id: 'cpu', label: 'CPU', available: true, score: 82, detail: 'Ready.' }],
      checkedAt: '2026-12-14T10:00:00Z',
    }),
    getBuildSignature: () => ok({ available: false, state: 'Signature unavailable', detail: 'Read on Windows.' }),
    getReleaseHistory: () => ok({ releases: [{ version: '1.40.3', publishedAt: '2026-12-14T10:00:00Z', setup: null }] }),
    getHistory: () => ok([
      { id: 'a', date: new Date().toISOString(), profileName: 'Standard optimization', freedBytes: 734003200, deletedFiles: 1240, failedFiles: 2, durationMs: 8400, status: 'ok' },
    ]),
    copyText: () => ok({}),
    onAutoStatus: () => () => {},
    onUpdateStatus: (callback) => {
      setTimeout(() => callback({
        state: 'available', version: '1.41.0', currentVersion: '1.40.3',
        percent: 0, message: 'Version 1.41.0 is available.',
        notes: 'Panel opens dark · Faster start',
        notesList: ['Panel opens dark', 'Faster start', 'Smaller installer'],
        canCheck: false, canDownload: true, canInstall: false,
      }), 0);
      return () => {};
    },
    window: { minimize() {}, toggleMaximize() {}, close() {}, onState: () => () => {} },
  }, {
    get(target, key) { return key in target ? target[key] : empty; },
  });
}

test('rgb skin, update popover and save report work end to end', { timeout: 90000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(stubBridge);
    await page.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#updatePillLabel')?.textContent === 'v1.41.0 ready');

    // ---- RGB skin ----
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    await page.click('#themeToggle');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'rgb');
    const anim = await page.evaluate(() => ({
      name: getComputedStyle(document.documentElement).animationName,
      icon: getComputedStyle(document.querySelector('.theme-icon-rgb')).display,
      hue: getComputedStyle(document.documentElement).getPropertyValue('--lime').trim(),
    }));
    assert.ok(anim.name.includes('ez-rgb-hue'), `hue animation is not running: ${anim.name}`);
    assert.equal(anim.icon, 'block');
    const colors = await page.evaluate(async () => {
      const read = () => getComputedStyle(document.querySelector('.brand-title')).color;
      const a = read();
      await new Promise((resolve) => setTimeout(resolve, 900));
      const b = read();
      return { a, b };
    });
    assert.notEqual(colors.a, colors.b, `the rgb hue did not move: ${colors.a} -> ${colors.b}`);
    // reduce motion freezes the hue and stops the animation
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const frozen = await page.evaluate(async () => {
      const style = getComputedStyle(document.documentElement);
      const a = style.getPropertyValue('--lime').trim();
      await new Promise((resolve) => setTimeout(resolve, 500));
      const b = getComputedStyle(document.documentElement).getPropertyValue('--lime').trim();
      return { name: getComputedStyle(document.documentElement).animationName, a, b };
    });
    assert.ok(frozen.name === 'none', `reduced motion still animates: ${frozen.name}`);
    assert.equal(frozen.a, frozen.b, 'reduced motion froze the hue on one value');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.click('#themeToggle');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
    await page.click('#themeToggle');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');

    // ---- Update popover ----
    assert.equal(await page.locator('#updatePop').isVisible(), false);
    await page.click('#updatePill');
    await page.waitForSelector('#updatePop', { state: 'visible' });
    assert.equal(await page.getAttribute('#updatePill', 'aria-expanded'), 'true');
    const pop = await page.evaluate(() => ({
      status: document.querySelector('#updatePopStatus').textContent,
      bullets: [...document.querySelectorAll('#updatePopNotes li')].map((li) => li.textContent),
      action: document.querySelector('#updatePopAction').textContent,
      box: (() => { const r = document.querySelector('#updatePop').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })(),
      width: window.innerWidth,
    }));
    assert.match(pop.status, /1\.41\.0/);
    assert.deepEqual(pop.bullets, ['Panel opens dark', 'Faster start', 'Smaller installer']);
    assert.equal(pop.action, 'download');
    assert.ok(pop.box.left >= 0 && pop.box.right <= pop.width, `popover leaves the viewport: ${JSON.stringify(pop.box)}`);
    await page.click('#updatePopAction');
    await page.waitForFunction(() => window.__calls.includes('downloadUpdate'));
    // outside click closes it
    await page.mouse.click(20, 300);
    await page.waitForSelector('#updatePop', { state: 'hidden' });
    assert.equal(await page.getAttribute('#updatePill', 'aria-expanded'), 'false');
    // Escape closes it and returns focus to the pill
    await page.click('#updatePill');
    await page.waitForSelector('#updatePop', { state: 'visible' });
    await page.keyboard.press('Escape');
    await page.waitForSelector('#updatePop', { state: 'hidden' });
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'updatePill');
    // The close button works too
    await page.click('#updatePill');
    await page.waitForSelector('#updatePop', { state: 'visible' });
    await page.click('#updatePopClose');
    await page.waitForSelector('#updatePop', { state: 'hidden' });

    // ---- Save report ----
    const downloadPromise = page.waitForEvent('download');
    await page.click('#saveReport');
    const download = await downloadPromise;
    assert.match(download.suggestedFilename(), /^ezuryseth-report-\d{4}-\d{2}-\d{2}\.txt$/);
    const file = await download.path();
    const text = fs.readFileSync(file, 'utf8');
    assert.match(text, /^Ezuryseth report\nVersion: 1\.40\.3/);
    assert.match(text, /Last pass\n/);
    assert.match(text, /Saved runs\n/);
    assert.ok(text.includes('700 MB freed'), 'the report carries the saved run');
    assert.equal(errors.length, 0, `page errors: ${errors.join('; ')}`);
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
});
