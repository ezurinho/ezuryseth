'use strict';

// Round 74 end to end in the real page with a stubbed Electron bridge:
// duplicate files paint groups and export only the visible scan, the disk
// breakdown remembers the last saved scan and names what changed, and the
// storage card stays inside desktop and phone widths.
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
    window.__duplicates = {
      scanned: 140,
      candidates: 8,
      hashed: 6,
      skipped: 1,
      truncated: false,
      totalGroups: 2,
      totalWasted: 5 * GB,
      groups: [
        {
          size: 2 * GB,
          wasted: 4 * GB,
          files: [
            { path: 'C:/Users/Alice/Downloads/backup.iso', name: 'backup.iso', size: 2 * GB },
            { path: 'C:/Users/Alice/Documents/backup copy.iso', name: 'backup copy.iso', size: 2 * GB },
            { path: 'C:/Users/Alice/Desktop/backup-old.iso', name: 'backup-old.iso', size: 2 * GB },
          ],
        },
        {
          size: GB,
          wasted: GB,
          files: [
            { path: 'C:/Users/Alice/Downloads/clip.mp4', name: 'clip.mp4', size: GB },
            { path: 'C:/Users/Alice/Desktop/clip-copy.mp4', name: 'clip-copy.mp4', size: GB },
          ],
        },
      ],
    };
    window.__breakdown = {
      categories: [
        { category: 'videos', files: 4, bytes: 4 * GB },
        { category: 'archives', files: 2, bytes: 2 * GB },
      ],
      totalFiles: 6,
      totalBytes: 6 * GB,
      scanned: 130,
      skipped: 0,
      truncated: false,
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.44.0' }),
      getPrefs: () => ok({ scanSkip: ['node_modules'], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => { window.__saved.push(patch); return ok(patch); },
      scanDuplicates: (options) => {
        window.__scanCalls.push(options);
        return ok(window.__duplicates);
      },
      scanStorageBreakdown: () => ok(window.__breakdown),
      showLargeFile: () => ok(null),
      getSmokeTweak: () => Promise.resolve(null),
      getBattery: () => ok({
        available: true, error: false, state: 'On battery', detail: 'Full charge is 90%.',
        percent: 82, health: 90, cycles: 120, minutes: 130,
      }),
      getDiskInfo: () => ok({ root: 'C:\\\\', total: 500 * GB, free: 200 * GB, freePercent: 40 }),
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

test('duplicate files and breakdown comparison work at desktop and phone widths', { timeout: 120000 }, async () => {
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

      await page.waitForSelector('#storageDuplicatesScan');
      assert.equal(await page.locator('#storageDuplicatesSave').isHidden(), true);
      await page.locator('#storageDuplicatesScan').click();
      await page.waitForSelector('#storageDuplicatesList:not([hidden]) .duplicate-row');
      const rows = await page.locator('#storageDuplicatesList .duplicate-row strong').allTextContents();
      assert.deepEqual(rows, ['2 GB × 3 copies · 4 GB wasted', '1 GB × 2 copies · 1 GB wasted']);
      assert.match(await page.locator('#storageDuplicatesList .duplicate-row small').nth(0).textContent(), /backup\.iso · backup copy\.iso · backup-old\.iso/);
      assert.match(await page.locator('#storageDuplicatesCount').textContent(), /^2 groups · 5 GB wasted · hashed 6 files · 1 skipped$/);
      assert.match(await page.locator('#storageDuplicatesNote').textContent(), /Scanned 140 entries · 1 skipped/);
      assert.equal(await page.locator('#storageDuplicatesSave').isVisible(), true);
      assert.equal(await page.locator('#storageDuplicatesScan').textContent(), 'scan again');
      assert.deepEqual(await page.evaluate(() => window.__scanCalls.at(-1)), { skip: ['node_modules'] });

      let pending = page.waitForEvent('download');
      await page.click('#storageDuplicatesSave');
      let download = await pending;
      assert.match(download.suggestedFilename(), /^ezuryseth-duplicate-files-\d{4}-\d{2}-\d{2}\.csv$/);
      let csv = fs.readFileSync(await download.path(), 'utf8');
      let lines = csv.trim().split(/\r?\n/);
      assert.equal(lines[0], 'group,size_bytes,copies,wasted_bytes,file_name,file_path');
      assert.equal(lines.length, 6);
      assert.match(lines[1], /^1,2147483648,3,4294967296,backup\.iso,C:\/Users\/Alice\/Downloads\/backup\.iso$/);
      assert.match(lines[5], /^2,1073741824,2,1073741824,clip-copy\.mp4,/);

      await page.locator('#storageBreakdownScan').click();
      await page.waitForSelector('#storageBreakdownBars:not([hidden]) .breakdown-row');
      assert.match(await page.locator('#storageBreakdownDelta').textContent(), /^first saved scan · the next scan shows what changed$/);
      const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ezuryseth.breakdown.last')));
      assert.equal(stored.totalBytes, 6 * 1024 * 1024 * 1024);

      await page.evaluate(() => {
        const GB = 1024 * 1024 * 1024;
        window.__breakdown = {
          categories: [
            { category: 'videos', files: 5, bytes: 5 * GB },
            { category: 'archives', files: 1, bytes: 1.5 * GB },
          ],
          totalFiles: 6,
          totalBytes: 6.5 * GB,
          scanned: 140,
          skipped: 0,
          truncated: false,
        };
      });
      await page.locator('#storageBreakdownScan').click();
      await page.waitForFunction(() => /vs last scan/.test(document.querySelector('#storageBreakdownDelta')?.textContent || ''));
      const delta = await page.locator('#storageBreakdownDelta').textContent();
      assert.match(delta, /^vs last scan \(\d{4}-\d{2}-\d{2}\): \+1 GB videos · -512 MB archives$/);

      await page.evaluate(() => {
        window.__duplicates = { groups: [], totalGroups: 0, totalWasted: 0, scanned: 9, candidates: 0, hashed: 0, skipped: 0, truncated: false };
      });
      await page.locator('#storageDuplicatesScan').click();
      await page.waitForFunction(() => !document.querySelector('#storageDuplicatesEmpty')?.hidden);
      assert.match(await page.locator('#storageDuplicatesEmpty').textContent(), /^no duplicate files of 1 MB or more/);
      assert.equal(await page.locator('#storageDuplicatesList').isHidden(), true);
      assert.equal(await page.locator('#storageDuplicatesSave').isHidden(), true);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          card: box('#storageCard'),
          duplicates: box('#storageDuplicates'),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: card leaves frame`);
      assert.ok(layout.duplicates.right <= viewport.width + 1, `${viewport.width}: duplicates leave frame`);
      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
