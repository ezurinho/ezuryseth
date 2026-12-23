'use strict';

// Round 101 end to end in the real page with a stubbed Electron bridge: the
// firmware card shows the board, the BIOS version and date and the PC type,
// copies a plain summary, handles the calm, empty and error paths and stays
// inside the PC health card at 1920, 1440 and 390 px.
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

const FIRMWARE_FULL = {
  available: true,
  readable: true,
  board: { maker: 'Gigabyte Technology Co., Ltd.', makerShort: 'Gigabyte', model: 'Z790 AORUS ELITE AX', version: '1.0' },
  bios: { maker: 'American Megatrends International, LLC.', makerShort: 'American Megatrends', version: 'FHc', date: '2023-11-09', ageYears: 3, old: true },
  system: { maker: 'Gigabyte Technology Co., Ltd.', makerShort: 'Gigabyte', model: 'Z790 AORUS ELITE AX', family: 'Z790 MB', type: 'desktop' },
  rows: [
    { id: 'board', label: 'board', detail: 'Gigabyte Technology Co., Ltd. · version 1.0', state: 'Z790 AORUS ELITE AX', old: false },
    { id: 'bios', label: 'bios', detail: 'American Megatrends International, LLC. · version FHc', state: '2023-11-09', old: true },
    { id: 'type', label: 'pc type', detail: 'system family Z790 MB', state: 'desktop', old: false },
  ],
  tone: 'warn',
  stats: { bios: 'FHc', biosDate: '2023-11-09', board: 'Z790 AORUS ELITE AX', type: 'desktop' },
  summary: 'board Gigabyte Z790 AORUS ELITE AX · bios FHc from 2023-11-09 (3 years old) · desktop.',
  detail: 'read from the Windows firmware records · bios by American Megatrends · read-only. nothing is changed.',
  text: 'Ezuryseth firmware\nboard Gigabyte Z790 AORUS ELITE AX · bios FHc from 2023-11-09 (3 years old) · desktop.\nread from the Windows firmware records · bios by American Megatrends · read-only. nothing is changed.\nboard · Gigabyte Technology Co., Ltd. · version 1.0 · Z790 AORUS ELITE AX\nbios · American Megatrends International, LLC. · version FHc · 2023-11-09\npc type · system family Z790 MB · desktop',
};

const FIRMWARE_CALM = {
  available: true,
  readable: true,
  board: { maker: 'Gigabyte Technology Co., Ltd.', makerShort: 'Gigabyte', model: 'Z790 AORUS ELITE AX', version: '1.0' },
  bios: { maker: 'American Megatrends International, LLC.', makerShort: 'American Megatrends', version: 'FJd', date: '2025-06-01', ageYears: 1, old: false },
  system: { maker: 'Gigabyte Technology Co., Ltd.', makerShort: 'Gigabyte', model: 'Z790 AORUS ELITE AX', family: 'Z790 MB', type: 'desktop' },
  rows: [
    { id: 'board', label: 'board', detail: 'Gigabyte Technology Co., Ltd. · version 1.0', state: 'Z790 AORUS ELITE AX', old: false },
    { id: 'bios', label: 'bios', detail: 'American Megatrends International, LLC. · version FJd', state: '2025-06-01', old: false },
    { id: 'type', label: 'pc type', detail: 'system family Z790 MB', state: 'desktop', old: false },
  ],
  tone: 'ok',
  stats: { bios: 'FJd', biosDate: '2025-06-01', board: 'Z790 AORUS ELITE AX', type: 'desktop' },
  summary: 'board Gigabyte Z790 AORUS ELITE AX · bios FJd from 2025-06-01 · desktop.',
  detail: 'read from the Windows firmware records · bios by American Megatrends · read-only. nothing is changed.',
  text: 'Ezuryseth firmware\nboard Gigabyte Z790 AORUS ELITE AX · bios FJd from 2025-06-01 · desktop.\nread from the Windows firmware records · bios by American Megatrends · read-only. nothing is changed.\nboard · Gigabyte Technology Co., Ltd. · version 1.0 · Z790 AORUS ELITE AX\nbios · American Megatrends International, LLC. · version FJd · 2025-06-01\npc type · system family Z790 MB · desktop',
};

