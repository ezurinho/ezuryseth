'use strict';

// Round 110 end to end in the real page with a stubbed Electron bridge: the
// privacy card shows the telemetry level, the advertising id, the activity
// history, the location, the tailored experiences and the suggested apps,
// copies a plain summary, handles the default, mixed, unknown and error
// paths and stays inside the PC health card at 1920, 1440 and 390 px.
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

const PRIVACY_REAL = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { telemetry: 'security', ads: 'off', activity: 'off', location: 'off', status: 'clean' },
  rows: [
    { id: 'telemetry', label: 'telemetry', detail: 'windows sends security data only · the lowest level.', state: 'security', warn: false },
    { id: 'ads', label: 'advertising id', detail: 'apps cannot use an advertising id for ads.', state: 'off', warn: false },
    { id: 'activity', label: 'activity history', detail: 'windows does not publish your activity to the timeline.', state: 'off', warn: false },
    { id: 'location', label: 'location', detail: 'apps cannot use the location.', state: 'off', warn: false },
    { id: 'tailored', label: 'tailored experiences', detail: 'windows does not use your diagnostic data for tailored tips and ads.', state: 'off', warn: false },
    { id: 'suggested', label: 'suggested apps', detail: 'windows does not install suggested apps on its own.', state: 'off', warn: false },
  ],
  summary: 'telemetry security · advertising id off · activity history off · location off.',
  detail: 'read from the Windows privacy settings · read-only. nothing is changed.',
  text: 'Ezuryseth privacy\ntelemetry security · advertising id off · activity history off · location off.\nread from the Windows privacy settings · read-only. nothing is changed.\ntelemetry · windows sends security data only · the lowest level. · security\nadvertising id · apps cannot use an advertising id for ads. · off\nactivity history · windows does not publish your activity to the timeline. · off\nlocation · apps cannot use the location. · off\ntailored experiences · windows does not use your diagnostic data for tailored tips and ads. · off\nsuggested apps · windows does not install suggested apps on its own. · off',
};

const PRIVACY_DEFAULT = {
  available: true,
  readable: true,
  tone: 'warn',
  stats: { telemetry: 'default', ads: 'default', activity: 'default', location: 'default', status: 'check' },
  rows: [
    { id: 'telemetry', label: 'telemetry', detail: 'windows uses the default level · basic diagnostic data.', state: 'default', warn: true },
    { id: 'ads', label: 'advertising id', detail: 'windows uses the default · the advertising id is on.', state: 'default', warn: true },
    { id: 'activity', label: 'activity history', detail: 'windows uses the default · activity history is on.', state: 'default', warn: true },
    { id: 'location', label: 'location', detail: 'windows uses the default · apps can ask for the location.', state: 'default', warn: true },
    { id: 'tailored', label: 'tailored experiences', detail: 'windows uses the default · tailored experiences are on.', state: 'default', warn: true },
    { id: 'suggested', label: 'suggested apps', detail: 'windows uses the default · suggested apps are on.', state: 'default', warn: true },
  ],
  summary: 'telemetry default · advertising id default · activity history default · location default.',
  detail: 'read from the Windows privacy settings · read-only. nothing is changed.',
  text: 'Ezuryseth privacy\ntelemetry default · advertising id default · activity history default · location default.\nread from the Windows privacy settings · read-only. nothing is changed.\ntelemetry · windows uses the default level · basic diagnostic data. · default\nadvertising id · windows uses the default · the advertising id is on. · default\nactivity history · windows uses the default · activity history is on. · default\nlocation · windows uses the default · apps can ask for the location. · default\ntailored experiences · windows uses the default · tailored experiences are on. · default\nsuggested apps · windows uses the default · suggested apps are on. · default',
};

