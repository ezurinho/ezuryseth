'use strict';

// Round 109 end to end in the real page with a stubbed Electron bridge: the
// power card shows the active power plan, the display timeout, the disk
// timeout, the cpu state, usb suspend and the pcie link, copies a plain
// summary, handles the balanced, capped, unknown and error paths and stays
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

const POWER_REAL = {
  available: true,
  readable: true,
  tone: 'warn',
  stats: { plan: 'ultimate performance', displayOff: 'never', cpuMax: '100%', usbSuspend: 'off', status: 'check' },
  rows: [
    { id: 'plan', label: 'power plan', detail: 'ultimate performance is the active power plan.', state: 'ultimate performance', warn: false },
    { id: 'displayoff', label: 'display off', detail: 'the screen never turns off by itself.', state: 'never', warn: true },
    { id: 'diskoff', label: 'disk off', detail: 'the hard disk never turns off by itself.', state: 'never', warn: false },
    { id: 'cpumax', label: 'cpu max', detail: 'the cpu can use up to 100% on ac and battery.', state: '100%', warn: false },
    { id: 'cpumin', label: 'cpu min', detail: 'the cpu stays at 100% on ac · it never slows down.', state: '100%', warn: true },
    { id: 'usb', label: 'usb suspend', detail: 'usb devices stay awake on ac and can sleep on battery.', state: 'off', warn: false },
    { id: 'pcie', label: 'pcie link', detail: 'pcie link power management is off on ac and maximum on battery.', state: 'off', warn: false },
  ],
  summary: 'power plan ultimate performance · display off never · cpu max 100% · usb suspend off.',
  detail: 'read from the Windows power settings · read-only. nothing is changed.',
  text: 'Ezuryseth power\npower plan ultimate performance · display off never · cpu max 100% · usb suspend off.\nread from the Windows power settings · read-only. nothing is changed.\npower plan · ultimate performance is the active power plan. · ultimate performance\ndisplay off · the screen never turns off by itself. · never\ndisk off · the hard disk never turns off by itself. · never\ncpu max · the cpu can use up to 100% on ac and battery. · 100%\ncpu min · the cpu stays at 100% on ac · it never slows down. · 100%\nusb suspend · usb devices stay awake on ac and can sleep on battery. · off\npcie link · pcie link power management is off on ac and maximum on battery. · off',
};

const POWER_BALANCED = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { plan: 'balanced', displayOff: '10 min', cpuMax: '100%', usbSuspend: 'on', status: 'clean' },
  rows: [
    { id: 'plan', label: 'power plan', detail: 'balanced is the active power plan · windows balances speed and power.', state: 'balanced', warn: false },
    { id: 'displayoff', label: 'display off', detail: 'the screen turns off after 10 min on ac and 5 min on battery.', state: '10 min', warn: false },
    { id: 'diskoff', label: 'disk off', detail: 'the hard disk turns off after 20 min on ac and 10 min on battery.', state: '20 min', warn: false },
    { id: 'cpumax', label: 'cpu max', detail: 'the cpu can use up to 100% on ac and battery.', state: '100%', warn: false },
    { id: 'cpumin', label: 'cpu min', detail: 'the cpu stays at 5% or more.', state: '5%', warn: false },
    { id: 'usb', label: 'usb suspend', detail: 'usb devices can sleep to save power.', state: 'on', warn: false },
    { id: 'pcie', label: 'pcie link', detail: 'pcie link power management is moderate on ac and maximum on battery.', state: 'moderate', warn: false },
  ],
  summary: 'power plan balanced · display off 10 min · cpu max 100% · usb suspend on.',
  detail: 'read from the Windows power settings · read-only. nothing is changed.',
  text: 'Ezuryseth power\npower plan balanced · display off 10 min · cpu max 100% · usb suspend on.\nread from the Windows power settings · read-only. nothing is changed.\npower plan · balanced is the active power plan · windows balances speed and power. · balanced\ndisplay off · the screen turns off after 10 min on ac and 5 min on battery. · 10 min\ndisk off · the hard disk turns off after 20 min on ac and 10 min on battery. · 20 min\ncpu max · the cpu can use up to 100% on ac and battery. · 100%\ncpu min · the cpu stays at 5% or more. · 5%\nusb suspend · usb devices can sleep to save power. · on\npcie link · pcie link power management is moderate on ac and maximum on battery. · moderate',
};

