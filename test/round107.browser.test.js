'use strict';

// Round 107 end to end in the real page with a stubbed Electron bridge: the
// time card shows the time zone, the daylight saving, the time sync, the
// time server, the time service and the BIOS clock, copies a plain summary,
// handles the warn, domain, unknown and error paths and stays inside the PC
// health card at 1920, 1440 and 390 px.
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

const TIME_REAL = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { timeZone: 'utc-06:00', daylight: 'on', sync: 'ntp', server: '0.pool.ntp.org', status: 'clean' },
  rows: [
    { id: 'timezone', label: 'time zone', detail: 'the clock is set to central standard time (utc-06:00).', state: 'utc-06:00', warn: false },
    { id: 'daylight', label: 'daylight saving', detail: 'daylight saving is on · the clock moves one hour in spring and fall.', state: 'on', warn: false },
    { id: 'sync', label: 'time sync', detail: 'time sync is on · windows sets the clock from the time server.', state: 'ntp', warn: false },
    { id: 'server', label: 'time server', detail: '4 servers: 0.pool.ntp.org, 1.pool.ntp.org, 2.pool.ntp.org and 1 more.', state: '4', warn: false },
    { id: 'service', label: 'time service', detail: 'the windows time service starts on demand.', state: 'demand', warn: false },
    { id: 'bios', label: 'bios clock', detail: 'the bios clock uses local time.', state: 'off', warn: false },
  ],
  summary: 'time zone utc-06:00 central standard time · daylight saving on · time sync ntp · server 0.pool.ntp.org.',
  detail: 'read from the Windows time settings · read-only. nothing is changed.',
  text: 'Ezuryseth time\ntime zone utc-06:00 central standard time · daylight saving on · time sync ntp · server 0.pool.ntp.org.\nread from the Windows time settings · read-only. nothing is changed.\ntime zone · the clock is set to central standard time (utc-06:00). · utc-06:00\ndaylight saving · daylight saving is on · the clock moves one hour in spring and fall. · on\ntime sync · time sync is on · windows sets the clock from the time server. · ntp\ntime server · 4 servers: 0.pool.ntp.org, 1.pool.ntp.org, 2.pool.ntp.org and 1 more. · 4\ntime service · the windows time service starts on demand. · demand\nbios clock · the bios clock uses local time. · off',
};

const TIME_WARN = {
  available: true,
  readable: true,
  tone: 'warn',
  stats: { timeZone: 'utc-06:00', daylight: 'on', sync: 'off', server: 'none', status: 'check' },
  rows: [
    { id: 'timezone', label: 'time zone', detail: 'the clock is set to central standard time (utc-06:00).', state: 'utc-06:00', warn: false },
    { id: 'daylight', label: 'daylight saving', detail: 'daylight saving is on · the clock moves one hour in spring and fall.', state: 'on', warn: false },
    { id: 'sync', label: 'time sync', detail: 'time sync is off · windows does not set the clock.', state: 'off', warn: true },
    { id: 'server', label: 'time server', detail: 'no time server is set.', state: 'none', warn: false },
    { id: 'service', label: 'time service', detail: 'the windows time service starts on demand.', state: 'demand', warn: false },
    { id: 'bios', label: 'bios clock', detail: 'the bios clock uses local time.', state: 'off', warn: false },
  ],
  summary: 'time zone utc-06:00 central standard time · daylight saving on · time sync off · server none.',
  detail: 'read from the Windows time settings · read-only. nothing is changed.',
  text: 'Ezuryseth time\ntime zone utc-06:00 central standard time · daylight saving on · time sync off · server none.\nread from the Windows time settings · read-only. nothing is changed.\ntime zone · the clock is set to central standard time (utc-06:00). · utc-06:00\ndaylight saving · daylight saving is on · the clock moves one hour in spring and fall. · on\ntime sync · time sync is off · windows does not set the clock. · off\ntime server · no time server is set. · none\ntime service · the windows time service starts on demand. · demand\nbios clock · the bios clock uses local time. · off',
};

const TIME_DOMAIN = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { timeZone: 'utc+01:00', daylight: 'off', sync: 'domain', server: 'domain', status: 'clean' },
  rows: [
    { id: 'timezone', label: 'time zone', detail: 'the clock is set to w. europe standard time (utc+01:00).', state: 'utc+01:00', warn: false },
    { id: 'daylight', label: 'daylight saving', detail: 'daylight saving is off · the clock stays on standard time all year.', state: 'off', warn: false },
    { id: 'sync', label: 'time sync', detail: 'time sync is on · the clock follows the domain.', state: 'domain', warn: false },
    { id: 'server', label: 'time server', detail: 'the clock follows the domain controller.', state: 'domain', warn: false },
    { id: 'service', label: 'time service', detail: 'the windows time service starts with windows.', state: 'auto', warn: false },
    { id: 'bios', label: 'bios clock', detail: 'the bios clock uses utc · good for dual boot with linux.', state: 'on', warn: false },
  ],
  summary: 'time zone utc+01:00 w. europe standard time · daylight saving off · time sync domain · server domain.',
  detail: 'read from the Windows time settings · read-only. nothing is changed.',
  text: 'Ezuryseth time\ntime zone utc+01:00 w. europe standard time · daylight saving off · time sync domain · server domain.\nread from the Windows time settings · read-only. nothing is changed.\ntime zone · the clock is set to w. europe standard time (utc+01:00). · utc+01:00\ndaylight saving · daylight saving is off · the clock stays on standard time all year. · off\ntime sync · time sync is on · the clock follows the domain. · domain\ntime server · the clock follows the domain controller. · domain\ntime service · the windows time service starts with windows. · auto\nbios clock · the bios clock uses utc · good for dual boot with linux. · on',
};

