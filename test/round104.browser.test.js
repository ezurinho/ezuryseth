'use strict';

// Round 104 end to end in the real page with a stubbed Electron bridge: the
// page file card shows the size, the use, the peak and the size setting,
// copies a plain summary, handles the warn, no page file and error paths and
// stays inside the PC health card at 1920, 1440 and 390 px.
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

const PAGE_CUSTOM = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { size: '48 GB', inUse: '3.7 GB', peak: '13.6 GB', managed: 'custom' },
  rows: [
    { id: 'pagefile', label: 'page file', detail: 'C:\\pagefile.sys · the hidden file windows uses when ram is full.', state: '48 GB', warn: false },
    { id: 'inuse', label: 'in use', detail: '3.7 GB of 48 GB in use right now.', state: '8%', warn: false },
    { id: 'peak', label: 'peak', detail: 'the most the page file has used since the last start.', state: '13.6 GB', warn: false },
    { id: 'managed', label: 'managed by', detail: 'a custom size is set in windows: 48 GB to 96 GB.', state: 'custom', warn: false },
  ],
  summary: 'page file 48 GB · 3.7 GB in use · peak 13.6 GB · custom size from 48 GB to 96 GB.',
  detail: 'read from the Windows page file settings · read-only. nothing is changed.',
  text: 'Ezuryseth page file\npage file 48 GB · 3.7 GB in use · peak 13.6 GB · custom size from 48 GB to 96 GB.\nread from the Windows page file settings · read-only. nothing is changed.\npage file · C:\\pagefile.sys · the hidden file windows uses when ram is full. · 48 GB\nin use · 3.7 GB of 48 GB in use right now. · 8%\npeak · the most the page file has used since the last start. · 13.6 GB\nmanaged by · a custom size is set in windows: 48 GB to 96 GB. · custom',
};

const PAGE_FULL = {
  available: true,
  readable: true,
  tone: 'warn',
  stats: { size: '8 GB', inUse: '7.2 GB', peak: '7.8 GB', managed: 'windows' },
  rows: [
    { id: 'pagefile', label: 'page file', detail: 'C:\\pagefile.sys · the hidden file windows uses when ram is full.', state: '8 GB', warn: false },
    { id: 'inuse', label: 'in use', detail: '7.2 GB of 8 GB in use right now.', state: '90%', warn: true },
    { id: 'peak', label: 'peak', detail: 'the most the page file has used since the last start.', state: '7.8 GB', warn: false },
    { id: 'managed', label: 'managed by', detail: 'windows sets the size.', state: 'windows', warn: false },
  ],
  summary: 'page file 8 GB · 7.2 GB in use · peak 7.8 GB · windows manages the size · almost full.',
  detail: 'read from the Windows page file settings · read-only. nothing is changed.',
  text: 'Ezuryseth page file\npage file 8 GB · 7.2 GB in use · peak 7.8 GB · windows manages the size · almost full.\nread from the Windows page file settings · read-only. nothing is changed.\npage file · C:\\pagefile.sys · the hidden file windows uses when ram is full. · 8 GB\nin use · 7.2 GB of 8 GB in use right now. · 90%\npeak · the most the page file has used since the last start. · 7.8 GB\nmanaged by · windows sets the size. · windows',
};

