'use strict';

// Round 108 end to end in the real page with a stubbed Electron bridge: the
// crash dump card shows the dump type, the auto restart switch, the minidump
// folder, the dump file and the overwrite switch, copies a plain summary,
// handles the saved dumps, no dump type, unknown and error paths and stays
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

const CRASH_REAL = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { dumpType: 'small', autoRestart: 'on', minidumps: '0', dumpFile: 'none', status: 'clean' },
  rows: [
    { id: 'type', label: 'dump type', detail: 'windows saves a small memory dump when the pc blue screens.', state: 'small', warn: false },
    { id: 'restart', label: 'auto restart', detail: 'the pc restarts by itself after a blue screen.', state: 'on', warn: false },
    { id: 'minidumps', label: 'minidumps', detail: 'no minidump is saved in c:\\windows\\minidump yet.', state: '0', warn: false },
    { id: 'dumpfile', label: 'dump file', detail: 'the full dump goes to c:\\windows\\memory.dmp · not there yet.', state: 'none', warn: false },
    { id: 'overwrite', label: 'overwrite', detail: 'a new dump replaces the old one.', state: 'on', warn: false },
  ],
  summary: 'crash dump small · auto restart on · 0 minidumps · dump file none.',
  detail: 'read from the Windows crash dump settings · read-only. nothing is changed.',
  text: 'Ezuryseth crash dump\ncrash dump small · auto restart on · 0 minidumps · dump file none.\nread from the Windows crash dump settings · read-only. nothing is changed.\ndump type · windows saves a small memory dump when the pc blue screens. · small\nauto restart · the pc restarts by itself after a blue screen. · on\nminidumps · no minidump is saved in c:\\windows\\minidump yet. · 0\ndump file · the full dump goes to c:\\windows\\memory.dmp · not there yet. · none\noverwrite · a new dump replaces the old one. · on',
};

const CRASH_DUMPS = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { dumpType: 'automatic', autoRestart: 'off', minidumps: '3', dumpFile: '1.2 GB', status: 'clean' },
  rows: [
    { id: 'type', label: 'dump type', detail: 'windows saves an automatic memory dump when the pc blue screens.', state: 'automatic', warn: false },
    { id: 'restart', label: 'auto restart', detail: 'the pc stays on the blue screen until you restart it.', state: 'off', warn: false },
    { id: 'minidumps', label: 'minidumps', detail: '3 minidumps are saved in d:\\dumps\\minidump · newest 2 days ago.', state: '3', warn: false },
    { id: 'dumpfile', label: 'dump file', detail: 'the full dump is at d:\\dumps\\memory.dmp · 1.2 GB from 3 days ago.', state: '1.2 GB', warn: false },
    { id: 'overwrite', label: 'overwrite', detail: 'a new dump replaces the old one.', state: 'on', warn: false },
  ],
  summary: 'crash dump automatic · auto restart off · 3 minidumps · dump file 1.2 GB.',
  detail: 'read from the Windows crash dump settings · read-only. nothing is changed.',
  text: 'Ezuryseth crash dump\ncrash dump automatic · auto restart off · 3 minidumps · dump file 1.2 GB.\nread from the Windows crash dump settings · read-only. nothing is changed.\ndump type · windows saves an automatic memory dump when the pc blue screens. · automatic\nauto restart · the pc stays on the blue screen until you restart it. · off\nminidumps · 3 minidumps are saved in d:\\dumps\\minidump · newest 2 days ago. · 3\ndump file · the full dump is at d:\\dumps\\memory.dmp · 1.2 GB from 3 days ago. · 1.2 GB\noverwrite · a new dump replaces the old one. · on',
};

const CRASH_NONE = {
  available: true,
  readable: true,
  tone: 'warn',
  stats: { dumpType: 'none', autoRestart: 'on', minidumps: '0', dumpFile: 'none', status: 'check' },
  rows: [
    { id: 'type', label: 'dump type', detail: 'windows does not save a dump when the pc blue screens.', state: 'none', warn: true },
    { id: 'restart', label: 'auto restart', detail: 'the pc restarts by itself after a blue screen.', state: 'on', warn: false },
    { id: 'minidumps', label: 'minidumps', detail: 'no minidump is saved in c:\\windows\\minidump yet.', state: '0', warn: false },
    { id: 'dumpfile', label: 'dump file', detail: 'the full dump goes to c:\\windows\\memory.dmp · not there yet.', state: 'none', warn: false },
    { id: 'overwrite', label: 'overwrite', detail: 'a new dump replaces the old one.', state: 'on', warn: false },
  ],
  summary: 'crash dump none · auto restart on · 0 minidumps · dump file none.',
  detail: 'read from the Windows crash dump settings · read-only. nothing is changed.',
  text: 'Ezuryseth crash dump\ncrash dump none · auto restart on · 0 minidumps · dump file none.\nread from the Windows crash dump settings · read-only. nothing is changed.\ndump type · windows does not save a dump when the pc blue screens. · none\nauto restart · the pc restarts by itself after a blue screen. · on\nminidumps · no minidump is saved in c:\\windows\\minidump yet. · 0\ndump file · the full dump goes to c:\\windows\\memory.dmp · not there yet. · none\noverwrite · a new dump replaces the old one. · on',
};