const FIRMWARE_EMPTY = {
  available: true,
  readable: true,
  board: { maker: '', makerShort: '', model: '', version: '' },
  bios: { maker: '', makerShort: '', version: '', date: '', ageYears: 0, old: false },
  system: { maker: '', makerShort: '', model: '', family: '', type: '' },
  rows: [],
  tone: 'ok',
  stats: { bios: '—', biosDate: '—', board: '—', type: '—' },
  summary: 'no firmware records were found.',
  detail: 'read from the Windows firmware records · read-only. nothing is changed.',
  text: 'Ezuryseth firmware\nno firmware records were found.\nread from the Windows firmware records · read-only. nothing is changed.',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__firmwareCalls = 0;
    window.__firmwareFail = false;
    window.__firmwareMode = 'full';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.82.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getFirmwareInfo: () => {
        window.__firmwareCalls += 1;
        if (window.__firmwareFail) return Promise.resolve({ ok: false, error: 'Windows did not return the firmware list.' });
        const mode = window.__firmwareMode;
        const data = mode === 'empty' ? payload.empty : mode === 'calm' ? payload.calm : payload.full;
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

test('the firmware card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { full: FIRMWARE_FULL, calm: FIRMWARE_CALM, empty: FIRMWARE_EMPTY };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#firmwareLoad');
      assert.equal(await page.locator('#firmwareState').textContent(), 'not read yet');
      assert.equal(await page.locator('#firmwareList').isHidden(), true);
      assert.equal(await page.locator('#firmwareCopy').isDisabled(), true);
      assert.equal(await page.locator('#firmwareBios').textContent(), '—');
      assert.equal(await page.locator('#firmwareBiosDate').textContent(), '—');
      assert.equal(await page.locator('#firmwareBoard').textContent(), '—');
      assert.equal(await page.locator('#firmwareType').textContent(), '—');
      assert.equal(await page.locator('#firmwareLoad').textContent(), 'check firmware');
      assert.equal(await page.locator('#firmwareCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#firmwareCard').getAttribute('data-tone'), 'ok');

      await page.locator('#firmwareLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#firmwareList li').length === 3);
      assert.equal(await page.locator('#firmwareLoad').textContent(), 'check again');
      assert.equal(await page.locator('#firmwareCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#firmwareCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#firmwareState').textContent(), FIRMWARE_FULL.summary);
      assert.equal(await page.locator('#firmwareDetail').textContent(), FIRMWARE_FULL.detail);
      assert.equal(await page.locator('#firmwareBios').textContent(), 'FHc');
      assert.equal(await page.locator('#firmwareBiosDate').textContent(), '2023-11-09');
      assert.equal(await page.locator('#firmwareBoard').textContent(), 'Z790 AORUS ELITE AX');
      assert.equal(await page.locator('#firmwareType').textContent(), 'desktop');
      assert.equal(await page.locator('#firmwareList').isVisible(), true);
      assert.equal(await page.locator('#firmwareCopy').isDisabled(), false);
      const first = page.locator('#firmwareList li').first();
      assert.equal(await first.getAttribute('data-old'), 'false');
      assert.equal(await first.locator('strong').textContent(), 'board');
      assert.equal(await first.locator('small').textContent(), 'Gigabyte Technology Co., Ltd. · version 1.0');
      assert.equal(await first.locator('.firmware-state').textContent(), 'Z790 AORUS ELITE AX');
      const second = page.locator('#firmwareList li').nth(1);
      assert.equal(await second.getAttribute('data-old'), 'true');
      assert.equal(await second.locator('strong').textContent(), 'bios');
      assert.equal(await second.locator('small').textContent(), 'American Megatrends International, LLC. · version FHc');
      assert.equal(await second.locator('.firmware-state').textContent(), '2023-11-09');
      const third = page.locator('#firmwareList li').nth(2);
      assert.equal(await third.getAttribute('data-old'), 'false');
      assert.equal(await third.locator('strong').textContent(), 'pc type');
      assert.equal(await third.locator('small').textContent(), 'system family Z790 MB');
      assert.equal(await third.locator('.firmware-state').textContent(), 'desktop');

      await page.locator('#firmwareCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth firmware'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth firmware\nboard Gigabyte Z790 AORUS ELITE AX · bios FHc from 2023-11-09 \(3 years old\) · desktop\./);
      assert.match(await page.locator('#toast').textContent(), /Firmware summary copied/);
      assert.equal(await page.evaluate(() => window.__firmwareCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#firmwareCard');
        const list = box('#firmwareList');
        const memory = document.querySelector('#memoryCard');
        const firmware = document.querySelector('#firmwareCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterMemory: Boolean(memory.compareDocumentPosition(firmware) & follows),
          beforeRelease: Boolean(firmware.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: firmware card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: firmware card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: firmware list leaves the card`);
      assert.equal(layout.afterMemory, true, `${viewport.width}: firmware card is not after the memory card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: firmware card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__firmwareMode = 'calm'; });
        await page.locator('#firmwareLoad').click();
        await page.waitForFunction(() => /bios FJd from 2025-06-01/.test(document.querySelector('#firmwareState')?.textContent || ''));
        assert.equal(await page.locator('#firmwareCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#firmwareState').textContent(), FIRMWARE_CALM.summary);
        assert.equal(await page.locator('#firmwareBios').textContent(), 'FJd');
        assert.equal(await page.locator('#firmwareBiosDate').textContent(), '2025-06-01');
        assert.equal(await page.locator('#firmwareList li').nth(1).getAttribute('data-old'), 'false');

        await page.evaluate(() => { window.__firmwareMode = 'empty'; });
        await page.locator('#firmwareLoad').click();
        await page.waitForFunction(() => document.querySelector('#firmwareState')?.textContent === 'no firmware records were found.');
        assert.equal(await page.locator('#firmwareCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#firmwareDetail').textContent(), 'read from the Windows firmware records · read-only. nothing is changed.');
        assert.equal(await page.locator('#firmwareList').isHidden(), true);
        assert.equal(await page.locator('#firmwareBios').textContent(), '—');
        assert.equal(await page.locator('#firmwareBiosDate').textContent(), '—');
        assert.equal(await page.locator('#firmwareBoard').textContent(), '—');
        assert.equal(await page.locator('#firmwareType').textContent(), '—');
        assert.equal(await page.locator('#firmwareCopy').isDisabled(), false);

        await page.evaluate(() => { window.__firmwareFail = true; });
        await page.locator('#firmwareLoad').click();
        await page.waitForFunction(() => /did not return the firmware list/.test(document.querySelector('#firmwareState')?.textContent || ''));
        assert.equal(await page.locator('#firmwareDetail').textContent(), 'the firmware list could not be read. nothing was changed.');
        assert.equal(await page.locator('#firmwareList').isHidden(), true);
        assert.equal(await page.locator('#firmwareCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the firmware list/i);
        assert.equal(await page.evaluate(() => window.__firmwareCalls), 4);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
