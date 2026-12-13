'use strict';

// A live check of the Windows restore path against the real reg.exe.
//
// The unit suite fakes the runner, so it cannot prove that the arguments and
// the output parsing match Windows. This test uses only HKCU\Software\
// EzurysethTest, needs no elevation and removes the key at the end. Run it
// with EZURYSETH_LIVE_REG=1.
const test = require('node:test');
const assert = require('node:assert/strict');

const { runProcess } = require('../src/system-tweaks');
const {
  SNAPSHOT_VERSION,
  parseRegistryValue,
  restoreSystemSnapshot,
} = require('../src/windows-rollback');

const LIVE = process.env.EZURYSETH_LIVE_REG === '1';
const KEY = 'HKCU\\Software\\EzurysethTest';
const NAME = 'Probe';
const TWEAK = Object.freeze({
  id: 'probe',
  label: 'Probe',
  key: KEY,
  name: NAME,
  type: 'REG_DWORD',
});

function query() {
  return runProcess('reg', ['query', KEY, '/v', NAME]);
}

function snapshot(entry) {
  return {
    version: SNAPSHOT_VERSION,
    createdAt: new Date().toISOString(),
    registry: [entry],
    powerPlan: null,
  };
}

test(
  'a real reg.exe round trip restores and removes a temporary HKCU value',
  { skip: !LIVE || process.platform !== 'win32', timeout: 30000 },
  async () => {
    // A leftover key from an interrupted run must not decide this result.
    await runProcess('reg', ['delete', KEY, '/f']);
    try {
      const added = await runProcess('reg', [
        'add', KEY, '/v', NAME, '/t', 'REG_DWORD', '/d', '111', '/f',
      ]);
      assert.equal(added.ok, true, added.stderr);
      const first = parseRegistryValue((await query()).stdout, NAME);
      assert.equal(first.type, 'REG_DWORD');
      // reg.exe prints REG_DWORD in hex: 111 decimal is 0x6f.
      assert.equal(first.data, '0x6f');

      const changed = await runProcess('reg', [
        'add', KEY, '/v', NAME, '/t', 'REG_DWORD', '/d', '222', '/f',
      ]);
      assert.equal(changed.ok, true, changed.stderr);

      const restored = await restoreSystemSnapshot(
        snapshot({ id: 'probe', key: KEY, name: NAME, exists: true, type: 'REG_DWORD', data: '111' }),
        { tweaks: [TWEAK] }
      );
      assert.equal(restored.ok, true, restored.errors.join('; '));
      assert.equal(restored.registryRestored, 1);
      assert.equal(parseRegistryValue((await query()).stdout, NAME).data, '0x6f');

      const removed = await restoreSystemSnapshot(
        snapshot({ id: 'probe', key: KEY, name: NAME, exists: false, type: 'REG_DWORD', data: null }),
        { tweaks: [TWEAK] }
      );
      assert.equal(removed.ok, true, removed.errors.join('; '));
      assert.equal(removed.registryRemoved, 1);
      assert.equal((await query()).ok, false, 'the value is gone');
    } finally {
      await runProcess('reg', ['delete', KEY, '/f']);
    }
  }
);
