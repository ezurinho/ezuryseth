'use strict';

// The RAM tile is drawn by renderer/app.js. Load the real file with a small
// DOM stub so the test checks the text the user sees, not a copy.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const GB = 1024 ** 3;

function loadRenderer() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');
  const sandbox = {
    window: { fps: null, addEventListener: () => {} },
    document: {
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
    },
    performance: { now: () => 0 },
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(
    `${source}\n;globalThis.__ram = (used, total) => {
      els.cpuLoad = els.cpuLoad || { textContent: '' };
      els.cpuBar = els.cpuBar || { style: {}, classList: { toggle() {} } };
      els.ramUsed = els.ramUsed || { textContent: '' };
      els.ramTotal = els.ramTotal || { textContent: '' };
      els.ramBar = els.ramBar || { style: {}, classList: { toggle() {} } };
      els.ramPercent = els.ramPercent || { textContent: '' };
      els.ramFree = els.ramFree || { textContent: '' };
      els.liveStamp = els.liveStamp || { textContent: '', dataset: {}, title: '' };
      renderLive({ cpuLoad: 10, memUsed: used, memTotal: total });
      return {
        used: els.ramUsed.textContent,
        total: els.ramTotal.textContent,
        free: els.ramFree.textContent,
        percent: els.ramPercent.textContent,
      };
    };`,
    sandbox
  );
  return sandbox.__ram;
}

test('the RAM tile shows the real free memory when less than one gigabyte is free', () => {
  // 0.4 GB free on a 16 GB PC used to read "16 GB / 16 GB" and "0 GB free".
  const text = loadRenderer()(15.6 * GB, 16 * GB);
  assert.equal(text.used, '15.6 GB');
  assert.equal(text.total, '/ 16 GB');
  assert.equal(text.free, '410 MB free');
});

test('the RAM tile keeps a whole number for a whole number of gigabytes', () => {
  const text = loadRenderer()(8 * GB, 32 * GB);
  assert.equal(text.used, '8 GB');
  assert.equal(text.total, '/ 32 GB');
  assert.equal(text.free, '24 GB free');
});

test('the RAM tile does not say 100% in use while memory is free', () => {
  // 10 MB free on a 16 GB PC rounds the share to 100%. The tile showed
  // "100% in use" and "10 MB free" in the same row.
  const text = loadRenderer()(15.99 * GB, 16 * GB);
  assert.equal(text.percent, '99% in use');
  assert.equal(text.free, '10 MB free');
});

test('the RAM tile says 100% in use only when nothing is free', () => {
  const text = loadRenderer()(16 * GB, 16 * GB);
  assert.equal(text.percent, '100% in use');
  assert.equal(text.free, '0 MB free');
});

test('a corrupt sample cannot claim more memory than the PC has', () => {
  // A half-read sample used to print "32 GB / 16 GB" and "200% in use".
  const text = loadRenderer()(32 * GB, 16 * GB);
  assert.equal(text.used, '16 GB', 'used memory is clamped to the installed size');
  assert.equal(text.total, '/ 16 GB');
  assert.equal(text.free, '0 MB free');
  assert.equal(text.percent, '100% in use');
});
