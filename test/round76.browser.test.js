'use strict';

// Round 76 end to end in the real page with a stubbed Electron bridge: the
// listening ports card sorts by exposed first and by process, the sort chips
// report the pressed state and the sorted list and CSV keep that order.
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
    const current = {
      state: 'up-to-date', currentVersion: '1.51.0', version: '1.51.0', percent: 0,
      message: 'This build is current.', notes: '', notesList: [],
      canCheck: true, canDownload: false, canInstall: false,
    };
    window.__copied = [];
    window.__blobs = [];
    const realCreate = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      window.__blobs.push(blob);
      return realCreate(blob);
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.45.0' }),
      getPrefs: () => ok({ keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getSmokeTweak: () => Promise.resolve(null),
      getUpdateState: () => ok(current),
      getListeningPorts: () => ok({
        available: true,
        readable: true,
        count: 4,
        exposed: 2,
        loopback: 2,
        processes: 4,
        truncated: false,
        detail: '4 listening ports · 2 reachable from the network · 2 loopback.',
        ports: [
          { address: '0.0.0.0', port: 445, pid: 4, process: 'System', exposed: true, scope: 'exposed' },
          { address: '127.0.0.1', port: 3000, pid: 4321, process: 'node', exposed: false, scope: 'loopback' },
          { address: '0.0.0.0', port: 27036, pid: 9012, process: 'steam', exposed: true, scope: 'exposed' },
          { address: '::1', port: 5432, pid: 555, process: 'postgres', exposed: false, scope: 'loopback' },
        ],
      }),
      getBattery: () => ok({
        available: true, error: false, state: 'On battery', detail: 'Full charge is 90%.',
        percent: 82, health: 90, cycles: 120, minutes: 130,
      }),
      getDiskInfo: () => ok({ root: 'C:\\\\', total: 500 * 1024 ** 3, free: 200 * 1024 ** 3, freePercent: 40 }),
      getPerformanceScore: () => ok({
        score: 83, grade: 'Good', summary: 'The main parts answer quickly.',
        categories: [{ id: 'cpu', label: 'CPU', available: true, score: 83, detail: 'Ready.' }],
        checkedAt: new Date().toISOString(),
      }),
      getHistory: () => ok([]),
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
  await page.waitForSelector('#modeToggle');
  // Simple is the default view: the full tools panel is hidden until the
  // header switch moves the page to Advanced.
  assert.equal(await page.evaluate(() => document.documentElement.dataset.mode), 'simple');
  assert.equal(await page.locator('#advancedPanel').isVisible(), false);
  await page.locator('#modeToggle').click();
  await page.waitForFunction(() => document.documentElement.dataset.mode === 'advanced');
  assert.equal(await page.locator('#advancedPanel').isVisible(), true);
  await page.locator('#advancedPanel summary').click();
  await page.waitForSelector('#advancedPanel[open] #portsScan');
  // The tools chunk loads lazily on open; wait until its listeners are wired.
  await page.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
}

test('listening ports sorts by port, exposed first and process, and exports the sorted view', { timeout: 120000 }, async () => {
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
      await openAdvanced(page, url);

      assert.equal(await page.locator('#portsCsv').isDisabled(), true);
      assert.equal(await page.locator('#portsMarkdown').isDisabled(), true);
      assert.equal(await page.locator('#portsSort button').count(), 3);
      assert.equal(await page.locator('#portsSort button[data-port-sort="port"]').getAttribute('aria-pressed'), 'true');

      await page.locator('#portsScan').click();
      await page.waitForSelector('#portsList .port-row');
      assert.equal(await page.locator('#portsCsv').isDisabled(), false);
      assert.equal(await page.locator('#portsMarkdown').isDisabled(), false);
      // The summary line above the list counts the shown rows only.
      assert.equal(await page.locator('#portsSummary').textContent(), '4 ports · 2 exposed · 2 loopback · 4 well known');
      assert.equal(await page.locator('#portsSummary').isVisible(), true);
      const summaryAnim = await page.evaluate(() => getComputedStyle(document.querySelector('#portsSummary')).animationName);
      assert.equal(summaryAnim, 'ports-summary-in');
      const names = () => page.locator('#portsList .port-row strong').allTextContents();
      assert.deepEqual(await names(), ['System :445', 'node :3000', 'steam :27036', 'postgres :5432']);
      const tags = await page.locator('#portsList .port-row .port-service').allTextContents();
      assert.deepEqual(tags, ['smb', 'dev', 'steam', 'postgres']);
      const tagBox = await page.evaluate(() => {
        const row = document.querySelector('#portsList .port-row .port-service').getBoundingClientRect();
        const card = document.querySelector('#portsTool').getBoundingClientRect();
        return { tagRight: row.right, cardRight: card.right, an: getComputedStyle(document.querySelector('#portsList .port-row .port-service')).animationName };
      });
      assert.equal(tagBox.an, 'port-service-in');
      assert.ok(tagBox.tagRight <= tagBox.cardRight + 1, `service tag inside the card: ${JSON.stringify(tagBox)}`);

      await page.locator('#portsSort button[data-port-sort="risk"]').click();
      await page.waitForFunction(() => document.querySelector('#portsSort button[data-port-sort="risk"]')?.getAttribute('aria-pressed') === 'true');
      assert.deepEqual(await names(), ['System :445', 'steam :27036', 'node :3000', 'postgres :5432']);
      assert.equal(await page.locator('#portsSort button[data-port-sort="port"]').getAttribute('aria-pressed'), 'false');

      await page.locator('#portsSort button[data-port-sort="process"]').click();
      assert.deepEqual(await names(), ['node :3000', 'postgres :5432', 'steam :27036', 'System :445']);

      await page.locator('#portsCopy').click();
      await page.waitForFunction(() => window.__copied.length === 1);
      const copied = await page.evaluate(() => window.__copied[0]);
      assert.match(copied, /^ezuryseth listening ports · 4 shown/);
      assert.ok(copied.indexOf('node :3000') < copied.indexOf('postgres :5432'));
      assert.ok(copied.indexOf('postgres :5432') < copied.indexOf('System :445'));

      await page.locator('#portsCsv').click();
      await page.waitForFunction(() => window.__blobs.length === 1);
      const csv = await page.evaluate(() => window.__blobs[0].text());
      const lines = csv.split('\r\n');
      assert.equal(lines[0], 'process,port,address,pid,scope');
      assert.equal(lines[1], 'node,3000,127.0.0.1,4321,loopback');
      assert.equal(lines[2], 'postgres,5432,::1,555,loopback');
      assert.equal(lines[3], 'steam,27036,0.0.0.0,9012,exposed');
      assert.equal(lines[4], 'System,445,0.0.0.0,4,exposed');

      await page.locator('#portsMarkdown').click();
      await page.waitForFunction(() => window.__copied.length === 2);
      const md = await page.evaluate(() => window.__copied[1]);
      const mdLines = md.split('\n');
      assert.equal(mdLines[0], '| process | port | address | pid | scope |');
      assert.equal(mdLines[1], '| --- | --- | --- | --- | --- |');
      assert.equal(mdLines[2], '| node | 3000 | 127.0.0.1 | 4321 | loopback |');
      assert.equal(mdLines[3], '| postgres | 5432 | ::1 | 555 | loopback |');
      assert.equal(mdLines[4], '| steam | 27036 | 0.0.0.0 | 9012 | exposed |');
      assert.equal(mdLines[5], '| System | 445 | 0.0.0.0 | 4 | exposed |');
      assert.equal(mdLines.length, 6);

      await page.locator('#portsScopes button[data-port-scope="exposed"]').click();
      await page.waitForFunction(() => document.querySelectorAll('#portsList .port-row').length === 2);
      assert.deepEqual(await names(), ['steam :27036', 'System :445']);
      assert.equal(await page.locator('#portsSummary').textContent(), '2 ports · 2 exposed · 0 loopback · 2 well known');

      const box = await page.evaluate(() => {
        const card = document.querySelector('#portsTool').getBoundingClientRect();
        const sort = document.querySelector('#portsSort').getBoundingClientRect();
        const row = document.querySelector('#portsList .port-row').getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          cardRight: card.right,
          sortRight: sort.right,
          rowRight: row.right,
          width: window.innerWidth,
        };
      });
      assert.ok(box.overflow <= 0, `${viewport.width}: sideways scroll ${box.overflow}`);
      assert.ok(box.cardRight <= box.width, `${viewport.width}: ports card leaves the window`);
      assert.ok(box.sortRight <= box.width, `${viewport.width}: sort chips leave the window`);
      assert.ok(box.rowRight <= box.width, `${viewport.width}: port row leaves the window`);
      assert.deepEqual(errors, [], `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
