'use strict';

// Round 106 end to end in the real page with a stubbed Electron bridge: the
// sleep card shows the sleep states, hibernation, fast startup, the sleep
// timeout, the wake timers and the wake devices, copies a plain summary,
// handles the calm, unknown and error paths and stays inside the PC health
// card at 1920, 1440 and 390 px.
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

const SLEEP_WARN = {
  available: true,
  readable: true,
  tone: 'warn',
  stats: { sleep: 's3', hibernate: 'off', fastStartup: 'off', wakeTimers: 'on', status: 'check' },
  rows: [
    { id: 'states', label: 'sleep states', detail: 'standby (s3) is available · modern standby (s0) is not supported.', state: 's3', warn: false },
    { id: 'hibernate', label: 'hibernate', detail: 'hibernation is off · the hibernation file is not on the disk.', state: 'off', warn: false },
    { id: 'faststartup', label: 'fast startup', detail: 'fast startup is off · windows does a full start every time.', state: 'off', warn: false },
    { id: 'sleepafter', label: 'sleep after', detail: 'the pc never sleeps on its own.', state: 'never', warn: false },
    { id: 'waketimers', label: 'wake timers', detail: 'wake timers are on · apps and windows can wake this pc from sleep.', state: 'on', warn: true },
    { id: 'wakedevices', label: 'wake devices', detail: '8 devices can wake this pc: HID Keyboard Device (001), HID-compliant mouse (004), HID Keyboard Device (021) and 5 more.', state: '8', warn: false },
  ],
  summary: 'sleep s3 · hibernate off · fast startup off · wake timers on.',
  detail: 'read from the Windows sleep settings · read-only. nothing is changed.',
  text: 'Ezuryseth sleep\nsleep s3 · hibernate off · fast startup off · wake timers on.\nread from the Windows sleep settings · read-only. nothing is changed.\nsleep states · standby (s3) is available · modern standby (s0) is not supported. · s3\nhibernate · hibernation is off · the hibernation file is not on the disk. · off\nfast startup · fast startup is off · windows does a full start every time. · off\nsleep after · the pc never sleeps on its own. · never\nwake timers · wake timers are on · apps and windows can wake this pc from sleep. · on\nwake devices · 8 devices can wake this pc: HID Keyboard Device (001), HID-compliant mouse (004), HID Keyboard Device (021) and 5 more. · 8',
};

const SLEEP_CALM = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { sleep: 's0', hibernate: 'on', fastStartup: 'on', wakeTimers: 'off', status: 'clean' },
  rows: [
    { id: 'states', label: 'sleep states', detail: 'modern standby (s0) is available · the pc stays ready to wake fast.', state: 's0', warn: false },
    { id: 'hibernate', label: 'hibernate', detail: 'hibernation is on · windows saves the session to disk and turns the pc off.', state: 'on', warn: false },
    { id: 'faststartup', label: 'fast startup', detail: 'fast startup is on · windows saves part of the start state to start faster.', state: 'on', warn: false },
    { id: 'sleepafter', label: 'sleep after', detail: 'the pc goes to sleep after 30 min on ac and 15 min on battery.', state: '30 min', warn: false },
    { id: 'waketimers', label: 'wake timers', detail: 'wake timers are off · apps cannot wake this pc from sleep.', state: 'off', warn: false },
    { id: 'wakedevices', label: 'wake devices', detail: '1 device can wake this pc: HID Keyboard Device.', state: '1', warn: false },
  ],
  summary: 'sleep s0 · hibernate on · fast startup on · wake timers off.',
  detail: 'read from the Windows sleep settings · read-only. nothing is changed.',
  text: 'Ezuryseth sleep\nsleep s0 · hibernate on · fast startup on · wake timers off.\nread from the Windows sleep settings · read-only. nothing is changed.\nsleep states · modern standby (s0) is available · the pc stays ready to wake fast. · s0\nhibernate · hibernation is on · windows saves the session to disk and turns the pc off. · on\nfast startup · fast startup is on · windows saves part of the start state to start faster. · on\nsleep after · the pc goes to sleep after 30 min on ac and 15 min on battery. · 30 min\nwake timers · wake timers are off · apps cannot wake this pc from sleep. · off\nwake devices · 1 device can wake this pc: HID Keyboard Device. · 1',
};

