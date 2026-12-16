'use strict';

// Round 71 end to end in the real page with a stubbed Electron bridge: the
// setup check exports a standalone HTML report and lists startup app names,
// and the large files card filters by folder, sorts and exports that view.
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
    window.__startupApps = [
      { name: 'Steam', disabled: false },
      { name: 'Backup tool', disabled: true },
      { name: 'Discord', disabled: false },
    ];
    window.__largeFiles = {
      scanned: 42,
      truncated: false,
      files: [
        { path: 'C:/Users/Alice/Downloads/backup.iso', name: 'backup.iso', size: 2147483648, ageDays: 10, modifiedAt: '2026-12-01T10:00:00.000Z' },
        { path: 'C:/Users/Alice/Downloads/old.zip', name: 'old.zip', size: 104857600, ageDays: 40, modifiedAt: '2026-11-01T10:00:00.000Z' },
        { path: 'C:/Users/Alice/Documents/thesis.pdf', name: 'thesis.pdf', size: 314572800, ageDays: 25, modifiedAt: '2026-11-15T10:00:00.000Z' },
        { path: 'C:/Users/Alice/Desktop/clip.mp4', name: 'clip.mp4', size: 1073741824, ageDays: 2, modifiedAt: '2026-12-14T10:00:00.000Z' },
        { path: 'C:/Users/Alice/AppData/Local/Temp/cache.bin', name: 'cache.bin', size: 52428800, ageDays: 30, modifiedAt: '2026-11-10T10:00:00.000Z' },
      ],
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.42.0' }),
      getPrefs: () => ok({ keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getStartupApps: () => ok(window.__startupApps),
      getRebootPending: () => ok({ available: true, pending: false, reasons: [] }),
      getPowerPlan: () => ok({ available: true, readable: true, name: 'Balanced', kind: 'balanced', detail: 'Balanced is the active power plan.' }),
      getWindowsVersion: () => ok({
        available: true, readable: true, family: 'windows11', name: 'Windows 11 25H2', edition: 'Professional',
        build: '26200.10253', buildNumber: 26200, supported: true, endDate: '2027-10-12',
        detail: 'Windows 11 25H2, build 26200.10253. Updates to 2027-10-12.',
      }),
      getDriveHealth: () => ok({
        available: true, readable: true, letter: 'C', health: 'Healthy', media: 'SSD',
        wear: 4, state: 'ok', detail: 'Healthy: the C drive is an SSD, 4% wear.',
      }),
      scanLargeFiles: () => ok(window.__largeFiles),
      showLargeFile: () => ok(null),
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

test('setup html report, startup detail and large files filter work at desktop and phone widths', { timeout: 120000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    for (const viewport of [
      { width: 1366, height: 768 },
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
    ]) {
      const page = await browser.newPage({ viewport, acceptDownloads: true });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge());
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.locator('#doctorOpen').click();
      await page.waitForSelector('#doctorPanel:not([hidden]) #doctorRows dt');
      assert.equal(await page.locator('#doctorRows dt').count(), 17);
      assert.equal(await page.locator('#doctorSaveHtml').isVisible(), true);
      assert.equal(await page.locator('#doctorSaveHtml').isEnabled(), true);

      assert.equal(await page.locator('#doctorStartup').isVisible(), true);
      assert.match(await page.locator('#doctorStartupSummary').textContent(), /^2 enabled · 1 disabled · read-only/);
      assert.equal(await page.locator('#doctorStartupList li').count(), 3);
      assert.match(await page.locator('#doctorStartupList li').nth(0).textContent(), /Discord\s*enabled/);
      assert.match(await page.locator('#doctorStartupList li').nth(1).textContent(), /Steam\s*enabled/);
      assert.match(await page.locator('#doctorStartupList li').nth(2).textContent(), /Backup tool\s*disabled/);

      let pending = page.waitForEvent('download');
      await page.click('#doctorSaveHtml');
      let download = await pending;
      assert.match(download.suggestedFilename(), /^ezuryseth-setup-\d{4}-\d{2}-\d{2}\.html$/);
      let html = fs.readFileSync(await download.path(), 'utf8');
      assert.match(html, /^<!doctype html>/);
      assert.match(html, /ezuryseth setup · /);
      assert.equal((html.match(/<tr data-state=/g) || []).length, 17);
      assert.match(html, /startup apps/);
      assert.match(html, /Discord/);
      assert.doesNotMatch(html, /Alice|C:\\\\Users/);
      assert.equal(html.includes('vs previous check'), false);

      await page.evaluate(() => {
        window.__startupApps = Array.from({ length: 14 }, (_, i) => ({ name: `app${String(i).padStart(2, '0')}`, disabled: false }));
      });
      await page.click('#doctorRun');
      await page.waitForFunction(() => document.querySelector('#doctorRows')?.textContent
        .includes('Many apps start with Windows: 14 enabled, 0 disabled.'));
      await page.waitForFunction(() => !document.querySelector('#doctorCompare')?.hidden);
      assert.match(await page.locator('#doctorStartupSummary').textContent(), /^14 enabled · 0 disabled · read-only · showing 12 of 14$/);
      assert.equal(await page.locator('#doctorStartupList li').count(), 12);
      pending = page.waitForEvent('download');
      await page.click('#doctorSaveHtml');
      download = await pending;
      html = fs.readFileSync(await download.path(), 'utf8');
      assert.match(html, /vs previous check/);
      assert.match(html, /app11/);
      await page.click('#doctorClose');
      assert.equal(await page.locator('#doctorPanel').isHidden(), true);

      await page.waitForSelector('#largeFilesScan');
      await page.locator('#largeFilesScan').click();
      await page.waitForSelector('#largeFilesTools:not([hidden])');
      assert.equal(await page.locator('#largeFilesList li').count(), 5);
      assert.equal(await page.locator('#largeFilesSave').isVisible(), true);
      const chips = await page.locator('#largeFilesAreas .large-file-chip').allTextContents();
      assert.deepEqual(chips, ['all 5', 'downloads 2', 'documents 1', 'desktop 1', 'temp 1']);
      const names = async () => page.locator('#largeFilesList .large-file-row strong').allTextContents();
      assert.deepEqual(await names(), ['backup.iso', 'clip.mp4', 'thesis.pdf', 'old.zip', 'cache.bin']);
      assert.match(await page.locator('#largeFilesCount').textContent(), /^all · 5 of 5 files · sorted by largest$/);

      await page.locator('#largeFilesAreas button[data-area="downloads"]').click();
      assert.deepEqual(await names(), ['backup.iso', 'old.zip']);
      assert.equal(await page.locator('#largeFilesAreas button[data-area="downloads"]').getAttribute('aria-pressed'), 'true');
      assert.match(await page.locator('#largeFilesCount').textContent(), /^downloads · 2 of 5 files · sorted by largest$/);
      pending = page.waitForEvent('download');
      await page.click('#largeFilesSave');
      download = await pending;
      let csv = fs.readFileSync(await download.path(), 'utf8');
      let lines = csv.trim().split(/\r?\n/);
      assert.equal(lines.length, 3);
      assert.match(lines[0], /^name,folder,size_bytes,size,age_days,modified$/);
      assert.match(lines[1], /^backup\.iso,downloads,/);
      assert.match(lines[2], /^old\.zip,downloads,/);
      assert.doesNotMatch(csv, /thesis|clip|Alice|C:/);

      await page.selectOption('#largeFilesSort', 'age');
      assert.deepEqual(await names(), ['old.zip', 'backup.iso']);
      assert.match(await page.locator('#largeFilesCount').textContent(), /sorted by oldest$/);
      pending = page.waitForEvent('download');
      await page.click('#largeFilesSave');
      download = await pending;
      csv = fs.readFileSync(await download.path(), 'utf8');
      assert.match(csv.trim().split(/\r?\n/)[1], /^old\.zip,downloads,/);

      await page.locator('#largeFilesAreas button[data-area="all"]').click();
      assert.equal(await page.locator('#largeFilesList li').count(), 5);
      await page.selectOption('#largeFilesSort', 'name');
      assert.deepEqual(await names(), ['backup.iso', 'cache.bin', 'clip.mp4', 'old.zip', 'thesis.pdf']);

      await page.evaluate(() => { window.__largeFiles = { files: [], scanned: 7, truncated: false }; });
      await page.locator('#largeFilesScan').click();
      await page.waitForFunction(() => !document.querySelector('#largeFilesEmpty')?.hidden);
      assert.equal(await page.locator('#largeFilesTools').isHidden(), true);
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
