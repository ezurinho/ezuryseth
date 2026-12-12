'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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
    createElement: () => ({
      className: '', dataset: {}, textContent: '',
      appendChild() {},
    }),
    addEventListener() {},
  };
  const stored = new Map();
  const window = {
    fps: api,
    addEventListener() {},
    matchMedia: () => ({ addEventListener() {}, matches: false }),
    localStorage: {
      getItem: (key) => (stored.has(key) ? stored.get(key) : null),
      setItem: (key, value) => stored.set(key, String(value)),
    },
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
      els, renderAdmin, relaunchAdmin, readElevationHistory,
      addElevationEntry, renderElevationHistory,
      historyRows() { return els.elevationHistoryRows.children; },
      silence() { showToast = () => {}; },
      prepare() {
        els.elevateBtn = {
          hidden: false, disabled: false, addEventListener() {},
        };
        els.adminPill = { dataset: {}, title: '' };
        els.adminLabel = { textContent: '' };
        els.adminState = { textContent: '' };
        const rows = {
          children: [],
          appendChild(node) { this.children.push(node); },
        };
        Object.defineProperty(rows, 'textContent', {
          get() { return ''; },
          set() { this.children = []; },
        });
        els.elevationHistoryRows = rows;
        els.elevationHistoryEmpty = { hidden: false };
        els.elevationHistoryCount = { textContent: '' };
      },
    };
  `;
  vm.runInContext(source, context, { filename: 'admin-pending-app.js' });
  return { app: context.__adminTest, calls: () => calls, resolveRelaunch };
}

async function main() {
  const firstCase = loadApp();
  firstCase.app.prepare();
  firstCase.app.silence();
  assert.equal(firstCase.app.readElevationHistory().length, 0,
    'a fresh install has an empty elevation history');
  const added = firstCase.app.addElevationEntry([], 'failed', 'Access is denied.', 1000);
  assert.equal(added.length, 1);
  assert.equal(added[0].result, 'failed');
  assert.equal(added[0].reason, 'Access is denied.');
  const first = firstCase.app.relaunchAdmin();
  assert.equal(firstCase.app.els.elevateBtn.disabled, true);
  assert.equal(firstCase.app.els.adminLabel.textContent, 'UAC pending');
  assert.equal(firstCase.app.els.adminState.textContent, 'Accept the Windows prompt');
  firstCase.app.renderAdmin({ isAdmin: false });
  assert.equal(firstCase.app.els.elevateBtn.disabled, true,
    'the status poll enabled a second UAC prompt');
  assert.equal(firstCase.app.els.adminLabel.textContent, 'UAC pending');
  await firstCase.app.relaunchAdmin();
  assert.equal(firstCase.calls(), 1, 'a second click reached the main process');
      firstCase.resolveRelaunch({
    ok: true, data: { alreadyAdmin: false, relaunching: true },
  });
  await first;
  assert.equal(firstCase.app.readElevationHistory()[0].result, 'requested');
  firstCase.app.renderElevationHistory();
  assert.equal(firstCase.app.historyRows().length, 1);
  assert.match(firstCase.app.historyRows()[0].textContent, /requested/);
  assert.equal(firstCase.app.els.elevationHistoryEmpty.hidden, true);
  assert.equal(firstCase.app.els.elevateBtn.disabled, false);
  assert.equal(firstCase.app.els.elevateBtn.hidden, false);
  assert.equal(firstCase.app.els.adminLabel.textContent, 'Standard mode');
  assert.equal(firstCase.app.els.adminState.textContent, 'Limited: some cleanups need approval');

  const secondCase = loadApp();
  secondCase.app.prepare();
  secondCase.app.silence();
  const run = secondCase.app.relaunchAdmin();
  secondCase.resolveRelaunch({ ok: false, error: 'Access is denied.' });
  await run;
  assert.equal(secondCase.app.readElevationHistory()[0].result, 'failed');
  assert.equal(secondCase.app.readElevationHistory()[0].reason, 'Access is denied.');
  secondCase.app.renderElevationHistory();
  assert.equal(secondCase.app.historyRows().length, 1);
  assert.match(secondCase.app.historyRows()[0].textContent, /failed/);
  assert.match(secondCase.app.historyRows()[0].textContent, /Access is denied/);
  assert.equal(secondCase.app.els.elevateBtn.disabled, false);
  assert.equal(secondCase.app.els.elevateBtn.hidden, false);
}

main().then(() => process.exit(0), (error) => {
  console.error(error);
  process.exit(1);
});
