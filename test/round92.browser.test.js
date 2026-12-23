'use strict';

// Round 92 end to end in the real page with a stubbed Electron bridge: the
// Windows settings card lists six settings with plain guidance, names the
// paused update and the off settings, copies a plain summary and stays inside
// the PC health card at 1920, 1440 and 390 px.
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
    window.__copied = '';
    window.__winSettingsCalls = 0;
    window.__winSettingsFail = false;
    window.__winSettings = {
      available: true,
      readable: true,
      rows: [
        { id: 'fast-startup', label: 'fast startup', state: 'off', stateText: 'off', guidance: 'Fast Startup is off. Windows does a full start every time. Turn it on in Control Panel > Power Options > Choose what the power buttons do.' },
        { id: 'hibernation', label: 'hibernation', state: 'off', stateText: 'off', guidance: 'Hibernation is off. The hibernation file is not on the disk. Turn it on with powercfg /h on in an admin terminal.' },
        { id: 'storage-sense', label: 'storage sense', state: 'on', stateText: 'on', guidance: 'Storage Sense is on. Windows can free space on its own.' },
        { id: 'reserved-storage', label: 'reserved storage', state: 'on', stateText: 'on', guidance: 'Reserved storage is on. Windows keeps space for updates and system files.' },
        { id: 'update-pause', label: 'windows updates', state: 'paused', stateText: 'paused until 2099-08-17', guidance: 'Windows updates are paused until 2099-08-17. Resume them in Settings > Windows Update.' },
        { id: 'activation', label: 'windows activation', state: 'on', stateText: 'activated', guidance: 'Windows is activated.' },
      ],
      total: 6,
      on: 3,
      off: 2,
      paused: 1,
      notActivated: 0,
      unknown: 0,
      summary: '6 settings · 3 on · 2 off · 1 paused.',
      detail: 'read 6 Windows settings · read-only. nothing is changed.',
      text: 'Ezuryseth Windows settings\n6 settings · 3 on · 2 off · 1 paused.\nread 6 Windows settings · read-only. nothing is changed.\nfast startup: off · Fast Startup is off. Windows does a full start every time. Turn it on in Control Panel > Power Options > Choose what the power buttons do.\nhibernation: off · Hibernation is off. The hibernation file is not on the disk. Turn it on with powercfg /h on in an admin terminal.\nstorage sense: on · Storage Sense is on. Windows can free space on its own.',
      tone: 'warn',
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.73.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getWindowsSettings: () => {
        window.__winSettingsCalls += 1;
        if (window.__winSettingsFail) return Promise.resolve({ ok: false, error: 'Windows did not return the settings.' });
        return ok(JSON.parse(JSON.stringify(window.__winSettings)));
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

test('the settings card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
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

      await page.waitForSelector('#winSettingsLoad');
      assert.equal(await page.locator('#winSettingsState').textContent(), 'not read yet');
      assert.equal(await page.locator('#winSettingsList').isHidden(), true);
      assert.equal(await page.locator('#winSettingsCopy').isDisabled(), true);
      assert.equal(await page.locator('#winSettingsLoad').textContent(), 'check settings');

      await page.locator('#winSettingsLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#winSettingsList li').length === 6);
      assert.equal(await page.locator('#winSettingsLoad').textContent(), 'check again');
      assert.equal(await page.locator('#winSettingsState').textContent(), '6 settings · 3 on · 2 off · 1 paused.');
      assert.equal(await page.locator('#winSettingsDetail').textContent(), 'read 6 Windows settings · read-only. nothing is changed.');
      assert.equal(await page.locator('#winSettingsCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#winSettingsList').isVisible(), true);
      assert.equal(await page.locator('#winSettingsList li').count(), 6);
      const first = page.locator('#winSettingsList li').first();
      assert.equal(await first.getAttribute('data-id'), 'fast-startup');
      assert.equal(await first.getAttribute('data-state'), 'off');
      assert.match(await first.textContent(), /^fast startupFast Startup is off\. Windows does a full start every time\. Turn it on in Control Panel > Power Options > Choose what the power buttons do\.off$/);
      const update = page.locator('#winSettingsList li[data-id="update-pause"]');
      assert.equal(await update.getAttribute('data-state'), 'paused');
      assert.match(await update.textContent(), /paused until 2099-08-17$/);
      const activation = page.locator('#winSettingsList li[data-id="activation"]');
      assert.equal(await activation.getAttribute('data-state'), 'on');
      assert.match(await activation.textContent(), /^windows activationWindows is activated\.activated$/);
      assert.equal(await page.locator('#winSettingsCopy').isDisabled(), false);
      await page.locator('#winSettingsCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth Windows settings'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth Windows settings\n6 settings · 3 on · 2 off · 1 paused\.\n/);
      assert.match(await page.locator('#toast').textContent(), /Settings summary copied/);
      assert.equal(await page.evaluate(() => window.__winSettingsCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#winSettingsCard');
        const list = box('#winSettingsList');
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: settings card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: settings card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: settings list leaves the card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__winSettingsFail = true; });
        await page.locator('#winSettingsLoad').click();
        await page.waitForFunction(() => /did not return the settings/.test(document.querySelector('#winSettingsState')?.textContent || ''));
        assert.equal(await page.locator('#winSettingsList').isHidden(), true);
        assert.equal(await page.locator('#winSettingsCopy').isDisabled(), true);
        assert.match(await page.locator('#winSettingsDetail').textContent(), /could not be read/);
        assert.match(await page.locator('#toast').textContent(), /did not return the settings/i);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
