'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { MAX_WATCH_PORTS, normalizePortWatch, watchDiff, watchStates } = require('../src/port-watch');
const Store = require('../src/store');

const PORTS = [
  { address: '0.0.0.0', port: 445, pid: 4, process: 'System' },
  { address: '127.0.0.1', port: 3000, pid: 4321, process: 'node' },
  { address: '0.0.0.0', port: 3000, pid: 4321, process: 'node' },
  { address: '0.0.0.0', port: 27036, pid: 9012, process: 'steam' },
];

test('watch list keeps whole ports in range, unique and sorted', () => {
  assert.deepEqual(normalizePortWatch([8080, '3000', 3000, 0, -1, 70000, 3.9, 'x', null]), [3, 3000, 8080]);
  assert.deepEqual(normalizePortWatch('nope'), []);
  const many = Array.from({ length: MAX_WATCH_PORTS + 10 }, (_, index) => index + 1);
  assert.equal(normalizePortWatch(many).length, MAX_WATCH_PORTS);
});

test('first scan is a baseline and reports no events', () => {
  const diff = watchDiff(null, PORTS, [3000, 27036]);
  assert.deepEqual(diff, { opened: [], closed: [], first: true });
});

test('a watched port that appears is opened and one that vanishes is closed', () => {
  const before = PORTS;
  const after = [
    { address: '127.0.0.1', port: 3000, pid: 5000, process: 'python' },
    { address: '0.0.0.0', port: 8080, pid: 9000, process: 'steam' },
  ];
  const diff = watchDiff(before, after, [3000, 27036, 8080, 9999]);
  assert.deepEqual(diff.opened, [{ port: 8080, process: 'steam' }]);
  assert.deepEqual(diff.closed, [{ port: 27036 }]);
  assert.equal(diff.first, false);
});

test('unwatched ports never fire events', () => {
  const diff = watchDiff([], PORTS, []);
  assert.deepEqual(diff.opened, []);
  assert.deepEqual(diff.closed, []);
});

test('watch states mark open and closed watched ports', () => {
  assert.deepEqual(watchStates([3000, 27036, 9999], PORTS), [
    { port: 3000, open: true, process: 'node' },
    { port: 9999, open: false, process: '' },
    { port: 27036, open: true, process: 'steam' },
  ]);
});

test('prefs keep the watched ports and the defaults start empty', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ez-watch-'));
  const file = path.join(dir, 'settings.json');
  const store = new Store(file);
  assert.deepEqual(store.defaults().portWatch, []);
  store.set({ portWatch: [27036, 3000, 3000] });
  const again = new Store(file);
  assert.deepEqual(again.get().portWatch, [3000, 27036]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('main sanitizes portWatch and schedules automatic update checks', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /safe\.portWatch = normalizePortWatch\(input\.portWatch\)/);
  assert.match(main, /const UPDATE_CHECK_INTERVAL_MS = 10 \* 60 \* 1000;/);
  assert.match(main, /const UPDATE_FOCUS_MIN_MS = 60 \* 1000;/);
  assert.match(main, /mainWindow\.on\('focus', \(\) => \{\s*checkUpdateOnFocus\(\);/);
  assert.match(main, /updateIntervalTimer = setInterval\(\(\) => \{/);
  assert.match(main, /checkForUpdates\(false\)\.catch\(\(\) => \{\}\);\s*\}, UPDATE_CHECK_INTERVAL_MS\);/);
  assert.match(main, /if \(updateIntervalTimer\) \{\s*clearInterval\(updateIntervalTimer\);/);
});