const PRIVACY_MIXED = {
  available: true,
  readable: true,
  tone: 'warn',
  stats: { telemetry: 'basic', ads: 'on', activity: 'on', location: 'on', status: 'check' },
  rows: [
    { id: 'telemetry', label: 'telemetry', detail: 'windows sends basic diagnostic data.', state: 'basic', warn: true },
    { id: 'ads', label: 'advertising id', detail: 'apps can use an advertising id to show more relevant ads.', state: 'on', warn: true },
    { id: 'activity', label: 'activity history', detail: 'windows publishes your activity to the timeline.', state: 'on', warn: true },
    { id: 'location', label: 'location', detail: 'apps can use the location.', state: 'on', warn: true },
    { id: 'tailored', label: 'tailored experiences', detail: 'windows uses your diagnostic data for tailored tips and ads.', state: 'on', warn: true },
    { id: 'suggested', label: 'suggested apps', detail: 'windows can install suggested apps on its own.', state: 'on', warn: true },
  ],
  summary: 'telemetry basic · advertising id on · activity history on · location on.',
  detail: 'read from the Windows privacy settings · read-only. nothing is changed.',
  text: 'Ezuryseth privacy\ntelemetry basic · advertising id on · activity history on · location on.\nread from the Windows privacy settings · read-only. nothing is changed.\ntelemetry · windows sends basic diagnostic data. · basic\nadvertising id · apps can use an advertising id to show more relevant ads. · on\nactivity history · windows publishes your activity to the timeline. · on\nlocation · apps can use the location. · on\ntailored experiences · windows uses your diagnostic data for tailored tips and ads. · on\nsuggested apps · windows can install suggested apps on its own. · on',
};

