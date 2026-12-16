'use strict';

// The real page, with only the Electron bridge stubbed. The battery payload is
// the same shape the main process returns from systeminformation.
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
  return (data) => {
    const payload = data && data.payload;
    const signature = data && data.signature;
    const batteryReport = data && data.batteryReport;
    const releaseHistory = data && data.releaseHistory;
    const disk = data && data.disk;
    const failures = Number(data && data.releaseFailures) || 0;
    let releaseCalls = 0;
    const empty = () => Promise.resolve({});
    window.fps = new Proxy({
      getInfo: () => Promise.resolve({ ok: true, data: { isAdmin: false, version: (data && data.version) || 'test' } }),
      getSmokeTweak: () => Promise.resolve(null),
      getBattery: () => Promise.resolve({ ok: true, data: payload }),
      getDiskInfo: () => Promise.resolve({
        ok: true,
        data: disk || { root: 'C:\\', total: 500 * GB, free: 200 * GB, freePercent: 40 },
      }),
      getBatteryReport: () => (batteryReport
        ? Promise.resolve({ ok: true, data: batteryReport })
        : Promise.resolve({ ok: false, error: 'Windows did not return a battery report.' })),
      getBuildSignature: () => Promise.resolve({ ok: true, data: signature }),
      getReleaseHistory: () => {
        releaseCalls += 1;
        if (releaseCalls <= failures) return Promise.resolve({ ok: false, error: 'feed down' });
        return Promise.resolve({ ok: true, data: { releases: releaseHistory || [] } });
      },
      copyText: (text) => { window.__copied = text; return Promise.resolve({ ok: true }); },
      getHistory: () => Promise.resolve([]),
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

test('battery card shows charge, health, cycles and time left at 390 px', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.addInitScript(stubBridge(), {
      payload: {
        available: true,
        error: false,
        state: 'On battery',
        detail: 'Full charge is 90% of the design capacity.',
        percent: 82,
        health: 90,
        cycles: 120,
        minutes: 130,
      },
      signature: {
        available: true,
        signed: false,
        trusted: false,
        hash: 'c'.repeat(64),
        state: 'Unsigned',
        detail: 'Windows reports no Authenticode signature. SmartScreen may warn.',
      },
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#batteryCard[data-state="ready"]');

    assert.match(await page.locator('#batteryState').textContent(), /On battery/);
    assert.match(await page.locator('#batteryDetail').textContent(), /90% of the design capacity/);
    assert.equal(await page.locator('#batteryCharge').textContent(), '82%');
    assert.equal(await page.locator('#batteryHealth').textContent(), '90%');
    assert.equal(await page.locator('#batteryCycles').textContent(), '120');
    assert.equal(await page.locator('#batteryTime').textContent(), '2 h 10 min');
    await page.waitForSelector('#wearCard[data-state="ready"]');
    assert.equal(await page.locator('#wearState').textContent(), 'About 120 cycles to 80%');
    assert.match(await page.locator('#wearDetail').textContent(), /90% health and 120 cycles/);
    assert.equal(await page.locator('#wearEstimate').textContent(), '120 left');
    assert.match(await page.locator('#wearFill').getAttribute('style'), /width: 90%/);
    assert.match(await page.locator('#wearMark').getAttribute('style'), /left: 80%/);
    assert.equal(await page.locator('#wearMeter').getAttribute('role'), 'meter');
    assert.equal(await page.locator('#wearMeter').getAttribute('aria-valuemin'), '0');
    assert.equal(await page.locator('#wearMeter').getAttribute('aria-valuemax'), '100');
    assert.equal(await page.locator('#wearMeter').getAttribute('aria-valuenow'), '90');
    assert.match(await page.locator('#wearMeter').getAttribute('aria-valuetext'), /90 percent/);
    await page.waitForSelector('#signatureCard[data-state="ready"]');
    assert.equal(await page.locator('#signatureState').textContent(), 'Unsigned');
    assert.equal(await page.locator('#signatureStatus').textContent(), 'UNSIGNED');
    assert.equal(await page.locator('#signatureTrust').textContent(), 'No');
    assert.match(await page.locator('#signatureHash').textContent(), /^cccccccccccc/);
    assert.equal(await page.locator('#signatureHash').getAttribute('title'), 'c'.repeat(64));
    await page.locator('#copySignatureHash').click();
    assert.equal(await page.locator('#copySignatureHash').textContent(), 'copied');
    assert.equal(await page.evaluate(() => window.__copied), 'c'.repeat(64));

    await page.evaluate(() => { window.fps.copyText = () => Promise.reject(new Error('denied')); });
    await page.locator('#copySignatureHash').click();
    assert.equal(await page.locator('#copySignatureHash').textContent(), 'copy failed');
    assert.match(await page.locator('#toast').textContent(), /Could not copy the build hash/);

    const card = await page.locator('#batteryCard').boundingBox();
    assert.ok(card && card.width <= 390, `card is wider than the window: ${card && card.width}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

  } finally {
    await browser.close();
    server.close();
  }
});

test('build history shows the last builds, date and setup hash at 390 px', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.addInitScript(stubBridge(), {
      payload: {
        available: false, error: false, state: 'AC power', detail: 'No battery detected.',
        percent: null, health: null, cycles: null, minutes: null,
      },
      signature: { available: true, signed: false, trusted: false, state: 'Unsigned', detail: 'No signature.' },
      version: '1.38.38',
      releaseHistory: [
        {
          version: '1.38.38', publishedAt: '2026-12-12T07:00:00Z',
          setup: { name: 'Ezuryseth-Setup-1.38.38.exe', bytes: 121498589, digest: 'a'.repeat(64), downloads: 23 },
        },
        {
          version: '1.38.37', publishedAt: '2026-12-11T07:00:00Z',
          setup: null,
        },
      ],
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#releaseCard[data-state="ready"]');

    assert.equal(await page.locator('#releaseState').textContent(), 'This build is current');
    assert.equal(await page.locator('#releaseList li').count(), 2);
    assert.match(await page.locator('#releaseList li').first().textContent(), /v1\.38\.38/);
    assert.match(await page.locator('#releaseList li').first().textContent(), /installed/);
    assert.match(await page.locator('#releaseList li').first().textContent(), /2026-12-12/);
    assert.match(await page.locator('#releaseList li').first().textContent(), /\d+ days? old/);
    assert.match(await page.locator('#releaseList li').first().textContent(), /aaaaaaaaaaaa/);
    assert.match(await page.locator('#releaseList li').first().textContent(), /116 MB/);
    assert.match(await page.locator('#releaseList li').first().textContent(), /23 downloads/);
    assert.match(await page.locator('#releaseList li').nth(1).textContent(), /no setup hash/);
    assert.match(await page.locator('#releaseSizeSummary').textContent(), /Average 116 MB/);
    assert.match(await page.locator('#releaseSizeSummary').textContent(), /no previous size/);
    const sizeBar = page.locator('.release-size-row').first();
    assert.equal(await sizeBar.getAttribute('role'), 'img');
    assert.match(await sizeBar.getAttribute('aria-label'), /v1\.38\.38 setup size 116 MB/);
    const card = await page.locator('#releaseCard').boundingBox();
    assert.ok(card && card.width <= 390, `card is wider than the window: ${card && card.width}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  } finally {
    await browser.close();
    server.close();
  }
});

test('build history counts the builds newer than this one', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.addInitScript(stubBridge(), {
      version: '1.38.38',
      payload: {
        available: false, error: false, state: 'AC power', detail: 'No battery detected.',
        percent: null, health: null, cycles: null, minutes: null,
      },
      signature: { available: false, signed: false, trusted: false, state: 'Signature unavailable', detail: 'Windows only.' },
      releaseHistory: [
        { version: '1.38.40', publishedAt: '2026-12-12T09:00:00Z', setup: null },
        { version: '1.38.39', publishedAt: '2026-12-12T08:00:00Z', setup: null },
        { version: '1.38.38', publishedAt: '2026-12-12T07:00:00Z', setup: null },
      ],
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#releaseCard[data-state="ready"]');

    assert.equal(await page.locator('#releaseState').textContent(), '2 newer builds');
    const rows = page.locator('#releaseList li');
    assert.match(await rows.nth(0).textContent(), /newer/);
    assert.match(await rows.nth(1).textContent(), /newer/);
    assert.match(await rows.nth(2).textContent(), /installed/);
    assert.equal(await rows.nth(2).getAttribute('data-current'), 'true');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  } finally {
    await browser.close();
    server.close();
  }
});

test('build history offers a retry after a failed feed and then shows the builds', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.addInitScript(stubBridge(), {
      version: '1.38.42',
      releaseFailures: 1,
      payload: {
        available: false, error: false, state: 'AC power', detail: 'No battery detected.',
        percent: null, health: null, cycles: null, minutes: null,
      },
      signature: { available: false, signed: false, trusted: false, state: 'Signature unavailable', detail: 'Windows only.' },
      releaseHistory: [
        { version: '1.38.42', publishedAt: '2026-12-12T10:00:00Z', setup: null },
      ],
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#releaseCard[data-state="unavailable"]');
    assert.equal(await page.locator('#releaseState').textContent(), 'Build history unavailable');
    assert.equal(await page.locator('#releaseRetry').isVisible(), true);

    await page.locator('#releaseRetry').click();
    await page.waitForSelector('#releaseCard[data-state="ready"]');
    assert.equal(await page.locator('#releaseState').textContent(), 'This build is current');
    assert.equal(await page.locator('#releaseList li').count(), 1);
    assert.equal(await page.locator('#releaseRetry').isVisible(), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  } finally {
    await browser.close();
    server.close();
  }
});

test('check my setup shows twelve rows and the feed error with a cause', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.addInitScript(stubBridge(), {
      version: '1.38.47',
      releaseFailures: 99,
      payload: {
        available: false, error: false, state: 'AC power', detail: 'No battery detected.',
        percent: null, health: null, cycles: null, minutes: null,
      },
      signature: { available: false, signed: false, trusted: false, state: 'Signature unavailable', detail: 'Windows only.' },
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.locator('#doctorOpen').click();
    await page.waitForSelector('#doctorPanel:not([hidden])');

    assert.equal(await page.locator('#doctorRows dt').count(), 15);
    assert.equal(await page.locator('#doctorRows dd').count(), 15);
    const text = await page.locator('#doctorRows').textContent();
    assert.match(text, /1\.38\.47/);
    assert.match(text, /Build feed: feed down/);
    assert.match(text, /press retry in Build history/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  } finally {
    await browser.close();
    server.close();
  }
});

test('a desktop shows AC power and no invented battery numbers', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  try {
    await page.addInitScript(stubBridge(), {
      payload: {
        available: false,
        error: false,
        state: 'AC power',
        detail: 'No battery detected. This PC runs on AC power.',
        percent: null,
        health: null,
        cycles: null,
        minutes: null,
      },
      signature: {
        available: false,
        signed: false,
        trusted: false,
        state: 'Signature unavailable',
        detail: 'Build signatures are read on Windows.',
      },
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#batteryCard[data-state="unavailable"]');

    assert.match(await page.locator('#batteryState').textContent(), /AC power/);
    for (const id of ['#batteryCharge', '#batteryHealth', '#batteryCycles', '#batteryTime']) {
      assert.equal(await page.locator(id).textContent(), '—');
    }
    assert.equal(await page.locator('#wearState').textContent(), 'No battery to project');
    assert.match(await page.locator('#wearDetail').textContent(), /AC power/);
  } finally {
    await browser.close();
    server.close();
  }
});

test('capacity history draws real daily readings and feeds the doctor', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.addInitScript(stubBridge(), {
      payload: {
        available: true,
        error: false,
        state: 'On battery',
        detail: 'Full charge is 91% of the design capacity.',
        percent: 64,
        health: 91,
        cycles: 210,
        minutes: 115,
      },
      signature: {
        available: true, signed: false, trusted: false, state: 'Unsigned',
        detail: 'No Authenticode signature.', hash: 'd'.repeat(64),
      },
      batteryReport: {
        available: true,
        error: false,
        state: 'Battery report ready',
        detail: '3 daily capacity readings.',
        designCapacity: 50000,
        fullChargeCapacity: 45500,
        cycles: 210,
        health: 91,
        history: [
          { date: '2026-12-11', health: 92.2, designCapacity: 50000, fullChargeCapacity: 46100 },
          { date: '2026-12-12', health: 91.6, designCapacity: 50000, fullChargeCapacity: 45800 },
          { date: '2026-12-13', health: 91, designCapacity: 50000, fullChargeCapacity: 45500 },
        ],
      },
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#batteryCard[data-state="ready"]');

    assert.equal(await page.locator('#batteryHistoryState').textContent(), 'not read yet');
    await page.locator('#batteryHistoryLoad').click();
    await page.waitForSelector('#batteryHistoryCard[data-state="ready"]');

    assert.equal(await page.locator('#batteryHistoryState').textContent(), 'Capacity down 1.2 points');
    assert.match(await page.locator('#batteryHistoryDetail').textContent(), /3 daily readings/);
    const points = await page.locator('#batteryHistoryLine').getAttribute('points');
    assert.equal(points.trim().split(/\s+/).length, 3);
    assert.equal(await page.locator('#batteryHistoryFirst').isVisible(), true);
    assert.equal(await page.locator('#batteryHistoryLast').isVisible(), true);
    assert.equal(await page.locator('#batteryHistoryStart').textContent(), '12-11');
    assert.equal(await page.locator('#batteryHistoryEnd').textContent(), '12-13');
    assert.match(await page.locator('#batteryHistoryChart').getAttribute('aria-label'), /3 readings from 2026-12-11 to 2026-12-13/);
    assert.match(await page.locator('#batteryHistoryChart').getAttribute('aria-label'), /80% line is shown/);
    assert.equal(await page.locator('#batteryHistoryLoad').textContent(), 'Read again');

    await page.locator('#doctorOpen').click();
    await page.waitForSelector('#doctorPanel:not([hidden])');
    assert.equal(await page.locator('#doctorRows dt').count(), 15);
    const doctor = await page.locator('#doctorRows').textContent();
    assert.match(doctor, /3 daily readings/);
    assert.match(doctor, /Full charge capacity down 1\.2 points/);
    await page.locator('#doctorCopy').click();
    assert.equal(await page.locator('#doctorCopy').textContent(), 'copied');
    assert.match(await page.evaluate(() => window.__copied), /Battery chart: 3 daily readings/);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#doctorPanel').getAttribute('hidden'), '');
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'doctorOpen');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

    const chart = await page.locator('#batteryHistoryChart').boundingBox();
    assert.ok(chart && chart.width <= 390, `chart is wider than the window: ${chart && chart.width}`);
  } finally {
    await browser.close();
    server.close();
  }
});

test('storage keeps one real reading per day and the doctor shows states', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.addInitScript(stubBridge(), {
      version: '1.38.51',
      disk: { root: 'C:\\', total: 500 * GB, free: 120 * GB, freePercent: 24 },
      payload: {
        available: false, error: false, state: 'AC power', detail: 'No battery detected.',
        percent: null, health: null, cycles: null, minutes: null,
      },
      signature: { available: false, signed: false, trusted: false, state: 'Signature unavailable', detail: 'Windows only.' },
      releaseHistory: [{ version: '1.38.51', publishedAt: '2026-12-13T10:00:00Z', setup: null }],
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#storageCard[data-state="ok"]');

    assert.equal(await page.locator('#storageFree').textContent(), '120 GB');
    assert.equal(await page.locator('#storageTotal').textContent(), '500 GB');
    assert.equal(await page.locator('#storagePercent').textContent(), '24%');
    assert.equal(await page.locator('#storageBars .storage-bar').count(), 1);
    assert.match(await page.locator('#storageBars').getAttribute('aria-label'), /24%/);
    await page.waitForSelector('#bootStatus', { state: 'hidden' });
    assert.equal(await page.locator('#bootStatus').isVisible(), false);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#storageCard[data-state="ok"]');
    assert.equal(await page.locator('#storageBars .storage-bar').count(), 1,
      'a second reading on the same day must replace the first');

    await page.locator('#doctorOpen').click();
    await page.waitForSelector('#doctorPanel:not([hidden])');
    assert.equal(await page.locator('#doctorRows dt').count(), 15);
    assert.equal(await page.locator('.doctor-badge').count(), 15);
    assert.ok(await page.locator('.doctor-badge[data-state="pass"]').count() >= 5);
    assert.ok(['attention', 'problem'].includes(await page.locator('#doctorState').getAttribute('data-state')));
    assert.match(await page.locator('#doctorState').textContent(), /checks? (failed|needs? attention)/);
    assert.equal(await page.locator('#doctorOpen').getAttribute('aria-expanded'), 'true');
    await page.locator('#doctorRun').click();
    await page.waitForSelector('#doctorRows dt');
    assert.equal(await page.locator('#doctorRows dt').count(), 15);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#doctorOpen').getAttribute('aria-expanded'), 'false');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  } finally {
    await browser.close();
    server.close();
  }
});

test('the boot strip shows a clear error when the secure bridge is missing', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#bootStatus[data-state="error"]');
    assert.equal(await page.locator('#bootStatus').isVisible(), true);
    assert.match(await page.locator('#bootStatusText').textContent(), /secure bridge did not load/);
  } finally {
    await browser.close();
    server.close();
  }
});

test('capacity history shows a readable error with a retry', { timeout: 60000 }, async () => {
  const server = await serve();
  const browser = await chromium.launch({
    timeout: 30000,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.addInitScript(stubBridge(), {
      payload: {
        available: false, error: false, state: 'AC power', detail: 'No battery detected.',
        percent: null, health: null, cycles: null, minutes: null,
      },
      signature: { available: false, signed: false, trusted: false, state: 'Signature unavailable', detail: 'Windows only.' },
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/renderer/index.html`, { waitUntil: 'domcontentloaded' });
    await page.locator('#batteryHistoryLoad').click();
    await page.waitForSelector('#batteryHistoryCard[data-state="unavailable"]');
    assert.equal(await page.locator('#batteryHistoryState').textContent(), 'Battery report unavailable');
    assert.match(await page.locator('#batteryHistoryDetail').textContent(), /did not return a battery report/);
    assert.equal(await page.locator('#batteryHistoryLoad').textContent(), 'Try again');
    assert.equal(await page.locator('#batteryHistoryLine').getAttribute('points'), '');
    assert.equal(await page.locator('#batteryHistoryFirst').isVisible(), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  } finally {
    await browser.close();
    server.close();
  }
});
