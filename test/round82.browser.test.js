'use strict';

// Round 82 end to end in the real page with a stubbed Electron bridge:
// watched ports can be pinned from a row, kept in prefs, shown as chips with
// their live state, and a later scan that opens or closes a watched port
// raises a toast. Restored watch lists come back after a reload.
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

function stubBridge(options = {}) {
  const defaults = [
    { address: '0.0.0.0', port: 445, pid: 4, process: 'System', exposed: true, scope: 'exposed' },
    { address: '127.0.0.1', port: 3000, pid: 4321, process: 'node', exposed: false, scope: 'loopback' },
    { address: '0.0.0.0', port: 27036, pid: 9012, process: 'steam', exposed: true, scope: 'exposed' },
    { address: '0.0.0.0', port: 8080, pid: 9012, process: 'steam', exposed: true, scope: 'exposed' },
  ];
  const prefs = { portWatch: Array.isArray(options.initialPrefs?.portWatch) ? [...options.initialPrefs.portWatch] : [] };
  let ports = options.ports ? options.ports.slice() : defaults.slice();
  const ok = (data) => Promise.resolve({ ok: true, data });
  window.__savedPrefs = [];
  window.__setPorts = (list) => { ports = list.map((item) => ({ ...item })); };
  window.__defaultPorts = defaults.map((item) => ({ ...item }));
  window.addEventListener('error', (event) => (window.__thrown = (window.__thrown || []).concat(String(event.message || ''))));
  window.fps = new Proxy({
    getInfo: () => ok({ isAdmin: true, version: '1.54.1' }),
    getPrefs: () => ok(JSON.parse(JSON.stringify(prefs))),
    savePrefs: (patch) => {
      window.__savedPrefs.push(JSON.parse(JSON.stringify(patch)));
      if (patch && Array.isArray(patch.portWatch)) prefs.portWatch = [...patch.portWatch];
      return ok(prefs);
    },
    getSmokeTweak: () => Promise.resolve(null),
    getUpdateState: () => ok({
      state: 'up-to-date', currentVersion: '1.54.1', version: '1.54.1', percent: 0,
      message: 'This build is current.', notes: '', notesList: [],
      canCheck: true, canDownload: false, canInstall: false,
    }),
    getListeningPorts: () => ok({
      available: true, readable: true, count: ports.length,
      exposed: ports.filter((p) => p.exposed).length,
      loopback: ports.filter((p) => !p.exposed).length,
      processes: ports.length, truncated: false,
      detail: `${ports.length} listening ports.`,
      ports: ports.map((item) => ({ ...item })),
    }),
    copyText: () => ok(null),
    getBattery: () => ok({ available: true, percent: 82, health: 90, cycles: 1, minutes: 130 }),
    getPerformanceScore: () => ok({
      score: 83, grade: 'Good', summary: 'Ready.',
      categories: [{ id: 'cpu', label: 'CPU', available: true, score: 83, detail: 'Ready.' }],
      checkedAt: new Date().toISOString(),
    }),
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
}

async function openAdvanced(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#modeToggle');
  await page.locator('#modeToggle').click();
  await page.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
  await page.locator('#advancedPanel summary').click();
  await page.waitForSelector('#advancedPanel[open] #portsScan');
  await page.waitForFunction(() => /^(\d+ KB|—)$/.test(document.querySelector('#startupLazy')?.textContent || '') || document.querySelector('#startupLazy')?.textContent === '');
}

const waitToast = (page, text) => page.waitForFunction(
  (wanted) => (document.querySelector('#toast')?.textContent || '') === wanted,
  text
);

test('watched ports pin, persist, and announce opened and closed ports', { timeout: 200000 }, async () => {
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
      await page.addInitScript(stubBridge, {});
      await openAdvanced(page, url);
      assert.equal(await page.locator('#portsWatch').isHidden(), true, 'no watch chips before pinning');

      await page.locator('#portsScan').click();
      await page.waitForSelector('#portsList .port-row');
      const watch3000 = page.locator('#portsList .port-watch[data-watch="3000"]');
      assert.equal(await watch3000.textContent(), 'watch');
      assert.equal(await watch3000.getAttribute('aria-pressed'), 'false');

      await watch3000.click();
      await waitToast(page, 'Watching port 3000. You get a notice when it opens or closes.');
      await page.locator('#portsList .port-watch[data-watch="27036"]').click();
      await waitToast(page, 'Watching port 27036. You get a notice when it opens or closes.');
      await page.waitForSelector('#portsWatch .port-watch-chip');
      const pinned = await page.evaluate(() => ({
        chips: [...document.querySelectorAll('#portsWatch .port-watch-chip')].map((chip) => ({
          port: chip.dataset.watchPort,
          open: chip.dataset.open,
          text: chip.querySelector('.port-chip')?.textContent,
        })),
        saved: window.__savedPrefs[window.__savedPrefs.length - 1],
        pressed: document.querySelector('#portsList .port-watch[data-watch="3000"]')?.getAttribute('aria-pressed'),
        label: document.querySelector('#portsList .port-watch[data-watch="3000"]')?.textContent,
        hidden: document.querySelector('#portsWatch')?.hidden,
      }));
      assert.deepEqual(pinned.chips, [
        { port: '3000', open: '1', text: 'watching :3000 · open (node)' },
        { port: '27036', open: '1', text: 'watching :27036 · open (steam)' },
      ]);
      assert.deepEqual(pinned.saved, { portWatch: [3000, 27036] });
      assert.equal(pinned.pressed, 'true');
      assert.equal(pinned.label, 'watching');
      assert.equal(pinned.hidden, false);

      // Next scan: 3000 is gone, 27036 stays. Only the closed port is announced.
      await page.evaluate(() => {
        const keep = window.__defaultPorts.filter((item) => item.port !== 3000);
        window.__setPorts(keep);
      });
      await page.locator('#portsScan').click();
      await waitToast(page, 'Watched port 3000 closed.');
      await page.waitForSelector('#portsWatch .port-watch-chip[data-watch-port="3000"][data-open="0"]');
      assert.equal(await page.locator('#portsWatch .port-watch-chip[data-watch-port="3000"] .port-chip').textContent(), 'watching :3000 · closed');
      assert.equal(await page.locator('#portsWatch .port-watch-chip[data-watch-port="27036"]').getAttribute('data-open'), '1');

      // Third scan: 3000 is back (node). Opened notice.
      await page.evaluate(() => window.__setPorts(window.__defaultPorts));
      await page.locator('#portsScan').click();
      await waitToast(page, 'Watched port 3000 opened (node).');
      await page.waitForSelector('#portsWatch .port-watch-chip[data-watch-port="3000"][data-open="1"]');

      const box = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        bar: (() => { const el = document.querySelector('#portsWatch'); const r = el?.getBoundingClientRect(); return r ? r.right : 0; })(),
        width: window.innerWidth,
      }));
      assert.ok(box.overflow <= 0, `${viewport.width}: sideways scroll ${box.overflow}`);
      assert.ok(box.bar <= box.width + 1, `${viewport.width}: watch bar leaves the frame`);

      // Removing from the chip saves the shorter list.
      await page.locator('#portsWatch .port-watch-toggle[data-watch-off="3000"]').click();
      await waitToast(page, 'Stopped watching port 3000.');
      await page.waitForFunction(() => document.querySelectorAll('#portsWatch .port-watch-chip').length === 1);
      const reduced = await page.evaluate(() => ({
        saved: window.__savedPrefs[window.__savedPrefs.length - 1],
        chip: document.querySelector('#portsWatch .port-chip')?.textContent,
        row: document.querySelector('#portsList .port-watch[data-watch="3000"]')?.textContent || 'not-listed',
      }));
      assert.deepEqual(reduced.saved, { portWatch: [27036] });
      assert.equal(reduced.chip, 'watching :27036 · open (steam)');
      assert.deepEqual(errors, [], `${viewport.width}: page errors`);
      await page.close();
    }

    // A stored watch list comes back on the next start.
    const restored = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await restored.addInitScript(stubBridge, { initialPrefs: { portWatch: [27036, 9999] } });
    await openAdvanced(restored, url);
    await restored.locator('#portsScan').click();
    await restored.waitForSelector('#portsWatch .port-watch-chip');
    const chips = await restored.evaluate(() => [...document.querySelectorAll('#portsWatch .port-watch-chip')].map((chip) => chip.querySelector('.port-chip')?.textContent));
    assert.deepEqual(chips, ['watching :9999 · closed', 'watching :27036 · open (steam)']);
    await restored.close();
  } finally {
    await browser.close();
    server.close();
  }
});
