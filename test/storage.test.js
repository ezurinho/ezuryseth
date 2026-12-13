'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'storage.js'), 'utf8');
const GB = 1024 * 1024 * 1024;
const store = new Map();

function makeElement() {
  return {
    className: '',
    dataset: {},
    style: {},
    title: '',
    textContent: '',
    children: [],
    attributes: {},
    append(...items) {
      this.children.push(...items);
    },
    replaceChildren(...items) {
      this.children = [...items];
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
  };
}

const sandbox = {
  window: {},
  localStorage: {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => {
      store.set(key, String(value));
    },
  },
  document: { createElement: () => makeElement() },
  console,
};

vm.runInNewContext(source, sandbox);
const factory = sandbox.window.EzurysethStorage;
assert.equal(typeof factory, 'function');

function formatBytes(value) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let scaled = Number(value) || 0;
  let index = 0;
  while (scaled >= 1024 && index < units.length - 1) {
    scaled /= 1024;
    index += 1;
  }
  return `${Math.round(scaled)} ${units[index]}`;
}

function makeEls() {
  return {
    storageCard: makeElement(),
    storageRoot: makeElement(),
    storageState: makeElement(),
    storageDetail: makeElement(),
    storageFree: makeElement(),
    storageTotal: makeElement(),
    storagePercent: makeElement(),
    storageChartMeta: makeElement(),
    storageBars: makeElement(),
    storageNote: makeElement(),
  };
}

const day = (year, month, date) => new Date(year, month - 1, date, 12, 0, 0);
const toasts = [];
const els = makeEls();
const mod = factory({
  api: { getDiskInfo: async () => ({ root: 'C:\\', total: 500 * GB, free: 200 * GB }) },
  els,
  invoke: async (method) => method(),
  formatBytes,
  showToast: (message) => toasts.push(message),
});

assert.equal(mod.storageDayKey(day(2026, 12, 13)), '2026-12-13');
assert.equal(mod.storageDayKey(new Date('nope')), '');

const ok = mod.storageStatus({ total: 500 * GB, free: 200 * GB });
assert.equal(ok.state, 'ok');
assert.equal(Math.round(ok.percent), 40);
assert.match(ok.label, /^Healthy: 200 GB free \(40%\)\.$/);

const watch = mod.storageStatus({ total: 500 * GB, free: 80 * GB });
assert.equal(watch.state, 'watch');
assert.match(watch.label, /^Watch: 80 GB free \(16%\)\./);

const low = mod.storageStatus({ total: 500 * GB, free: 40 * GB });
assert.equal(low.state, 'low');
assert.match(low.label, /^Low space: 40 GB free \(8%\)\./);

assert.equal(mod.storageStatus({ total: 1000 * GB, free: 20 * GB }).state, 'low');
assert.equal(mod.storageStatus({}).state, 'unknown');
assert.equal(mod.storageStatus({ total: 0, free: 1 }).state, 'unknown');
assert.equal(mod.storageStatus({ total: 500 * GB, free: -1 }).state, 'unknown');

store.clear();
assert.equal(mod.recordStorageSample({ total: 500 * GB, free: 200 * GB }, day(2026, 12, 11)).length, 1);
assert.equal(mod.recordStorageSample({ total: 500 * GB, free: 190 * GB }, day(2026, 12, 11)).length, 1);
assert.equal(JSON.parse(store.get('ezuryseth.storageHistory'))[0].free, 190 * GB);
assert.equal(mod.recordStorageSample({ total: 500 * GB, free: 180 * GB }, day(2026, 12, 12)).length, 2);
assert.equal(mod.recordStorageSample({ total: 500 * GB, free: 170 * GB }, day(2026, 12, 13)).length, 3);

for (let index = 0; index < 20; index += 1) {
  mod.recordStorageSample(
    { total: 500 * GB, free: (100 + index) * GB },
    day(2027, 1, index + 1),
  );
}
const trimmed = JSON.parse(store.get('ezuryseth.storageHistory'));
assert.equal(trimmed.length, 14);
assert.equal(trimmed[trimmed.length - 1].date, '2027-01-20');

const model = mod.storageHistoryModel([
  { date: '2026-12-11', free: 200 * GB, total: 500 * GB },
  { date: '2026-12-12', free: 150 * GB, total: 500 * GB },
  { date: '2026-12-13', free: 120 * GB, total: 500 * GB },
]);
assert.equal(model.count, 3);
assert.equal(model.first.date, '2026-12-11');
assert.equal(model.last.date, '2026-12-13');
assert.equal(Math.round(model.last.percent), 24);
assert.equal(model.rows[0].pct, 40);
assert.equal(model.delta, -80 * GB);
assert.equal(model.min, 24);
assert.equal(model.max, 40);
assert.match(model.label, /24% in the latest reading/);
assert.match(model.label, /80 GB less free/);
assert.match(model.label, /3 saved readings/);

const duplicate = mod.storageHistoryModel([
  { date: '2026-12-13', free: 120 * GB, total: 500 * GB },
  { date: '2026-12-13', free: 110 * GB, total: 500 * GB },
]);
assert.equal(duplicate.count, 1);
assert.equal(duplicate.last.free, 110 * GB);
assert.equal(mod.storageHistoryModel([]).count, 0);

store.set('ezuryseth.storageHistory', 'not json');
assert.equal(mod.readStorageHistory().length, 0);

(async () => {
  store.clear();
  await mod.load();
  assert.equal(els.storageCard.dataset.state, 'ok');
  assert.equal(els.storageFree.textContent, '200 GB');
  assert.equal(els.storageTotal.textContent, '500 GB');
  assert.equal(els.storagePercent.textContent, '40%');
  assert.equal(els.storageBars.children.length, 1);
  assert.match(els.storageBars.attributes['aria-label'], /40%/);
  assert.match(els.storageState.textContent, /^Healthy: 200 GB free/);

  await mod.load();
  assert.equal(els.storageBars.children.length, 1, 'a same-day reading must replace the first');
  assert.match(els.storageState.textContent, /^Healthy: 200 GB free/);

  const broken = makeEls();
  const missingBridge = factory({
    api: {}, els: broken, invoke: async (method) => method(), formatBytes, showToast: () => {},
  });
  await missingBridge.load();
  assert.equal(broken.storageCard.dataset.state, 'error');
  assert.match(broken.storageDetail.textContent, /does not offer disk data/);

  const nullDisk = makeEls();
  const noDisk = factory({
    api: { getDiskInfo: async () => null },
    els: nullDisk,
    invoke: async (method) => method(),
    formatBytes,
    showToast: (message) => toasts.push(message),
  });
  await noDisk.load();
  assert.equal(nullDisk.storageCard.dataset.state, 'error');
  assert.match(nullDisk.storageDetail.textContent, /did not answer/);
  assert.ok(toasts.includes('Could not read free space.'));

  console.log('storage history ok');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
