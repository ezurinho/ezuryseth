'use strict';

// Settings backup: the choices a person makes go to the clipboard as a small
// JSON envelope and come back through the same sanitizing as a normal save.
// History and timestamps never travel, and junk on the clipboard restores
// nothing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { BACKUP_KIND, BACKUP_FORMAT, BACKUP_KEYS, backupText, parseBackup, pickSettings } = require('../src/settings-backup');
const Store = require('../src/store');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');

test('backup text carries only the settings keys in a small envelope', () => {
  const text = backupText(
    {
      autoOptimize: true,
      remindDays: 14,
      keepList: ['*.iso'],
      history: [{ id: 'x', date: '2026-12-21T00:00:00.000Z' }],
      lastRunAt: '2026-12-21T00:00:00.000Z',
      startInBackground: true,
    },
    new Date('2026-12-21T10:00:00.000Z')
  );
  const parsed = JSON.parse(text);
  assert.equal(parsed.kind, BACKUP_KIND);
  assert.equal(parsed.format, BACKUP_FORMAT);
  assert.equal(parsed.exportedAt, '2026-12-21T10:00:00.000Z');
  assert.deepEqual(Object.keys(parsed.settings).sort(), ['autoOptimize', 'keepList', 'remindDays']);
  assert.equal(parsed.settings.history, undefined);
  assert.equal(parsed.settings.lastRunAt, undefined);
  assert.deepEqual(pickSettings(null), {});
  assert.deepEqual(pickSettings({ nope: 1 }), {});
  assert.ok(BACKUP_KEYS.includes('portWatch'));
});

test('parseBackup accepts a real backup and rejects anything else', () => {
  const text = backupText({ autoOptimize: true, remindDays: 3, tempPick: false });
  const good = parseBackup(text);
  assert.equal(good.ok, true);
  assert.deepEqual(good.settings, { autoOptimize: true, remindDays: 3, tempPick: false });

  for (const junk of [undefined, null, '', '   ', 'hello', '{', '[]', '{}', '{"kind":"other"}', '{"kind":"ezuryseth-settings","format":99,"settings":{"remindDays":3}}', '{"kind":"ezuryseth-settings","format":1}', '{"kind":"ezuryseth-settings","format":1,"settings":{"history":[]}}']) {
    const result = parseBackup(junk);
    assert.equal(result.ok, false, `${JSON.stringify(junk)} is rejected`);
    assert.equal(typeof result.error, 'string');
    assert.ok(result.error.length > 8);
    assert.equal(result.settings, undefined);
  }
});

test('a restored backup lands in the settings file and keeps history', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-backup-'));
  try {
    const file = path.join(dir, 'prefs.json');
    const store = new Store(file);
    store.set({ remindDays: 30, autoOptimize: true });
    store.appendHistory({ id: 'run-1', date: '2026-12-21T09:00:00.000Z', profileName: 'Optimization', freedBytes: 10 });

    const restored = parseBackup(backupText({ autoOptimize: false, remindDays: 3, keepList: ['*.tmp'] }));
    assert.equal(restored.ok, true);
    const saved = store.set(restored.settings);
    assert.equal(saved.autoOptimize, false);
    assert.equal(saved.remindDays, 3);
    assert.deepEqual(saved.keepList, ['*.tmp']);
    assert.equal(saved.history.length, 1, 'run history stays');

    const reloaded = new Store(file).get();
    assert.equal(reloaded.remindDays, 3);
    assert.equal(reloaded.autoOptimize, false);
    assert.equal(reloaded.history.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('main, preload and the page wire the backup copy and restore', () => {
  const main = read('main.js');
  assert.match(main, /const \{ backupText, parseBackup \} = require\('\.\/src\/settings-backup'\)/);
  assert.match(main, /handle\('settings:export', \(\) => backupText\(store\.get\(\)\)\)/);
  assert.match(main, /handle\('settings:restore', async \(\) => \{/);
  assert.match(main, /parseBackup\(clipboard\.readText\(\)\)/);
  assert.match(main, /function applyPreferences\(prefs\)/);
  assert.match(main, /handle\('prefs:save', async \(prefs\) => applyPreferences\(prefs\)\)/);

  const preload = read('preload.js');
  assert.match(preload, /exportSettings: \(\) => invoke\('settings:export'\)/);
  assert.match(preload, /restoreSettings: \(\) => invoke\('settings:restore'\)/);

  const html = read('renderer', 'index.html');
  assert.match(html, /id="copySettingsBackup" type="button">copy settings backup</);
  assert.match(html, /id="restoreSettingsBackup" type="button">restore settings</);
  assert.ok(html.indexOf('id="copySettingsBackup"') > html.indexOf('id="saveReport"'), 'buttons sit in the last pass card');

  const app = read('renderer', 'app.js');
  assert.match(app, /els\.copySettingsBackup\.addEventListener\('click', copySettingsBackup\)/);
  assert.match(app, /els\.restoreSettingsBackup\.addEventListener\('click', restoreSettingsBackup\)/);
  assert.match(app, /invoke\(api\.exportSettings\)/);
  assert.match(app, /invoke\(api\.copyText, text\)/);
  assert.match(app, /invoke\(api\.restoreSettings\)/);
  assert.match(app, /location\.reload\(\)/);
});
