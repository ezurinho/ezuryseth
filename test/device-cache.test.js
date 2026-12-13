'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDeviceProfileCache } = require('../src/device-cache');

test('the profile is reused inside the window and read again after it', async () => {
  let now = 1_000_000;
  let calls = 0;
  const cache = createDeviceProfileCache({
    detect: async () => ({ onBattery: calls++ === 0 }),
    now: () => now,
    ttlMs: 60_000,
  });

  assert.equal((await cache.get()).onBattery, true);
  now += 59_000;
  assert.equal((await cache.get()).onBattery, true);
  assert.equal(calls, 1);

  // A laptop unplugged at noon used to keep reporting the boot state.
  now += 2_000;
  assert.equal((await cache.get()).onBattery, false);
  assert.equal(calls, 2);
});

test('two reads that arrive together share one detection', async () => {
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const cache = createDeviceProfileCache({
    detect: async () => {
      calls += 1;
      await gate;
      return { onBattery: false };
    },
  });

  const first = cache.get();
  const second = cache.get();
  release();
  assert.deepEqual(await first, { onBattery: false });
  assert.deepEqual(await second, { onBattery: false });
  assert.equal(calls, 1);
});

test('clear() forces the next read to detect again', async () => {
  let calls = 0;
  const cache = createDeviceProfileCache({
    detect: async () => ({ onBattery: false, calls: ++calls }),
  });

  assert.equal((await cache.get()).calls, 1);
  assert.equal((await cache.get()).calls, 1);
  cache.clear();
  assert.equal((await cache.get()).calls, 2);
});

test('clear() during a detection does not cache or reuse the old answer', async () => {
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const cache = createDeviceProfileCache({
    detect: async () => {
      calls += 1;
      const mine = calls;
      if (mine === 1) await gate;
      return { onBattery: mine > 1 };
    },
    ttlMs: 60_000,
  });

  const before = cache.get();
  cache.clear();
  const after = cache.get();
  release();
  assert.equal((await after).onBattery, true, 'the read after clear detects again');
  assert.equal(calls, 2);
  // The old detection still answers its own caller, but its value was not kept.
  assert.equal((await before).onBattery, false);
  cache.clear();
  assert.equal((await cache.get()).onBattery, true);
  assert.equal(calls, 3);
});

test('a zero window never reuses the profile', async () => {
  let calls = 0;
  const cache = createDeviceProfileCache({
    detect: async () => ({ calls: ++calls }),
    ttlMs: 0,
  });

  assert.equal((await cache.get()).calls, 1);
  assert.equal((await cache.get()).calls, 2);
});
