'use strict';

// Round 111 end to end in the real page with a stubbed Electron bridge: the
// defender card shows the real-time protection, the signatures, the last
// quick and full scans, the exclusions, the PUA protection and the tamper
// protection, copies a plain summary, handles the clean, stale, unknown and
// error paths and stays inside the PC health card at 1920, 1440 and 390 px.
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

const DEFENDER_REAL = {
  available: true,
  readable: true,
  tone: 'warn',
  stats: { realTime: 'off', signatures: '1 day ago', exclusions: '52', lastScan: 'today', status: 'check' },
  rows: [
    { id: 'realtime', label: 'real-time protection', detail: 'real-time protection is off · windows is not checking files as they open.', state: 'off', warn: true },
    { id: 'signatures', label: 'signatures', detail: 'signatures 1.467.132.0 · updated 1 day ago.', state: '1 day ago', warn: false },
    { id: 'quickscan', label: 'last quick scan', detail: 'the last quick scan ended today.', state: 'today', warn: false },
    { id: 'fullscan', label: 'last full scan', detail: 'no full scan is on record.', state: 'never', warn: false },
    { id: 'exclusions', label: 'exclusions', detail: '52 items are excluded from Defender: 21 folders, 1 extension, 29 processes and 1 address.', state: '52', warn: true },
    { id: 'pua', label: 'pua protection', detail: 'pua protection is off · windows does not block potentially unwanted apps.', state: 'off', warn: true },
    { id: 'tamper', label: 'tamper protection', detail: 'tamper protection is off · apps can change the Defender settings.', state: 'off', warn: true },
  ],
  summary: 'real-time off · signatures 1 day ago · 52 exclusions · last scan today.',
  detail: 'read from the Windows Defender status · read-only. nothing is changed.',
  text: 'Ezuryseth defender\nreal-time off · signatures 1 day ago · 52 exclusions · last scan today.\nread from the Windows Defender status · read-only. nothing is changed.\nreal-time protection · real-time protection is off · windows is not checking files as they open. · off\nsignatures · signatures 1.467.132.0 · updated 1 day ago. · 1 day ago\nlast quick scan · the last quick scan ended today. · today\nlast full scan · no full scan is on record. · never\nexclusions · 52 items are excluded from Defender: 21 folders, 1 extension, 29 processes and 1 address. · 52\npua protection · pua protection is off · windows does not block potentially unwanted apps. · off\ntamper protection · tamper protection is off · apps can change the Defender settings. · off',
};

const DEFENDER_CLEAN = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { realTime: 'on', signatures: 'today', exclusions: '0', lastScan: 'today', status: 'clean' },
  rows: [
    { id: 'realtime', label: 'real-time protection', detail: 'real-time protection is on · windows checks files as they open.', state: 'on', warn: false },
    { id: 'signatures', label: 'signatures', detail: 'signatures 1.467.132.0 · updated today.', state: 'today', warn: false },
    { id: 'quickscan', label: 'last quick scan', detail: 'the last quick scan ended today.', state: 'today', warn: false },
    { id: 'fullscan', label: 'last full scan', detail: 'the last full scan ended 3 days ago.', state: '3 days ago', warn: false },
    { id: 'exclusions', label: 'exclusions', detail: 'nothing is excluded from Defender.', state: '0', warn: false },
    { id: 'pua', label: 'pua protection', detail: 'pua protection is on · windows blocks potentially unwanted apps.', state: 'on', warn: false },
    { id: 'tamper', label: 'tamper protection', detail: 'tamper protection is on · apps cannot change the Defender settings.', state: 'on', warn: false },
  ],
  summary: 'real-time on · signatures today · 0 exclusions · last scan today.',
  detail: 'read from the Windows Defender status · read-only. nothing is changed.',
  text: 'Ezuryseth defender\nreal-time on · signatures today · 0 exclusions · last scan today.\nread from the Windows Defender status · read-only. nothing is changed.\nreal-time protection · real-time protection is on · windows checks files as they open. · on\nsignatures · signatures 1.467.132.0 · updated today. · today\nlast quick scan · the last quick scan ended today. · today\nlast full scan · the last full scan ended 3 days ago. · 3 days ago\nexclusions · nothing is excluded from Defender. · 0\npua protection · pua protection is on · windows blocks potentially unwanted apps. · on\ntamper protection · tamper protection is on · apps cannot change the Defender settings. · on',
};

