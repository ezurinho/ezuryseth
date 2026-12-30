'use strict';

// Round 114 end to end in the real page with a stubbed Electron bridge: the
// features card shows the optional Windows features that are on, groups them
// by family, copies a plain summary, handles the warn, clean, virtual, empty
// and error paths and stays inside the PC health card at 1920, 1440 and 390 px.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const { buildFeaturesReport } = require('../src/features-check');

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

const REAL = [
  { name: 'WorkFolders-Client', caption: 'Work Folders Client' },
  { name: 'NetFx3', caption: '.NET Framework 3.5 (includes .NET 2.0 and 3.0)' },
  { name: 'WCF-Services45', caption: 'WCF Services' },
  { name: 'WCF-TCP-PortSharing45', caption: 'TCP Port Sharing' },
  { name: 'MediaPlayback', caption: 'Media Features' },
  { name: 'WindowsMediaPlayer', caption: 'Windows Media Player Legacy (App)' },
  { name: 'SmbDirect', caption: 'SMB Direct' },
  { name: 'Printing-PrintToPDFServices-Features', caption: 'Microsoft Print to PDF' },
  { name: 'SearchEngine-Client-Package', caption: 'Windows Search' },
  { name: 'Microsoft-Windows-Camera-CCX-Deployment', caption: 'Camera CCX Framework' },
  { name: 'LegacyComponents', caption: 'Legacy Components' },
  { name: 'DirectPlay', caption: 'DirectPlay' },
  { name: 'Printing-Foundation-Features', caption: 'Print and Document Services' },
  { name: 'Printing-Foundation-InternetPrinting-Client', caption: 'Internet Printing Client' },
  { name: 'MSRDC-Infrastructure', caption: 'Remote Differential Compression' },
  { name: 'NetFx4-AdvSrvs', caption: '.NET Framework 4.8 Advanced Services' },
];

const CLEAN = [
  { name: 'NetFx3', caption: '.NET Framework 3.5' },
  { name: 'NetFx4-AdvSrvs', caption: '.NET Framework 4.8' },
  { name: 'Printing-PrintToPDFServices-Features', caption: 'Microsoft Print to PDF' },
  { name: 'Printing-Foundation-Features', caption: 'Print and Document Services' },
  { name: 'Printing-Foundation-InternetPrinting-Client', caption: 'Internet Printing Client' },
  { name: 'WorkFolders-Client', caption: 'Work Folders Client' },
];

const VIRTUAL = [
  { name: 'Microsoft-Hyper-V-All', caption: 'Hyper-V' },
  { name: 'Microsoft-Hyper-V', caption: 'Hyper-V Platform' },
  { name: 'Microsoft-Hyper-V-Hypervisor', caption: 'Hyper-V Hypervisor' },
  { name: 'Microsoft-Windows-Subsystem-Linux', caption: 'Windows Subsystem for Linux' },
  { name: 'VirtualMachinePlatform', caption: 'Virtual Machine Platform' },
  { name: 'Containers-DisposableClientVM', caption: 'Windows Sandbox' },
];

