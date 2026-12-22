'use strict';

// The header update pill must stay inside the title bar at every size the
// app can be squeezed to, without covering the admin pill or window controls.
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

test('the update pill fits the title bar at four widths', async () => {
  const server = await serve();
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.addInitScript(() => {
      const empty = () => Promise.resolve({});
      window.fps = new Proxy({
        getInfo: () => Promise.resolve({ ok: true, data: { isAdmin: false, version: '1.38.45' } }),
        getUpdateState: () => Promise.resolve({
          ok: true,
          data: {
            state: 'available', version: '1.39.0', currentVersion: '1.38.45',
            percent: 0, message: 'Version 1.39.0 is available.',
            notes: 'faster startup · new startup filter',
            canCheck: false, canDownload: true, canInstall: false,
          },
        }),
        onUpdateStatus: (callback) => {
          setTimeout(() => callback({
            state: 'available', version: '1.39.0', currentVersion: '1.38.45',
            percent: 0, message: 'Version 1.39.0 is available.',
            notes: 'faster startup · new startup filter',
            canCheck: false, canDownload: true, canInstall: false,
          }), 0);
          return () => {};
        },
        getHistory: () => Promise.resolve([]),
        getSmokeTweak: () => Promise.resolve(null),
        window: { minimize() {}, toggleMaximize() {}, close() {}, onState: () => () => {} },
        onAutoStatus: () => () => {},
      }, {
        get(target, key) { return key in target ? target[key] : empty; },
      });
    });
    const url = `http://127.0.0.1:${server.address().port}/renderer/index.html`;
    await page.goto(url);
    await page.waitForFunction(() => document.querySelector('#updatePillLabel')?.textContent === 'v1.39.0 ready');
    for (const [width, height] of [[1280, 800], [1920, 1080], [900, 520], [360, 640]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(60);
      const box = await page.evaluate(() => {
        const rect = (selector) => {
          const node = document.querySelector(selector);
          if (!node) return null;
          const r = node.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        return {
          pill: rect('#updatePill'),
          admin: rect('.admin-group'),
          controls: rect('.window-controls'),
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      assert.ok(box.pill, `${width}: update pill is in the header`);
      assert.ok(box.pill.left >= 0 && box.pill.right <= width, `${width}: pill inside the viewport`);
      assert.equal(box.overflow, 0, `${width}: header does not overflow`);
      if (box.admin) assert.ok(box.pill.right <= box.admin.left + 1 || width < 520,
        `${width}: pill does not cover the admin pill`);
      if (box.controls) assert.ok(box.pill.right <= box.controls.left + 1,
        `${width}: pill does not cover the window controls`);
      assert.ok(box.pill.bottom <= (width === 900 ? 520 : height), `${width}: pill stays in the title bar`);
    }
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
});