const PAGE_NONE = {
  available: true,
  readable: true,
  tone: 'warn',
  stats: { size: '—', inUse: '—', peak: '—', managed: 'off' },
  rows: [
    { id: 'pagefile', label: 'page file', detail: 'windows has no page file on this pc. some apps and crash dumps need one.', state: 'off', warn: true },
  ],
  summary: 'no page file is set.',
  detail: 'read from the Windows page file settings · read-only. nothing is changed.',
  text: 'Ezuryseth page file\nno page file is set.\nread from the Windows page file settings · read-only. nothing is changed.\npage file · windows has no page file on this pc. some apps and crash dumps need one. · off',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__pageFileCalls = 0;
    window.__pageFileFail = false;
    window.__pageFileMode = 'custom';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.85.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getPageFile: () => {
        window.__pageFileCalls += 1;
        if (window.__pageFileFail) return Promise.resolve({ ok: false, error: 'Windows did not return the page file settings.' });
        const data = payload[window.__pageFileMode] || payload.custom;
        return ok(JSON.parse(JSON.stringify(data)));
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

test('the page file card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { custom: PAGE_CUSTOM, full: PAGE_FULL, none: PAGE_NONE };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#pageFileLoad');
      assert.equal(await page.locator('#pageFileState').textContent(), 'not read yet');
      assert.equal(await page.locator('#pageFileList').isHidden(), true);
      assert.equal(await page.locator('#pageFileCopy').isDisabled(), true);
      assert.equal(await page.locator('#pageFileSize').textContent(), '—');
      assert.equal(await page.locator('#pageFileInUse').textContent(), '—');
      assert.equal(await page.locator('#pageFilePeak').textContent(), '—');
      assert.equal(await page.locator('#pageFileManaged').textContent(), '—');
      assert.equal(await page.locator('#pageFileLoad').textContent(), 'check page file');
      assert.equal(await page.locator('#pageFileCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#pageFileCard').getAttribute('data-tone'), 'ok');

      await page.locator('#pageFileLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#pageFileList li').length === 4);
      assert.equal(await page.locator('#pageFileLoad').textContent(), 'check again');
      assert.equal(await page.locator('#pageFileCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#pageFileCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#pageFileState').textContent(), PAGE_CUSTOM.summary);
      assert.equal(await page.locator('#pageFileDetail').textContent(), PAGE_CUSTOM.detail);
      assert.equal(await page.locator('#pageFileSize').textContent(), '48 GB');
      assert.equal(await page.locator('#pageFileInUse').textContent(), '3.7 GB');
      assert.equal(await page.locator('#pageFilePeak').textContent(), '13.6 GB');
      assert.equal(await page.locator('#pageFileManaged').textContent(), 'custom');
      assert.equal(await page.locator('#pageFileList').isVisible(), true);
      assert.equal(await page.locator('#pageFileCopy').isDisabled(), false);
      const first = page.locator('#pageFileList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'false');
      assert.equal(await first.locator('strong').textContent(), 'page file');
      assert.equal(await first.locator('small').textContent(), 'C:\\pagefile.sys · the hidden file windows uses when ram is full.');
      assert.equal(await first.locator('.pagefile-state').textContent(), '48 GB');
      const second = page.locator('#pageFileList li').nth(1);
      assert.equal(await second.locator('strong').textContent(), 'in use');
      assert.equal(await second.locator('small').textContent(), '3.7 GB of 48 GB in use right now.');
      assert.equal(await second.locator('.pagefile-state').textContent(), '8%');
      const third = page.locator('#pageFileList li').nth(2);
      assert.equal(await third.locator('strong').textContent(), 'peak');
      assert.equal(await third.locator('small').textContent(), 'the most the page file has used since the last start.');
      assert.equal(await third.locator('.pagefile-state').textContent(), '13.6 GB');
      const fourth = page.locator('#pageFileList li').nth(3);
      assert.equal(await fourth.locator('strong').textContent(), 'managed by');
      assert.equal(await fourth.locator('small').textContent(), 'a custom size is set in windows: 48 GB to 96 GB.');
      assert.equal(await fourth.locator('.pagefile-state').textContent(), 'custom');

      await page.locator('#pageFileCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth page file'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth page file\npage file 48 GB · 3\.7 GB in use/);
      assert.match(await page.locator('#toast').textContent(), /Page file summary copied/);
      assert.equal(await page.evaluate(() => window.__pageFileCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#pageFileCard');
        const list = box('#pageFileList');
        const network = document.querySelector('#networkCard');
        const pageFile = document.querySelector('#pageFileCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterNetwork: Boolean(network.compareDocumentPosition(pageFile) & follows),
          beforeRelease: Boolean(pageFile.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: page file card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: page file card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: page file list leaves the card`);
      assert.equal(layout.afterNetwork, true, `${viewport.width}: page file card is not after the network card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: page file card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__pageFileMode = 'full'; });
        await page.locator('#pageFileLoad').click();
        await page.waitForFunction(() => /almost full/.test(document.querySelector('#pageFileState')?.textContent || ''));
        assert.equal(await page.locator('#pageFileCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#pageFileState').textContent(), PAGE_FULL.summary);
        assert.equal(await page.locator('#pageFileInUse').textContent(), '7.2 GB');
        assert.equal(await page.locator('#pageFileManaged').textContent(), 'windows');
        assert.equal(await page.locator('#pageFileList li').nth(1).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#pageFileList li').nth(1).locator('.pagefile-state').textContent(), '90%');
        assert.equal(await page.locator('#pageFileList li').nth(3).locator('small').textContent(), 'windows sets the size.');

        await page.evaluate(() => { window.__pageFileMode = 'none'; });
        await page.locator('#pageFileLoad').click();
        await page.waitForFunction(() => /no page file is set/.test(document.querySelector('#pageFileState')?.textContent || ''));
        assert.equal(await page.locator('#pageFileCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#pageFileSize').textContent(), '—');
        assert.equal(await page.locator('#pageFileInUse').textContent(), '—');
        assert.equal(await page.locator('#pageFilePeak').textContent(), '—');
        assert.equal(await page.locator('#pageFileManaged').textContent(), 'off');
        assert.equal(await page.locator('#pageFileList li').count(), 1);
        assert.equal(await page.locator('#pageFileList li').first().getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#pageFileList li').first().locator('strong').textContent(), 'page file');
        assert.equal(await page.locator('#pageFileList li').first().locator('.pagefile-state').textContent(), 'off');

        await page.evaluate(() => { window.__pageFileFail = true; });
        await page.locator('#pageFileLoad').click();
        await page.waitForFunction(() => /did not return the page file settings/.test(document.querySelector('#pageFileState')?.textContent || ''));
        assert.equal(await page.locator('#pageFileDetail').textContent(), 'the page file settings could not be read. nothing was changed.');
        assert.equal(await page.locator('#pageFileList').isHidden(), true);
        assert.equal(await page.locator('#pageFileCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the page file settings/i);
        assert.equal(await page.evaluate(() => window.__pageFileCalls), 4);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
