'use strict';

// Round 100 end to end in the real page with a stubbed Electron bridge: the
// memory card shows the memory sticks, speed, channels and slots, copies a
// plain summary, handles the slow, empty and error paths and stays inside the
// PC health card at 1920, 1440 and 390 px.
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

const MEMORY_FULL = {
  available: true,
  readable: true,
  rows: [
    { title: '8 GB · DDR4 DIMM', meta: 'P0 CHANNEL A · DIMM 0 · TEAMGROUP-UD4-3200', state: '3200 MT/s', speedText: '3200 MT/s', slow: false, text: '8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL A · DIMM 0 · TEAMGROUP-UD4-3200' },
    { title: '8 GB · DDR4 DIMM', meta: 'P0 CHANNEL A · DIMM 1 · TEAMGROUP-UD4-3200', state: '3200 MT/s', speedText: '3200 MT/s', slow: false, text: '8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL A · DIMM 1 · TEAMGROUP-UD4-3200' },
    { title: '8 GB · DDR4 DIMM', meta: 'P0 CHANNEL B · DIMM 0 · TEAMGROUP-UD4-3200', state: '3200 MT/s', speedText: '3200 MT/s', slow: false, text: '8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL B · DIMM 0 · TEAMGROUP-UD4-3200' },
    { title: '8 GB · DDR4 DIMM', meta: 'P0 CHANNEL B · DIMM 1 · TEAMGROUP-UD4-3200', state: '3200 MT/s', speedText: '3200 MT/s', slow: false, text: '8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL B · DIMM 1 · TEAMGROUP-UD4-3200' },
  ],
  total: 4,
  totalBytes: 34359738368,
  totalText: '32 GB',
  speed: 3200,
  speedText: '3200 MT/s',
  ratedSpeed: 3200,
  ratedText: '3200 MT/s',
  slow: false,
  channels: 2,
  channelText: 'dual channel',
  sharedChannel: false,
  slotsUsed: 4,
  slotsTotal: 4,
  slotsText: '4 of 4',
  maxText: '128 GB',
  tone: 'ok',
  summary: '32 GB of memory · 4 sticks · 3200 MT/s · dual channel · 4 of 4 slots used.',
  detail: 'read from the Windows memory records · 4 of 4 slots used · max 128 GB · read-only. nothing is changed.',
  stats: { total: '32 GB', sticks: '4', speed: '3200 MT/s', slots: '4 of 4' },
  text: 'Ezuryseth memory\n32 GB of memory · 4 sticks · 3200 MT/s · dual channel · 4 of 4 slots used.\nread from the Windows memory records · 4 of 4 slots used · max 128 GB · read-only. nothing is changed.\n8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL A · DIMM 0 · TEAMGROUP-UD4-3200\n8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL A · DIMM 1 · TEAMGROUP-UD4-3200\n8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL B · DIMM 0 · TEAMGROUP-UD4-3200\n8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL B · DIMM 1 · TEAMGROUP-UD4-3200',
};

