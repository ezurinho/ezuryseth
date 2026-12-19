'use strict';

// Round 81 end to end in the real page with a stubbed Electron bridge:
// the listening ports card counts the exposed listeners held by ordinary user
// processes, "repair all" sends only those pids to the main process, shows the
// result line and a toast, offers cancel while it runs, re-scans afterwards,
// and a failed repair shows an error and keeps the page alive.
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
    { address: '::', port: 8080, pid: 9012, process: 'steam', exposed: true, scope: 'exposed' },
    { address: '0.0.0.0', port: 135, pid: 880, process: 'svchost', exposed: true, scope: 'exposed' },
    { address: '192.168.1.20', port: 5000, pid: 6100, process: 'python', exposed: true, scope: 'exposed' },
  ];
  const ports = Array.isArray(options.ports) ? options.ports : defaults;
  const ok = (data) => Promise.resolve({ ok: true, data });
  let scans = 0;
  let repairMode = options.repairMode || 'ok';
  const result = {
    ok: true,
    closed: [{ pid: 9012, process: 'steam', ports: [8080, 27036] }],
    failed: [{ pid: 6100, process: 'python', ports: [5000], detail: 'Access is denied.' }],
    skipped: [{ pid: 880, ports: [], process: '', reason: 'protected process' }],
    cancelled: false,
    remaining: [],
    detail: '1 closed · 1 failed · 1 skipped.',
  };
  window.__repairCalls = [];
  window.__cancelCalls = 0;
  window.__scans = () => scans;
  window.__release = null;
  window.__thrown = [];
  window.addEventListener('error', (event) => window.__thrown.push(String(event.message || '')));
  window.fps = new Proxy({
    getInfo: () => ok({ isAdmin: true, version: '1.53.0' }),
    getPrefs: () => ok({}),
    savePrefs: () => ok({}),
    getSmokeTweak: () => Promise.resolve(null),
    getUpdateState: () => ok({
      state: 'up-to-date', currentVersion: '1.53.0', version: '1.53.0', percent: 0,
      message: 'This build is current.', notes: '', notesList: [],
      canCheck: true, canDownload: false, canInstall: false,
    }),
    getListeningPorts: () => {
      scans += 1;
      return ok({
        available: true, readable: true, count: ports.length,
        exposed: ports.filter((p) => p.exposed).length,
        loopback: ports.filter((p) => !p.exposed).length,
        processes: ports.length, truncated: false,
        detail: `${ports.length} listening ports.`,
        ports: JSON.parse(JSON.stringify(ports)),
      });
    },
    repairListeners: (payload) => new Promise((resolve) => {
      window.__repairCalls.push(payload);
      window.__release = () => resolve(repairMode === 'fail'
        ? { ok: false, error: 'Access is denied.' }
        : { ok: true, data: result });
    }),
    cancelRepair: () => {
      window.__cancelCalls += 1;
      return ok({ cancelled: true });
    },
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
  await page.waitForFunction(() => /^\d+ KB$/.test(document.querySelector('#startupLazy')?.textContent || ''));
}

test('repair all sends only exposed user listeners, cancels and rescans', { timeout: 150000 }, async () => {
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

      assert.equal(await page.locator('#portsRepair').isDisabled(), true, 'disabled before a scan');
      assert.equal(await page.locator('#portsRepairCancel').isHidden(), true, 'no cancel before a repair');
      assert.equal(await page.locator('#portsRepairResult').isHidden(), true, 'no result before a repair');

      await page.locator('#portsScan').click();
      await page.waitForSelector('#portsList .port-row');
      await page.waitForFunction(() => document.querySelector('#portsRepair')?.textContent === 'repair all (2)');
      assert.equal(await page.locator('#portsRepair').isDisabled(), false);
      const scansBefore = await page.evaluate(() => window.__scans());

      await page.locator('#portsRepair').click();
      await page.waitForSelector('#portsRepairCancel:visible');
      assert.equal(await page.locator('#portsRepair').isDisabled(), true, 'no double run');
      assert.equal(await page.locator('#portsRepair').textContent(), 'repairing…');
      assert.equal(await page.locator('#portsRepairResult').textContent(), 'Closing exposed listeners…');
      await page.locator('#portsRepairCancel').click();
      await page.waitForFunction(() => window.__cancelCalls === 1);

      await page.evaluate(() => window.__release());
      await page.waitForFunction(() => document.querySelector('#portsRepairResult')?.textContent.startsWith('repair all: '));
      const after = await page.evaluate(() => ({
        calls: window.__repairCalls,
        result: document.querySelector('#portsRepairResult')?.textContent,
        resultHidden: document.querySelector('#portsRepairResult')?.hidden,
        state: document.querySelector('#portsRepairResult')?.dataset.state,
        toast: document.querySelector('#toast')?.textContent,
        cancelHidden: document.querySelector('#portsRepairCancel')?.hidden,
        button: document.querySelector('#portsRepair')?.textContent,
        scans: window.__scans(),
      }));
      assert.deepEqual(after.calls, [{ pids: [6100, 9012] }], 'only the exposed user listeners are sent; System and svchost stay out');
      assert.equal(after.result, 'repair all: closed steam :8080,27036 · 1 failed (python) · 1 skipped (protected).');
      assert.equal(after.resultHidden, false);
      assert.equal(after.state, 'warn');
      assert.equal(after.toast, 'Repair all closed 1 exposed listener.');
      assert.equal(after.cancelHidden, true);
      assert.equal(after.button, 'repair all (2)');
      assert.equal(after.scans, scansBefore + 1, 'the list is scanned again after a repair');
      await page.close();

      // A refused repair shows an error, re-enables the button and keeps the page alive.
      const fail = await browser.newPage({ viewport });
      const failErrors = [];
      fail.on('pageerror', (error) => failErrors.push(error.message));
      await fail.addInitScript(stubBridge, { repairMode: 'fail' });
      await openAdvanced(fail, url);
      await fail.locator('#portsScan').click();
      await fail.waitForFunction(() => document.querySelector('#portsRepair')?.textContent === 'repair all (2)');
      await fail.locator('#portsRepair').click();
      await fail.waitForFunction(() => window.__release);
      await fail.evaluate(() => window.__release());
      await fail.waitForFunction(() => document.querySelector('#portsRepairResult')?.textContent.startsWith('repair all failed:'));
      const failed = await fail.evaluate(() => ({
        result: document.querySelector('#portsRepairResult')?.textContent,
        state: document.querySelector('#portsRepairResult')?.dataset.state,
        toast: document.querySelector('#toast')?.textContent,
        toastType: document.querySelector('#toast')?.dataset.type,
        disabled: document.querySelector('#portsRepair')?.disabled,
        box: (() => {
          const card = document.querySelector('#portsTool')?.getBoundingClientRect();
          const btn = document.querySelector('#portsRepair')?.getBoundingClientRect();
          return { overflow: document.documentElement.scrollWidth - window.innerWidth, cardRight: card?.right || 0, btnRight: btn?.right || 0, width: window.innerWidth };
        })(),
      }));
      assert.equal(failed.result, 'repair all failed: Access is denied.');
      assert.equal(failed.state, 'warn');
      assert.equal(failed.toast, 'Repair all failed: Access is denied.');
      assert.equal(failed.toastType, 'error');
      assert.equal(failed.disabled, false, 'the button works again after a failure');
      assert.ok(failed.box.overflow <= 0, `${viewport.width}: sideways scroll ${failed.box.overflow}`);
      assert.ok(failed.box.cardRight <= failed.box.width + 1, `${viewport.width}: ports card leaves the frame`);
      assert.ok(failed.box.btnRight <= failed.box.width + 1, `${viewport.width}: repair button leaves the frame`);
      assert.deepEqual([...errors, ...failErrors], [], `${viewport.width}: page errors`);
      await fail.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
