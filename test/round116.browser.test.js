'use strict';

// Round 116 end to end in the real page with a stubbed Electron bridge: the
// accounts card shows the local accounts, who is an admin and the sign-in
// risks, copies a plain summary, handles the warn, clean, unknown, empty and
// error paths and stays inside the PC health card at 1920, 1440 and 390 px.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const { buildAccountsReport } = require('../src/accounts-check');

const ROOT = path.resolve(__dirname, '..');
const NOW = Date.parse('2026-12-29T12:00:00Z');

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

const REAL_USERS = [
  { name: 'Administrator', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-500', lastLogon: '2026-12-28T04:43:33Z', passwordLastSet: '2026-06-24T22:07:41Z' },
  { name: 'CodexSandboxOffline', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1005', lastLogon: '2026-09-14T23:59:56Z', passwordLastSet: '2026-09-14T23:14:08Z' },
  { name: 'CodexSandboxOnline', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1006', lastLogon: '', passwordLastSet: '2026-09-14T23:14:08Z' },
  { name: 'DefaultAccount', enabled: false, passwordRequired: false, sid: 'S-1-5-21-1-2-3-503', lastLogon: '', passwordLastSet: '' },
  { name: 'Guest', enabled: false, passwordRequired: false, sid: 'S-1-5-21-1-2-3-501', lastLogon: '', passwordLastSet: '' },
  { name: 'RobloxFix', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1003', lastLogon: '2026-07-14T06:30:27Z', passwordLastSet: '2026-07-14T06:02:12Z' },
  { name: 'WDAGUtilityAccount', enabled: false, passwordRequired: true, sid: 'S-1-5-21-1-2-3-504', lastLogon: '', passwordLastSet: '2026-06-17T23:03:11Z' },
  { name: 'WsiAccount', enabled: false, passwordRequired: false, sid: 'S-1-5-21-1-2-3-1002', lastLogon: '2026-06-24T23:03:30Z', passwordLastSet: '2026-06-24T23:03:30Z' },
];
const REAL_ADMINS = [
  { name: 'DESKTOP-KAGKOOO\\Administrator', sid: 'S-1-5-21-1-2-3-500' },
  { name: 'DESKTOP-KAGKOOO\\RobloxFix', sid: 'S-1-5-21-1-2-3-1003' },
];

const ACCOUNTS_REAL = buildAccountsReport({
  users: REAL_USERS,
  admins: REAL_ADMINS,
  adminsRead: true,
  autoAdminLogon: '',
  defaultUserName: '',
  now: NOW,
});

const ACCOUNTS_CLEAN = buildAccountsReport({
  users: [
    { name: 'Administrator', enabled: false, passwordRequired: true, sid: 'S-1-5-21-1-2-3-500' },
    { name: 'Alex', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1001', passwordLastSet: '2026-09-01T00:00:00Z', lastLogon: '2026-12-28T00:00:00Z' },
    { name: 'Sam', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1002', passwordLastSet: '2026-11-29T12:00:00Z', lastLogon: '2026-12-29T06:00:00Z' },
    { name: 'Guest', enabled: false, passwordRequired: false, sid: 'S-1-5-21-1-2-3-501' },
  ],
  admins: [{ name: 'PC\\Alex', sid: 'S-1-5-21-1-2-3-1001' }],
  autoAdminLogon: '0',
  defaultUserName: '',
  now: NOW,
});

const ACCOUNTS_WARN = buildAccountsReport({
  users: [
    { name: 'Administrator', enabled: false, passwordRequired: true, sid: 'S-1-5-21-1-2-3-500' },
    { name: 'Alice', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1001', passwordLastSet: '2026-12-01T12:00:00Z', lastLogon: '2026-12-29T00:00:00Z' },
    { name: 'Bob', enabled: true, passwordRequired: false, sid: 'S-1-5-21-1-2-3-1004', passwordLastSet: '', lastLogon: '' },
    { name: 'Guest', enabled: true, passwordRequired: false, sid: 'S-1-5-21-1-2-3-501' },
  ],
  admins: [{ name: 'PC\\Alice', sid: 'S-1-5-21-1-2-3-1001' }],
  autoAdminLogon: '1',
  defaultUserName: 'Alice',
  now: NOW,
});

const ACCOUNTS_UNKNOWN = buildAccountsReport({
  users: [
    { name: 'Alex', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1001', passwordLastSet: '2026-12-29T00:00:00Z', lastLogon: '' },
    { name: 'Administrator', enabled: false, passwordRequired: true, sid: 'S-1-5-21-1-2-3-500' },
    { name: 'Guest', enabled: false, passwordRequired: false, sid: 'S-1-5-21-1-2-3-501' },
  ],
  admins: [],
  adminsRead: false,
  autoAdminLogon: '',
  defaultUserName: '',
  now: NOW,
});

const ACCOUNTS_EMPTY = buildAccountsReport({ users: [], admins: [], now: NOW });

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__accountsCalls = 0;
    window.__accountsFail = false;
    window.__accountsMode = 'real';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.101.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getAccountsCheck: () => {
        window.__accountsCalls += 1;
        if (window.__accountsFail) return Promise.resolve({ ok: false, error: 'Windows did not return the local accounts.' });
        const data = payload[window.__accountsMode] || payload.real;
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

test('the accounts card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = {
      real: ACCOUNTS_REAL,
      clean: ACCOUNTS_CLEAN,
      warn: ACCOUNTS_WARN,
      unknown: ACCOUNTS_UNKNOWN,
      empty: ACCOUNTS_EMPTY,
    };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#accountsLoad');
      assert.equal(await page.locator('#accountsState').textContent(), 'not read yet');
      assert.equal(await page.locator('#accountsList').isHidden(), true);
      assert.equal(await page.locator('#accountsCopy').isDisabled(), true);
      assert.equal(await page.locator('#accountsTotal').textContent(), '\u2014');
      assert.equal(await page.locator('#accountsAdmins').textContent(), '\u2014');
      assert.equal(await page.locator('#accountsEnabled').textContent(), '\u2014');
      assert.equal(await page.locator('#accountsRisks').textContent(), '\u2014');
      assert.equal(await page.locator('#accountsLoad').textContent(), 'check accounts');
      assert.equal(await page.locator('#accountsCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#accountsCard').getAttribute('data-tone'), 'ok');

      await page.locator('#accountsLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#accountsList li').length === 6);
      assert.equal(await page.locator('#accountsLoad').textContent(), 'check again');
      assert.equal(await page.locator('#accountsCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#accountsCard').getAttribute('data-tone'), 'warn');
      assert.equal(await page.locator('#accountsState').textContent(), ACCOUNTS_REAL.summary);
      assert.equal(await page.locator('#accountsDetail').textContent(), ACCOUNTS_REAL.detail);
      assert.equal(await page.locator('#accountsTotal').textContent(), '5');
      assert.equal(await page.locator('#accountsAdmins').textContent(), '2');
      assert.equal(await page.locator('#accountsEnabled').textContent(), '4');
      assert.equal(await page.locator('#accountsRisks').textContent(), '1');
      assert.equal(await page.locator('#accountsList').isVisible(), true);
      assert.equal(await page.locator('#accountsCopy').isDisabled(), false);
      const first = page.locator('#accountsList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'true');
      assert.equal(await first.locator('strong').textContent(), 'Administrator');
      assert.equal(await first.locator('small').textContent(), 'built-in administrator \u00b7 password set 6 months ago \u00b7 last sign-in 1 day ago.');
      assert.equal(await first.locator('.accounts-state').textContent(), 'admin');
      const second = page.locator('#accountsList li').nth(1);
      assert.equal(await second.getAttribute('data-warn'), 'false');
      assert.equal(await second.locator('strong').textContent(), 'RobloxFix');
      assert.equal(await second.locator('small').textContent(), 'administrator \u00b7 password set 5 months ago \u00b7 last sign-in 5 months ago.');
      assert.equal(await second.locator('.accounts-state').textContent(), 'admin');
      const last = page.locator('#accountsList li').nth(5);
      assert.equal(await last.locator('strong').textContent(), 'auto sign-in');
      assert.equal(await last.locator('.accounts-state').textContent(), 'off');

      await page.locator('#accountsCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth accounts'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth accounts\n5 local accounts \u00b7 4 enabled \u00b7 2 admins \u00b7 1 risk\./);
      assert.match(await page.locator('#toast').textContent(), /Accounts summary copied/);
      assert.equal(await page.evaluate(() => window.__accountsCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#accountsCard');
        const list = box('#accountsList');
        const wifiCard = document.querySelector('#wifiCard');
        const accountsCard = document.querySelector('#accountsCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          card,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterWifi: Boolean(wifiCard.compareDocumentPosition(accountsCard) & follows),
          beforeRelease: Boolean(accountsCard.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: accounts card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: accounts card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: accounts list leaves the card`);
      assert.equal(layout.afterWifi, true, `${viewport.width}: accounts card is not after the Wi-Fi card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: accounts card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__accountsMode = 'clean'; });
        await page.locator('#accountsLoad').click();
        await page.waitForFunction(() => /4 local accounts/.test(document.querySelector('#accountsState')?.textContent || ''));
        assert.equal(await page.locator('#accountsCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#accountsState').textContent(), ACCOUNTS_CLEAN.summary);
        assert.equal(await page.locator('#accountsTotal').textContent(), '4');
        assert.equal(await page.locator('#accountsAdmins').textContent(), '1');
        assert.equal(await page.locator('#accountsEnabled').textContent(), '2');
        assert.equal(await page.locator('#accountsRisks').textContent(), '0');
        assert.equal(await page.locator('#accountsList li').count(), 5);
        const cleanFirst = page.locator('#accountsList li').first();
        assert.equal(await cleanFirst.locator('strong').textContent(), 'Alex');
        assert.equal(await cleanFirst.getAttribute('data-warn'), 'false');
        assert.equal(await cleanFirst.locator('.accounts-state').textContent(), 'admin');

        await page.evaluate(() => { window.__accountsMode = 'warn'; });
        await page.locator('#accountsLoad').click();
        await page.waitForFunction(() => /3 risks/.test(document.querySelector('#accountsState')?.textContent || ''));
        assert.equal(await page.locator('#accountsCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#accountsState').textContent(), ACCOUNTS_WARN.summary);
        assert.equal(await page.locator('#accountsTotal').textContent(), '4');
        assert.equal(await page.locator('#accountsAdmins').textContent(), '1');
        assert.equal(await page.locator('#accountsEnabled').textContent(), '3');
        assert.equal(await page.locator('#accountsRisks').textContent(), '3');
        assert.equal(await page.locator('#accountsList li').count(), 5);
        const auto = page.locator('#accountsList li').first();
        assert.equal(await auto.getAttribute('data-warn'), 'true');
        assert.equal(await auto.locator('strong').textContent(), 'auto sign-in');
        assert.equal(await auto.locator('small').textContent(), 'auto sign-in is on for Alice. windows signs in with no password at start.');
        assert.equal(await auto.locator('.accounts-state').textContent(), 'on');
        const blank = page.locator('#accountsList li').nth(1);
        assert.equal(await blank.locator('strong').textContent(), 'Bob');
        assert.equal(await blank.locator('small').textContent(), 'standard user \u00b7 no password needed \u00b7 never signed in.');
        const guest = page.locator('#accountsList li').nth(2);
        assert.equal(await guest.locator('strong').textContent(), 'Guest');
        assert.equal(await guest.locator('small').textContent(), 'guest account \u00b7 anyone can sign in with no password.');
        assert.equal(await guest.locator('.accounts-state').textContent(), 'guest');

        await page.evaluate(() => { window.__accountsMode = 'unknown'; });
        await page.locator('#accountsLoad').click();
        await page.waitForFunction(() => /admins unknown/.test(document.querySelector('#accountsState')?.textContent || ''));
        assert.equal(await page.locator('#accountsCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#accountsState').textContent(), ACCOUNTS_UNKNOWN.summary);
        assert.equal(await page.locator('#accountsTotal').textContent(), '3');
        assert.equal(await page.locator('#accountsAdmins').textContent(), '\u2014');
        assert.equal(await page.locator('#accountsEnabled').textContent(), '1');
        assert.equal(await page.locator('#accountsRisks').textContent(), '0');
        assert.equal(await page.locator('#accountsList li').count(), 4);
        const unknown = page.locator('#accountsList li').first();
        assert.equal(await unknown.locator('strong').textContent(), 'Alex');
        assert.equal(await unknown.locator('small').textContent(), 'local user \u00b7 password set today \u00b7 never signed in.');
        assert.equal(await unknown.locator('.accounts-state').textContent(), 'on');
        assert.equal(await unknown.getAttribute('data-warn'), 'false');

        await page.evaluate(() => { window.__accountsMode = 'empty'; });
        await page.locator('#accountsLoad').click();
        await page.waitForFunction(() => /no local account was found/.test(document.querySelector('#accountsState')?.textContent || ''));
        assert.equal(await page.locator('#accountsCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#accountsState').textContent(), 'no local account was found.');
        assert.equal(await page.locator('#accountsTotal').textContent(), '0');
        assert.equal(await page.locator('#accountsAdmins').textContent(), '0');
        assert.equal(await page.locator('#accountsEnabled').textContent(), '0');
        assert.equal(await page.locator('#accountsRisks').textContent(), '0');
        assert.equal(await page.locator('#accountsList li').count(), 2);
        assert.equal(await page.locator('#accountsCopy').isDisabled(), false);

        await page.evaluate(() => { window.__accountsFail = true; });
        await page.locator('#accountsLoad').click();
        await page.waitForFunction(() => /did not return the local accounts/.test(document.querySelector('#accountsState')?.textContent || ''));
        assert.equal(await page.locator('#accountsDetail').textContent(), 'the local accounts could not be read. nothing was changed.');
        assert.equal(await page.locator('#accountsList').isHidden(), true);
        assert.equal(await page.locator('#accountsCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the local accounts/i);
        assert.equal(await page.evaluate(() => window.__accountsCalls), 6);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
