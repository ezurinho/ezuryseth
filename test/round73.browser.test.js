'use strict';

// Round 73 end to end in the real page with a stubbed Electron bridge:
// skip folders persist and reach both scans, the large file card filters
// skipped results, the disk breakdown paints flat bars and exports CSV, and
// the storage card stays inside desktop and phone widths.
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
    const GB = 1024 * 1024 * 1024;
    window.__saved = [];
    window.__scanCalls = [];
    window.__files = {
      scanned: 42,
      truncated: false,
      files: [
        { path: 'C:/Users/Alice/Downloads/backup.iso', name: 'backup.iso', size: 2147483648, ageDays: 10, modifiedAt: '2026-12-01T10:00:00.000Z' },
        { path: 'C:/Users/Alice/Documents/thesis.pdf', name: 'thesis.pdf', size: 314572800, ageDays: 25, modifiedAt: '2026-11-15T10:00:00.000Z' },
        { path: 'C:/Users/Alice/Desktop/video-temp/clip.mp4', name: 'clip.mp4', size: 1073741824, ageDays: 2, modifiedAt: '2026-12-14T10:00:00.000Z' },
        { path: 'C:/Users/Alice/Downloads/old.zip', name: 'old.zip', size: 104857600, ageDays: 40, modifiedAt: '2026-11-01T10:00:00.000Z' },
      ],
    };
    window.__breakdown = {
      categories: [
        { category: 'videos', files: 4, bytes: 4 * GB },
        { category: 'archives', files: 2, bytes: 2 * GB },
        { category: 'documents', files: 3, bytes: GB },
        { category: 'images', files: 5, bytes: 512 * 1024 * 1024 },
        { category: 'other', files: 1, bytes: 64 * 1024 * 1024 },
        { category: 'audio', files: 0, bytes: 0 },
      ],
      totalFiles: 15,
      totalBytes: 7.5625 * GB,
      scanned: 130,
      skipped: 0,
      truncated: false,
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.44.0' }),
      getPrefs: () => ok({ scanSkip: ['node_modules'], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => { window.__saved.push(patch); return ok(patch); },
      scanLargeFiles: (options) => {
        window.__scanCalls.push(options);
        const skip = Array.isArray(options?.skip) ? options.skip : [];
        const files = window.__files.files.filter((file) => !skip.some((rule) => `/${file.path.toLowerCase()}/`.includes(`/${rule.toLowerCase()}/`)));
        return ok({ ...window.__files, files, skipped: window.__files.files.length - files.length });
      },
      scanStorageBreakdown: (options) => {
        window.__scanCalls.push(options);
        const skip = Array.isArray(options?.skip) ? options.skip : [];
        return ok({ ...window.__breakdown, skipped: skip.length ? 3 : 0 });
      },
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

test('skip folders, disk breakdown and large files work at desktop and phone widths', { timeout: 120000 }, async () => {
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

      await page.waitForSelector('#scanSkipChips .keep-chip');
      assert.equal(await page.locator('#scanSkipChips .keep-chip').count(), 1);
      assert.match(await page.locator('#scanSkipChips .keep-chip').textContent(), /^node_modules/);
      assert.match(await page.locator('#scanSkipNote').textContent(), /^1 folder saved/);

      await page.fill('#scanSkipInput', 'Video-Temp');
      await page.click('#scanSkipAdd');
      await page.waitForFunction(() => document.querySelectorAll('#scanSkipChips .keep-chip').length === 2);
      assert.match(await page.locator('#scanSkipChips').textContent(), /video-temp/);
      assert.equal(await page.locator('#scanSkipInput').inputValue(), '');
      assert.match(await page.locator('#scanSkipNote').textContent(), /^2 folders saved/);

      await page.fill('#scanSkipInput', 'video-temp');
      await page.press('#scanSkipInput', 'Enter');
      assert.match(await page.locator('#scanSkipNote').textContent(), /already skipped/);

      await page.fill('#scanSkipInput', 'bad/../path');
      await page.press('#scanSkipInput', 'Enter');
      assert.match(await page.locator('#scanSkipNote').textContent(), /Use a folder name/);
      await page.fill('#scanSkipInput', '');

      await page.locator('#largeFilesScan').click();
      await page.waitForSelector('#largeFilesList:not([hidden]) .large-file-row');
      assert.deepEqual(
        await page.locator('#largeFilesList .large-file-row strong').allTextContents(),
        ['backup.iso', 'thesis.pdf', 'old.zip']
      );
      assert.match(await page.locator('#largeFilesNote').textContent(), /1 skipped/);
      assert.equal(await page.locator('#largeFilesSave').isVisible(), true);

      await page.locator('#storageBreakdownScan').click();
      await page.waitForSelector('#storageBreakdownBars:not([hidden]) .breakdown-row');
      const bars = await page.locator('#storageBreakdownBars .breakdown-row').allTextContents();
      assert.equal(bars.length, 5);
      assert.match(bars[0], /^videos/);
      assert.match(bars[0], /4 GB · 52\.9% · 4 files/);
      assert.doesNotMatch(await page.locator('#storageBreakdownBars').textContent(), /audio/);
      assert.match(await page.locator('#storageBreakdownCount').textContent(), /^15 files · .* · 5 types · scanned 130 entries · 3 skipped/);
      assert.equal(await page.locator('#storageBreakdownSave').isVisible(), true);
      assert.equal(await page.locator('#storageBreakdownScan').textContent(), 'scan again');
      const transform = await page.evaluate(() => getComputedStyle(document.querySelector('.breakdown-fill')).transitionDuration);
      assert.notEqual(transform, '0s');

      let pending = page.waitForEvent('download');
      await page.click('#storageBreakdownSave');
      let download = await pending;
      assert.match(download.suggestedFilename(), /^ezuryseth-storage-breakdown-\d{4}-\d{2}-\d{2}\.csv$/);
      let csv = fs.readFileSync(await download.path(), 'utf8');
      let lines = csv.trim().split(/\r?\n/);
      assert.equal(lines[0], 'category,files,bytes,share_percent');
      assert.equal(lines[1], 'videos,4,4294967296,52.9');
      assert.equal(lines.length, 6);
      assert.doesNotMatch(csv, /Alice|C:/);

      const saved = await page.evaluate(() => window.__saved);
      assert.deepEqual(saved.at(-1), { scanSkip: ['node_modules', 'video-temp'] });
      const calls = await page.evaluate(() => window.__scanCalls);
      assert.deepEqual(calls[0], { skip: ['node_modules', 'video-temp'] });
      assert.deepEqual(calls[1], { skip: ['node_modules', 'video-temp'] });

      await page.locator('#scanSkipChips .keep-chip button').first().click();
      await page.waitForFunction(() => document.querySelectorAll('#scanSkipChips .keep-chip').length === 1);
      assert.equal((await page.evaluate(() => window.__saved)).at(-1).scanSkip[0], 'video-temp');

      await page.locator('#largeFilesScan').click();
      await page.waitForFunction(() => window.__scanCalls.length === 3);
      assert.deepEqual((await page.evaluate(() => window.__scanCalls)).at(-1), { skip: ['video-temp'] });
      assert.equal(await page.locator('#largeFilesList .large-file-row').count(), 3);
      assert.doesNotMatch(await page.locator('#largeFilesList').textContent(), /clip\.mp4/);

      await page.evaluate(() => {
        window.__breakdown = { categories: [], totalFiles: 0, totalBytes: 0, scanned: 8, skipped: 0, truncated: false };
      });
      await page.locator('#storageBreakdownScan').click();
      await page.waitForFunction(() => !document.querySelector('#storageBreakdownEmpty')?.hidden);
      assert.match(await page.locator('#storageBreakdownEmpty').textContent(), /^no files found/);
      assert.equal(await page.locator('#storageBreakdownBars').isHidden(), true);
      assert.equal(await page.locator('#storageBreakdownSave').isHidden(), true);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          card: box('#storageCard'),
          breakdown: box('#storageBreakdown'),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: card leaves frame`);
      assert.ok(layout.breakdown.right <= viewport.width + 1, `${viewport.width}: breakdown leaves frame`);
      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