const FEATURES_REAL = buildFeaturesReport({ features: REAL });
const FEATURES_CLEAN = buildFeaturesReport({ features: CLEAN });
const FEATURES_VIRTUAL = buildFeaturesReport({ features: VIRTUAL });
const FEATURES_EMPTY = buildFeaturesReport({ features: [] });

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__featuresCalls = 0;
    window.__featuresFail = false;
    window.__featuresMode = 'real';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.104.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getFeaturesCheck: () => {
        window.__featuresCalls += 1;
        if (window.__featuresFail) return Promise.resolve({ ok: false, error: 'Windows did not return the optional features.' });
        const data = payload[window.__featuresMode] || payload.real;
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

test('the features card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { real: FEATURES_REAL, clean: FEATURES_CLEAN, virtual: FEATURES_VIRTUAL, empty: FEATURES_EMPTY };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#featuresLoad');
      assert.equal(await page.locator('#featuresState').textContent(), 'not read yet');
      assert.equal(await page.locator('#featuresList').isHidden(), true);
      assert.equal(await page.locator('#featuresCopy').isDisabled(), true);
      assert.equal(await page.locator('#featuresOn').textContent(), '\u2014');
      assert.equal(await page.locator('#featuresLegacy').textContent(), '\u2014');
      assert.equal(await page.locator('#featuresVirtual').textContent(), '\u2014');
      assert.equal(await page.locator('#featuresMedia').textContent(), '\u2014');
      assert.equal(await page.locator('#featuresLoad').textContent(), 'check features');
      assert.equal(await page.locator('#featuresCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#featuresCard').getAttribute('data-tone'), 'ok');

      await page.locator('#featuresLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#featuresList li').length === 12);
      assert.equal(await page.locator('#featuresLoad').textContent(), 'check again');
      assert.equal(await page.locator('#featuresCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#featuresCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#featuresState').textContent(), FEATURES_REAL.summary);
      assert.equal(await page.locator('#featuresDetail').textContent(), FEATURES_REAL.detail);
      assert.equal(await page.locator('#featuresOn').textContent(), '16');
      assert.equal(await page.locator('#featuresLegacy').textContent(), '2');
      assert.equal(await page.locator('#featuresVirtual').textContent(), '0');
      assert.equal(await page.locator('#featuresMedia').textContent(), '2');
      assert.equal(await page.locator('#featuresList').isVisible(), true);
      assert.equal(await page.locator('#featuresCopy').isDisabled(), false);
      const first = page.locator('#featuresList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'true');
      assert.equal(await first.locator('strong').textContent(), 'directplay');
      assert.equal(await first.locator('small').textContent(), 'the old game networking layer. only old games need it.');
      assert.equal(await first.locator('.features-state').textContent(), 'legacy');
      const media = page.locator('#featuresList li').nth(2);
      assert.equal(await media.locator('strong').textContent(), 'media features');
      assert.equal(await media.locator('small').textContent(), 'plays media files and the legacy media player. 2 parts are on.');
      assert.equal(await media.locator('.features-state').textContent(), 'media');
      assert.equal(await media.getAttribute('data-warn'), 'false');
      const printing = page.locator('#featuresList li').nth(6);
      assert.equal(await printing.locator('strong').textContent(), 'printing features');
      assert.equal(await printing.locator('small').textContent(), 'print to pdf, xps and shared printers. 3 parts are on.');
      assert.equal(await printing.locator('.features-state').textContent(), 'on');

      await page.locator('#featuresCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth features'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth features\n16 features on \u00b7 2 legacy/);
      assert.match(await page.locator('#toast').textContent(), /Features summary copied/);
      assert.equal(await page.evaluate(() => window.__featuresCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#featuresCard');
        const list = box('#featuresList');
        const pathCard = document.querySelector('#pathCard');
        const featuresCard = document.querySelector('#featuresCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          card,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterPath: Boolean(pathCard.compareDocumentPosition(featuresCard) & follows),
          beforeRelease: Boolean(featuresCard.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: features card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: features card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: features list leaves the card`);
      assert.equal(layout.afterPath, true, `${viewport.width}: features card is not after the path card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: features card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__featuresMode = 'clean'; });
        await page.locator('#featuresLoad').click();
        await page.waitForFunction(() => /6 features on/.test(document.querySelector('#featuresState')?.textContent || ''));
        assert.equal(await page.locator('#featuresCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#featuresState').textContent(), FEATURES_CLEAN.summary);
        assert.equal(await page.locator('#featuresOn').textContent(), '6');
        assert.equal(await page.locator('#featuresLegacy').textContent(), '0');
        assert.equal(await page.locator('#featuresVirtual').textContent(), '0');
        assert.equal(await page.locator('#featuresMedia').textContent(), '0');
        assert.equal(await page.locator('#featuresList li').count(), 4);
        assert.equal(await page.locator('#featuresList li').first().locator('strong').textContent(), '.net framework 3.5');
        assert.equal(await page.locator('#featuresList li').first().getAttribute('data-warn'), 'false');

        await page.evaluate(() => { window.__featuresMode = 'virtual'; });
        await page.locator('#featuresLoad').click();
        await page.waitForFunction(() => /6 virtual/.test(document.querySelector('#featuresState')?.textContent || ''));
        assert.equal(await page.locator('#featuresCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#featuresState').textContent(), FEATURES_VIRTUAL.summary);
        assert.equal(await page.locator('#featuresOn').textContent(), '6');
        assert.equal(await page.locator('#featuresLegacy').textContent(), '0');
        assert.equal(await page.locator('#featuresVirtual').textContent(), '6');
        assert.equal(await page.locator('#featuresMedia').textContent(), '0');
        assert.equal(await page.locator('#featuresList li').count(), 4);
        assert.equal(await page.locator('#featuresList li').first().locator('strong').textContent(), 'hyper-v');
        assert.equal(await page.locator('#featuresList li').first().locator('.features-state').textContent(), 'virtual');

        await page.evaluate(() => { window.__featuresMode = 'empty'; });
        await page.locator('#featuresLoad').click();
        await page.waitForFunction(() => /no optional feature is on/.test(document.querySelector('#featuresState')?.textContent || ''));
        assert.equal(await page.locator('#featuresCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#featuresState').textContent(), 'no optional feature is on.');
        assert.equal(await page.locator('#featuresOn').textContent(), '0');
        assert.equal(await page.locator('#featuresList').isHidden(), true);
        assert.equal(await page.locator('#featuresCopy').isDisabled(), false);

        await page.evaluate(() => { window.__featuresFail = true; });
        await page.locator('#featuresLoad').click();
        await page.waitForFunction(() => /did not return the optional features/.test(document.querySelector('#featuresState')?.textContent || ''));
        assert.equal(await page.locator('#featuresDetail').textContent(), 'the optional features could not be read. nothing was changed.');
        assert.equal(await page.locator('#featuresList').isHidden(), true);
        assert.equal(await page.locator('#featuresCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the optional features/i);
        assert.equal(await page.evaluate(() => window.__featuresCalls), 5);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
