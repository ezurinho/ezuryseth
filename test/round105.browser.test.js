'use strict';

// Round 105 end to end in the real page with a stubbed Electron bridge: the
// sharing card shows the Remote Desktop switch, the shared folders and the
// old SMB1 file sharing, copies a plain summary, handles the warn, unknown
// and error paths and stays inside the PC health card at 1920, 1440 and
// 390 px.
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

const SHARING_CLEAN = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { remote: 'off', shares: 'none', smb1: 'off', status: 'clean' },
  rows: [
    { id: 'remote', label: 'remote desktop', detail: 'remote desktop is off.', state: 'off', warn: false },
    { id: 'shares', label: 'shared folders', detail: 'no folder is shared with other devices.', state: 'none', warn: false },
    { id: 'smb1', label: 'smb1', detail: 'the old smb1 file sharing is off.', state: 'off', warn: false },
  ],
  summary: 'remote desktop is off · no shared folder · smb1 is off.',
  detail: 'read from the Windows sharing settings · read-only. nothing is changed.',
  text: 'Ezuryseth sharing\nremote desktop is off · no shared folder · smb1 is off.\nread from the Windows sharing settings · read-only. nothing is changed.\nremote desktop · remote desktop is off. · off\nshared folders · no folder is shared with other devices. · none\nsmb1 · the old smb1 file sharing is off. · off',
};

const SHARING_WARN = {
  available: true,
  readable: true,
  tone: 'warn',
  stats: { remote: 'on', shares: '1', smb1: 'on', status: 'check' },
  rows: [
    { id: 'remote', label: 'remote desktop', detail: 'remote desktop is on · other devices can sign in to this pc with a password.', state: 'on', warn: true },
    { id: 'shares', label: 'shared folders', detail: '1 folder is shared: Documents.', state: '1', warn: true },
    { id: 'smb1', label: 'smb1', detail: 'the old smb1 file sharing is on. windows recommends leaving it off.', state: 'on', warn: true },
  ],
  summary: 'remote desktop is on · 1 shared folder: Documents · smb1 is on.',
  detail: 'read from the Windows sharing settings · read-only. nothing is changed.',
  text: 'Ezuryseth sharing\nremote desktop is on · 1 shared folder: Documents · smb1 is on.\nread from the Windows sharing settings · read-only. nothing is changed.\nremote desktop · remote desktop is on · other devices can sign in to this pc with a password. · on\nshared folders · 1 folder is shared: Documents. · 1\nsmb1 · the old smb1 file sharing is on. windows recommends leaving it off. · on',
};

