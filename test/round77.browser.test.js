'use strict';

// Round 77 end to end in the real page with a stubbed Electron bridge: the
// Simple/Advanced switch in the title bar (Simple by default, remembered
// across a reload) and the update pill that only shows when a newer release
// really exists.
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

// The update state travels as an argument to addInitScript: a closure over
// the outer function is not serialized into the page.
function stubBridge() {
  return (updateState) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.53.0' }),
      getPrefs: () => ok({ keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getSmokeTweak: () => Promise.resolve(null),
      getUpdateState: () => ok(updateState),
      getHistory: () => ok([]),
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

const UP_TO_DATE = {
  state: 'up-to-date', currentVersion: '1.53.0', version: '1.53.0', percent: 0,
  message: 'This build is current.', notes: '', notesList: [],
  canCheck: true, canDownload: false, canInstall: false,
};
const AVAILABLE = {
  state: 'available', currentVersion: '1.53.0', version: '1.53.0', percent: 0,
  message: 'Version 1.53.0 is available.',
  notes: 'Ports summary line · Simple and Advanced views',
  notesList: ['Ports summary line', 'Simple and Advanced views'],
  canCheck: false, canDownload: true, canInstall: false,
};
const FAILED = {
  state: 'error', currentVersion: '1.53.0', message: 'Could not check for a newer build.',
  notes: '', notesList: [], canCheck: true, canDownload: false, canInstall: false,
};
const DOWNLOADED = {
  state: 'downloaded', currentVersion: '1.53.0', version: '1.53.0', percent: 100,
  message: 'Update downloaded. Restart to install it.',
  notes: 'Ports summary line', notesList: ['Ports summary line'],
  canCheck: false, canDownload: false, canInstall: true,
};

test('the Simple/Advanced switch hides the tools panel by default and remembers the choice', { timeout: 120000 }, async () => {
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
      await page.addInitScript(stubBridge(), UP_TO_DATE);
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#modeToggle');

      // Simple is the default: the cleanup pass shows, the tools panel does not.
      assert.equal(await page.evaluate(() => document.documentElement.dataset.mode), 'simple');
      assert.equal(await page.locator('#modeToggle').textContent(), 'advanced');
      assert.equal(await page.locator('#modeToggle').getAttribute('aria-pressed'), 'false');
      assert.equal(await page.locator('#simplePrimary').isVisible(), true);
      assert.equal(await page.locator('#advancedPanel').isVisible(), false);
      assert.equal(await page.evaluate(() => localStorage.getItem('ezuryseth-mode')), null);

      await page.locator('#modeToggle').click();
      await page.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
      assert.equal(await page.locator('#modeToggle').textContent(), 'simple');
      assert.equal(await page.locator('#modeToggle').getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('#advancedPanel').isVisible(), true);
      assert.equal(await page.evaluate(() => localStorage.getItem('ezuryseth-mode')), 'advanced');

      // The choice survives a reload.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#modeToggle');
      assert.equal(await page.evaluate(() => document.documentElement.dataset.mode), 'advanced');
      assert.equal(await page.locator('#modeToggle').textContent(), 'simple');
      assert.equal(await page.locator('#advancedPanel').isVisible(), true);

      await page.locator('#modeToggle').click();
      await page.waitForFunction(() => document.documentElement.dataset.mode === 'simple');
      assert.equal(await page.locator('#advancedPanel').isVisible(), false);
      assert.equal(await page.evaluate(() => localStorage.getItem('ezuryseth-mode')), 'simple');

      const box = await page.evaluate(() => {
        const toggle = document.querySelector('#modeToggle').getBoundingClientRect();
        const right = document.querySelector('.titlebar-right').getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          left: toggle.left, right: toggle.right, width: window.innerWidth,
          barLeft: right.left,
        };
      });
      assert.ok(box.left >= 0 && box.right <= box.width, `${viewport.width}: mode switch inside the window`);
      assert.ok(box.overflow <= 0, `${viewport.width}: sideways scroll ${box.overflow}`);
      assert.deepEqual(errors, [], `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test('the update pill shows only when a newer release exists', { timeout: 120000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;

    // Up to date: the pill is hidden, no update control is visible.
    const current = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await current.addInitScript(stubBridge(), UP_TO_DATE);
    await current.goto(url, { waitUntil: 'domcontentloaded' });
    await current.waitForFunction(() => document.querySelector('#updatePillLabel')?.textContent === 'up to date');
    assert.equal(await current.locator('#updatePill').isVisible(), false);
    await current.close();

    // A failed check: still hidden, no "retry update" pill.
    const failed = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await failed.addInitScript(stubBridge(), FAILED);
    await failed.goto(url, { waitUntil: 'domcontentloaded' });
    await failed.waitForFunction(() => document.querySelector('#updatePill')?.dataset.state === 'error');
    assert.equal(await failed.locator('#updatePill').isVisible(), false);
    await failed.close();

    // A real newer release: the pill shows with the short changelog.
    const newer = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await newer.addInitScript(stubBridge(), AVAILABLE);
    await newer.goto(url, { waitUntil: 'domcontentloaded' });
    await newer.waitForFunction(() => document.querySelector('#updatePillLabel')?.textContent === 'v1.53.0 ready');
    assert.equal(await newer.locator('#updatePill').isVisible(), true);
    assert.equal(await newer.locator('#updatePill').getAttribute('title'), 'Ports summary line');
    await newer.locator('#updatePill').click();
    await newer.waitForSelector('#updatePop:not([hidden])');
    const pop = await newer.evaluate(() => ({
      status: document.querySelector('#updatePopStatus').textContent,
      bullets: [...document.querySelectorAll('#updatePopNotes li')].map((item) => item.textContent),
      action: document.querySelector('#updatePopAction').textContent,
    }));
    assert.equal(pop.status, 'Version 1.53.0 is available.');
    assert.deepEqual(pop.bullets, ['Ports summary line', 'Simple and Advanced views']);
    assert.equal(pop.action, 'download');
    const openSteps = await newer.evaluate(() => ({
      hidden: document.querySelector('#updateSteps').hidden,
      steps: [...document.querySelectorAll('#updateSteps li')].map((li) => `${li.dataset.step}:${li.dataset.state}`),
    }));
    assert.equal(openSteps.hidden, false);
    assert.deepEqual(openSteps.steps, ['download:now', 'verify:todo', 'ready:todo', 'restart:todo']);
    await newer.close();

    // Downloaded: the pill stays visible and asks for the restart.
    const ready = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await ready.addInitScript(stubBridge(), DOWNLOADED);
    await ready.goto(url, { waitUntil: 'domcontentloaded' });
    await ready.waitForFunction(() => document.querySelector('#updatePillLabel')?.textContent === 'restart to update');
    assert.equal(await ready.locator('#updatePill').isVisible(), true);
    const readySteps = await ready.evaluate(() => ({
      hidden: document.querySelector('#updateSteps').hidden,
      steps: [...document.querySelectorAll('#updateSteps li')].map((li) => `${li.dataset.step}:${li.dataset.state}`),
    }));
    assert.equal(readySteps.hidden, false);
    assert.deepEqual(readySteps.steps, ['download:done', 'verify:done', 'ready:done', 'restart:now']);
    await ready.close();
  } finally {
    await browser.close();
    server.close();
  }
});