const POWER_CAPPED = {
  available: true,
  readable: true,
  tone: 'warn',
  stats: { plan: 'balanced', displayOff: '10 min', cpuMax: '80%', usbSuspend: 'on', status: 'check' },
  rows: [
    { id: 'plan', label: 'power plan', detail: 'balanced is the active power plan · windows balances speed and power.', state: 'balanced', warn: false },
    { id: 'displayoff', label: 'display off', detail: 'the screen turns off after 10 min on ac and 5 min on battery.', state: '10 min', warn: false },
    { id: 'diskoff', label: 'disk off', detail: 'the hard disk turns off after 20 min on ac and 10 min on battery.', state: '20 min', warn: false },
    { id: 'cpumax', label: 'cpu max', detail: 'the cpu is capped at 80% on ac and 60% on battery.', state: '80%', warn: true },
    { id: 'cpumin', label: 'cpu min', detail: 'the cpu stays at 5% or more.', state: '5%', warn: false },
    { id: 'usb', label: 'usb suspend', detail: 'usb devices can sleep to save power.', state: 'on', warn: false },
    { id: 'pcie', label: 'pcie link', detail: 'pcie link power management is off.', state: 'off', warn: false },
  ],
  summary: 'power plan balanced · display off 10 min · cpu max 80% · usb suspend on.',
  detail: 'read from the Windows power settings · read-only. nothing is changed.',
  text: 'Ezuryseth power\npower plan balanced · display off 10 min · cpu max 80% · usb suspend on.\nread from the Windows power settings · read-only. nothing is changed.\npower plan · balanced is the active power plan · windows balances speed and power. · balanced\ndisplay off · the screen turns off after 10 min on ac and 5 min on battery. · 10 min\ndisk off · the hard disk turns off after 20 min on ac and 10 min on battery. · 20 min\ncpu max · the cpu is capped at 80% on ac and 60% on battery. · 80%\ncpu min · the cpu stays at 5% or more. · 5%\nusb suspend · usb devices can sleep to save power. · on\npcie link · pcie link power management is off. · off',
};

