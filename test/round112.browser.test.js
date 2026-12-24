'use strict';

// Round 112 end to end in the real page with a stubbed Electron bridge: the
// services card shows the state and the start type of twelve key Windows
// services, copies a plain summary, handles the warn, clean, missing and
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

const SERVICES_REAL = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { running: '5', stopped: '4', disabled: '3', automatic: '5', status: 'clean' },
  rows: [
    { id: 'update', label: 'windows update', detail: 'stopped · starts automatically. keeps windows and defender up to date.', state: 'stopped', warn: false },
    { id: 'bits', label: 'background transfers', detail: 'stopped · starts on demand. downloads updates in the background.', state: 'stopped', warn: false },
    { id: 'delivery', label: 'delivery optimization', detail: 'running · starts on demand. shares update files with other pcs.', state: 'running', warn: false },
    { id: 'spooler', label: 'print spooler', detail: 'stopped · starts on demand. sends print jobs to your printers.', state: 'stopped', warn: false },
    { id: 'search', label: 'windows search', detail: 'disabled · does not start. indexes files for search.', state: 'disabled', warn: false },
    { id: 'sysmain', label: 'sysmain', detail: 'disabled · does not start. preloads apps into memory.', state: 'disabled', warn: false },
    { id: 'audio', label: 'windows audio', detail: 'running · starts automatically. plays sound on this pc.', state: 'running', warn: false },
    { id: 'time', label: 'windows time', detail: 'stopped · starts on demand. keeps the clock in sync.', state: 'stopped', warn: false },
    { id: 'dns', label: 'dns client', detail: 'running · starts automatically. looks up web addresses.', state: 'running', warn: false },
    { id: 'firewall', label: 'windows firewall', detail: 'running · starts automatically. blocks unwanted network traffic.', state: 'running', warn: false },
    { id: 'eventlog', label: 'windows event log', detail: 'running · starts automatically. records system events.', state: 'running', warn: false },
    { id: 'telemetry', label: 'telemetry', detail: 'disabled · does not start. sends usage data to microsoft.', state: 'disabled', warn: false },
  ],
  summary: '5 running · 4 stopped · 3 disabled.',
  detail: 'read from the Windows services · read-only. nothing is changed.',
  text: 'Ezuryseth services\n5 running · 4 stopped · 3 disabled.\nread from the Windows services · read-only. nothing is changed.\nwindows update · stopped · starts automatically. keeps windows and defender up to date. · stopped\nbackground transfers · stopped · starts on demand. downloads updates in the background. · stopped\ndelivery optimization · running · starts on demand. shares update files with other pcs. · running\nprint spooler · stopped · starts on demand. sends print jobs to your printers. · stopped\nwindows search · disabled · does not start. indexes files for search. · disabled\nsysmain · disabled · does not start. preloads apps into memory. · disabled\nwindows audio · running · starts automatically. plays sound on this pc. · running\nwindows time · stopped · starts on demand. keeps the clock in sync. · stopped\ndns client · running · starts automatically. looks up web addresses. · running\nwindows firewall · running · starts automatically. blocks unwanted network traffic. · running\nwindows event log · running · starts automatically. records system events. · running\ntelemetry · disabled · does not start. sends usage data to microsoft. · disabled',
};

