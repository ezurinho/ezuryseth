'use strict';

// Browser cache picks: every browser is cleared by default, a browser switched
// off keeps its cache folders out of the pass, and a hand-edited settings file
// cannot switch every browser off by accident.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  BROWSERS,
  defaultCachePicks,
  normalizeCachePicks,
  targetBrowser,
  applyCachePicks,
} = require('../src/cache-picks');
const { getCleanTargetGroups } = require('../src/optimizer');
const Store = require('../src/store');

test('every browser starts on, in a fixed order', () => {
  assert.deepEqual([...BROWSERS], ['Chrome', 'Edge', 'Brave', 'Firefox']);
  assert.deepEqual(defaultCachePicks(), { Chrome: true, Edge: true, Brave: true, Firefox: true });
});

test('a stored false stays off; missing, null and junk stay on', () => {
  assert.deepEqual(normalizeCachePicks({ Chrome: false, Brave: 'no', Firefox: 0 }), {
    Chrome: false, Edge: true, Brave: true, Firefox: true,
  });
  assert.deepEqual(normalizeCachePicks(null), defaultCachePicks());
  assert.deepEqual(normalizeCachePicks(['Chrome']), defaultCachePicks());
  assert.deepEqual(normalizeCachePicks({ Chrome: false, Other: false }), {
    Chrome: false, Edge: true, Brave: true, Firefox: true,
  });
});

test('the label names the browser without matching a folder by accident', () => {
  assert.equal(targetBrowser('Chrome Default Cache'), 'Chrome');
  assert.equal(targetBrowser('Chrome Default Code Cache'), 'Chrome');
  assert.equal(targetBrowser('Edge Profile 1 GPUCache'), 'Edge');
  assert.equal(targetBrowser('Brave Default Cache'), 'Brave');
  assert.equal(targetBrowser('Firefox abc.default-release cache'), 'Firefox');
  assert.equal(targetBrowser('User temp files'), null);
  assert.equal(targetBrowser('DirectX cache'), null);
  assert.equal(targetBrowser('Qutebrowser cache'), null);
});

test('turning a browser off removes only its cache targets', () => {
  const targets = [
    { label: 'Chrome Default Cache', dir: 'c1' },
    { label: 'Chrome Default GPUCache', dir: 'c2' },
    { label: 'Edge Default Cache', dir: 'e1' },
    { label: 'Firefox p1 cache', dir: 'f1' },
  ];
  const kept = applyCachePicks(targets, { Chrome: false });
  assert.deepEqual(kept.map((t) => t.dir), ['e1', 'f1']);
  const all = applyCachePicks(targets, defaultCachePicks());
  assert.equal(all.length, 4);
  assert.deepEqual(applyCachePicks(null, { Chrome: false }), []);
});

test('the cleanup groups skip a switched-off browser and keep the others', () => {
  const base = getCleanTargetGroups();
  assert.ok(base.some((g) => g.id === 'browsers'), 'the browser group exists');
  const off = getCleanTargetGroups({ cachePicks: { Chrome: false, Edge: false } });
  const browsers = off.find((g) => g.id === 'browsers');
  assert.ok(browsers, 'the browser group stays');
  assert.equal(browsers.targets.some((t) => t.label.startsWith('Chrome ')), false);
  assert.equal(browsers.targets.some((t) => t.label.startsWith('Edge ')), false);
  // The temp group is untouched: only browser caches follow the picks.
  assert.deepEqual(off.find((g) => g.id === 'temp').targets, base.find((g) => g.id === 'temp').targets);
});

test('the settings file keeps the picks and treats corrupt values as all on', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-cache-picks-'));
  try {
    const file = path.join(dir, 'prefs.json');
    fs.writeFileSync(file, JSON.stringify({ cachePicks: { Chrome: false } }));
    const store = new Store(file);
    assert.deepEqual(store.get().cachePicks, { Chrome: false, Edge: true, Brave: true, Firefox: true });

    store.set({ cachePicks: { Chrome: true, Edge: false, Brave: false, Firefox: true } });
    const again = new Store(file);
    assert.deepEqual(again.get().cachePicks, { Chrome: true, Edge: false, Brave: false, Firefox: true });

    fs.writeFileSync(file, JSON.stringify({ cachePicks: 'all' }));
    const broken = new Store(file);
    assert.deepEqual(broken.get().cachePicks, defaultCachePicks());
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the page shows one checkbox per browser and saves the change', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8');
  for (const name of BROWSERS) {
    assert.match(html, new RegExp(`data-cache-pick="${name}"`, 'i'), `${name} checkbox is in the page`);
  }
  assert.match(html, /<legend>browser caches to clear<\/legend>/, 'the label is lowercase');
  const app = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');
  assert.match(app, /api\.savePrefs\(\{ cachePicks: picks \}\)/, 'a change is saved');
  assert.match(app, /api\.getPrefs\(\)/, 'the saved picks are read on start');
  const css = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'flat.css'), 'utf8');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.cache-picks label \{ transition: none; \}/,
    'reduced motion turns the press off');
  assert.equal(/linear-gradient|box-shadow/.test(css.slice(css.indexOf('.cache-picks'))), false,
    'no gradient and no glow on the cache picks');
});