const CRASH_UNKNOWN = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { dumpType: 'unknown', autoRestart: 'unknown', minidumps: 'unknown', dumpFile: 'unknown', status: 'clean' },
  rows: [
    { id: 'type', label: 'dump type', detail: 'the dump type could not be read.', state: 'unknown', warn: false },
    { id: 'restart', label: 'auto restart', detail: 'the auto restart setting could not be read.', state: 'unknown', warn: false },
    { id: 'minidumps', label: 'minidumps', detail: 'the minidump folder could not be read.', state: 'unknown', warn: false },
    { id: 'dumpfile', label: 'dump file', detail: 'the dump file could not be read.', state: 'unknown', warn: false },
    { id: 'overwrite', label: 'overwrite', detail: 'the overwrite setting could not be read.', state: 'unknown', warn: false },
  ],
  summary: 'crash dump unknown · auto restart unknown · minidumps unknown · dump file unknown.',
  detail: 'read from the Windows crash dump settings · read-only. nothing is changed.',
  text: 'Ezuryseth crash dump\ncrash dump unknown · auto restart unknown · minidumps unknown · dump file unknown.\nread from the Windows crash dump settings · read-only. nothing is changed.\ndump type · the dump type could not be read. · unknown\nauto restart · the auto restart setting could not be read. · unknown\nminidumps · the minidump folder could not be read. · unknown\ndump file · the dump file could not be read. · unknown\noverwrite · the overwrite setting could not be read. · unknown',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__crashDumpCalls = 0;
    window.__crashDumpFail = false;
    window.__crashDumpMode = 'real';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.89.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getCrashDumpCheck: () => {
        window.__crashDumpCalls += 1;
        if (window.__crashDumpFail) return Promise.resolve({ ok: false, error: 'Windows did not return the crash dump settings.' });
        const data = payload[window.__crashDumpMode] || payload.real;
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

test('the crash dump card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { real: CRASH_REAL, dumps: CRASH_DUMPS, none: CRASH_NONE, unknown: CRASH_UNKNOWN };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#crashDumpLoad');
      assert.equal(await page.locator('#crashDumpState').textContent(), 'not read yet');
      assert.equal(await page.locator('#crashDumpList').isHidden(), true);
      assert.equal(await page.locator('#crashDumpCopy').isDisabled(), true);
      assert.equal(await page.locator('#crashDumpType').textContent(), '—');
      assert.equal(await page.locator('#crashDumpRestart').textContent(), '—');
      assert.equal(await page.locator('#crashDumpMinidumps').textContent(), '—');
      assert.equal(await page.locator('#crashDumpFile').textContent(), '—');
      assert.equal(await page.locator('#crashDumpLoad').textContent(), 'check crash dump');
      assert.equal(await page.locator('#crashDumpCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#crashDumpCard').getAttribute('data-tone'), 'ok');

      await page.locator('#crashDumpLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#crashDumpList li').length === 5);
      assert.equal(await page.locator('#crashDumpLoad').textContent(), 'check again');
      assert.equal(await page.locator('#crashDumpCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#crashDumpCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#crashDumpState').textContent(), CRASH_REAL.summary);
      assert.equal(await page.locator('#crashDumpDetail').textContent(), CRASH_REAL.detail);
      assert.equal(await page.locator('#crashDumpType').textContent(), 'small');
      assert.equal(await page.locator('#crashDumpRestart').textContent(), 'on');
      assert.equal(await page.locator('#crashDumpMinidumps').textContent(), '0');
      assert.equal(await page.locator('#crashDumpFile').textContent(), 'none');
      assert.equal(await page.locator('#crashDumpList').isVisible(), true);
      assert.equal(await page.locator('#crashDumpCopy').isDisabled(), false);
      const first = page.locator('#crashDumpList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'false');
      assert.equal(await first.locator('strong').textContent(), 'dump type');
      assert.equal(await first.locator('small').textContent(), 'windows saves a small memory dump when the pc blue screens.');
      assert.equal(await first.locator('.crashdump-state').textContent(), 'small');
      const second = page.locator('#crashDumpList li').nth(1);
      assert.equal(await second.locator('strong').textContent(), 'auto restart');
      assert.equal(await second.locator('small').textContent(), 'the pc restarts by itself after a blue screen.');
      assert.equal(await second.locator('.crashdump-state').textContent(), 'on');
      const third = page.locator('#crashDumpList li').nth(2);
      assert.equal(await third.locator('strong').textContent(), 'minidumps');
      assert.equal(await third.locator('small').textContent(), 'no minidump is saved in c:\\windows\\minidump yet.');
      assert.equal(await third.locator('.crashdump-state').textContent(), '0');
      const fourth = page.locator('#crashDumpList li').nth(3);
      assert.equal(await fourth.locator('strong').textContent(), 'dump file');
      assert.equal(await fourth.locator('small').textContent(), 'the full dump goes to c:\\windows\\memory.dmp · not there yet.');
      assert.equal(await fourth.locator('.crashdump-state').textContent(), 'none');
      const fifth = page.locator('#crashDumpList li').nth(4);
      assert.equal(await fifth.locator('strong').textContent(), 'overwrite');
      assert.equal(await fifth.locator('small').textContent(), 'a new dump replaces the old one.');
      assert.equal(await fifth.locator('.crashdump-state').textContent(), 'on');

      await page.locator('#crashDumpCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth crash dump'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth crash dump\ncrash dump small · auto restart on · 0 minidumps · dump file none\./);
      assert.match(await page.locator('#toast').textContent(), /Crash dump summary copied/);
      assert.equal(await page.evaluate(() => window.__crashDumpCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#crashDumpCard');
        const list = box('#crashDumpList');
        const time = document.querySelector('#timeCard');
        const crash = document.querySelector('#crashDumpCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterTime: Boolean(time.compareDocumentPosition(crash) & follows),
          beforeRelease: Boolean(crash.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: crash dump card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: crash dump card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: crash dump list leaves the card`);
      assert.equal(layout.afterTime, true, `${viewport.width}: crash dump card is not after the time card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: crash dump card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__crashDumpMode = 'dumps'; });
        await page.locator('#crashDumpLoad').click();
        await page.waitForFunction(() => /crash dump automatic/.test(document.querySelector('#crashDumpState')?.textContent || ''));
        assert.equal(await page.locator('#crashDumpCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#crashDumpState').textContent(), CRASH_DUMPS.summary);
        assert.equal(await page.locator('#crashDumpType').textContent(), 'automatic');
        assert.equal(await page.locator('#crashDumpRestart').textContent(), 'off');
        assert.equal(await page.locator('#crashDumpMinidumps').textContent(), '3');
        assert.equal(await page.locator('#crashDumpFile').textContent(), '1.2 GB');
        assert.equal(await page.locator('#crashDumpList li').nth(2).locator('small').textContent(), '3 minidumps are saved in d:\\dumps\\minidump · newest 2 days ago.');
        assert.equal(await page.locator('#crashDumpList li').nth(2).locator('.crashdump-state').textContent(), '3');
        assert.equal(await page.locator('#crashDumpList li').nth(3).locator('small').textContent(), 'the full dump is at d:\\dumps\\memory.dmp · 1.2 GB from 3 days ago.');
        assert.equal(await page.locator('#crashDumpList li').nth(3).locator('.crashdump-state').textContent(), '1.2 GB');

        await page.evaluate(() => { window.__crashDumpMode = 'none'; });
        await page.locator('#crashDumpLoad').click();
        await page.waitForFunction(() => /crash dump none/.test(document.querySelector('#crashDumpState')?.textContent || ''));
        assert.equal(await page.locator('#crashDumpCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#crashDumpState').textContent(), CRASH_NONE.summary);
        assert.equal(await page.locator('#crashDumpType').textContent(), 'none');
        assert.equal(await page.locator('#crashDumpList li').nth(0).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#crashDumpList li').nth(0).locator('small').textContent(), 'windows does not save a dump when the pc blue screens.');
        assert.equal(await page.locator('#crashDumpList li').nth(0).locator('.crashdump-state').textContent(), 'none');

        await page.evaluate(() => { window.__crashDumpMode = 'unknown'; });
        await page.locator('#crashDumpLoad').click();
        await page.waitForFunction(() => /crash dump unknown/.test(document.querySelector('#crashDumpState')?.textContent || ''));
        assert.equal(await page.locator('#crashDumpCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#crashDumpState').textContent(), CRASH_UNKNOWN.summary);
        assert.equal(await page.locator('#crashDumpType').textContent(), 'unknown');
        assert.equal(await page.locator('#crashDumpRestart').textContent(), 'unknown');
        assert.equal(await page.locator('#crashDumpMinidumps').textContent(), 'unknown');
        assert.equal(await page.locator('#crashDumpFile').textContent(), 'unknown');
        assert.equal(await page.locator('#crashDumpList li').nth(0).getAttribute('data-warn'), 'false');
        assert.equal(await page.locator('#crashDumpList li').nth(0).locator('.crashdump-state').textContent(), 'unknown');

        await page.evaluate(() => { window.__crashDumpFail = true; });
        await page.locator('#crashDumpLoad').click();
        await page.waitForFunction(() => /did not return the crash dump settings/.test(document.querySelector('#crashDumpState')?.textContent || ''));
        assert.equal(await page.locator('#crashDumpDetail').textContent(), 'the crash dump settings could not be read. nothing was changed.');
        assert.equal(await page.locator('#crashDumpList').isHidden(), true);
        assert.equal(await page.locator('#crashDumpCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the crash dump settings/i);
        assert.equal(await page.evaluate(() => window.__crashDumpCalls), 5);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