const MEMORY_SLOW = {
  available: true,
  readable: true,
  rows: [
    { title: '8 GB · DDR4 DIMM', meta: 'P0 CHANNEL A · DIMM 0 · TEAMGROUP-UD4-3200', state: '2133 MT/s', speedText: '2133 MT/s', slow: true, text: '8 GB · DDR4 DIMM · 2133 MT/s · P0 CHANNEL A · DIMM 0 · TEAMGROUP-UD4-3200' },
    { title: '8 GB · DDR4 DIMM', meta: 'P0 CHANNEL B · DIMM 0 · TEAMGROUP-UD4-3200', state: '2133 MT/s', speedText: '2133 MT/s', slow: true, text: '8 GB · DDR4 DIMM · 2133 MT/s · P0 CHANNEL B · DIMM 0 · TEAMGROUP-UD4-3200' },
  ],
  total: 2,
  totalBytes: 17179869184,
  totalText: '16 GB',
  speed: 2133,
  speedText: '2133 MT/s',
  ratedSpeed: 3200,
  ratedText: '3200 MT/s',
  slow: true,
  channels: 2,
  channelText: 'dual channel',
  sharedChannel: false,
  slotsUsed: 2,
  slotsTotal: 4,
  slotsText: '2 of 4',
  maxText: '128 GB',
  tone: 'warn',
  summary: '16 GB of memory · 2 sticks · running at 2133 MT/s (rated 3200 MT/s) · dual channel · 2 of 4 slots used.',
  detail: 'read from the Windows memory records · running below the rated speed · 2 of 4 slots used · max 128 GB · read-only. nothing is changed.',
  stats: { total: '16 GB', sticks: '2', speed: '2133 MT/s', slots: '2 of 4' },
  text: 'Ezuryseth memory\n16 GB of memory · 2 sticks · running at 2133 MT/s (rated 3200 MT/s) · dual channel · 2 of 4 slots used.\nread from the Windows memory records · running below the rated speed · 2 of 4 slots used · max 128 GB · read-only. nothing is changed.\n8 GB · DDR4 DIMM · 2133 MT/s · P0 CHANNEL A · DIMM 0 · TEAMGROUP-UD4-3200\n8 GB · DDR4 DIMM · 2133 MT/s · P0 CHANNEL B · DIMM 0 · TEAMGROUP-UD4-3200',
};