const SHARING_UNKNOWN = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { remote: 'unknown', shares: 'unknown', smb1: 'unknown', status: 'clean' },
  rows: [
    { id: 'remote', label: 'remote desktop', detail: 'the remote desktop setting could not be read.', state: 'unknown', warn: false },
    { id: 'shares', label: 'shared folders', detail: 'the shared folders could not be read.', state: 'unknown', warn: false },
    { id: 'smb1', label: 'smb1', detail: 'the smb1 setting could not be read.', state: 'unknown', warn: false },
  ],
  summary: 'remote desktop is unknown · shared folders are unknown · smb1 is unknown.',
  detail: 'read from the Windows sharing settings · read-only. nothing is changed.',
  text: 'Ezuryseth sharing\nremote desktop is unknown · shared folders are unknown · smb1 is unknown.\nread from the Windows sharing settings · read-only. nothing is changed.\nremote desktop · the remote desktop setting could not be read. · unknown\nshared folders · the shared folders could not be read. · unknown\nsmb1 · the smb1 setting could not be read. · unknown',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__sharingCalls = 0;
    window.__sharingFail = false;
    window.__sharingMode = 'clean';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.86.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getSharingCheck: () => {
        window.__sharingCalls += 1;
        if (window.__sharingFail) return Promise.resolve({ ok: false, error: 'Windows did not return the sharing settings.' });
        const data = payload[window.__sharingMode] || payload.clean;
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

test('the sharing card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { clean: SHARING_CLEAN, warn: SHARING_WARN, unknown: SHARING_UNKNOWN };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#sharingLoad');
      assert.equal(await page.locator('#sharingState').textContent(), 'not read yet');
      assert.equal(await page.locator('#sharingList').isHidden(), true);
      assert.equal(await page.locator('#sharingCopy').isDisabled(), true);
      assert.equal(await page.locator('#sharingRemote').textContent(), '—');
      assert.equal(await page.locator('#sharingShares').textContent(), '—');
      assert.equal(await page.locator('#sharingSmb1').textContent(), '—');
      assert.equal(await page.locator('#sharingStatus').textContent(), '—');
      assert.equal(await page.locator('#sharingLoad').textContent(), 'check sharing');
      assert.equal(await page.locator('#sharingCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#sharingCard').getAttribute('data-tone'), 'ok');

      await page.locator('#sharingLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#sharingList li').length === 3);
      assert.equal(await page.locator('#sharingLoad').textContent(), 'check again');
      assert.equal(await page.locator('#sharingCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#sharingCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#sharingState').textContent(), SHARING_CLEAN.summary);
      assert.equal(await page.locator('#sharingDetail').textContent(), SHARING_CLEAN.detail);
      assert.equal(await page.locator('#sharingRemote').textContent(), 'off');
      assert.equal(await page.locator('#sharingShares').textContent(), 'none');
      assert.equal(await page.locator('#sharingSmb1').textContent(), 'off');
      assert.equal(await page.locator('#sharingStatus').textContent(), 'clean');
      assert.equal(await page.locator('#sharingList').isVisible(), true);
      assert.equal(await page.locator('#sharingCopy').isDisabled(), false);
      const first = page.locator('#sharingList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'false');
      assert.equal(await first.locator('strong').textContent(), 'remote desktop');
      assert.equal(await first.locator('small').textContent(), 'remote desktop is off.');
      assert.equal(await first.locator('.sharing-state').textContent(), 'off');
      const second = page.locator('#sharingList li').nth(1);
      assert.equal(await second.locator('strong').textContent(), 'shared folders');
      assert.equal(await second.locator('small').textContent(), 'no folder is shared with other devices.');
      assert.equal(await second.locator('.sharing-state').textContent(), 'none');
      const third = page.locator('#sharingList li').nth(2);
      assert.equal(await third.locator('strong').textContent(), 'smb1');
      assert.equal(await third.locator('small').textContent(), 'the old smb1 file sharing is off.');
      assert.equal(await third.locator('.sharing-state').textContent(), 'off');

      await page.locator('#sharingCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth sharing'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth sharing\nremote desktop is off · no shared folder · smb1 is off\./);
      assert.match(await page.locator('#toast').textContent(), /Sharing summary copied/);
      assert.equal(await page.evaluate(() => window.__sharingCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#sharingCard');
        const list = box('#sharingList');
        const pageFile = document.querySelector('#pageFileCard');
        const sharing = document.querySelector('#sharingCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterPageFile: Boolean(pageFile.compareDocumentPosition(sharing) & follows),
          beforeRelease: Boolean(sharing.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: sharing card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: sharing card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: sharing list leaves the card`);
      assert.equal(layout.afterPageFile, true, `${viewport.width}: sharing card is not after the page file card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: sharing card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__sharingMode = 'warn'; });
        await page.locator('#sharingLoad').click();
        await page.waitForFunction(() => /remote desktop is on/.test(document.querySelector('#sharingState')?.textContent || ''));
        assert.equal(await page.locator('#sharingCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#sharingState').textContent(), SHARING_WARN.summary);
        assert.equal(await page.locator('#sharingRemote').textContent(), 'on');
        assert.equal(await page.locator('#sharingShares').textContent(), '1');
        assert.equal(await page.locator('#sharingSmb1').textContent(), 'on');
        assert.equal(await page.locator('#sharingStatus').textContent(), 'check');
        assert.equal(await page.locator('#sharingList li').nth(0).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#sharingList li').nth(1).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#sharingList li').nth(2).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#sharingList li').nth(1).locator('small').textContent(), '1 folder is shared: Documents.');
        assert.equal(await page.locator('#sharingList li').nth(1).locator('.sharing-state').textContent(), '1');

        await page.evaluate(() => { window.__sharingMode = 'unknown'; });
        await page.locator('#sharingLoad').click();
        await page.waitForFunction(() => /remote desktop is unknown/.test(document.querySelector('#sharingState')?.textContent || ''));
        assert.equal(await page.locator('#sharingCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#sharingState').textContent(), SHARING_UNKNOWN.summary);
        assert.equal(await page.locator('#sharingRemote').textContent(), 'unknown');
        assert.equal(await page.locator('#sharingShares').textContent(), 'unknown');
        assert.equal(await page.locator('#sharingSmb1').textContent(), 'unknown');
        assert.equal(await page.locator('#sharingStatus').textContent(), 'clean');
        assert.equal(await page.locator('#sharingList li').nth(0).getAttribute('data-warn'), 'false');
        assert.equal(await page.locator('#sharingList li').nth(0).locator('.sharing-state').textContent(), 'unknown');

        await page.evaluate(() => { window.__sharingFail = true; });
        await page.locator('#sharingLoad').click();
        await page.waitForFunction(() => /did not return the sharing settings/.test(document.querySelector('#sharingState')?.textContent || ''));
        assert.equal(await page.locator('#sharingDetail').textContent(), 'the sharing settings could not be read. nothing was changed.');
        assert.equal(await page.locator('#sharingList').isHidden(), true);
        assert.equal(await page.locator('#sharingCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the sharing settings/i);
        assert.equal(await page.evaluate(() => window.__sharingCalls), 4);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