const POWER_UNKNOWN = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { plan: 'unknown', displayOff: 'unknown', cpuMax: 'unknown', usbSuspend: 'unknown', status: 'clean' },
  rows: [
    { id: 'plan', label: 'power plan', detail: 'the power plan could not be read.', state: 'unknown', warn: false },
    { id: 'displayoff', label: 'display off', detail: 'the screen timeout could not be read.', state: 'unknown', warn: false },
    { id: 'diskoff', label: 'disk off', detail: 'the hard disk timeout could not be read.', state: 'unknown', warn: false },
    { id: 'cpumax', label: 'cpu max', detail: 'the maximum processor state could not be read.', state: 'unknown', warn: false },
    { id: 'cpumin', label: 'cpu min', detail: 'the minimum processor state could not be read.', state: 'unknown', warn: false },
    { id: 'usb', label: 'usb suspend', detail: 'the usb selective suspend setting could not be read.', state: 'unknown', warn: false },
    { id: 'pcie', label: 'pcie link', detail: 'the pcie link power setting could not be read.', state: 'unknown', warn: false },
  ],
  summary: 'power plan unknown · display off unknown · cpu max unknown · usb suspend unknown.',
  detail: 'read from the Windows power settings · read-only. nothing is changed.',
  text: 'Ezuryseth power\npower plan unknown · display off unknown · cpu max unknown · usb suspend unknown.\nread from the Windows power settings · read-only. nothing is changed.\npower plan · the power plan could not be read. · unknown\ndisplay off · the screen timeout could not be read. · unknown\ndisk off · the hard disk timeout could not be read. · unknown\ncpu max · the maximum processor state could not be read. · unknown\ncpu min · the minimum processor state could not be read. · unknown\nusb suspend · the usb selective suspend setting could not be read. · unknown\npcie link · the pcie link power setting could not be read. · unknown',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__powerCalls = 0;
    window.__powerFail = false;
    window.__powerMode = 'real';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.90.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getPowerCheck: () => {
        window.__powerCalls += 1;
        if (window.__powerFail) return Promise.resolve({ ok: false, error: 'Windows did not return the power settings.' });
        const data = payload[window.__powerMode] || payload.real;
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

test('the power card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { real: POWER_REAL, balanced: POWER_BALANCED, capped: POWER_CAPPED, unknown: POWER_UNKNOWN };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#powerLoad');
      assert.equal(await page.locator('#powerState').textContent(), 'not read yet');
      assert.equal(await page.locator('#powerList').isHidden(), true);
      assert.equal(await page.locator('#powerCopy').isDisabled(), true);
      assert.equal(await page.locator('#powerPlan').textContent(), '—');
      assert.equal(await page.locator('#powerDisplay').textContent(), '—');
      assert.equal(await page.locator('#powerCpu').textContent(), '—');
      assert.equal(await page.locator('#powerUsb').textContent(), '—');
      assert.equal(await page.locator('#powerLoad').textContent(), 'check power');
      assert.equal(await page.locator('#powerCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#powerCard').getAttribute('data-tone'), 'ok');

      await page.locator('#powerLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#powerList li').length === 7);
      assert.equal(await page.locator('#powerLoad').textContent(), 'check again');
      assert.equal(await page.locator('#powerCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#powerCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#powerState').textContent(), POWER_REAL.summary);
      assert.equal(await page.locator('#powerDetail').textContent(), POWER_REAL.detail);
      assert.equal(await page.locator('#powerPlan').textContent(), 'ultimate performance');
      assert.equal(await page.locator('#powerDisplay').textContent(), 'never');
      assert.equal(await page.locator('#powerCpu').textContent(), '100%');
      assert.equal(await page.locator('#powerUsb').textContent(), 'off');
      assert.equal(await page.locator('#powerList').isVisible(), true);
      assert.equal(await page.locator('#powerCopy').isDisabled(), false);
      const first = page.locator('#powerList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'false');
      assert.equal(await first.locator('strong').textContent(), 'power plan');
      assert.equal(await first.locator('small').textContent(), 'ultimate performance is the active power plan.');
      assert.equal(await first.locator('.power-state').textContent(), 'ultimate performance');
      const second = page.locator('#powerList li').nth(1);
      assert.equal(await second.getAttribute('data-warn'), 'true');
      assert.equal(await second.locator('strong').textContent(), 'display off');
      assert.equal(await second.locator('small').textContent(), 'the screen never turns off by itself.');
      assert.equal(await second.locator('.power-state').textContent(), 'never');
      const third = page.locator('#powerList li').nth(2);
      assert.equal(await third.locator('strong').textContent(), 'disk off');
      assert.equal(await third.locator('small').textContent(), 'the hard disk never turns off by itself.');
      assert.equal(await third.locator('.power-state').textContent(), 'never');
      const fourth = page.locator('#powerList li').nth(3);
      assert.equal(await fourth.locator('strong').textContent(), 'cpu max');
      assert.equal(await fourth.locator('small').textContent(), 'the cpu can use up to 100% on ac and battery.');
      assert.equal(await fourth.locator('.power-state').textContent(), '100%');
      const fifth = page.locator('#powerList li').nth(4);
      assert.equal(await fifth.getAttribute('data-warn'), 'true');
      assert.equal(await fifth.locator('strong').textContent(), 'cpu min');
      assert.equal(await fifth.locator('small').textContent(), 'the cpu stays at 100% on ac · it never slows down.');
      assert.equal(await fifth.locator('.power-state').textContent(), '100%');
      const sixth = page.locator('#powerList li').nth(5);
      assert.equal(await sixth.locator('strong').textContent(), 'usb suspend');
      assert.equal(await sixth.locator('small').textContent(), 'usb devices stay awake on ac and can sleep on battery.');
      assert.equal(await sixth.locator('.power-state').textContent(), 'off');
      const seventh = page.locator('#powerList li').nth(6);
      assert.equal(await seventh.locator('strong').textContent(), 'pcie link');
      assert.equal(await seventh.locator('small').textContent(), 'pcie link power management is off on ac and maximum on battery.');
      assert.equal(await seventh.locator('.power-state').textContent(), 'off');

      await page.locator('#powerCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth power'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth power\npower plan ultimate performance · display off never · cpu max 100% · usb suspend off\./);
      assert.match(await page.locator('#toast').textContent(), /Power summary copied/);
      assert.equal(await page.evaluate(() => window.__powerCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#powerCard');
        const list = box('#powerList');
        const crash = document.querySelector('#crashDumpCard');
        const power = document.querySelector('#powerCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterCrash: Boolean(crash.compareDocumentPosition(power) & follows),
          beforeRelease: Boolean(power.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: power card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: power card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: power list leaves the card`);
      assert.equal(layout.afterCrash, true, `${viewport.width}: power card is not after the crash dump card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: power card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__powerMode = 'balanced'; });
        await page.locator('#powerLoad').click();
        await page.waitForFunction(() => /power plan balanced/.test(document.querySelector('#powerState')?.textContent || ''));
        assert.equal(await page.locator('#powerCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#powerState').textContent(), POWER_BALANCED.summary);
        assert.equal(await page.locator('#powerPlan').textContent(), 'balanced');
        assert.equal(await page.locator('#powerDisplay').textContent(), '10 min');
        assert.equal(await page.locator('#powerCpu').textContent(), '100%');
        assert.equal(await page.locator('#powerUsb').textContent(), 'on');
        assert.equal(await page.locator('#powerList li').nth(1).locator('small').textContent(), 'the screen turns off after 10 min on ac and 5 min on battery.');
        assert.equal(await page.locator('#powerList li').nth(2).locator('small').textContent(), 'the hard disk turns off after 20 min on ac and 10 min on battery.');
        assert.equal(await page.locator('#powerList li').nth(4).locator('small').textContent(), 'the cpu stays at 5% or more.');
        assert.equal(await page.locator('#powerList li').nth(5).locator('small').textContent(), 'usb devices can sleep to save power.');
        assert.equal(await page.locator('#powerList li').nth(6).locator('small').textContent(), 'pcie link power management is moderate on ac and maximum on battery.');
        assert.equal(await page.locator('#powerList li').nth(6).locator('.power-state').textContent(), 'moderate');

        await page.evaluate(() => { window.__powerMode = 'capped'; });
        await page.locator('#powerLoad').click();
        await page.waitForFunction(() => /cpu max 80%/.test(document.querySelector('#powerState')?.textContent || ''));
        assert.equal(await page.locator('#powerCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#powerState').textContent(), POWER_CAPPED.summary);
        assert.equal(await page.locator('#powerCpu').textContent(), '80%');
        assert.equal(await page.locator('#powerList li').nth(3).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#powerList li').nth(3).locator('small').textContent(), 'the cpu is capped at 80% on ac and 60% on battery.');
        assert.equal(await page.locator('#powerList li').nth(3).locator('.power-state').textContent(), '80%');

        await page.evaluate(() => { window.__powerMode = 'unknown'; });
        await page.locator('#powerLoad').click();
        await page.waitForFunction(() => /power plan unknown/.test(document.querySelector('#powerState')?.textContent || ''));
        assert.equal(await page.locator('#powerCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#powerState').textContent(), POWER_UNKNOWN.summary);
        assert.equal(await page.locator('#powerPlan').textContent(), 'unknown');
        assert.equal(await page.locator('#powerDisplay').textContent(), 'unknown');
        assert.equal(await page.locator('#powerCpu').textContent(), 'unknown');
        assert.equal(await page.locator('#powerUsb').textContent(), 'unknown');
        assert.equal(await page.locator('#powerList li').nth(0).getAttribute('data-warn'), 'false');
        assert.equal(await page.locator('#powerList li').nth(0).locator('.power-state').textContent(), 'unknown');

        await page.evaluate(() => { window.__powerFail = true; });
        await page.locator('#powerLoad').click();
        await page.waitForFunction(() => /did not return the power settings/.test(document.querySelector('#powerState')?.textContent || ''));
        assert.equal(await page.locator('#powerDetail').textContent(), 'the power settings could not be read. nothing was changed.');
        assert.equal(await page.locator('#powerList').isHidden(), true);
        assert.equal(await page.locator('#powerCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the power settings/i);
        assert.equal(await page.evaluate(() => window.__powerCalls), 5);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
