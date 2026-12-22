'use strict';

// Round 88 end to end in the real page with a stubbed Electron bridge: the
// device card lists a device with a problem code and its plain meaning, the
// Windows update card shows the last update and the restart state, and the
// stability card adds app crashes. All three cards stay inside the frame at
// 1920, 1440 and 390 px.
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
    window.__deviceCalls = 0;
    window.__updateCalls = 0;
    window.__stabilityCalls = 0;
    window.__deviceFail = false;
    window.__updateFail = false;
    window.__deviceDisabled = false;
    window.__updatePending = false;
    window.__devices = {
      available: true,
      readable: true,
      total: 221,
      problems: [
        {
          name: 'XBOX Synthetic Gamepad Bus',
          deviceClass: 'HIDClass',
          code: 10,
          meaning: 'This device cannot start.',
          status: 'Error',
          id: 'SWD\\SYNTHETICGAMEPADENUM\\SYNTHETICGAMEPAD0',
        },
      ],
      summary: '1 device needs attention · code 10.',
      detail: 'checked 221 devices · 1 needs attention.',
      text: 'Ezuryseth device check\n1 device needs attention · code 10.\nchecked 221 devices · 1 needs attention.\nXBOX Synthetic Gamepad Bus (HIDClass) · code 10 · This device cannot start.',
      tone: 'warn',
    };
    window.__updates = {
      available: true,
      readable: true,
      updates: [
        { id: 'KB5127690', description: 'Update', installedMs: 1793509200000, installedAt: '2026-11-01T05:00:00.000Z' },
        { id: 'KB5054156', description: 'Update', installedMs: 1792386000000, installedAt: '2026-10-19T05:00:00.000Z' },
        { id: 'KB5127648', description: 'Security Update', installedMs: 1792386000000, installedAt: '2026-10-19T05:00:00.000Z' },
        { id: 'KB5127647', description: 'Security Update', installedMs: 1792386000000, installedAt: '2026-10-19T05:00:00.000Z' },
      ],
      pendingRestart: false,
      reasons: [],
      summary: 'last update: KB5127690 on Nov 1, 2026.',
      detail: '4 updates listed · 2 security updates · no restart pending.',
      rows: [
        { id: 'KB5127690', description: 'Update', when: 'Nov 1, 2026', label: 'KB5127690 · Update' },
        { id: 'KB5054156', description: 'Update', when: 'Oct 19, 2026', label: 'KB5054156 · Update' },
        { id: 'KB5127648', description: 'Security Update', when: 'Oct 19, 2026', label: 'KB5127648 · Security Update' },
        { id: 'KB5127647', description: 'Security Update', when: 'Oct 19, 2026', label: 'KB5127647 · Security Update' },
      ],
      text: 'Ezuryseth Windows update check\nlast update: KB5127690 on Nov 1, 2026.\n4 updates listed · 2 security updates · no restart pending.',
      tone: 'ok',
    };
    window.__stability = {
      restarts: [
        { at: '2026-12-18T21:14:00.000Z', code: '0x0000009f', powerButton: false },
        { at: '2026-12-10T10:00:00.000Z', code: '', powerButton: true },
      ],
      bugchecks: [
        { at: '2026-12-18T21:14:00.000Z', code: '0x0000009f' },
        { at: '2026-12-01T08:00:00.000Z', code: '0x000000d1' },
      ],
      errors: { total: 5, capped: false, sources: [{ source: 'Devices-AccessBroker', count: 2 }] },
      apps: {
        total: 3,
        capped: false,
        apps: [{ app: 'AOT3.exe', count: 2 }, { app: 'test-common.exe', count: 1 }],
        crashes: [
          { at: '2026-12-22T15:40:52.000Z', app: 'test-common.exe', module: 'ntdll.dll' },
          { at: '2026-12-22T06:51:38.000Z', app: 'AOT3.exe', module: 'nvwgf2umx.dll' },
          { at: '2026-12-21T10:00:00.000Z', app: 'AOT3.exe', module: 'nvwgf2umx.dll' },
        ],
      },
      summary: '2 unexpected restarts in the last 30 days · last: Dec 18, 9:14 PM · 2 blue screens (0x0000009f).',
      detail: '5 system errors in the last 7 days · top: Devices-AccessBroker (2), Dhcp-Client (1), Service Control Manager (1). 3 app crashes in the last 7 days · top: AOT3.exe (2), test-common.exe (1).',
      events: [
        { at: '2026-12-22T15:40:52.000Z', when: 'Dec 22, 3:40 PM', label: 'app crash: test-common.exe (ntdll.dll)' },
        { at: '2026-12-22T06:51:38.000Z', when: 'Dec 22, 6:51 AM', label: 'app crash: AOT3.exe (nvwgf2umx.dll)' },
        { at: '2026-12-21T10:00:00.000Z', when: 'Dec 21, 10:00 AM', label: 'app crash: AOT3.exe (nvwgf2umx.dll)' },
        { at: '2026-12-18T21:14:00.000Z', when: 'Dec 18, 9:14 PM', label: 'unexpected restart · blue screen 0x0000009f' },
        { at: '2026-12-10T10:00:00.000Z', when: 'Dec 10, 10:00 AM', label: 'unexpected restart · power button held' },
      ],
      text: 'Ezuryseth stability check',
      tone: 'warn',
    };
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.68.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getDeviceProblems: () => {
        window.__deviceCalls += 1;
        if (window.__deviceFail) return Promise.resolve({ ok: false, error: 'Windows did not return the device list.' });
        if (window.__deviceDisabled) {
          return ok({
            available: true,
            readable: true,
            total: 10,
            problems: [
              {
                name: 'Old Webcam',
                deviceClass: 'Camera',
                code: 22,
                meaning: 'This device is disabled.',
                status: 'Error',
                id: 'USB\\VID_1234',
              },
            ],
            summary: '1 device is disabled.',
            detail: 'checked 10 devices · 1 is disabled.',
            text: 'Ezuryseth device check\n1 device is disabled.\nchecked 10 devices · 1 is disabled.\nOld Webcam (Camera) · code 22 · This device is disabled.',
            tone: 'ok',
          });
        }
        return ok(JSON.parse(JSON.stringify(window.__devices)));
      },
      getUpdateHistory: () => {
        window.__updateCalls += 1;
        if (window.__updateFail) return Promise.resolve({ ok: false, error: 'Windows did not return the update history.' });
        if (window.__updatePending) {
          return ok({
            ...JSON.parse(JSON.stringify(window.__updates)),
            pendingRestart: true,
            reasons: ['Windows update'],
            summary: 'last update: KB5127690 on Nov 1, 2026 · restart pending.',
            detail: '4 updates listed · 2 security updates · restart pending: Windows update.',
            tone: 'warn',
          });
        }
        return ok(JSON.parse(JSON.stringify(window.__updates)));
      },
      getStability: () => {
        window.__stabilityCalls += 1;
        return ok(JSON.parse(JSON.stringify(window.__stability)));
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

test('device, Windows update and app crash cards read, paint and copy at desktop and phone widths', { timeout: 180000 }, async () => {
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

      await page.waitForSelector('#deviceLoad');
      assert.equal(await page.locator('#deviceState').textContent(), 'not read yet');
      assert.equal(await page.locator('#deviceCopy').isDisabled(), true);
      assert.equal(await page.locator('#deviceList').isHidden(), true);
      assert.equal(await page.locator('#winUpdateState').textContent(), 'not read yet');
      assert.equal(await page.locator('#winUpdateCopy').isDisabled(), true);
      assert.equal(await page.locator('#winUpdateList').isHidden(), true);

      // Device card: one click reads the device list and paints the problem.
      await page.locator('#deviceLoad').click();
      await page.waitForFunction(() => /device needs attention/.test(document.querySelector('#deviceState')?.textContent || ''));
      assert.equal(await page.locator('#deviceState').textContent(), '1 device needs attention · code 10.');
      assert.equal(await page.locator('#deviceDetail').textContent(), 'checked 221 devices · 1 needs attention.');
      assert.equal(await page.locator('#deviceCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#deviceLoad').textContent(), 'check again');
      assert.equal(await page.locator('#deviceList').isVisible(), true);
      assert.equal(await page.locator('#deviceList li').count(), 1);
      assert.equal(
        await page.locator('#deviceList li').first().textContent(),
        'XBOX Synthetic Gamepad BusHIDClass · code 10 · This device cannot start.'
      );
      assert.equal(await page.locator('#deviceCopy').isDisabled(), false);
      await page.locator('#deviceCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth device check'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth device check\n1 device needs attention/);
      assert.match(await page.locator('#toast').textContent(), /Device summary copied/);
      assert.equal(await page.evaluate(() => window.__deviceCalls), 1);

      // Windows update card: one click reads the update list and the restart state.
      await page.locator('#winUpdateLoad').click();
      await page.waitForFunction(() => /last update: KB5127690/.test(document.querySelector('#winUpdateState')?.textContent || ''));
      assert.equal(await page.locator('#winUpdateState').textContent(), 'last update: KB5127690 on Nov 1, 2026.');
      assert.equal(await page.locator('#winUpdateDetail').textContent(), '4 updates listed · 2 security updates · no restart pending.');
      assert.equal(await page.locator('#winUpdateCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#winUpdateLoad').textContent(), 'check again');
      assert.equal(await page.locator('#winUpdateList').isVisible(), true);
      assert.equal(await page.locator('#winUpdateList li').count(), 4);
      assert.equal(
        await page.locator('#winUpdateList li').first().textContent(),
        'Nov 1, 2026KB5127690 · Update'
      );
      assert.equal(await page.locator('#winUpdateCopy').isDisabled(), false);
      await page.locator('#winUpdateCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth Windows update check'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth Windows update check\nlast update: KB5127690/);
      assert.match(await page.locator('#toast').textContent(), /Update summary copied/);
      assert.equal(await page.evaluate(() => window.__updateCalls), 1);

      // Stability card: the detail line and the list include app crashes.
      await page.locator('#stabilityLoad').click();
      await page.waitForFunction(() => /app crashes/.test(document.querySelector('#stabilityDetail')?.textContent || ''));
      assert.match(
        await page.locator('#stabilityDetail').textContent(),
        /3 app crashes in the last 7 days · top: AOT3\.exe \(2\), test-common\.exe \(1\)\.$/
      );
      assert.equal(await page.locator('#stabilityList li').count(), 5);
      assert.equal(
        await page.locator('#stabilityList li').first().textContent(),
        'Dec 22, 3:40 PMapp crash: test-common.exe (ntdll.dll)'
      );
      assert.equal(await page.evaluate(() => window.__stabilityCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const devices = box('#deviceCard');
        const updates = box('#winUpdateCard');
        const stability = box('#stabilityCard');
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          devices,
          updates,
          stability,
          deviceListInside: inside(box('#deviceList'), devices),
          updateListInside: inside(box('#winUpdateList'), updates),
          stabilityListInside: inside(box('#stabilityList'), stability),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.devices.left >= 0 && layout.devices.right <= viewport.width + 1, `${viewport.width}: device card leaves frame`);
      assert.ok(layout.updates.left >= 0 && layout.updates.right <= viewport.width + 1, `${viewport.width}: update card leaves frame`);
      assert.ok(layout.stability.left >= 0 && layout.stability.right <= viewport.width + 1, `${viewport.width}: stability card leaves frame`);
      assert.equal(layout.deviceListInside, true, `${viewport.width}: device list leaves the card`);
      assert.equal(layout.updateListInside, true, `${viewport.width}: update list leaves the card`);
      assert.equal(layout.stabilityListInside, true, `${viewport.width}: stability list leaves the card`);

      if (viewport.width === 1920) {
        // A failed device read shows a plain retry line and keeps copy disabled.
        await page.evaluate(() => { window.__deviceFail = true; });
        await page.locator('#deviceLoad').click();
        await page.waitForFunction(() => /did not return the device list/.test(document.querySelector('#deviceState')?.textContent || ''));
        assert.equal(await page.locator('#deviceCopy').isDisabled(), true);
        assert.equal(await page.locator('#deviceList').isHidden(), true);
        assert.match(await page.locator('#toast').textContent(), /device list/);

        // A disabled device is named as disabled and keeps the card calm.
        await page.evaluate(() => { window.__deviceFail = false; window.__deviceDisabled = true; });
        await page.locator('#deviceLoad').click();
        await page.waitForFunction(() => document.querySelector('#deviceState')?.textContent === '1 device is disabled.');
        assert.equal(await page.locator('#deviceDetail').textContent(), 'checked 10 devices · 1 is disabled.');
        assert.equal(await page.locator('#deviceCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#deviceList li').count(), 1);

        // A pending restart turns the update card amber and names the reason.
        await page.evaluate(() => { window.__updatePending = true; });
        await page.locator('#winUpdateLoad').click();
        await page.waitForFunction(() => /restart pending/.test(document.querySelector('#winUpdateState')?.textContent || ''));
        assert.equal(await page.locator('#winUpdateState').textContent(), 'last update: KB5127690 on Nov 1, 2026 · restart pending.');
        assert.equal(await page.locator('#winUpdateDetail').textContent(), '4 updates listed · 2 security updates · restart pending: Windows update.');
        assert.equal(await page.locator('#winUpdateCard').getAttribute('data-tone'), 'warn');

        // A failed update read shows a plain retry line and keeps copy disabled.
        await page.evaluate(() => { window.__updateFail = true; });
        await page.locator('#winUpdateLoad').click();
        await page.waitForFunction(() => /did not return the update list/.test(document.querySelector('#winUpdateState')?.textContent || ''));
        assert.equal(await page.locator('#winUpdateCopy').isDisabled(), true);
        assert.equal(await page.locator('#winUpdateList').isHidden(), true);
        assert.match(await page.locator('#toast').textContent(), /update history/);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
