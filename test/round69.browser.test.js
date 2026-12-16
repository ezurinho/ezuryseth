'use strict';

// Round 67 end to end in the real page with a stubbed Electron bridge: the
// setup check reads the startup app list and shows its enabled and disabled
// counts in a read-only row.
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
    window.__powerPlan = {
      available: true,
      readable: true,
      name: 'Balanced',
      kind: 'balanced',
      detail: 'Balanced is the active power plan.',
    };
    window.__estimate = {
      bytes: 3145728,
      files: 3,
      kept: 2,
      groups: [
        { id: 'temp', title: 'System temp files', bytes: 1048576, files: 1, targets: 1, kept: 1 },
        { id: 'browsers', title: 'Browser caches', bytes: 2097152, files: 2, targets: 1, kept: 1 },
        { id: 'shader', title: 'Shader and GPU caches', bytes: 0, files: 0, targets: 0, kept: 0 },
      ],
      truncated: false,
      timedOut: false,
      durationMs: 9,
    };
    window.__startupApps = [
      { name: 'One', disabled: false },
      { name: 'Two', disabled: false },
      { name: 'Three', disabled: true },
    ];
    window.__largeFiles = {
      files: [
        { path: 'C:/Users/Alice/Downloads/setup-big.iso', name: 'setup-big.iso', size: 2147483648, ageDays: 10, modifiedAt: '2026-12-01T10:00:00.000Z' },
        { path: 'C:/Users/Alice/AppData/Local/Temp/cache block.bin', name: 'cache block.bin', size: 524288, ageDays: 2, modifiedAt: '2026-12-14T10:00:00.000Z' },
      ],
      scanned: 42,
      truncated: false,
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.40.3' }),
      getPrefs: () => ok({ keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getRebootPending: () => ok({ available: true, pending: false, reasons: [] }),
      getPowerPlan: () => ok(window.__powerPlan),
      getStartupApps: () => ok(window.__startupApps),
      scanLargeFiles: () => ok(window.__largeFiles),
      estimateCleanup: () => ok(window.__estimate),
      getSmokeTweak: () => Promise.resolve(null),
      getBattery: () => ok({
        available: true, error: false, state: 'On battery', detail: 'Full charge is 90%.',
        percent: 82, health: 90, cycles: 120, minutes: 130,
      }),
      getBatteryReport: () => ok({ available: true, health: 91, history: [] }),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * GB, free: 200 * GB, freePercent: 40 }),
      getPerformanceScore: () => ok({
        score: 83, grade: 'Good', summary: 'The main parts answer quickly.',
        categories: [{ id: 'cpu', label: 'CPU', available: true, score: 83, detail: 'Ready.' }],
        checkedAt: new Date().toISOString(),
      }),
      getHistory: () => ok([]),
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


test('setup check exports the read-only JSON and updates after run again', { timeout: 90000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport, acceptDownloads: true });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge());
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      assert.equal(await page.locator('#doctorSaveJson').isDisabled(), true);
      await page.locator('#doctorOpen').click();
      await page.waitForSelector('#doctorPanel:not([hidden]) #doctorRows dt');
      assert.equal(await page.locator('#doctorSaveJson').isEnabled(), true);
      assert.match(await page.locator('#doctorLine').textContent(), /^ezuryseth setup · (ready|attention|problem) · [0-9]+.17 pass · [0-9]+% · [0-9]+ warn · [0-9]+ fail · /);
      assert.equal(await page.locator('#doctorLineRow').isVisible(), true);
      assert.equal(await page.locator('#doctorCompare').isHidden(), true);
      await page.click('#doctorCopyLine');
      await page.waitForFunction(() => document.querySelector('#doctorCopyLine')?.textContent === 'copied');

      let pending = page.waitForEvent('download');
      await page.click('#doctorSaveJson');
      let download = await pending;
      assert.match(download.suggestedFilename(), /^ezuryseth-setup-\d{4}-\d{2}-\d{2}\.json$/);
      const file = await download.path();
      const first = JSON.parse(fs.readFileSync(file, 'utf8'));
      assert.equal(first.product, 'Ezuryseth');
      assert.equal(first.kind, 'setup-check');
      assert.equal(first.version, first.checks[0].value);
      assert.match(first.generatedAt, /^\d{4}-\d{2}-\d{2}T/);
      assert.equal(first.checks.length, 17);
      assert.ok(['ready', 'attention', 'problem'].includes(first.overall.state));
      assert.match(first.overall.summary, /checks? (passed|failed|needs? attention)/);
      assert.match(first.summaryLine, /^ezuryseth setup · (ready|attention|problem) · /);
      assert.equal(first.comparison.available, false);
      assert.equal(first.history[0].rows.length, 17);
      const startup = first.checks.find((row) => row.term === 'Startup apps');
      assert.equal(startup.state, 'pass');
      assert.match(startup.value, /2 enabled, 1 disabled/);
      assert.doesNotMatch(JSON.stringify(first), /C:\\Users\\|Alice/);

      await page.evaluate(() => {
        window.__startupApps = Array.from({ length: 12 }, (_, i) => ({ name: `app${i}`, disabled: false }));
      });
      await page.click('#doctorRun');
      await page.waitForFunction(() => document.querySelector('#doctorRows')?.textContent
        .includes('Many apps start with Windows: 12 enabled, 0 disabled.'));
      await page.waitForFunction(() => !document.querySelector('#doctorCompare')?.hidden);
      assert.match(await page.locator('#doctorCompareSummary').textContent(), /1 regressed · 16 unchanged · -[0-9]+ pts/);
      const compareText = await page.locator('#doctorCompareList').textContent();
      assert.match(compareText, /startup apps/);
      assert.match(compareText, /pass → warn/);
      assert.match(compareText, /regressed/);
      assert.match(await page.locator('#doctorLine').textContent(), /startup apps/);
      pending = page.waitForEvent('download');
      await page.click('#doctorSaveJson');
      download = await pending;
      const second = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
      const updated = second.checks.find((row) => row.term === 'Startup apps');
      assert.equal(updated.state, 'warn');
      assert.match(second.overall.summary, /checks?/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test('large files scan exports a CSV with areas and no user paths', { timeout: 90000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport, acceptDownloads: true });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge());
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      assert.equal(await page.locator('#largeFilesSave').isHidden(), true);
      await page.locator('#largeFilesScan').click();
      await page.waitForSelector('#largeFilesList li');
      assert.equal(await page.locator('#largeFilesSave').isVisible(), true);

      let pending = page.waitForEvent('download');
      await page.click('#largeFilesSave');
      const download = await pending;
      assert.match(download.suggestedFilename(), /^ezuryseth-large-files-\d{4}-\d{2}-\d{2}\.csv$/);
      const text = fs.readFileSync(await download.path(), 'utf8');
      const lines = text.trim().split(/\r?\n/);
      assert.equal(lines[0], 'name,folder,size_bytes,size,age_days,modified');
      assert.equal(lines.length, 3);
      assert.match(text, /^setup-big\.iso,downloads,2147483648,/m);
      assert.equal(lines[2].startsWith('cache block.bin,temp,524288,'), true);
      assert.doesNotMatch(text, /Alice|C:/);

      await page.evaluate(() => { window.__largeFiles = { files: [], scanned: 7, truncated: false }; });
      await page.locator('#largeFilesScan').click();
      await page.waitForFunction(() => !document.querySelector('#largeFilesEmpty')?.hidden);
      assert.equal(await page.locator('#largeFilesSave').isHidden(), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test('setup history records checks, survives reload, exports in JSON and clears', { timeout: 90000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport, acceptDownloads: true });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge());
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.locator('#doctorOpen').click();
      await page.waitForSelector('#doctorPanel:not([hidden]) #doctorHistory:not([hidden]) .doctor-history-bar');
      assert.equal(await page.locator('.doctor-history-bar').count(), 1);
      assert.match(await page.locator('#doctorHistorySummary').textContent(), /^first check · \d+% pass · (ready|attention|problem)$/);
      const firstState = await page.locator('.doctor-history-bar').first().getAttribute('data-state');
      assert.ok(['ready', 'attention', 'problem'].includes(firstState));

      await page.click('#doctorRun');
      await page.waitForFunction(() => document.querySelectorAll('.doctor-history-bar').length === 2);
      const summary = await page.locator('#doctorHistorySummary').textContent();
      assert.match(summary, /^last 2 checks · /);
      assert.match(summary, /% pass · [+-]?\d+ pts vs previous$/);
      await page.waitForFunction(() => !document.querySelector('#doctorCompare')?.hidden);
      assert.match(await page.locator('#doctorCompareSummary').textContent(), /no row changes · 17 unchanged · [+]0 pts/);

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('#doctorOpen').click();
      await page.waitForFunction(() => document.querySelectorAll('.doctor-history-bar').length === 3);
      let pending = page.waitForEvent('download');
      await page.click('#doctorSaveJson');
      const download = await pending;
      const exported = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
      assert.equal(exported.kind, 'setup-check');
      assert.equal(exported.checks.length, 17);
      assert.equal(exported.history.length, 3);
      for (const entry of exported.history) {
        assert.match(entry.at, /^\d{4}-\d{2}-\d{2}T/);
        assert.ok(Number.isInteger(entry.pass) && Number.isInteger(entry.warn) && Number.isInteger(entry.fail));
        assert.ok(Number.isInteger(entry.score) && entry.score >= 0 && entry.score <= 100);
      }
      assert.equal(JSON.stringify(exported).includes('Alice'), false);
      assert.equal(JSON.stringify(exported).includes('C:'), false);
      assert.match(exported.summaryLine, /^ezuryseth setup · /);
      assert.equal(exported.comparison.available, true);
      assert.equal(exported.history[2].rows.length, 17);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

      await page.click('#doctorHistoryClear');
      assert.equal(await page.locator('#doctorHistory').isHidden(), true);
      assert.equal(await page.locator('.doctor-history-bar').count(), 0);
      assert.equal(await page.evaluate(() => localStorage.getItem('ezuryseth.setup.history.v1')), null);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