const SLEEP_UNKNOWN = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { sleep: 'unknown', hibernate: 'unknown', fastStartup: 'unknown', wakeTimers: 'unknown', status: 'clean' },
  rows: [
    { id: 'states', label: 'sleep states', detail: 'the sleep states could not be read.', state: 'unknown', warn: false },
    { id: 'hibernate', label: 'hibernate', detail: 'the hibernation setting could not be read.', state: 'unknown', warn: false },
    { id: 'faststartup', label: 'fast startup', detail: 'the fast startup setting could not be read.', state: 'unknown', warn: false },
    { id: 'sleepafter', label: 'sleep after', detail: 'the sleep timeout could not be read.', state: 'unknown', warn: false },
    { id: 'waketimers', label: 'wake timers', detail: 'the wake timers setting could not be read.', state: 'unknown', warn: false },
    { id: 'wakedevices', label: 'wake devices', detail: 'the wake devices could not be read.', state: 'unknown', warn: false },
  ],
  summary: 'sleep unknown · hibernate unknown · fast startup unknown · wake timers unknown.',
  detail: 'read from the Windows sleep settings · read-only. nothing is changed.',
  text: 'Ezuryseth sleep\nsleep unknown · hibernate unknown · fast startup unknown · wake timers unknown.\nread from the Windows sleep settings · read-only. nothing is changed.\nsleep states · the sleep states could not be read. · unknown\nhibernate · the hibernation setting could not be read. · unknown\nfast startup · the fast startup setting could not be read. · unknown\nsleep after · the sleep timeout could not be read. · unknown\nwake timers · the wake timers setting could not be read. · unknown\nwake devices · the wake devices could not be read. · unknown',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__sleepCalls = 0;
    window.__sleepFail = false;
    window.__sleepMode = 'warn';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.87.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getSleepCheck: () => {
        window.__sleepCalls += 1;
        if (window.__sleepFail) return Promise.resolve({ ok: false, error: 'Windows did not return the sleep settings.' });
        const data = payload[window.__sleepMode] || payload.warn;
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

test('the sleep card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { warn: SLEEP_WARN, calm: SLEEP_CALM, unknown: SLEEP_UNKNOWN };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#sleepLoad');
      assert.equal(await page.locator('#sleepState').textContent(), 'not read yet');
      assert.equal(await page.locator('#sleepList').isHidden(), true);
      assert.equal(await page.locator('#sleepCopy').isDisabled(), true);
      assert.equal(await page.locator('#sleepStandby').textContent(), '—');
      assert.equal(await page.locator('#sleepHibernate').textContent(), '—');
      assert.equal(await page.locator('#sleepFastStartup').textContent(), '—');
      assert.equal(await page.locator('#sleepWakeTimers').textContent(), '—');
      assert.equal(await page.locator('#sleepLoad').textContent(), 'check sleep');
      assert.equal(await page.locator('#sleepCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#sleepCard').getAttribute('data-tone'), 'ok');

      await page.locator('#sleepLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#sleepList li').length === 6);
      assert.equal(await page.locator('#sleepLoad').textContent(), 'check again');
      assert.equal(await page.locator('#sleepCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#sleepCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#sleepState').textContent(), SLEEP_WARN.summary);
      assert.equal(await page.locator('#sleepDetail').textContent(), SLEEP_WARN.detail);
      assert.equal(await page.locator('#sleepStandby').textContent(), 's3');
      assert.equal(await page.locator('#sleepHibernate').textContent(), 'off');
      assert.equal(await page.locator('#sleepFastStartup').textContent(), 'off');
      assert.equal(await page.locator('#sleepWakeTimers').textContent(), 'on');
      assert.equal(await page.locator('#sleepList').isVisible(), true);
      assert.equal(await page.locator('#sleepCopy').isDisabled(), false);
      const first = page.locator('#sleepList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'false');
      assert.equal(await first.locator('strong').textContent(), 'sleep states');
      assert.equal(await first.locator('small').textContent(), 'standby (s3) is available · modern standby (s0) is not supported.');
      assert.equal(await first.locator('.sleep-state').textContent(), 's3');
      const second = page.locator('#sleepList li').nth(1);
      assert.equal(await second.locator('strong').textContent(), 'hibernate');
      assert.equal(await second.locator('small').textContent(), 'hibernation is off · the hibernation file is not on the disk.');
      assert.equal(await second.locator('.sleep-state').textContent(), 'off');
      const third = page.locator('#sleepList li').nth(2);
      assert.equal(await third.locator('strong').textContent(), 'fast startup');
      assert.equal(await third.locator('small').textContent(), 'fast startup is off · windows does a full start every time.');
      assert.equal(await third.locator('.sleep-state').textContent(), 'off');
      const fourth = page.locator('#sleepList li').nth(3);
      assert.equal(await fourth.locator('strong').textContent(), 'sleep after');
      assert.equal(await fourth.locator('small').textContent(), 'the pc never sleeps on its own.');
      assert.equal(await fourth.locator('.sleep-state').textContent(), 'never');
      const fifth = page.locator('#sleepList li').nth(4);
      assert.equal(await fifth.getAttribute('data-warn'), 'true');
      assert.equal(await fifth.locator('strong').textContent(), 'wake timers');
      assert.equal(await fifth.locator('small').textContent(), 'wake timers are on · apps and windows can wake this pc from sleep.');
      assert.equal(await fifth.locator('.sleep-state').textContent(), 'on');
      const sixth = page.locator('#sleepList li').nth(5);
      assert.equal(await sixth.locator('strong').textContent(), 'wake devices');
      assert.equal(await sixth.locator('small').textContent(), '8 devices can wake this pc: HID Keyboard Device (001), HID-compliant mouse (004), HID Keyboard Device (021) and 5 more.');
      assert.equal(await sixth.locator('.sleep-state').textContent(), '8');

      await page.locator('#sleepCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth sleep'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth sleep\nsleep s3 · hibernate off · fast startup off · wake timers on\./);
      assert.match(await page.locator('#toast').textContent(), /Sleep summary copied/);
      assert.equal(await page.evaluate(() => window.__sleepCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#sleepCard');
        const list = box('#sleepList');
        const sharing = document.querySelector('#sharingCard');
        const sleep = document.querySelector('#sleepCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterSharing: Boolean(sharing.compareDocumentPosition(sleep) & follows),
          beforeRelease: Boolean(sleep.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: sleep card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: sleep card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: sleep list leaves the card`);
      assert.equal(layout.afterSharing, true, `${viewport.width}: sleep card is not after the sharing card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: sleep card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__sleepMode = 'calm'; });
        await page.locator('#sleepLoad').click();
        await page.waitForFunction(() => /sleep s0/.test(document.querySelector('#sleepState')?.textContent || ''));
        assert.equal(await page.locator('#sleepCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#sleepState').textContent(), SLEEP_CALM.summary);
        assert.equal(await page.locator('#sleepStandby').textContent(), 's0');
        assert.equal(await page.locator('#sleepHibernate').textContent(), 'on');
        assert.equal(await page.locator('#sleepFastStartup').textContent(), 'on');
        assert.equal(await page.locator('#sleepWakeTimers').textContent(), 'off');
        assert.equal(await page.locator('#sleepList li').nth(3).locator('small').textContent(), 'the pc goes to sleep after 30 min on ac and 15 min on battery.');
        assert.equal(await page.locator('#sleepList li').nth(3).locator('.sleep-state').textContent(), '30 min');
        assert.equal(await page.locator('#sleepList li').nth(4).getAttribute('data-warn'), 'false');
        assert.equal(await page.locator('#sleepList li').nth(5).locator('small').textContent(), '1 device can wake this pc: HID Keyboard Device.');

        await page.evaluate(() => { window.__sleepMode = 'unknown'; });
        await page.locator('#sleepLoad').click();
        await page.waitForFunction(() => /sleep unknown/.test(document.querySelector('#sleepState')?.textContent || ''));
        assert.equal(await page.locator('#sleepCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#sleepState').textContent(), SLEEP_UNKNOWN.summary);
        assert.equal(await page.locator('#sleepStandby').textContent(), 'unknown');
        assert.equal(await page.locator('#sleepHibernate').textContent(), 'unknown');
        assert.equal(await page.locator('#sleepFastStartup').textContent(), 'unknown');
        assert.equal(await page.locator('#sleepWakeTimers').textContent(), 'unknown');
        assert.equal(await page.locator('#sleepList li').nth(0).getAttribute('data-warn'), 'false');
        assert.equal(await page.locator('#sleepList li').nth(0).locator('.sleep-state').textContent(), 'unknown');

        await page.evaluate(() => { window.__sleepFail = true; });
        await page.locator('#sleepLoad').click();
        await page.waitForFunction(() => /did not return the sleep settings/.test(document.querySelector('#sleepState')?.textContent || ''));
        assert.equal(await page.locator('#sleepDetail').textContent(), 'the sleep settings could not be read. nothing was changed.');
        assert.equal(await page.locator('#sleepList').isHidden(), true);
        assert.equal(await page.locator('#sleepCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the sleep settings/i);
        assert.equal(await page.evaluate(() => window.__sleepCalls), 4);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