const TIME_UNKNOWN = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { timeZone: 'unknown', daylight: 'unknown', sync: 'unknown', server: 'unknown', status: 'clean' },
  rows: [
    { id: 'timezone', label: 'time zone', detail: 'the time zone could not be read.', state: 'unknown', warn: false },
    { id: 'daylight', label: 'daylight saving', detail: 'the daylight saving setting could not be read.', state: 'unknown', warn: false },
    { id: 'sync', label: 'time sync', detail: 'the time sync setting could not be read.', state: 'unknown', warn: false },
    { id: 'server', label: 'time server', detail: 'the time server could not be read.', state: 'unknown', warn: false },
    { id: 'service', label: 'time service', detail: 'the windows time service could not be read.', state: 'unknown', warn: false },
    { id: 'bios', label: 'bios clock', detail: 'the bios clock setting could not be read.', state: 'unknown', warn: false },
  ],
  summary: 'time zone unknown · daylight saving unknown · time sync unknown · server unknown.',
  detail: 'read from the Windows time settings · read-only. nothing is changed.',
  text: 'Ezuryseth time\ntime zone unknown · daylight saving unknown · time sync unknown · server unknown.\nread from the Windows time settings · read-only. nothing is changed.\ntime zone · the time zone could not be read. · unknown\ndaylight saving · the daylight saving setting could not be read. · unknown\ntime sync · the time sync setting could not be read. · unknown\ntime server · the time server could not be read. · unknown\ntime service · the windows time service could not be read. · unknown\nbios clock · the bios clock setting could not be read. · unknown',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__timeCalls = 0;
    window.__timeFail = false;
    window.__timeMode = 'real';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.88.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getTimeCheck: () => {
        window.__timeCalls += 1;
        if (window.__timeFail) return Promise.resolve({ ok: false, error: 'Windows did not return the time settings.' });
        const data = payload[window.__timeMode] || payload.real;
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

test('the time card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { real: TIME_REAL, warn: TIME_WARN, domain: TIME_DOMAIN, unknown: TIME_UNKNOWN };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#timeLoad');
      assert.equal(await page.locator('#timeState').textContent(), 'not read yet');
      assert.equal(await page.locator('#timeList').isHidden(), true);
      assert.equal(await page.locator('#timeCopy').isDisabled(), true);
      assert.equal(await page.locator('#timeZone').textContent(), '—');
      assert.equal(await page.locator('#timeDaylight').textContent(), '—');
      assert.equal(await page.locator('#timeSync').textContent(), '—');
      assert.equal(await page.locator('#timeServer').textContent(), '—');
      assert.equal(await page.locator('#timeLoad').textContent(), 'check time');
      assert.equal(await page.locator('#timeCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#timeCard').getAttribute('data-tone'), 'ok');

      await page.locator('#timeLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#timeList li').length === 6);
      assert.equal(await page.locator('#timeLoad').textContent(), 'check again');
      assert.equal(await page.locator('#timeCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#timeCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#timeState').textContent(), TIME_REAL.summary);
      assert.equal(await page.locator('#timeDetail').textContent(), TIME_REAL.detail);
      assert.equal(await page.locator('#timeZone').textContent(), 'utc-06:00');
      assert.equal(await page.locator('#timeDaylight').textContent(), 'on');
      assert.equal(await page.locator('#timeSync').textContent(), 'ntp');
      assert.equal(await page.locator('#timeServer').textContent(), '0.pool.ntp.org');
      assert.equal(await page.locator('#timeList').isVisible(), true);
      assert.equal(await page.locator('#timeCopy').isDisabled(), false);
      const first = page.locator('#timeList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'false');
      assert.equal(await first.locator('strong').textContent(), 'time zone');
      assert.equal(await first.locator('small').textContent(), 'the clock is set to central standard time (utc-06:00).');
      assert.equal(await first.locator('.time-state').textContent(), 'utc-06:00');
      const second = page.locator('#timeList li').nth(1);
      assert.equal(await second.locator('strong').textContent(), 'daylight saving');
      assert.equal(await second.locator('small').textContent(), 'daylight saving is on · the clock moves one hour in spring and fall.');
      assert.equal(await second.locator('.time-state').textContent(), 'on');
      const third = page.locator('#timeList li').nth(2);
      assert.equal(await third.locator('strong').textContent(), 'time sync');
      assert.equal(await third.locator('small').textContent(), 'time sync is on · windows sets the clock from the time server.');
      assert.equal(await third.locator('.time-state').textContent(), 'ntp');
      const fourth = page.locator('#timeList li').nth(3);
      assert.equal(await fourth.locator('strong').textContent(), 'time server');
      assert.equal(await fourth.locator('small').textContent(), '4 servers: 0.pool.ntp.org, 1.pool.ntp.org, 2.pool.ntp.org and 1 more.');
      assert.equal(await fourth.locator('.time-state').textContent(), '4');
      const fifth = page.locator('#timeList li').nth(4);
      assert.equal(await fifth.locator('strong').textContent(), 'time service');
      assert.equal(await fifth.locator('small').textContent(), 'the windows time service starts on demand.');
      assert.equal(await fifth.locator('.time-state').textContent(), 'demand');
      const sixth = page.locator('#timeList li').nth(5);
      assert.equal(await sixth.locator('strong').textContent(), 'bios clock');
      assert.equal(await sixth.locator('small').textContent(), 'the bios clock uses local time.');
      assert.equal(await sixth.locator('.time-state').textContent(), 'off');

      await page.locator('#timeCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth time'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth time\ntime zone utc-06:00 central standard time · daylight saving on · time sync ntp · server 0\.pool\.ntp\.org\./);
      assert.match(await page.locator('#toast').textContent(), /Time summary copied/);
      assert.equal(await page.evaluate(() => window.__timeCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#timeCard');
        const list = box('#timeList');
        const sleep = document.querySelector('#sleepCard');
        const time = document.querySelector('#timeCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterSleep: Boolean(sleep.compareDocumentPosition(time) & follows),
          beforeRelease: Boolean(time.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: time card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: time card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: time list leaves the card`);
      assert.equal(layout.afterSleep, true, `${viewport.width}: time card is not after the sleep card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: time card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__timeMode = 'warn'; });
        await page.locator('#timeLoad').click();
        await page.waitForFunction(() => /time sync off/.test(document.querySelector('#timeState')?.textContent || ''));
        assert.equal(await page.locator('#timeCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#timeState').textContent(), TIME_WARN.summary);
        assert.equal(await page.locator('#timeSync').textContent(), 'off');
        assert.equal(await page.locator('#timeServer').textContent(), 'none');
        assert.equal(await page.locator('#timeList li').nth(2).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#timeList li').nth(2).locator('.time-state').textContent(), 'off');
        assert.equal(await page.locator('#timeList li').nth(3).locator('small').textContent(), 'no time server is set.');

        await page.evaluate(() => { window.__timeMode = 'domain'; });
        await page.locator('#timeLoad').click();
        await page.waitForFunction(() => /time sync domain/.test(document.querySelector('#timeState')?.textContent || ''));
        assert.equal(await page.locator('#timeCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#timeState').textContent(), TIME_DOMAIN.summary);
        assert.equal(await page.locator('#timeZone').textContent(), 'utc+01:00');
        assert.equal(await page.locator('#timeDaylight').textContent(), 'off');
        assert.equal(await page.locator('#timeSync').textContent(), 'domain');
        assert.equal(await page.locator('#timeServer').textContent(), 'domain');
        assert.equal(await page.locator('#timeList li').nth(3).locator('small').textContent(), 'the clock follows the domain controller.');
        assert.equal(await page.locator('#timeList li').nth(4).locator('small').textContent(), 'the windows time service starts with windows.');
        assert.equal(await page.locator('#timeList li').nth(5).locator('small').textContent(), 'the bios clock uses utc · good for dual boot with linux.');

        await page.evaluate(() => { window.__timeMode = 'unknown'; });
        await page.locator('#timeLoad').click();
        await page.waitForFunction(() => /time zone unknown/.test(document.querySelector('#timeState')?.textContent || ''));
        assert.equal(await page.locator('#timeCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#timeState').textContent(), TIME_UNKNOWN.summary);
        assert.equal(await page.locator('#timeZone').textContent(), 'unknown');
        assert.equal(await page.locator('#timeDaylight').textContent(), 'unknown');
        assert.equal(await page.locator('#timeSync').textContent(), 'unknown');
        assert.equal(await page.locator('#timeServer').textContent(), 'unknown');
        assert.equal(await page.locator('#timeList li').nth(0).getAttribute('data-warn'), 'false');
        assert.equal(await page.locator('#timeList li').nth(0).locator('.time-state').textContent(), 'unknown');

        await page.evaluate(() => { window.__timeFail = true; });
        await page.locator('#timeLoad').click();
        await page.waitForFunction(() => /did not return the time settings/.test(document.querySelector('#timeState')?.textContent || ''));
        assert.equal(await page.locator('#timeDetail').textContent(), 'the time settings could not be read. nothing was changed.');
        assert.equal(await page.locator('#timeList').isHidden(), true);
        assert.equal(await page.locator('#timeCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the time settings/i);
        assert.equal(await page.evaluate(() => window.__timeCalls), 5);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
