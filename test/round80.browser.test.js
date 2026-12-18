'use strict';

// Round 80 end to end in the real page with a stubbed Electron bridge:
// a scanned set of ports can be saved as a named profile ("save profile"),
// the profile chip counts how many of its ports are running now, marks the
// rows, and the report button writes one plain-text report file.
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

const ALL_PORTS = [
  { address: '0.0.0.0', port: 445, pid: 4, process: 'System', exposed: true, scope: 'exposed' },
  { address: '127.0.0.1', port: 3000, pid: 4321, process: 'node', exposed: false, scope: 'loopback' },
  { address: '0.0.0.0', port: 27036, pid: 9012, process: 'steam', exposed: true, scope: 'exposed' },
  { address: '::1', port: 5432, pid: 555, process: 'postgres', exposed: false, scope: 'loopback' },
];

// Runs inside the page: the options are serialized by addInitScript, so the
// stub builds its state from the argument instead of a Node closure.
function stubBridge(options = {}) {
  const defaults = [
    { address: '0.0.0.0', port: 445, pid: 4, process: 'System', exposed: true, scope: 'exposed' },
    { address: '127.0.0.1', port: 3000, pid: 4321, process: 'node', exposed: false, scope: 'loopback' },
    { address: '0.0.0.0', port: 27036, pid: 9012, process: 'steam', exposed: true, scope: 'exposed' },
    { address: '::1', port: 5432, pid: 555, process: 'postgres', exposed: false, scope: 'loopback' },
  ];
  const ports = Array.isArray(options.ports) ? options.ports : defaults;
  const saved = JSON.parse(JSON.stringify(options.prefs || {}));
  {
    const ok = (data) => Promise.resolve({ ok: true, data });
    const current = {
      state: 'up-to-date', currentVersion: '1.52.0', version: '1.52.0', percent: 0,
      message: 'This build is current.', notes: '', notesList: [],
      canCheck: true, canDownload: false, canInstall: false,
    };
    window.__prefs = saved;
    window.__thrown = [];
    window.addEventListener('error', (event) => window.__thrown.push(String(event.message || '')));
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.52.0' }),
      getPrefs: () => ok(JSON.parse(JSON.stringify(window.__prefs))),
      savePrefs: (patch) => {
        Object.assign(window.__prefs, JSON.parse(JSON.stringify(patch)));
        return ok(JSON.parse(JSON.stringify(window.__prefs)));
      },
      getSmokeTweak: () => Promise.resolve(null),
      getUpdateState: () => ok(current),
      getListeningPorts: () => ok({
        available: true,
        readable: true,
        count: ports.length,
        exposed: ports.filter((p) => p.exposed).length,
        loopback: ports.filter((p) => !p.exposed).length,
        processes: ports.length,
        truncated: false,
        detail: `${ports.length} listening ports · ${ports.filter((p) => p.exposed).length} reachable from the network · ${ports.filter((p) => !p.exposed).length} loopback.`,
        ports: JSON.parse(JSON.stringify(ports)),
      }),
      copyText: () => ok(null),
      getBattery: () => ok({
        available: true, error: false, state: 'On battery', detail: 'Full charge is 90%.',
        percent: 82, health: 90, cycles: 120, minutes: 130,
      }),
      getPerformanceScore: () => ok({
        score: 83, grade: 'Good', summary: 'The main parts answer quickly.',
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
}

async function openAdvanced(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#modeToggle');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.mode), 'simple');
  await page.locator('#modeToggle').click();
  await page.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
  await page.locator('#advancedPanel summary').click();
  await page.waitForSelector('#advancedPanel[open] #portsScan');
  await page.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
}

test('saved port profiles count running ports, mark rows and the report file is written', { timeout: 150000 }, async () => {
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

      await page.locator('#portsScan').click();
      await page.waitForSelector('#portsList .port-row');
      assert.equal(await page.locator('#portsProfiles').isHidden(), true, 'no chips before a profile is saved');

      await page.locator('#portsProfile').click();
      await page.waitForSelector('#portsProfiles .port-profile');
      const saved = await page.evaluate(() => ({
        chip: document.querySelector('#portsProfiles .port-profile')?.textContent,
        pressed: document.querySelector('#portsProfiles .port-profile')?.getAttribute('aria-pressed'),
        hits: document.querySelectorAll('#portsList .port-row.profile-hit').length,
        summary: document.querySelector('#portsSummary')?.textContent,
        pref: window.__prefs.portProfiles,
      }));
      assert.equal(saved.chip, 'Profile 1 4/4');
      assert.equal(saved.pressed, 'true');
      assert.equal(saved.hits, 4, 'every saved port row is marked');
      assert.equal(saved.summary, 'Profile 1: 4 of 4 ports running · 2 exposed');
      assert.deepEqual(saved.pref, [{ name: 'Profile 1', ports: [445, 3000, 5432, 27036] }]);
      await page.close();

      // Reload with the saved profile from "disk" but with postgres closed.
      const reload = await browser.newPage({ viewport });
      const reloadErrors = [];
      reload.on('pageerror', (error) => reloadErrors.push(error.message));
      await reload.addInitScript(stubBridge, {
        prefs: { portProfiles: [{ name: 'Profile 1', ports: [445, 3000, 5432, 27036] }] },
        ports: ALL_PORTS.filter((port) => port.port !== 5432),
      });
      await openAdvanced(reload, url);
      await reload.waitForSelector('#portsProfiles .port-profile');
      assert.equal(await reload.locator('#portsProfiles .port-profile').textContent(), 'Profile 1 0/4',
        'the chip counts only scanned ports until the scan runs');
      await reload.locator('#portsScan').click();
      await reload.waitForFunction(() => document.querySelector('#portsProfiles .port-profile')?.textContent === 'Profile 1 3/4');
      await reload.locator('#portsProfiles .port-profile').click();
      const after = await reload.evaluate(() => ({
        pressed: document.querySelector('#portsProfiles .port-profile')?.getAttribute('aria-pressed'),
        hits: [...document.querySelectorAll('#portsList .port-row.profile-hit strong')].map((n) => n.textContent),
        summary: document.querySelector('#portsSummary')?.textContent,
      }));
      assert.equal(after.pressed, 'true');
      assert.deepEqual(after.hits, ['System :445', 'node :3000', 'steam :27036']);
      assert.equal(after.summary, 'Profile 1: 3 of 4 ports running · 2 exposed · 1 closed');

      // The report button writes one text file with ports, profiles, battery and score.
      const downloadPromise = reload.waitForEvent('download');
      await reload.locator('#portsReport').click();
      const download = await downloadPromise;
      assert.match(download.suggestedFilename(), /^ezuryseth-report-\d{4}-\d{2}-\d{2}\.txt$/);
      const report = fs.readFileSync(await download.path(), 'utf8');
      assert.match(report, /^Ezuryseth report/);
      assert.match(report, /Version: 1\.52\.0/);
      assert.match(report, /Listening ports/);
      assert.match(report, /node :3000 · 127\.0\.0\.1 · pid 4321 · loopback/);
      assert.match(report, /Port profiles\nProfile 1: 3 of 4 ports running · 2 exposed · 1 closed/);
      assert.match(report, /Battery\nOn battery · 82% · health 90%/);
      assert.match(report, /Performance score\n83\/100 Good · The main parts answer quickly\./);
      assert.match(report, /Read-only report\. Nothing was changed\./);

      // Delete the profile: chip goes away and the change is saved.
      await reload.locator('#portsProfiles .port-profile-x').click();
      await reload.waitForFunction(() => document.querySelector('#portsProfiles')?.hidden === true);
      assert.deepEqual(await reload.evaluate(() => window.__prefs.portProfiles), []);

      const box = await reload.evaluate(() => {
        const card = document.querySelector('#portsTool')?.getBoundingClientRect();
        const btn = document.querySelector('#portsReport')?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          width: window.innerWidth,
          cardRight: card ? card.right : 0,
          btnRight: btn ? btn.right : 0,
          btnTransition: getComputedStyle(document.querySelector('#portsProfiles .port-profile-x, #portsReport')).transitionDuration,
        };
      });
      assert.ok(box.overflow <= 0, `${viewport.width}: sideways scroll ${box.overflow}`);
      assert.ok(box.cardRight <= box.width + 1, `${viewport.width}: ports card leaves the frame`);
      assert.ok(box.btnRight <= box.width + 1, `${viewport.width}: report button leaves the frame`);
      assert.match(box.btnTransition, /^0\.1[46]s/, 'hover keeps the short transform transition');
      assert.deepEqual([...errors, ...reloadErrors], [], `${viewport.width}: page errors`);
      await reload.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
