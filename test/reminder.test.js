'use strict';

// Cleanup reminder: the interval is saved on this PC, defaults to 7 days, and
// a hand-edited settings file cannot turn it into junk. The page carries the
// matching select and the export button, and the app wires both.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { REMIND_CHOICES, DEFAULT_REMIND_DAYS, normalizeRemindDays } = require('../src/reminder');
const Store = require('../src/store');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');

test('reminder choices are fixed and junk falls back to weekly', () => {
  assert.deepEqual([...REMIND_CHOICES], [0, 3, 7, 14, 30]);
  assert.equal(DEFAULT_REMIND_DAYS, 7);
  for (const value of REMIND_CHOICES) assert.equal(normalizeRemindDays(value), value);
  assert.equal(normalizeRemindDays('14'), 14);
  assert.equal(normalizeRemindDays(' 3 '), 3);
  assert.equal(normalizeRemindDays(0), 0);
  for (const junk of [undefined, null, '', 'off', 1, 6, 31, -7, NaN, {}, []]) {
    assert.equal(normalizeRemindDays(junk), 7, `${JSON.stringify(junk)} falls back to 7`);
  }
});

test('the settings file keeps the reminder interval and repairs junk', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-remind-'));
  try {
    const file = path.join(dir, 'prefs.json');
    const store = new Store(file);
    assert.equal(store.get().remindDays, 7);
    store.set({ remindDays: 14 });
    assert.equal(new Store(file).get().remindDays, 14);
    store.set({ remindDays: 0 });
    assert.equal(new Store(file).get().remindDays, 0);

    fs.writeFileSync(file, JSON.stringify({ remindDays: 'soon' }));
    assert.equal(new Store(file).get().remindDays, 7);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('main sanitizes the reminder interval before saving it', () => {
  const main = read('main.js');
  assert.match(main, /const \{ normalizeRemindDays \} = require\('\.\/src\/reminder'\)/);
  assert.match(main, /safe\.remindDays = normalizeRemindDays\(input\.remindDays\)/);
});

test('the page carries the reminder select and the csv export button in the last pass card', () => {
  const html = read('renderer', 'index.html');
  const select = html.match(/<select id="remindDays"[\s\S]*?<\/select>/);
  assert.ok(select, 'the reminder select exists');
  const values = [...select[0].matchAll(/<option value="(\d+)"/g)].map((match) => Number(match[1]));
  assert.deepEqual(values, [...REMIND_CHOICES]);
  assert.match(html, /id="exportHistory" type="button" disabled>export csv</);
  const app = read('renderer', 'app.js');
  assert.ok(html.indexOf('id="exportHistory"') > html.indexOf('id="passWeek"'), 'export button sits in the last pass card');
  assert.match(app, /els\.remindDays\.addEventListener\('change'/);
  assert.match(app, /api\.savePrefs\(\{ remindDays \}\)/);
  assert.match(app, /els\.exportHistory\.addEventListener\('click', downloadHistoryCsv\)/);
  assert.match(app, /ezuryseth-runs-\$\{new Date\(\)\.toISOString\(\)\.slice\(0, 10\)\}\.csv/);
});
