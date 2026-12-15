'use strict';

// System temp pick: the pass clears user and Windows temp files by default, a
// real false switches the temp group off for the pass, and a hand-edited
// settings file cannot turn the pass into a no-op by accident.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { normalizeTempPick } = require('../src/cache-picks');
const { getCleanTargetGroups } = require('../src/optimizer');
const Store = require('../src/store');

test('temp pick is on unless a real false switches it off', () => {
  assert.equal(normalizeTempPick(undefined), true);
  assert.equal(normalizeTempPick(null), true);
  assert.equal(normalizeTempPick('no'), true);
  assert.equal(normalizeTempPick(0), true);
  assert.equal(normalizeTempPick(true), true);
  assert.equal(normalizeTempPick(false), false);
});

test('the cleanup groups drop the temp group and keep the browser picks', () => {
  const base = getCleanTargetGroups();
  assert.ok(base.some((g) => g.id === 'temp'), 'the temp group exists by default');
  assert.ok(base.some((g) => g.id === 'browsers'), 'the browser group exists by default');
  const off = getCleanTargetGroups({ tempPick: false });
  assert.equal(off.some((g) => g.id === 'temp'), false, 'no temp group when the pick is off');
  assert.deepEqual(
    off.find((g) => g.id === 'browsers').targets,
    base.find((g) => g.id === 'browsers').targets,
    'browser targets are untouched'
  );
  const both = getCleanTargetGroups({ tempPick: false, cachePicks: { Chrome: false } });
  assert.equal(both.some((g) => g.id === 'temp'), false);
  assert.equal(both.find((g) => g.id === 'browsers').targets.some((t) => t.label.startsWith('Chrome ')), false);
  const shader = getCleanTargetGroups({ includeShaderCaches: true, tempPick: false });
  assert.deepEqual(shader.map((g) => g.id), ['browsers', 'shader']);
});

test('the optimizer builds its groups from the temp pick', () => {
  const opt = fs.readFileSync(path.join(__dirname, '..', 'src', 'optimizer.js'), 'utf8');
  assert.match(opt, /getCleanTargetGroups\(\{ cachePicks, tempPick \}\)/, 'the pass forwards the pick');
  assert.match(opt, /tempPick = true,/, 'the pass defaults to clearing temp');
});

test('the settings file keeps tempPick and treats corrupt values as on', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-temp-pick-'));
  try {
    const file = path.join(dir, 'prefs.json');
    fs.writeFileSync(file, JSON.stringify({ tempPick: false }));
    const store = new Store(file);
    assert.equal(store.get().tempPick, false);

    store.set({ tempPick: true });
    assert.equal(new Store(file).get().tempPick, true);

    fs.writeFileSync(file, JSON.stringify({ tempPick: 'off' }));
    assert.equal(new Store(file).get().tempPick, true);

    fs.writeFileSync(file, JSON.stringify({}));
    assert.equal(new Store(file).get().tempPick, true, 'an older settings file keeps temp cleanup on');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the page shows the temp chip and saves the change; main passes it to the pass', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8');
  assert.match(html, /id="tempPick"[^>]*data-temp-pick[^>]*checked/, 'the temp chip is checked by default');
  assert.match(html, /<legend>system temp files<\/legend>/, 'the label is lowercase');
  assert.match(html, /class="cache-picks temp-pick"/, 'the chip reuses the cache-picks styling');
  const app = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');
  assert.match(app, /api\.savePrefs\(\{ tempPick \}\)/, 'a change is saved');
  assert.match(app, /typeof prefs\.tempPick === 'boolean'/, 'the saved pick is read on start');
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /safe\.tempPick = normalizeTempPick\(input\.tempPick\)/, 'main sanitizes the pick');
  assert.match(main, /tempPick: store\.get\(\)\.tempPick/, 'main passes the pick to the pass');
});