const SERVICES_WARN = {
  available: true,
  readable: true,
  tone: 'warn',
  stats: { running: '3', stopped: '4', disabled: '5', automatic: '4', status: 'check' },
  rows: [
    { id: 'update', label: 'windows update', detail: 'stopped · starts automatically. keeps windows and defender up to date.', state: 'stopped', warn: false },
    { id: 'bits', label: 'background transfers', detail: 'stopped · starts on demand. downloads updates in the background.', state: 'stopped', warn: false },
    { id: 'delivery', label: 'delivery optimization', detail: 'running · starts on demand. shares update files with other pcs.', state: 'running', warn: false },
    { id: 'spooler', label: 'print spooler', detail: 'disabled · does not start. sends print jobs to your printers.', state: 'disabled', warn: true },
    { id: 'search', label: 'windows search', detail: 'disabled · does not start. indexes files for search.', state: 'disabled', warn: false },
    { id: 'sysmain', label: 'sysmain', detail: 'disabled · does not start. preloads apps into memory.', state: 'disabled', warn: false },
    { id: 'audio', label: 'windows audio', detail: 'disabled · does not start. plays sound on this pc.', state: 'disabled', warn: true },
    { id: 'time', label: 'windows time', detail: 'stopped · starts on demand. keeps the clock in sync.', state: 'stopped', warn: false },
    { id: 'dns', label: 'dns client', detail: 'running · starts automatically. looks up web addresses.', state: 'running', warn: false },
    { id: 'firewall', label: 'windows firewall', detail: 'stopped · starts automatically. blocks unwanted network traffic.', state: 'stopped', warn: true },
    { id: 'eventlog', label: 'windows event log', detail: 'running · starts automatically. records system events.', state: 'running', warn: false },
    { id: 'telemetry', label: 'telemetry', detail: 'disabled · does not start. sends usage data to microsoft.', state: 'disabled', warn: false },
  ],
  summary: '3 running · 4 stopped · 5 disabled.',
  detail: 'read from the Windows services · read-only. nothing is changed.',
  text: 'Ezuryseth services\n3 running · 4 stopped · 5 disabled.\nread from the Windows services · read-only. nothing is changed.\nwindows update · stopped · starts automatically. keeps windows and defender up to date. · stopped\nbackground transfers · stopped · starts on demand. downloads updates in the background. · stopped\ndelivery optimization · running · starts on demand. shares update files with other pcs. · running\nprint spooler · disabled · does not start. sends print jobs to your printers. · disabled\nwindows search · disabled · does not start. indexes files for search. · disabled\nsysmain · disabled · does not start. preloads apps into memory. · disabled\nwindows audio · disabled · does not start. plays sound on this pc. · disabled\nwindows time · stopped · starts on demand. keeps the clock in sync. · stopped\ndns client · running · starts automatically. looks up web addresses. · running\nwindows firewall · stopped · starts automatically. blocks unwanted network traffic. · stopped\nwindows event log · running · starts automatically. records system events. · running\ntelemetry · disabled · does not start. sends usage data to microsoft. · disabled',
};

const SERVICES_CLEAN = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { running: '12', stopped: '0', disabled: '0', automatic: '12', status: 'clean' },
  rows: [
    { id: 'update', label: 'windows update', detail: 'running · starts automatically. keeps windows and defender up to date.', state: 'running', warn: false },
    { id: 'bits', label: 'background transfers', detail: 'running · starts automatically. downloads updates in the background.', state: 'running', warn: false },
    { id: 'delivery', label: 'delivery optimization', detail: 'running · starts automatically. shares update files with other pcs.', state: 'running', warn: false },
    { id: 'spooler', label: 'print spooler', detail: 'running · starts automatically. sends print jobs to your printers.', state: 'running', warn: false },
    { id: 'search', label: 'windows search', detail: 'running · starts automatically. indexes files for search.', state: 'running', warn: false },
    { id: 'sysmain', label: 'sysmain', detail: 'running · starts automatically. preloads apps into memory.', state: 'running', warn: false },
    { id: 'audio', label: 'windows audio', detail: 'running · starts automatically. plays sound on this pc.', state: 'running', warn: false },
    { id: 'time', label: 'windows time', detail: 'running · starts automatically. keeps the clock in sync.', state: 'running', warn: false },
    { id: 'dns', label: 'dns client', detail: 'running · starts automatically. looks up web addresses.', state: 'running', warn: false },
    { id: 'firewall', label: 'windows firewall', detail: 'running · starts automatically. blocks unwanted network traffic.', state: 'running', warn: false },
    { id: 'eventlog', label: 'windows event log', detail: 'running · starts automatically. records system events.', state: 'running', warn: false },
    { id: 'telemetry', label: 'telemetry', detail: 'running · starts automatically. sends usage data to microsoft.', state: 'running', warn: false },
  ],
  summary: '12 running · 0 stopped · 0 disabled.',
  detail: 'read from the Windows services · read-only. nothing is changed.',
  text: 'Ezuryseth services\n12 running · 0 stopped · 0 disabled.\nread from the Windows services · read-only. nothing is changed.\nwindows update · running · starts automatically. keeps windows and defender up to date. · running\nbackground transfers · running · starts automatically. downloads updates in the background. · running\ndelivery optimization · running · starts automatically. shares update files with other pcs. · running\nprint spooler · running · starts automatically. sends print jobs to your printers. · running\nwindows search · running · starts automatically. indexes files for search. · running\nsysmain · running · starts automatically. preloads apps into memory. · running\nwindows audio · running · starts automatically. plays sound on this pc. · running\nwindows time · running · starts automatically. keeps the clock in sync. · running\ndns client · running · starts automatically. looks up web addresses. · running\nwindows firewall · running · starts automatically. blocks unwanted network traffic. · running\nwindows event log · running · starts automatically. records system events. · running\ntelemetry · running · starts automatically. sends usage data to microsoft. · running',
};

