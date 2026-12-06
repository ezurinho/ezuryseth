'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createScanCache } = require('../src/scan-cache');

const sandboxes = [];

function sandbox(name) {
  const dir = fs.mkdtempSync(path.join(__dirname, `.tmp-${name}-`));
  sandboxes.push(dir);
  return dir;
}

test.after(() => {
  for (const dir of sandboxes) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('clearing the cache waits for a write that is already in flight', async () => {
  const filePath = path.join(sandbox('scan-cache-clear-race'), 'scan.json');
  const cache = createScanCache({ filePath, ttlMs: 1000 });

  const writing = cache.set({ value: 'pending' });
  const clearing = cache.clear();
  await Promise.all([writing, clearing]);

  assert.equal(
    fs.existsSync(filePath),
    false,
    'a write in flight must not resurrect the cache after clear()'
  );
  assert.equal(await cache.read(), null);
});

test('scan cache reads fresh data, marks stale data and persists across instances', async () => {
  let now = 1_000;
  const filePath = path.join(sandbox('scan-cache'), 'scan.json');
  const cache = createScanCache({ filePath, ttlMs: 100, now: () => now });

  assert.equal(await cache.read(), null);
  await cache.set({ value: 42 });

  const fresh = await cache.read();
  assert.equal(fresh.value.value, 42);
  assert.equal(fresh.stale, false);

  now = 1_200;
  const stale = await cache.read();
  assert.equal(stale.stale, true);
  assert.equal(await cache.read({ allowStale: false }), null);

  const reloaded = createScanCache({ filePath, ttlMs: 100, now: () => now });
  const persisted = await reloaded.read();
  assert.equal(persisted.value.value, 42);
  assert.equal(persisted.stale, true);
});

test('scan cache ignores corrupt data and clears safely', async () => {
  const filePath = path.join(sandbox('scan-cache-corrupt'), 'scan.json');
  const cache = createScanCache({ filePath });

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, '{not json', 'utf8');
  assert.equal(await cache.read(), null);

  await cache.set({ ok: true });
  assert.equal((await cache.read()).value.ok, true);
  await cache.clear();
  assert.equal(await cache.read(), null);
});
