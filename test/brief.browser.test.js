'use strict';

// The real page, with the Electron bridge stubbed. The brief reads the same
// values as the cards and copies plain text for a support message.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const GB = 1024 * 1024 * 1024;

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
    const empty = () => Promise.resolve({});
    window.fps = new Proxy({
      getInfo: () => Promise.resolve({
        ok: true,
        data: { isAdmin: true, version: '1.40.3' },
      }),
      getSmokeTweak: () => Promise.resolve(null),
      getBattery: () => Promise.resolve({
        ok: true,
        data: {
          available: true,
          error: false,
          state: 'On battery',
          detail: 'Full charge is 90% of the design capacity.',
          percent: 82,
          health: 90,
          cycles: 120,
          minutes: 130,
        },
      }),
      getDiskInfo: () => Promise.resolve({
        ok: true,
        data: { root: 'C:\\', total: 500 * GB, free: 120 * GB, freePercent: 24 },
      }),
      getSystemAudit: () => Promise.resolve({
        ok: true,
        data: {
          checkedAt: '2026-12-14T10:00:00Z',
          items: [
            { state: 'ok', title: 'Hardware graphics scheduling', value: 'On', detail: 'Windows manages the GPU queue.' },
            { state: 'ok', title: 'Memory integrity', value: 'On', detail: 'Core isolation is on.' },
            { state: 'ok', title: 'Power plan', value: 'Balanced', detail: 'The active plan is balanced.' },
          ],
        },
      }),
      getPerformanceScore: () => Promise.resolve({
        ok: true,
        data: {
          score: 82,
          grade: 'Good',
          summary: 'The main parts answer quickly.',
          categories: [
            { id: 'cpu', label: 'CPU', available: true, score: 82, detail: 'Ready.' },
          ],
          checkedAt: '2026-12-14T10:00:00Z',
        },
      }),
      getBuildSignature: () => Promise.resolve({
        ok: true,
        data: { available: false, state: 'Signature unavailable', detail: 'Build signatures are read on Windows.' },
      }),
      getReleaseHistory: () => Promise.resolve({
        ok: true,
        data: { releases: [{ version: '1.40.3', publishedAt: '2026-12-14T10:00:00Z', setup: null }] },
      }),
      getHistory: () => {
        const daysAgo = (days) => {
          const date = new Date();
          date.setDate(date.getDate() - days);
          return date.toISOString();
        };
        return Promise.resolve({
          ok: true,
          data: [
            { id: 'a', date: daysAgo(0), profileName: 'Standard optimization', freedBytes: 734003200, deletedFiles: 1240, failedFiles: 2, durationMs: 8400, status: 'ok' },
            { id: 'b', date: daysAgo(1), profileName: 'Standard optimization', freedBytes: 125829120, deletedFiles: 300, failedFiles: 0, durationMs: 5000, status: 'ok' },
            { id: 'c', date: daysAgo(2), profileName: 'Standard optimization', deletedFiles: 10, failedFiles: 0, durationMs: 4000, status: 'ok' },
            { id: 'd', date: daysAgo(9), profileName: 'Standard optimization', freedBytes: 99999999, deletedFiles: 10, failedFiles: 0, durationMs: 4000, status: 'ok' },
          ],
        });
      },
      copyText: (text) => { window.__copied = text; return Promise.resolve({ ok: true }); },
      // A newer release is available so the update pill is visible and the
      // title bar layout check below still measures it.
      getUpdateState: () => Promise.resolve({
        ok: true,
        data: {
          state: 'available', currentVersion: '1.40.3', version: '1.41.0', percent: 0,
          message: 'Version 1.41.0 is available.', notes: 'Panel opens dark',
          notesList: ['Panel opens dark'], canCheck: false, canDownload: true, canInstall: false,
        },
      }),
      onAutoStatus: () => () => {},
      onUpdateStatus: () => () => {},
      window: {
        minimize() {}, toggleMaximize() {}, close() {}, onState: () => () => {},
      },
    }, {
      get(target, key) {
        if (key in target) return target[key];
        return empty;
      },
    });
  };
}

