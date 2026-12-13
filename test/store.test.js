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