const SERVICES_MISSING = {
  available: true,
  readable: true,
  tone: 'ok',
  stats: { running: '5', stopped: '4', disabled: '2', automatic: '5', status: 'clean' },
  rows: [
    { id: 'update', label: 'windows update', detail: 'stopped · starts automatically. keeps windows and defender up to date.', state: 'stopped', warn: false },
    { id: 'bits', label: 'background transfers', detail: 'stopped · starts on demand. downloads updates in the background.', state: 'stopped', warn: false },
    { id: 'delivery', label: 'delivery optimization', detail: 'running · starts on demand. shares update files with other pcs.', state: 'running', warn: false },
    { id: 'spooler', label: 'print spooler', detail: 'stopped · starts on demand. sends print jobs to your printers.', state: 'stopped', warn: false },
    { id: 'search', label: 'windows search', detail: 'disabled · does not start. indexes files for search.', state: 'disabled', warn: false },
    { id: 'sysmain', label: 'sysmain', detail: 'disabled · does not start. preloads apps into memory.', state: 'disabled', warn: false },
    { id: 'audio', label: 'windows audio', detail: 'running · starts automatically. plays sound on this pc.', state: 'running', warn: false },
    { id: 'time', label: 'windows time', detail: 'stopped · starts on demand. keeps the clock in sync.', state: 'stopped', warn: false },
    { id: 'dns', label: 'dns client', detail: 'running · starts automatically. looks up web addresses.', state: 'running', warn: false },
    { id: 'firewall', label: 'windows firewall', detail: 'running · starts automatically. blocks unwanted network traffic.', state: 'running', warn: false },
    { id: 'eventlog', label: 'windows event log', detail: 'running · starts automatically. records system events.', state: 'running', warn: false },
    { id: 'telemetry', label: 'telemetry', detail: 'this service was not found on this pc.', state: 'not found', warn: false },
  ],
  summary: '5 running · 4 stopped · 2 disabled · 1 not found.',
  detail: 'read from the Windows services · read-only. nothing is changed.',
  text: 'Ezuryseth services\n5 running · 4 stopped · 2 disabled · 1 not found.\nread from the Windows services · read-only. nothing is changed.\nwindows update · stopped · starts automatically. keeps windows and defender up to date. · stopped\nbackground transfers · stopped · starts on demand. downloads updates in the background. · stopped\ndelivery optimization · running · starts on demand. shares update files with other pcs. · running\nprint spooler · stopped · starts on demand. sends print jobs to your printers. · stopped\nwindows search · disabled · does not start. indexes files for search. · disabled\nsysmain · disabled · does not start. preloads apps into memory. · disabled\nwindows audio · running · starts automatically. plays sound on this pc. · running\nwindows time · stopped · starts on demand. keeps the clock in sync. · stopped\ndns client · running · starts automatically. looks up web addresses. · running\nwindows firewall · running · starts automatically. blocks unwanted network traffic. · running\nwindows event log · running · starts automatically. records system events. · running\ntelemetry · this service was not found on this pc. · not found',
};

