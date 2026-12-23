'use strict';

// Round 89 end to end in the real page with a stubbed Electron bridge: the
// system space block lists the big Windows files and folders, names the ones
// that are not present or not counted, copies a plain summary and stays
// inside the storage card at 1920, 1440 and 390 px.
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
    const GB = 1024 * 1024 * 1024;
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__spaceCalls = 0;
    window.__spaceFail = false;
    window.__space = {
      root: 'C:',
      rows: [
        { id: 'hiberfil', label: 'hibernation file', kind: 'file', action: 'admin command', guidance: 'Memory image for hibernate and fast startup. Turn hibernation off with powercfg /h off in an admin terminal to remove it.', path: 'hiberfil.sys', bytes: 6.4 * GB, state: 'present', partial: false },
        { id: 'update-cache', label: 'Windows Update cache', kind: 'folder', action: 'disk cleanup', guidance: 'Downloaded update files. Disk Cleanup > Windows Update Cleanup clears them; Windows downloads them again when needed.', path: 'Windows\\SoftwareDistribution\\Download', bytes: 4.2 * GB, state: 'present', partial: false },
        { id: 'windows-old', label: 'previous Windows install', kind: 'folder', action: 'disk cleanup', guidance: 'Kept for 10 days after an upgrade so you can go back. Disk Cleanup > Previous Windows installation(s) removes it.', path: 'Windows.old', bytes: 3.1 * GB, state: 'present', partial: false },
        { id: 'pagefile', label: 'page file', kind: 'file', action: 'leave on', guidance: 'Extra memory Windows uses when RAM is full. Leave it on; Windows manages the size.', path: 'pagefile.sys', bytes: 2 * GB, state: 'present', partial: false },
        { id: 'crash-dumps', label: 'crash dumps', kind: 'mixed', action: 'safe to clear', guidance: 'Blue screen records. Safe to delete after you read them; Windows writes new ones.', path: 'Windows\\Minidump', bytes: 820 * 1024 * 1024, state: 'present', partial: false },
        { id: 'windows-temp', label: 'Windows temp', kind: 'folder', action: 'cleanup pass', guidance: 'Temporary files from Windows and installers. The cleanup pass clears old files here.', path: 'Windows\\Temp', bytes: 640 * 1024 * 1024, state: 'present', partial: false },
        { id: 'installer', label: 'Windows Installer cache', kind: 'folder', action: 'leave on', guidance: 'Used to repair and uninstall apps. Do not delete it.', path: 'Windows\\Installer', bytes: 520 * 1024 * 1024, state: 'present', partial: false },
        { id: 'delivery-optimization', label: 'Delivery Optimization cache', kind: 'folder', action: 'settings', guidance: 'Update pieces shared with other PCs. Settings > Storage > Temporary files > Delivery Optimization Files clears them.', path: 'Windows\\ServiceProfiles\\NetworkService\\AppData\\Local\\Microsoft\\Windows\\DeliveryOptimization\\Cache', bytes: 380 * 1024 * 1024, state: 'present', partial: false },
        { id: 'swapfile', label: 'swap file', kind: 'file', action: 'leave on', guidance: 'Small file Windows uses for some apps. Leave it on.', path: 'swapfile.sys', bytes: 0, state: 'missing', partial: false },
        { id: 'winsxs', label: 'component store (WinSxS)', kind: 'not-counted', action: 'leave on', guidance: 'Windows system files for updates and repairs. Do not delete. An admin can shrink old versions with DISM /Online /Cleanup-Image /StartComponentCleanup.', path: 'Windows\\WinSxS', bytes: null, state: 'not-counted', partial: false },
        { id: 'restore-points', label: 'System Restore points', kind: 'not-counted', action: 'settings', guidance: 'Snapshots kept by System Protection. Check the space limit in System Protection in Control Panel.', path: 'System Volume Information', bytes: null, state: 'not-counted', partial: false },
      ],
      totalBytes: 18.0 * GB,
      countedItems: 8,
      partialItems: 0,
      missingItems: 1,
      notCountedItems: 2,
      unreadableItems: 0,
      scanned: 4200,
      truncated: false,
      durationMs: 640,
      summary: '18 GB counted · 8 items · 1 not present · 2 not counted',
      detail: 'read-only. sizes of the big Windows files and folders on the system drive. nothing is deleted.',
      text: 'Ezuryseth system space\nDrive: C:\nhibernation file: 6.4 GB · admin command\nTotal counted: 18 GB',
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.70.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * GB, free: 120 * GB, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getSystemSpace: () => {
        window.__spaceCalls += 1;
        if (window.__spaceFail) return Promise.resolve({ ok: false, error: 'The system space scan could not finish.' });
        return ok(JSON.parse(JSON.stringify(window.__space)));
      },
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

test('the system space block reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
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
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#storageSystemSpaceScan');
      assert.equal(await page.locator('#storageSystemSpaceList').isHidden(), true);
      assert.equal(await page.locator('#storageSystemSpaceCopy').isHidden(), true);
      assert.equal(await page.locator('#storageSystemSpaceCount').isHidden(), true);
      assert.equal(await page.locator('#storageSystemSpaceScan').textContent(), 'scan system space');

      await page.locator('#storageSystemSpaceScan').click();
      await page.waitForFunction(() => document.querySelectorAll('#storageSystemSpaceList li').length === 11);
      assert.equal(await page.locator('#storageSystemSpaceScan').textContent(), 'scan again');
      assert.equal(await page.locator('#storageSystemSpaceCount').textContent(), '18 GB counted · 8 items · 1 not present · 2 not counted');
      assert.equal(await page.locator('#storageSystemSpaceList').isVisible(), true);
      assert.equal(await page.locator('#storageSystemSpaceList li').count(), 11);
      assert.equal(await page.locator('#storageSystemSpaceList li').first().getAttribute('data-state'), 'present');
      assert.match(await page.locator('#storageSystemSpaceList li').first().textContent(), /^hibernation file.*powercfg \/h off.*6 GB$/);
      const swap = page.locator('#storageSystemSpaceList li', { hasText: 'swap file' });
      assert.equal(await swap.getAttribute('data-state'), 'missing');
      assert.match(await swap.textContent(), /not present$/);
      const winsxs = page.locator('#storageSystemSpaceList li', { hasText: 'component store' });
      assert.equal(await winsxs.getAttribute('data-state'), 'not-counted');
      assert.match(await winsxs.textContent(), /not counted$/);
      assert.equal(await page.locator('#storageSystemSpaceCopy').isHidden(), false);
      assert.equal(await page.locator('#storageSystemSpaceCopy').isDisabled(), false);
      await page.locator('#storageSystemSpaceCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth system space'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth system space\nDrive: C:\n/);
      assert.match(await page.locator('#toast').textContent(), /System space summary copied/);
      assert.equal(await page.evaluate(() => window.__spaceCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const card = box('#storageCard');
        const block = box('#storageSystemSpace');
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          card,
          block,
          listInside: inside(box('#storageSystemSpaceList'), block),
          blockInside: inside(block, card),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: storage card leaves frame`);
      assert.equal(layout.blockInside, true, `${viewport.width}: system space block leaves the storage card`);
      assert.equal(layout.listInside, true, `${viewport.width}: system space list leaves the block`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__spaceFail = true; });
        await page.locator('#storageSystemSpaceScan').click();
        await page.waitForFunction(() => /could not finish/.test(document.querySelector('#storageSystemSpaceEmpty')?.textContent || ''));
        assert.equal(await page.locator('#storageSystemSpaceList').isHidden(), true);
        assert.equal(await page.locator('#storageSystemSpaceCopy').isHidden(), true);
        assert.equal(await page.locator('#storageSystemSpaceCount').isHidden(), true);
        assert.match(await page.locator('#storageSystemSpaceNote').textContent(), /could not finish/);
        assert.match(await page.locator('#toast').textContent(), /system space/i);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