const PRIVACY_UNKNOWN = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { telemetry: 'unknown', ads: 'unknown', activity: 'unknown', location: 'unknown', status: 'clean' },
  rows: [
    { id: 'telemetry', label: 'telemetry', detail: 'the telemetry level could not be read.', state: 'unknown', warn: false },
    { id: 'ads', label: 'advertising id', detail: 'the advertising id setting could not be read.', state: 'unknown', warn: false },
    { id: 'activity', label: 'activity history', detail: 'the activity history setting could not be read.', state: 'unknown', warn: false },
    { id: 'location', label: 'location', detail: 'the location setting could not be read.', state: 'unknown', warn: false },
    { id: 'tailored', label: 'tailored experiences', detail: 'the tailored experiences setting could not be read.', state: 'unknown', warn: false },
    { id: 'suggested', label: 'suggested apps', detail: 'the suggested apps setting could not be read.', state: 'unknown', warn: false },
  ],
  summary: 'telemetry unknown · advertising id unknown · activity history unknown · location unknown.',
  detail: 'read from the Windows privacy settings · read-only. nothing is changed.',
  text: 'Ezuryseth privacy\ntelemetry unknown · advertising id unknown · activity history unknown · location unknown.\nread from the Windows privacy settings · read-only. nothing is changed.\ntelemetry · the telemetry level could not be read. · unknown\nadvertising id · the advertising id setting could not be read. · unknown\nactivity history · the activity history setting could not be read. · unknown\nlocation · the location setting could not be read. · unknown\ntailored experiences · the tailored experiences setting could not be read. · unknown\nsuggested apps · the suggested apps setting could not be read. · unknown',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__privacyCalls = 0;
    window.__privacyFail = false;
    window.__privacyMode = 'real';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.91.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getPrivacyCheck: () => {
        window.__privacyCalls += 1;
        if (window.__privacyFail) return Promise.resolve({ ok: false, error: 'Windows did not return the privacy settings.' });
        const data = payload[window.__privacyMode] || payload.real;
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

test('the privacy card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { real: PRIVACY_REAL, def: PRIVACY_DEFAULT, mixed: PRIVACY_MIXED, unknown: PRIVACY_UNKNOWN };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#privacyLoad');
      assert.equal(await page.locator('#privacyState').textContent(), 'not read yet');
      assert.equal(await page.locator('#privacyList').isHidden(), true);
      assert.equal(await page.locator('#privacyCopy').isDisabled(), true);
      assert.equal(await page.locator('#privacyTelemetry').textContent(), '—');
      assert.equal(await page.locator('#privacyAds').textContent(), '—');
      assert.equal(await page.locator('#privacyActivity').textContent(), '—');
      assert.equal(await page.locator('#privacyLocation').textContent(), '—');
      assert.equal(await page.locator('#privacyLoad').textContent(), 'check privacy');
      assert.equal(await page.locator('#privacyCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#privacyCard').getAttribute('data-tone'), 'ok');

      await page.locator('#privacyLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#privacyList li').length === 6);
      assert.equal(await page.locator('#privacyLoad').textContent(), 'check again');
      assert.equal(await page.locator('#privacyCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#privacyCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#privacyState').textContent(), PRIVACY_REAL.summary);
      assert.equal(await page.locator('#privacyDetail').textContent(), PRIVACY_REAL.detail);
      assert.equal(await page.locator('#privacyTelemetry').textContent(), 'security');
      assert.equal(await page.locator('#privacyAds').textContent(), 'off');
      assert.equal(await page.locator('#privacyActivity').textContent(), 'off');
      assert.equal(await page.locator('#privacyLocation').textContent(), 'off');
      assert.equal(await page.locator('#privacyList').isVisible(), true);
      assert.equal(await page.locator('#privacyCopy').isDisabled(), false);
      const first = page.locator('#privacyList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'false');
      assert.equal(await first.locator('strong').textContent(), 'telemetry');
      assert.equal(await first.locator('small').textContent(), 'windows sends security data only · the lowest level.');
      assert.equal(await first.locator('.privacy-state').textContent(), 'security');
      const second = page.locator('#privacyList li').nth(1);
      assert.equal(await second.locator('strong').textContent(), 'advertising id');
      assert.equal(await second.locator('small').textContent(), 'apps cannot use an advertising id for ads.');
      assert.equal(await second.locator('.privacy-state').textContent(), 'off');
      const third = page.locator('#privacyList li').nth(2);
      assert.equal(await third.locator('strong').textContent(), 'activity history');
      assert.equal(await third.locator('small').textContent(), 'windows does not publish your activity to the timeline.');
      assert.equal(await third.locator('.privacy-state').textContent(), 'off');
      const fourth = page.locator('#privacyList li').nth(3);
      assert.equal(await fourth.locator('strong').textContent(), 'location');
      assert.equal(await fourth.locator('small').textContent(), 'apps cannot use the location.');
      assert.equal(await fourth.locator('.privacy-state').textContent(), 'off');
      const fifth = page.locator('#privacyList li').nth(4);
      assert.equal(await fifth.locator('strong').textContent(), 'tailored experiences');
      assert.equal(await fifth.locator('small').textContent(), 'windows does not use your diagnostic data for tailored tips and ads.');
      assert.equal(await fifth.locator('.privacy-state').textContent(), 'off');
      const sixth = page.locator('#privacyList li').nth(5);
      assert.equal(await sixth.locator('strong').textContent(), 'suggested apps');
      assert.equal(await sixth.locator('small').textContent(), 'windows does not install suggested apps on its own.');
      assert.equal(await sixth.locator('.privacy-state').textContent(), 'off');

      await page.locator('#privacyCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth privacy'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth privacy\ntelemetry security · advertising id off · activity history off · location off\./);
      assert.match(await page.locator('#toast').textContent(), /Privacy summary copied/);
      assert.equal(await page.evaluate(() => window.__privacyCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#privacyCard');
        const list = box('#privacyList');
        const power = document.querySelector('#powerCard');
        const privacy = document.querySelector('#privacyCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterPower: Boolean(power.compareDocumentPosition(privacy) & follows),
          beforeRelease: Boolean(privacy.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: privacy card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: privacy card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: privacy list leaves the card`);
      assert.equal(layout.afterPower, true, `${viewport.width}: privacy card is not after the power card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: privacy card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__privacyMode = 'def'; });
        await page.locator('#privacyLoad').click();
        await page.waitForFunction(() => /telemetry default/.test(document.querySelector('#privacyState')?.textContent || ''));
        assert.equal(await page.locator('#privacyCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#privacyState').textContent(), PRIVACY_DEFAULT.summary);
        assert.equal(await page.locator('#privacyTelemetry').textContent(), 'default');
        assert.equal(await page.locator('#privacyAds').textContent(), 'default');
        assert.equal(await page.locator('#privacyActivity').textContent(), 'default');
        assert.equal(await page.locator('#privacyLocation').textContent(), 'default');
        assert.equal(await page.locator('#privacyList li').nth(0).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#privacyList li').nth(0).locator('small').textContent(), 'windows uses the default level · basic diagnostic data.');
        assert.equal(await page.locator('#privacyList li').nth(1).locator('small').textContent(), 'windows uses the default · the advertising id is on.');
        assert.equal(await page.locator('#privacyList li').nth(3).locator('small').textContent(), 'windows uses the default · apps can ask for the location.');
        assert.equal(await page.locator('#privacyList li').nth(4).locator('small').textContent(), 'windows uses the default · tailored experiences are on.');
        assert.equal(await page.locator('#privacyList li').nth(5).locator('small').textContent(), 'windows uses the default · suggested apps are on.');

        await page.evaluate(() => { window.__privacyMode = 'mixed'; });
        await page.locator('#privacyLoad').click();
        await page.waitForFunction(() => /telemetry basic/.test(document.querySelector('#privacyState')?.textContent || ''));
        assert.equal(await page.locator('#privacyCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#privacyState').textContent(), PRIVACY_MIXED.summary);
        assert.equal(await page.locator('#privacyTelemetry').textContent(), 'basic');
        assert.equal(await page.locator('#privacyAds').textContent(), 'on');
        assert.equal(await page.locator('#privacyActivity').textContent(), 'on');
        assert.equal(await page.locator('#privacyLocation').textContent(), 'on');
        assert.equal(await page.locator('#privacyList li').nth(0).locator('small').textContent(), 'windows sends basic diagnostic data.');
        assert.equal(await page.locator('#privacyList li').nth(1).locator('small').textContent(), 'apps can use an advertising id to show more relevant ads.');
        assert.equal(await page.locator('#privacyList li').nth(2).locator('small').textContent(), 'windows publishes your activity to the timeline.');
        assert.equal(await page.locator('#privacyList li').nth(3).locator('small').textContent(), 'apps can use the location.');
        assert.equal(await page.locator('#privacyList li').nth(4).locator('small').textContent(), 'windows uses your diagnostic data for tailored tips and ads.');
        assert.equal(await page.locator('#privacyList li').nth(5).locator('small').textContent(), 'windows can install suggested apps on its own.');

        await page.evaluate(() => { window.__privacyMode = 'unknown'; });
        await page.locator('#privacyLoad').click();
        await page.waitForFunction(() => /telemetry unknown/.test(document.querySelector('#privacyState')?.textContent || ''));
        assert.equal(await page.locator('#privacyCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#privacyState').textContent(), PRIVACY_UNKNOWN.summary);
        assert.equal(await page.locator('#privacyTelemetry').textContent(), 'unknown');
        assert.equal(await page.locator('#privacyAds').textContent(), 'unknown');
        assert.equal(await page.locator('#privacyActivity').textContent(), 'unknown');
        assert.equal(await page.locator('#privacyLocation').textContent(), 'unknown');
        assert.equal(await page.locator('#privacyList li').nth(0).getAttribute('data-warn'), 'false');
        assert.equal(await page.locator('#privacyList li').nth(0).locator('.privacy-state').textContent(), 'unknown');

        await page.evaluate(() => { window.__privacyFail = true; });
        await page.locator('#privacyLoad').click();
        await page.waitForFunction(() => /did not return the privacy settings/.test(document.querySelector('#privacyState')?.textContent || ''));
        assert.equal(await page.locator('#privacyDetail').textContent(), 'the privacy settings could not be read. nothing was changed.');
        assert.equal(await page.locator('#privacyList').isHidden(), true);
        assert.equal(await page.locator('#privacyCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the privacy settings/i);
        assert.equal(await page.evaluate(() => window.__privacyCalls), 5);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