function stubBridge() {
  return (payload) => {
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__copied = '';
    window.__servicesCalls = 0;
    window.__servicesFail = false;
    window.__servicesMode = 'real';
    window.fps = new Proxy({
      getInfo: () => ok({ isAdmin: true, version: '1.93.0' }),
      getPrefs: () => ok({ scanSkip: [], keepList: [], restorePointPick: false, tempPick: true }),
      savePrefs: (patch) => ok(patch),
      getDiskInfo: () => ok({ root: 'C:\\', total: 500 * 1024 * 1024 * 1024, free: 120 * 1024 * 1024 * 1024, freePercent: 24 }),
      copyText: (text) => { window.__copied = text; return ok(null); },
      getServicesCheck: () => {
        window.__servicesCalls += 1;
        if (window.__servicesFail) return Promise.resolve({ ok: false, error: 'Windows did not return the service status.' });
        const data = payload[window.__servicesMode] || payload.real;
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

test('the services card reads, paints and copies at desktop and phone widths', { timeout: 180000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    const payload = { real: SERVICES_REAL, warn: SERVICES_WARN, clean: SERVICES_CLEAN, missing: SERVICES_MISSING };
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(stubBridge(), payload);
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      await page.waitForSelector('#servicesLoad');
      assert.equal(await page.locator('#servicesState').textContent(), 'not read yet');
      assert.equal(await page.locator('#servicesList').isHidden(), true);
      assert.equal(await page.locator('#servicesCopy').isDisabled(), true);
      assert.equal(await page.locator('#servicesRunning').textContent(), '—');
      assert.equal(await page.locator('#servicesStopped').textContent(), '—');
      assert.equal(await page.locator('#servicesDisabled').textContent(), '—');
      assert.equal(await page.locator('#servicesAutomatic').textContent(), '—');
      assert.equal(await page.locator('#servicesLoad').textContent(), 'check services');
      assert.equal(await page.locator('#servicesCard').getAttribute('data-state'), 'idle');
      assert.equal(await page.locator('#servicesCard').getAttribute('data-tone'), 'ok');

      await page.locator('#servicesLoad').click();
      await page.waitForFunction(() => document.querySelectorAll('#servicesList li').length === 12);
      assert.equal(await page.locator('#servicesLoad').textContent(), 'check again');
      assert.equal(await page.locator('#servicesCard').getAttribute('data-state'), 'ready');
      assert.equal(await page.locator('#servicesCard').getAttribute('data-tone'), 'ok');
      assert.equal(await page.locator('#servicesState').textContent(), SERVICES_REAL.summary);
      assert.equal(await page.locator('#servicesDetail').textContent(), SERVICES_REAL.detail);
      assert.equal(await page.locator('#servicesRunning').textContent(), '5');
      assert.equal(await page.locator('#servicesStopped').textContent(), '4');
      assert.equal(await page.locator('#servicesDisabled').textContent(), '3');
      assert.equal(await page.locator('#servicesAutomatic').textContent(), '5');
      assert.equal(await page.locator('#servicesList').isVisible(), true);
      assert.equal(await page.locator('#servicesCopy').isDisabled(), false);
      const first = page.locator('#servicesList li').first();
      assert.equal(await first.getAttribute('data-warn'), 'false');
      assert.equal(await first.locator('strong').textContent(), 'windows update');
      assert.equal(await first.locator('small').textContent(), 'stopped · starts automatically. keeps windows and defender up to date.');
      assert.equal(await first.locator('.services-state').textContent(), 'stopped');
      const second = page.locator('#servicesList li').nth(1);
      assert.equal(await second.locator('strong').textContent(), 'background transfers');
      assert.equal(await second.locator('small').textContent(), 'stopped · starts on demand. downloads updates in the background.');
      assert.equal(await second.locator('.services-state').textContent(), 'stopped');
      const third = page.locator('#servicesList li').nth(2);
      assert.equal(await third.locator('strong').textContent(), 'delivery optimization');
      assert.equal(await third.locator('small').textContent(), 'running · starts on demand. shares update files with other pcs.');
      assert.equal(await third.locator('.services-state').textContent(), 'running');
      const fourth = page.locator('#servicesList li').nth(3);
      assert.equal(await fourth.locator('strong').textContent(), 'print spooler');
      assert.equal(await fourth.locator('small').textContent(), 'stopped · starts on demand. sends print jobs to your printers.');
      assert.equal(await fourth.locator('.services-state').textContent(), 'stopped');
      const fifth = page.locator('#servicesList li').nth(4);
      assert.equal(await fifth.locator('strong').textContent(), 'windows search');
      assert.equal(await fifth.locator('small').textContent(), 'disabled · does not start. indexes files for search.');
      assert.equal(await fifth.locator('.services-state').textContent(), 'disabled');
      const sixth = page.locator('#servicesList li').nth(5);
      assert.equal(await sixth.locator('strong').textContent(), 'sysmain');
      assert.equal(await sixth.locator('small').textContent(), 'disabled · does not start. preloads apps into memory.');
      assert.equal(await sixth.locator('.services-state').textContent(), 'disabled');
      const seventh = page.locator('#servicesList li').nth(6);
      assert.equal(await seventh.locator('strong').textContent(), 'windows audio');
      assert.equal(await seventh.locator('small').textContent(), 'running · starts automatically. plays sound on this pc.');
      assert.equal(await seventh.locator('.services-state').textContent(), 'running');
      const eighth = page.locator('#servicesList li').nth(7);
      assert.equal(await eighth.locator('strong').textContent(), 'windows time');
      assert.equal(await eighth.locator('small').textContent(), 'stopped · starts on demand. keeps the clock in sync.');
      assert.equal(await eighth.locator('.services-state').textContent(), 'stopped');
      const ninth = page.locator('#servicesList li').nth(8);
      assert.equal(await ninth.locator('strong').textContent(), 'dns client');
      assert.equal(await ninth.locator('small').textContent(), 'running · starts automatically. looks up web addresses.');
      assert.equal(await ninth.locator('.services-state').textContent(), 'running');
      const tenth = page.locator('#servicesList li').nth(9);
      assert.equal(await tenth.locator('strong').textContent(), 'windows firewall');
      assert.equal(await tenth.locator('small').textContent(), 'running · starts automatically. blocks unwanted network traffic.');
      assert.equal(await tenth.locator('.services-state').textContent(), 'running');
      const eleventh = page.locator('#servicesList li').nth(10);
      assert.equal(await eleventh.locator('strong').textContent(), 'windows event log');
      assert.equal(await eleventh.locator('small').textContent(), 'running · starts automatically. records system events.');
      assert.equal(await eleventh.locator('.services-state').textContent(), 'running');
      const twelfth = page.locator('#servicesList li').nth(11);
      assert.equal(await twelfth.locator('strong').textContent(), 'telemetry');
      assert.equal(await twelfth.locator('small').textContent(), 'disabled · does not start. sends usage data to microsoft.');
      assert.equal(await twelfth.locator('.services-state').textContent(), 'disabled');

      await page.locator('#servicesCopy').click();
      await page.waitForFunction(() => window.__copied.includes('Ezuryseth services'));
      assert.match(await page.evaluate(() => window.__copied), /^Ezuryseth services\n5 running · 4 stopped · 3 disabled\./);
      assert.match(await page.locator('#toast').textContent(), /Services summary copied/);
      assert.equal(await page.evaluate(() => window.__servicesCalls), 1);

      const layout = await page.evaluate(() => {
        const box = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const inside = (child, parent) => child.left >= parent.left - 1 && child.right <= parent.right + 1;
        const health = box('#performanceCard');
        const card = box('#servicesCard');
        const list = box('#servicesList');
        const defender = document.querySelector('#defenderCard');
        const services = document.querySelector('#servicesCard');
        const release = document.querySelector('#releaseCard');
        const follows = Node.DOCUMENT_POSITION_FOLLOWING;
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          health,
          card,
          list,
          cardInside: inside(card, health),
          listInside: inside(list, card),
          afterDefender: Boolean(defender.compareDocumentPosition(services) & follows),
          beforeRelease: Boolean(services.compareDocumentPosition(release) & follows),
        };
      });
      assert.ok(layout.overflow <= 0, `${viewport.width}: sideways scroll ${layout.overflow}`);
      assert.ok(layout.card.left >= 0 && layout.card.right <= viewport.width + 1, `${viewport.width}: services card leaves frame`);
      assert.equal(layout.cardInside, true, `${viewport.width}: services card leaves the PC health card`);
      assert.equal(layout.listInside, true, `${viewport.width}: services list leaves the card`);
      assert.equal(layout.afterDefender, true, `${viewport.width}: services card is not after the defender card`);
      assert.equal(layout.beforeRelease, true, `${viewport.width}: services card is not before the build history card`);

      if (viewport.width === 1920) {
        await page.evaluate(() => { window.__servicesMode = 'warn'; });
        await page.locator('#servicesLoad').click();
        await page.waitForFunction(() => /3 running/.test(document.querySelector('#servicesState')?.textContent || ''));
        assert.equal(await page.locator('#servicesCard').getAttribute('data-tone'), 'warn');
        assert.equal(await page.locator('#servicesState').textContent(), SERVICES_WARN.summary);
        assert.equal(await page.locator('#servicesRunning').textContent(), '3');
        assert.equal(await page.locator('#servicesStopped').textContent(), '4');
        assert.equal(await page.locator('#servicesDisabled').textContent(), '5');
        assert.equal(await page.locator('#servicesAutomatic').textContent(), '4');
        assert.equal(await page.locator('#servicesList li').nth(3).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#servicesList li').nth(3).locator('small').textContent(), 'disabled · does not start. sends print jobs to your printers.');
        assert.equal(await page.locator('#servicesList li').nth(3).locator('.services-state').textContent(), 'disabled');
        assert.equal(await page.locator('#servicesList li').nth(6).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#servicesList li').nth(6).locator('small').textContent(), 'disabled · does not start. plays sound on this pc.');
        assert.equal(await page.locator('#servicesList li').nth(9).getAttribute('data-warn'), 'true');
        assert.equal(await page.locator('#servicesList li').nth(9).locator('small').textContent(), 'stopped · starts automatically. blocks unwanted network traffic.');
        assert.equal(await page.locator('#servicesList li').nth(9).locator('.services-state').textContent(), 'stopped');
        assert.equal(await page.locator('#servicesList li').nth(4).getAttribute('data-warn'), 'false');

        await page.evaluate(() => { window.__servicesMode = 'clean'; });
        await page.locator('#servicesLoad').click();
        await page.waitForFunction(() => /12 running/.test(document.querySelector('#servicesState')?.textContent || ''));
        assert.equal(await page.locator('#servicesCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#servicesState').textContent(), SERVICES_CLEAN.summary);
        assert.equal(await page.locator('#servicesRunning').textContent(), '12');
        assert.equal(await page.locator('#servicesStopped').textContent(), '0');
        assert.equal(await page.locator('#servicesDisabled').textContent(), '0');
        assert.equal(await page.locator('#servicesAutomatic').textContent(), '12');
        assert.equal(await page.locator('#servicesList li').nth(0).locator('small').textContent(), 'running · starts automatically. keeps windows and defender up to date.');
        assert.equal(await page.locator('#servicesList li').nth(0).locator('.services-state').textContent(), 'running');

        await page.evaluate(() => { window.__servicesMode = 'missing'; });
        await page.locator('#servicesLoad').click();
        await page.waitForFunction(() => /not found/.test(document.querySelector('#servicesState')?.textContent || ''));
        assert.equal(await page.locator('#servicesCard').getAttribute('data-tone'), 'ok');
        assert.equal(await page.locator('#servicesState').textContent(), SERVICES_MISSING.summary);
        assert.equal(await page.locator('#servicesDisabled').textContent(), '2');
        assert.equal(await page.locator('#servicesList li').nth(11).locator('small').textContent(), 'this service was not found on this pc.');
        assert.equal(await page.locator('#servicesList li').nth(11).locator('.services-state').textContent(), 'not found');
        assert.equal(await page.locator('#servicesList li').nth(11).getAttribute('data-warn'), 'false');

        await page.evaluate(() => { window.__servicesFail = true; });
        await page.locator('#servicesLoad').click();
        await page.waitForFunction(() => /did not return the service status/.test(document.querySelector('#servicesState')?.textContent || ''));
        assert.equal(await page.locator('#servicesDetail').textContent(), 'the service status could not be read. nothing was changed.');
        assert.equal(await page.locator('#servicesList').isHidden(), true);
        assert.equal(await page.locator('#servicesCopy').isDisabled(), true);
        assert.match(await page.locator('#toast').textContent(), /did not return the service status/i);
        assert.equal(await page.evaluate(() => window.__servicesCalls), 5);
      }

      assert.equal(errors.length, 0, `${viewport.width}: page errors: ${errors.join('; ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