const MEMORY_EMPTY = {
  available: true,
  readable: true,
  rows: [],
  total: 0,
  totalBytes: 0,
  totalText: '',
  speed: 0,
  speedText: '',
  ratedSpeed: 0,
  ratedText: '',
  slow: false,
  channels: 0,
  channelText: '',
  sharedChannel: false,
  slotsUsed: 0,
  slotsTotal: 0,
  slotsText: '',
  maxText: '',
  tone: 'ok',
  summary: 'no memory sticks were found.',
  detail: 'read from the Windows memory records · read-only. nothing is changed.',
  stats: { total: '—', sticks: '—', speed: '—', slots: '—' },
  text: 'Ezuryseth memory\nno memory sticks were found.\nread from the Windows memory records · read-only. nothing is changed.',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__memoryCalls = 0;
    window.__memoryFail = false;
    window.__memoryMode = 'full';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.81.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getMemoryInfo: () => {
        window.__memoryCalls += 1;
        if (window.__memoryFail) return Promise.resolve({ ok: false, error: 'Windows did not return the memory list.' });
        const mode = window.__memoryMode;
        const data = mode === 'empty' ? payload.empty : mode === 'slow' ? payload.slow : payload.full;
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

test('the memory card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { full: MEMORY_FULL, slow: MEMORY_SLOW, empty: MEMORY_EMPTY };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#memoryLoad');
      assert.equal(await page.locator('#memoryState').textContent(), 'not read yet');
      assert.equal(await page.locator('#memoryList').isHidden(), true);
      assert.equal(await page.locator('#memoryCopy').isDisabled(), true);
      assert.equal(await page.locator('#memoryTotal').textContent(), '—');
      assert.equal(await page.locator('#memorySticks').textContent(), '—');
      assert.equal(await page.locator('#memorySpeed').textContent(), '—');
      assert.equal(await page.locator('#memorySlots').textContent(), '—');
      assert.equal(await page.locator('#memoryLoad').textContent(), 'check memory');
      assert.equal(await page.locator('#memoryCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#memoryCard').getAttribute('data-tone'), 'ok');

      await page.locator('#memoryLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#memoryList li').length === 4);
      assert.equal(await page.locator('#memoryLoad').textContent(), 'check again');
      assert.equal(await page.locator('#memoryCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#memoryCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#memoryState').textContent(), MEMORY_FULL.summary);
      assert.equal(await page.locator('#memoryDetail').textContent(), MEMORY_FULL.detail);
      assert.equal(await page.locator('#memoryTotal').textContent(), '32 GB');
      assert.equal(await page.locator('#memorySticks').textContent(), '4');
      assert.equal(await page.locator('#memorySpeed').textContent(), '3200 MT/s');
      assert.equal(await page.locator('#memorySlots').textContent(), '4 of 4');
      assert.equal(await page.locator('#memoryList').isVisible(), true);
      assert.equal(await page.locator('#memoryCopy').isDisabled(), false);
      const first = page.locator('#memoryList li').first();
      assert.equal(await first.getAttribute('data-slow'), 'false');
      assert.equal(await first.locator('strong').textContent(), '8 GB · DDR4 DIMM');
      assert.equal(await first.locator('small').textContent(), 'P0 CHANNEL A · DIMM 0 · TEAMGROUP-UD4-3200');
      assert.equal(await first.locator('.memory-state').textContent(), '3200 MT/s');
      const last = page.locator('#memoryList li').last();
      assert.equal(await last.getAttribute('data-slow'), 'false');
      assert.equal(await last.locator('strong').textContent(), '8 GB · DDR4 DIMM');
      assert.equal(await last.locator('small').textContent(), 'P0 CHANNEL B · DIMM 1 · TEAMGROUP-UD4-3200');
      assert.equal(await last.locator('.memory-state').textContent(), '3200 MT/s');

      await page.locator('#memoryCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth memory'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth memory\n32 GB of memory · 4 sticks · 3200 MT\/s · dual channel · 4 of 4 slots used\./);
      assert.match(await page.locator('#toast').textContent(), /Memory summary copied/);
      assert.equal(await page.evaluate(() => window.__memoryCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#memoryCard');
        const list = box('#memoryList');
        const restart = document.querySelector('#restartCard');
        const memory = document.querySelector('#memoryCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterRestart: Boolean(restart.compareDocumentPosition(memory) & follows),
          beforeRelease: Boolean(memory.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: memory card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: memory card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: memory list leaves the card`);
      assert.equal(layout.afterRestart, true, `${viewport.width}: memory card is not after the pending restart card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: memory card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__memoryMode = 'slow'; });
        await page.locator('#memoryLoad').click();
        await page.waitForFunction(() => /running at 2133 MT\/s/.test(document.querySelector('#memoryState')?.textContent || ''));
        assert.equal(await page.locator('#memoryCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#memoryState').textContent(), MEMORY_SLOW.summary);
        assert.equal(await page.locator('#memoryDetail').textContent(), MEMORY_SLOW.detail);
        assert.equal(await page.locator('#memoryTotal').textContent(), '16 GB');
        assert.equal(await page.locator('#memorySticks').textContent(), '2');
        assert.equal(await page.locator('#memorySpeed').textContent(), '2133 MT/s');
        assert.equal(await page.locator('#memorySlots').textContent(), '2 of 4');
        assert.equal(await page.locator('#memoryList li').first().getAttribute('data-slow'), 'true');
        assert.equal(await page.locator('#memoryList li').first().locator('.memory-state').textContent(), '2133 MT/s');

        await page.evaluate(() => { window.__memoryMode = 'empty'; });
        await page.locator('#memoryLoad').click();
        await page.waitForFunction(() => document.querySelector('#memoryState')?.textContent === 'no memory sticks were found.');
        assert.equal(await page.locator('#memoryCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#memoryDetail').textContent(), 'read from the Windows memory records · read-only. nothing is changed.');
        assert.equal(await page.locator('#memoryList').isHidden(), true);
        assert.equal(await page.locator('#memoryTotal').textContent(), '—');
        assert.equal(await page.locator('#memorySticks').textContent(), '—');
        assert.equal(await page.locator('#memorySpeed').textContent(), '—');
        assert.equal(await page.locator('#memorySlots').textContent(), '—');
        assert.equal(await page.locator('#memoryCopy').isDisabled(), false);

        await page.evaluate(() => { window.__memoryFail = true; });
        await page.locator('#memoryLoad').click();
        await page.waitForFunction(() => /did not return the memory list/.test(document.querySelector('#memoryState')?.textContent || ''));
        assert.equal(await page.locator('#memoryDetail').textContent(), 'the memory list could not be read. nothing was changed.');
        assert.equal(await page.locator('#memoryList').isHidden(), true);
        assert.equal(await page.locator('#memoryCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the memory list/i);
        assert.equal(await page.evaluate(() => window.__memoryCalls), 4);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
