'use strict';

// Round 65 units: the read-only pending restart probe and the read-only
// cleanup size estimate.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  REBOOT_KEYS,
  PENDING_RENAME_KEY,
  PENDING_RENAME_NAME,
  hasPendingRename,
  readRebootPending,
} = require('../src/reboot-pending');
const { measureCleanTargets, estimateCleanup } = require('../src/cleanup-estimate');

function sandbox(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `ezuryseth-${name}-`));
}

test('pending restart probe reads the servicing, update and rename flags', async () => {
  assert.ok(REBOOT_KEYS.length >= 3);
  assert.equal(hasPendingRename(`${PENDING_RENAME_KEY}\r\n    ${PENDING_RENAME_NAME}    REG_MULTI_SZ    \\??\\C:\\temp\\a.tmp\\0\r\n`), true);
  assert.equal(hasPendingRename(`${PENDING_RENAME_KEY}\r\n    ${PENDING_RENAME_NAME}    REG_MULTI_SZ\r\n\r\n`), false);
  assert.equal(hasPendingRename(''), false);

  const nonWindows = await readRebootPending({ platform: 'linux', runner: () => { throw new Error('must not run'); } });
  assert.equal(nonWindows.available, false);
  assert.equal(nonWindows.pending, false);
  assert.deepEqual(nonWindows.reasons, []);
  assert.match(nonWindows.detail, /Only available on Windows/);

  const seen = [];
  const pendingRunner = async (command, args) => {
    seen.push([command, ...args]);
    if (args[0] === 'query' && args[2] === '/v') {
      return {
        ok: true,
        stdout: `${PENDING_RENAME_KEY}\r\n    ${PENDING_RENAME_NAME}    REG_MULTI_SZ    \\??\\C:\\x\\a.tmp\r\n`,
      };
    }
    if (args[1] === REBOOT_KEYS[1].key) return { ok: true, stdout: 'HKEY_LOCAL_MACHINE' };
    return { ok: false, stdout: '' };
  };
  const pending = await readRebootPending({ platform: 'win32', runner: pendingRunner, now: 0 });
  assert.equal(pending.available, true);
  assert.equal(pending.pending, true);
  assert.deepEqual(pending.reasons, ['Windows update', 'Pending file rename']);
  assert.match(pending.detail, /Windows asked for a restart/);
  assert.equal(pending.checkedAt, new Date(0).toISOString());
  assert.ok(seen.every((entry) => entry[0] === 'reg' && entry[1] === 'query'));
  assert.ok(seen.some((entry) => entry.includes('/v') && entry.includes(PENDING_RENAME_NAME)));

  const clean = await readRebootPending({
    platform: 'win32',
    runner: async () => ({ ok: false, stdout: '' }),
  });
  assert.equal(clean.available, true);
  assert.equal(clean.pending, false);
  assert.deepEqual(clean.reasons, []);
  assert.equal(clean.detail, 'No restart flag is set.');

  const failing = await readRebootPending({
    platform: 'win32',
    runner: async () => { throw new Error('reg missing'); },
  });
  assert.equal(failing.available, true);
  assert.equal(failing.pending, false);
});

test('cleanup estimate measures the chosen folders with the keep rules applied', async () => {
  const root = sandbox('estimate');
  try {
    const target = path.join(root, 'cache');
    fs.mkdirSync(path.join(target, 'nested', 'keep-me'), { recursive: true });
    fs.writeFileSync(path.join(target, 'a.tmp'), Buffer.alloc(2048));
    fs.writeFileSync(path.join(target, 'keep.log'), Buffer.alloc(4096));
    fs.writeFileSync(path.join(target, 'nested', 'b.tmp'), Buffer.alloc(1024));
    fs.writeFileSync(path.join(target, 'nested', 'keep-me', 'c.tmp'), Buffer.alloc(512));

    const groups = [{ id: 'browsers', title: 'Browser caches', targets: [{ dir: target, label: 'fixture' }] }];
    const kept = await measureCleanTargets({ groups, keepList: ['*.log'] });
    assert.equal(kept.files, 3);
    assert.equal(kept.bytes, 2048 + 1024 + 512);
    assert.equal(kept.groups.length, 1);
    assert.equal(kept.groups[0].id, 'browsers');
    assert.equal(kept.groups[0].files, 3);
    assert.equal(kept.truncated, false);
    assert.equal(kept.timedOut, false);

    const keptFolder = await measureCleanTargets({ groups, keepList: ['nested/keep-me'] });
    assert.equal(keptFolder.files, 3);
    assert.equal(keptFolder.bytes, 2048 + 4096 + 1024);

    const empty = await measureCleanTargets({
      groups: [{ id: 'missing', title: 'Missing', targets: [{ dir: path.join(root, 'nope') }] }],
    });
    assert.equal(empty.files, 0);
    assert.equal(empty.bytes, 0);
    assert.equal(empty.groups[0].targets, 0);

    const capped = await measureCleanTargets({ groups, maxEntries: 1 });
    assert.equal(capped.truncated, true);
    assert.ok(capped.files <= 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('estimateCleanup follows the cache picks and the temp pick', async () => {
  const root = sandbox('estimate-picks');
  try {
    const groups = [{ id: 'temp', title: 'System temp files', targets: [{ dir: root }] }];
    fs.writeFileSync(path.join(root, 'one.tmp'), 'abcd');
    const result = await estimateCleanup({ groups, tempPick: false });
    assert.equal(result.files, 1);
    assert.equal(result.bytes, 4);

    // No groups given: the real target builder runs and returns the shape
    // even when none of the folders exist on this machine.
    const measured = await estimateCleanup({ cachePicks: { Chrome: false, Edge: false, Brave: false, Firefox: false }, tempPick: false, timeBudgetMs: 200 });
    assert.equal(typeof measured.files, 'number');
    assert.equal(typeof measured.bytes, 'number');
    assert.ok(Array.isArray(measured.groups));
    assert.equal(measured.groups.some((group) => group.id === 'temp'), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