test('the today brief shows the card values and copies plain text at 390 px', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.addInitScript(stubBridge());
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
    await page.waitForFunction(() => document.querySelector('#briefFree')?.textContent === '120 GB');

    assert.match(await page.locator('#briefLine').textContent(), /Good condition .* 120 GB free/);
    assert.equal(await page.locator('#briefBattery').textContent(), '82%');
    assert.equal(await page.locator('#briefCopy').isDisabled(), false);
    assert.equal(await page.locator('#nextStepTitle').textContent(), 'run check my setup');
    assert.equal(await page.locator('#nextStepAction').textContent(), 'check setup');
    assert.equal(await page.locator('#briefMeter').getAttribute('aria-valuenow'), '82');
    assert.equal(await page.locator('#briefMeterValue').textContent(), '82/100');

    await page.locator('#briefCopy').focus();
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'briefCopy');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#briefCopy')?.textContent === 'Copied');

    const copied = await page.evaluate(() => window.__copied);
    assert.match(copied, /^Ezuryseth system brief$/m);
    assert.match(copied, /^Version: 1\.40\.3$/m);
    assert.match(copied, /^PC health: 82\/100 \(Good\)$/m);
    assert.match(copied, /^Free space: 120 GB of 500 GB \(24%\)$/m);
    assert.match(copied, /^Battery: 82%$/m);

    await page.waitForFunction(() => document.querySelector('#passWeekValue')?.textContent === '820 MB in 3 passes');
    assert.equal(await page.locator('#passWeekDays .pass-week-day').count(), 7);
    assert.equal(await page.locator('#passWeekDays .pass-week-day[data-state="ran"]').count(), 3);

    await page.locator('#doctorOpen').click();
    await page.waitForSelector('#doctorPanel:not([hidden])');
    assert.equal(await page.locator('#doctorRows dt').count(), 17);
    assert.match(await page.locator('#doctorRows').textContent(), /1\.40\.3/);
    assert.match(await page.locator('#doctorRows').textContent(), /Last pass/);
    assert.match(await page.locator('#doctorRows').textContent(), /Pass week/);
    assert.match(await page.locator('#doctorRows').textContent(), /820 MB freed in 3 passes/);
    await page.waitForFunction(() => document.querySelector('#nextStepTitle')?.textContent === 'Read the battery report');
    assert.equal(await page.locator('#nextStepAction').textContent(), 'Open battery report');
    assert.equal(await page.locator('#briefBar').getAttribute('data-state'), 'attention');
    await page.locator('#nextStepAction').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.id === 'batteryHistoryLoad');
    await page.keyboard.press('Escape');

    const strip = await page.locator('#briefBar').boundingBox();
    assert.ok(strip && strip.width <= 390, `brief is wider than the window: ${strip && strip.width}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  } finally {
    await browser.close();
    server.close();
  }
});

test('the next step stays inside 360 px and has a large target', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  try {
    await page.addInitScript(stubBridge());
    await page.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#briefScore')?.textContent === '82/100');
    await page.locator('#doctorOpen').click();
    await page.waitForSelector('#doctorPanel:not([hidden])');
    await page.waitForFunction(() => document.querySelector('#nextStepTitle')?.textContent === 'Read the battery report');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#doctorPanel[hidden]', { state: 'attached' });

    await page.waitForFunction(() => document.querySelector('#passWeekValue')?.textContent === '820 MB in 3 passes');
    await page.evaluate(() => {
      window.renderReceipt(window.receiptModel({
        durationMs: 8400,
        steps: [{ status: 'ok' }],
        summary: { freedBytes: 734003200, deletedFiles: 1240, failedFiles: 2, systemTweaks: { count: 7 } },
      }));
    });
    assert.equal(await page.locator('#passReceiptBig').textContent(), '700 MB');
    assert.match(await page.locator('#passReceiptDetail').textContent(), /1,240 files deleted/);
    assert.equal(await page.locator('#copyReceipt').isDisabled(), false);
    await page.locator('#copyReceipt').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#copyReceipt')?.textContent === 'Copied');
    const copiedReceipt = await page.evaluate(() => window.__copied);
    assert.match(copiedReceipt, /^Freed: 700 MB$/m);
    assert.match(copiedReceipt, /^Last 7 days: 820 MB in 3 passes$/m);
    const receipt = await page.locator('#passReceipt').boundingBox();
    assert.ok(receipt && receipt.width <= 360, `receipt is wider than the window: ${receipt && receipt.width}`);
    const week = await page.locator('#passWeek').boundingBox();
    assert.ok(week && week.width <= 360, `the week line is wider than the window: ${week && week.width}`);
    assert.equal(await page.locator('#passWeekDays .pass-week-day').count(), 7);

    const action = await page.locator('#nextStepAction').boundingBox();
    const brief = await page.locator('#briefBar').boundingBox();
    const step = await page.locator('#nextStep').boundingBox();
    const main = await page.locator('#main').boundingBox();
    assert.ok(action && action.height >= 40, `next-step target is too short: ${action && action.height}`);
    assert.ok(action && action.width >= 44, `next-step target is too narrow: ${action && action.width}`);
    assert.ok(brief && brief.width <= 360, `brief is wider than the window: ${brief && brief.width}`);
    assert.ok(step && brief && main, 'the next step, the brief and the main area must render');
    assert.ok(step.y + step.height <= main.y + 1, `the next step must not overlap the content below: step ${step.y + step.height} vs main ${main.y}`);
    assert.ok(step.x >= brief.x && step.x + step.width <= brief.x + brief.width + 1, `the next step must not lean out of the brief: ${step.x}+${step.width} vs ${brief.x}+${brief.width}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.equal(await page.locator('#storageRunway').count(), 1);
    // The title bar has one row. The update pill loses its label here, so the
    // app name must not run under it, and the pill must keep a name.
    const bar = await page.evaluate(() => {
      const name = document.querySelector('.brand-title').getBoundingClientRect();
      const right = document.querySelector('.titlebar-right').getBoundingClientRect();
      const pill = document.querySelector('#updatePill');
      return {
        nameRight: name.right,
        rightLeft: right.left,
        label: pill.getAttribute('aria-label') || '',
        pillWidth: pill.getBoundingClientRect().width,
      };
    });
    assert.ok(bar.nameRight <= bar.rightLeft + 1,
      `the app name overlaps the titlebar controls: ${bar.nameRight} vs ${bar.rightLeft}`);
    assert.equal(bar.label, 'check for updates');
    assert.ok(bar.pillWidth >= 22, `the update pill is too small: ${bar.pillWidth}`);
    if (process.env.EZURYSETH_CAPTURE) {
      await page.screenshot({ path: path.join(ROOT, 'docs', 'screenshots', 'ezuryseth-360x800.png') });
      await page.locator('#passReceipt').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(ROOT, 'docs', 'screenshots', 'ezuryseth-receipt-360x800.png') });
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test('the brief stays readable when the values are not ready', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#bootStatus[data-state="error"]');
    assert.equal(await page.locator('#briefLine').textContent(), 'reading this PC…');
    assert.equal(await page.locator('#briefCopy').isDisabled(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  } finally {
    await browser.close();
    server.close();
  }
});
