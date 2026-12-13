'use strict';

// The settings file keeps the auto-optimize flag and the last runs across a
// restart. A write that dies halfway must not take the previous copy with it.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Store = require('../src/store');

function withFolder(run) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-store-'));
  try {
    return run(folder);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

test('a normal save is read back by the next start', () => {
  withFolder((folder) => {
    const file = path.join(folder, 'settings.json');
    const first = new Store(file);
    first.set({ autoOptimize: true });
    first.appendHistory({ date: '2026-12-12T10:00:00.000Z', freedBytes: 4096 });

    const second = new Store(file);
    assert.equal(second.get().autoOptimize, true);
    assert.equal(second.history().length, 1);
    assert.equal(second.history()[0].freedBytes, 4096);
  });
});

test('a corrupt history entry is dropped before it reaches the window', () => {
  withFolder((folder) => {
    const file = path.join(folder, 'settings.json');
    fs.writeFileSync(file, JSON.stringify({
      autoOptimize: true,
      history: [
        null,
        7,
        'text',
        { date: 5 },
        { date: '2026-12-12T10:00:00.000Z', freedBytes: '12', deletedFiles: -4, status: 'nope' },
      ],
    }));

    const store = new Store(file);
    const history = store.get().history;

    assert.equal(history.length, 1);
    assert.equal(history[0].freedBytes, 12);
    assert.equal(history[0].deletedFiles, 0);
    assert.equal(history[0].status, 'ok');
    assert.equal(history[0].profileName, 'Optimization');
  });
});

test('a corrupt settings file is kept as a bad copy', () => {
  withFolder((folder) => {
    const file = path.join(folder, 'settings.json');
    fs.writeFileSync(file, '{"autoOpt', 'utf8');

    const store = new Store(file);

    assert.equal(store.get().autoOptimize, false);
    assert.match(store.warning, /could not be read/i);
    assert.equal(fs.readFileSync(`${file}.bad`, 'utf8'), '{"autoOpt');
  });
});

test('a settings file with the wrong shape is kept too', () => {
  withFolder((folder) => {
    const file = path.join(folder, 'settings.json');
    fs.writeFileSync(file, '[]', 'utf8');

    const store = new Store(file);

    assert.equal(store.get().autoOptimize, false);
    assert.equal(fs.readFileSync(`${file}.bad`, 'utf8'), '[]');
  });
});

test('a save that fails says so instead of pretending', () => {
  withFolder((folder) => {
    const file = path.join(folder, 'settings.json');
    // A directory with the file's name makes the rename fail on Windows and
    // on POSIX, the way a locked or full destination would.
    fs.mkdirSync(file);
    const store = new Store(file);

    assert.equal(store.persist(), false);
    assert.match(store.warning, /could not be saved/i);

    const saved = store.set({ autoOptimize: true });
    assert.equal(saved.autoOptimize, true);
    assert.equal(
      store.warning,
      'Settings could not be saved; the change is lost when the app stops.'
    );
  });
});

test('a torn write keeps the previous settings on disk', () => {
  withFolder((folder) => {
    const file = path.join(folder, 'settings.json');
    const store = new Store(file);
    store.set({ autoOptimize: true });
    store.appendHistory({ date: '2026-12-12T10:00:00.000Z', freedBytes: 4096 });

    const realWrite = fs.writeFileSync;
    fs.writeFileSync = (target, ..._rest) => {
      // Half a JSON object, then the error the disk would raise.
      realWrite(target, '{"autoOpt', 'utf8');
      throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
    };
    try {
      store.set({ autoOptimize: false });
    } finally {
      fs.writeFileSync = realWrite;
    }

    const reopened = new Store(file);
    assert.equal(reopened.get().autoOptimize, true);
    assert.equal(reopened.history().length, 1);
    assert.equal(fs.existsSync(`${file}.tmp`), false);
  });
});