const DEFENDER_STALE = {
  available: true,
  readable: true,
  tone: 'warn',
  stats: { realTime: 'on', signatures: '10 days ago', exclusions: '0', lastScan: 'today', status: 'check' },
  rows: [
    { id: 'realtime', label: 'real-time protection', detail: 'real-time protection is on · windows checks files as they open.', state: 'on', warn: false },
    { id: 'signatures', label: 'signatures', detail: 'signatures 1.467.132.0 · updated 10 days ago.', state: '10 days ago', warn: true },
    { id: 'quickscan', label: 'last quick scan', detail: 'the last quick scan ended today.', state: 'today', warn: false },
    { id: 'fullscan', label: 'last full scan', detail: 'no full scan is on record.', state: 'never', warn: false },
    { id: 'exclusions', label: 'exclusions', detail: 'nothing is excluded from Defender.', state: '0', warn: false },
    { id: 'pua', label: 'pua protection', detail: 'pua protection is on · windows blocks potentially unwanted apps.', state: 'on', warn: false },
    { id: 'tamper', label: 'tamper protection', detail: 'tamper protection is on · apps cannot change the Defender settings.', state: 'on', warn: false },
  ],
  summary: 'real-time on · signatures 10 days ago · 0 exclusions · last scan today.',
  detail: 'read from the Windows Defender status · read-only. nothing is changed.',
  text: 'Ezuryseth defender\nreal-time on · signatures 10 days ago · 0 exclusions · last scan today.\nread from the Windows Defender status · read-only. nothing is changed.\nreal-time protection · real-time protection is on · windows checks files as they open. · on\nsignatures · signatures 1.467.132.0 · updated 10 days ago. · 10 days ago\nlast quick scan · the last quick scan ended today. · today\nlast full scan · no full scan is on record. · never\nexclusions · nothing is excluded from Defender. · 0\npua protection · pua protection is on · windows blocks potentially unwanted apps. · on\ntamper protection · tamper protection is on · apps cannot change the Defender settings. · on',
};

