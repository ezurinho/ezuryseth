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

test('a read already in flight cannot bring an old value back after set', async () => {
  const filePath = path.join(sandbox('scan-cache-read-after-set'), 'scan.json');
  const seed = createScanCache({ filePath, ttlMs: 1000 });
  await seed.set({ value: 'old' });

  const cache = createScanCache({ filePath, ttlMs: 1000 });
  const realReadFile = fs.promises.readFile;
  let release = null;
  fs.promises.readFile = async (...args) => {
    const text = await realReadFile(...args);
    await new Promise((resolve) => { release = resolve; });
    return text;
  };
  try {
    const pending = cache.read();
    while (!release) await new Promise((resolve) => setTimeout(resolve, 1));
    await cache.set({ value: 'new' });
    release();
    const row = await pending;
    assert.equal(row.value.value, 'new', 'the newest value wins over the disk read');
  } finally {
    fs.promises.readFile = realReadFile;
  }
});

test('a read already in flight cannot refill the cache after clear', async () => {
  const filePath = path.join(sandbox('scan-cache-read-after-clear'), 'scan.json');
  const seed = createScanCache({ filePath, ttlMs: 1000 });
  await seed.set({ value: 'old' });

  const cache = createScanCache({ filePath, ttlMs: 1000 });
  const realReadFile = fs.promises.readFile;
  let release = null;
  fs.promises.readFile = async (...args) => {
    const text = await realReadFile(...args);
    await new Promise((resolve) => { release = resolve; });
    return text;
  };
  try {
    const pending = cache.read();
    while (!release) await new Promise((resolve) => setTimeout(resolve, 1));
    await cache.clear();
    release();
    assert.equal(await pending, null, 'a cleared cache stays empty');
  } finally {
    fs.promises.readFile = realReadFile;
  }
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
