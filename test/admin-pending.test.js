'use strict';

// A second click on the shield must not open a second UAC prompt while the
// first one is pending. The status poll used to re-enable the button.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const APP = path.join(__dirname, '..', 'renderer', 'app.js');

function loadApp() {
  let resolveRelaunch;
  const pending = new Promise((resolve) => { resolveRelaunch = resolve; });
  let calls = 0;
  const api = {
    relaunchAsAdmin: () => {
      calls += 1;
      return pending;
    },
  };
  const element = () => ({
    textContent: '', title: '', hidden: false, disabled: false,
    dataset: {}, classList: { add() {}, remove() {} },
    addEventListener() {}, removeEventListener() {},
  });
  const document = {
    querySelector: () => element(),
    querySelectorAll: () => [],
    addEventListener() {},
  };
  const window = {
    fps: api,
    addEventListener() {},
    matchMedia: () => ({ addEventListener() {}, matches: false }),
  };
  const context = {
    window, document, console, setTimeout, clearTimeout,
    setInterval, clearInterval, requestAnimationFrame: () => 1,
    cancelAnimationFrame() {}, Promise, Date, Math, JSON, Number,
    String, Array, Object, Error, Map, Set, URL, Intl,
    performance: { now: () => 0 },
  };
  vm.createContext(context);
  let source = fs.readFileSync(APP, 'utf8');
  source += `
    ;globalThis.__adminTest = {
      els, renderAdmin, relaunchAdmin,
      silence() { showToast = () => {}; },
      prepare() {
        els.elevateBtn = {
          hidden: false, disabled: false, addEventListener() {},
        };
        els.adminPill = { dataset: {}, title: '' };
        els.adminLabel = { textContent: '' };
      },
    };
  `;
  vm.runInContext(source, context, { filename: APP });
  return {
    app: context.__adminTest,
    calls: () => calls,
    resolveRelaunch,
  };
}

test('a status refresh cannot re-enable the shield during a pending UAC prompt', async () => {
  const { app, calls, resolveRelaunch } = loadApp();
  app.prepare();
  app.silence();

  const first = app.relaunchAdmin();
  assert.equal(app.els.elevateBtn.disabled, true);

  app.renderAdmin({ isAdmin: false });
  assert.equal(app.els.elevateBtn.disabled, true,
    'the status poll enabled a second UAC prompt');

  await app.relaunchAdmin();
  assert.equal(calls(), 1, 'a second click reached the main process');

  resolveRelaunch({ ok: true, data: { alreadyAdmin: false, relaunching: true } });
  await first;
  assert.equal(app.els.elevateBtn.disabled, false);
  assert.equal(app.els.elevateBtn.hidden, false);
});

test('a failed elevation returns the shield and keeps it usable', async () => {
  const { app, resolveRelaunch } = loadApp();
  app.prepare();
  app.silence();
  const run = app.relaunchAdmin();
  resolveRelaunch({ ok: false, error: 'Access is denied.' });
  await run;
  assert.equal(app.els.elevateBtn.disabled, false);
  assert.equal(app.els.elevateBtn.hidden, false);
});