const DEFENDER_UNKNOWN = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { realTime: 'unknown', signatures: 'unknown', exclusions: '0', lastScan: 'never', status: 'clean' },
  rows: [
    { id: 'realtime', label: 'real-time protection', detail: 'the real-time protection state could not be read.', state: 'unknown', warn: false },
    { id: 'signatures', label: 'signatures', detail: 'the signature version could not be read.', state: 'unknown', warn: false },
    { id: 'quickscan', label: 'last quick scan', detail: 'no quick scan is on record.', state: 'never', warn: false },
    { id: 'fullscan', label: 'last full scan', detail: 'no full scan is on record.', state: 'never', warn: false },
    { id: 'exclusions', label: 'exclusions', detail: 'nothing is excluded from Defender.', state: '0', warn: false },
    { id: 'pua', label: 'pua protection', detail: 'the pua protection setting could not be read.', state: 'unknown', warn: false },
    { id: 'tamper', label: 'tamper protection', detail: 'the tamper protection state could not be read.', state: 'unknown', warn: false },
  ],
  summary: 'real-time unknown · signatures unknown · 0 exclusions · last scan never.',
  detail: 'read from the Windows Defender status · read-only. nothing is changed.',
  text: 'Ezuryseth defender\nreal-time unknown · signatures unknown · 0 exclusions · last scan never.\nread from the Windows Defender status · read-only. nothing is changed.\nreal-time protection · the real-time protection state could not be read. · unknown\nsignatures · the signature version could not be read. · unknown\nlast quick scan · no quick scan is on record. · never\nlast full scan · no full scan is on record. · never\nexclusions · nothing is excluded from Defender. · 0\npua protection · the pua protection setting could not be read. · unknown\ntamper protection · the tamper protection state could not be read. · unknown',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__defenderCalls = 0;
    window.__defenderFail = false;
    window.__defenderMode = 'real';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.92.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getDefenderCheck: () => {
        window.__defenderCalls += 1;
        if (window.__defenderFail) return Promise.resolve({ ok: false, error: 'Windows did not return the Defender status.' });
        const data = payload[window.__defenderMode] || payload.real;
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

test('the defender card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { real: DEFENDER_REAL, clean: DEFENDER_CLEAN, stale: DEFENDER_STALE, unknown: DEFENDER_UNKNOWN };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#defenderLoad');
      assert.equal(await page.locator('#defenderState').textContent(), 'not read yet');
      assert.equal(await page.locator('#defenderList').isHidden(), true);
      assert.equal(await page.locator('#defenderCopy').isDisabled(), true);
      assert.equal(await page.locator('#defenderRealTime').textContent(), '—');
      assert.equal(await page.locator('#defenderSignatures').textContent(), '—');
      assert.equal(await page.locator('#defenderExclusions').textContent(), '—');
      assert.equal(await page.locator('#defenderLastScan').textContent(), '—');
      assert.equal(await page.locator('#defenderLoad').textContent(), 'check defender');
      assert.equal(await page.locator('#defenderCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#defenderCard').getAttribute('data-tone'), 'ok');

      await page.locator('#defenderLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#defenderList li').length === 7);
      assert.equal(await page.locator('#defenderLoad').textContent(), 'check again');
      assert.equal(await page.locator('#defenderCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#defenderCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#defenderState').textContent(), DEFENDER_REAL.summary);
      assert.equal(await page.locator('#defenderDetail').textContent(), DEFENDER_REAL.detail);
      assert.equal(await page.locator('#defenderRealTime').textContent(), 'off');
      assert.equal(await page.locator('#defenderSignatures').textContent(), '1 day ago');
      assert.equal(await page.locator('#defenderExclusions').textContent(), '52');
      assert.equal(await page.locator('#defenderLastScan').textContent(), 'today');
      assert.equal(await page.locator('#defenderList').isVisible(), true);
      assert.equal(await page.locator('#defenderCopy').isDisabled(), false);
      const first = page.locator('#defenderList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'true');
      assert.equal(await first.locator('strong').textContent(), 'real-time protection');
      assert.equal(await first.locator('small').textContent(), 'real-time protection is off · windows is not checking files as they open.');
      assert.equal(await first.locator('.defender-state').textContent(), 'off');
      const second = page.locator('#defenderList li').nth(1);
      assert.equal(await second.getAttribute('data-warn'), 'false');
      assert.equal(await second.locator('strong').textContent(), 'signatures');
      assert.equal(await second.locator('small').textContent(), 'signatures 1.467.132.0 · updated 1 day ago.');
      assert.equal(await second.locator('.defender-state').textContent(), '1 day ago');
      const third = page.locator('#defenderList li').nth(2);
      assert.equal(await third.locator('strong').textContent(), 'last quick scan');
      assert.equal(await third.locator('small').textContent(), 'the last quick scan ended today.');
      assert.equal(await third.locator('.defender-state').textContent(), 'today');
      const fourth = page.locator('#defenderList li').nth(3);
      assert.equal(await fourth.locator('strong').textContent(), 'last full scan');
      assert.equal(await fourth.locator('small').textContent(), 'no full scan is on record.');
      assert.equal(await fourth.locator('.defender-state').textContent(), 'never');
      const fifth = page.locator('#defenderList li').nth(4);
      assert.equal(await fifth.getAttribute('data-warn'), 'true');
      assert.equal(await fifth.locator('strong').textContent(), 'exclusions');
      assert.equal(await fifth.locator('small').textContent(), '52 items are excluded from Defender: 21 folders, 1 extension, 29 processes and 1 address.');
      assert.equal(await fifth.locator('.defender-state').textContent(), '52');
      const sixth = page.locator('#defenderList li').nth(5);
      assert.equal(await sixth.locator('strong').textContent(), 'pua protection');
      assert.equal(await sixth.locator('small').textContent(), 'pua protection is off · windows does not block potentially unwanted apps.');
      assert.equal(await sixth.locator('.defender-state').textContent(), 'off');
      const seventh = page.locator('#defenderList li').nth(6);
      assert.equal(await seventh.locator('strong').textContent(), 'tamper protection');
      assert.equal(await seventh.locator('small').textContent(), 'tamper protection is off · apps can change the Defender settings.');
      assert.equal(await seventh.locator('.defender-state').textContent(), 'off');

      await page.locator('#defenderCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth defender'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth defender\nreal-time off · signatures 1 day ago · 52 exclusions · last scan today\./);
      assert.match(await page.locator('#toast').textContent(), /Defender summary copied/);
      assert.equal(await page.evaluate(() => window.__defenderCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#defenderCard');
        const list = box('#defenderList');
        const privacy = document.querySelector('#privacyCard');
        const defender = document.querySelector('#defenderCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterPrivacy: Boolean(privacy.compareDocumentPosition(defender) & follows),
          beforeRelease: Boolean(defender.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: defender card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: defender card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: defender list leaves the card`);
      assert.equal(layout.afterPrivacy, true, `${viewport.width}: defender card is not after the privacy card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: defender card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__defenderMode = 'clean'; });
        await page.locator('#defenderLoad').click();
        await page.waitForFunction(() => /real-time on/.test(document.querySelector('#defenderState')?.textContent || ''));
        assert.equal(await page.locator('#defenderCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#defenderState').textContent(), DEFENDER_CLEAN.summary);
        assert.equal(await page.locator('#defenderRealTime').textContent(), 'on');
        assert.equal(await page.locator('#defenderSignatures').textContent(), 'today');
        assert.equal(await page.locator('#defenderExclusions').textContent(), '0');
        assert.equal(await page.locator('#defenderLastScan').textContent(), 'today');
        assert.equal(await page.locator('#defenderList li').nth(0).getAttribute('data-warn'), 'false');
        assert.equal(await page.locator('#defenderList li').nth(0).locator('small').textContent(), 'real-time protection is on · windows checks files as they open.');
        assert.equal(await page.locator('#defenderList li').nth(3).locator('small').textContent(), 'the last full scan ended 3 days ago.');
        assert.equal(await page.locator('#defenderList li').nth(4).locator('small').textContent(), 'nothing is excluded from Defender.');
        assert.equal(await page.locator('#defenderList li').nth(5).locator('small').textContent(), 'pua protection is on · windows blocks potentially unwanted apps.');
        assert.equal(await page.locator('#defenderList li').nth(6).locator('small').textContent(), 'tamper protection is on · apps cannot change the Defender settings.');

        await page.evaluate(() => { window.__defenderMode = 'stale'; });
        await page.locator('#defenderLoad').click();
        await page.waitForFunction(() => /signatures 10 days ago/.test(document.querySelector('#defenderState')?.textContent || ''));
        assert.equal(await page.locator('#defenderCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#defenderState').textContent(), DEFENDER_STALE.summary);
        assert.equal(await page.locator('#defenderSignatures').textContent(), '10 days ago');
        assert.equal(await page.locator('#defenderList li').nth(1).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#defenderList li').nth(1).locator('small').textContent(), 'signatures 1.467.132.0 · updated 10 days ago.');
        assert.equal(await page.locator('#defenderList li').nth(1).locator('.defender-state').textContent(), '10 days ago');

        await page.evaluate(() => { window.__defenderMode = 'unknown'; });
        await page.locator('#defenderLoad').click();
        await page.waitForFunction(() => /real-time unknown/.test(document.querySelector('#defenderState')?.textContent || ''));
        assert.equal(await page.locator('#defenderCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#defenderState').textContent(), DEFENDER_UNKNOWN.summary);
        assert.equal(await page.locator('#defenderRealTime').textContent(), 'unknown');
        assert.equal(await page.locator('#defenderSignatures').textContent(), 'unknown');
        assert.equal(await page.locator('#defenderExclusions').textContent(), '0');
        assert.equal(await page.locator('#defenderLastScan').textContent(), 'never');
        assert.equal(await page.locator('#defenderList li').nth(0).getAttribute('data-warn'), 'false');
        assert.equal(await page.locator('#defenderList li').nth(0).locator('.defender-state').textContent(), 'unknown');

        await page.evaluate(() => { window.__defenderFail = true; });
        await page.locator('#defenderLoad').click();
        await page.waitForFunction(() => /did not return the Defender status/.test(document.querySelector('#defenderState')?.textContent || ''));
        assert.equal(await page.locator('#defenderDetail').textContent(), 'the Defender status could not be read. nothing was changed.');
        assert.equal(await page.locator('#defenderList').isHidden(), true);
        assert.equal(await page.locator('#defenderCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the Defender status/i);
        assert.equal(await page.evaluate(() => window.__defenderCalls), 5);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
