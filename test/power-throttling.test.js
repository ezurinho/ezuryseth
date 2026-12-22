'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  POWER_THROTTLING,
  applyPowerThrottling,
  readPowerThrottlingBackup,
  readPowerThrottlingState,
  restorePowerThrottling,
} = require('../src/power-throttling');

const sandboxes = [];

function sandbox(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ezuryseth-${name}-`));
  sandboxes.push(dir);
  return dir;
}

test.after(() => {
  for (const dir of sandboxes) fs.rmSync(dir, { recursive: true, force: true });
});

function makeHarness({ exists = false, type = 'REG_DWORD', data = null } = {}) {
  let value = { exists, type, data };
  const commands = [];

  const runner = async (command, args) => {
    commands.push([command, ...args]);
    if (command !== 'reg') return { ok: false, stdout: '', stderr: 'wrong command' };

    if (args[0] === 'query') {
      if (!value.exists) return { ok: false, stdout: '', stderr: 'value not found' };
      return {
        ok: true,
        stdout: `HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling\r\n    ${POWER_THROTTLING.name}    ${value.type}    ${value.data}\r\n`,
        stderr: '',
      };
    }

    if (args[0] === 'add') {
      value = {
        exists: true,
        type: args[5],
        data: args[7],
      };
      return { ok: true, stdout: '', stderr: '' };
    }

    if (args[0] === 'delete') {
      value = { exists: false, type: 'REG_DWORD', data: null };
      return { ok: true, stdout: '', stderr: '' };
    }

    return { ok: false, stdout: '', stderr: 'unknown action' };
  };

  return {
    runner,
    commands,
    getValue: () => value,
  };
}

test('uses the documented key and read the state without inventing a value', async () => {
  assert.equal(
    POWER_THROTTLING.key,
    'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling'
  );
  assert.equal(readPowerThrottlingBackup(null).available, false);

  const missing = makeHarness();
  const empty = await readPowerThrottlingState({ runner: missing.runner });
  assert.equal(empty.available, true);
  assert.deepEqual(empty.current, {
    exists: false,
    type: 'REG_DWORD',
    data: null,
    active: false,
  });

  const managed = makeHarness({ exists: true, data: '0x0' });
  const state = await readPowerThrottlingState({ runner: managed.runner });
  assert.equal(state.current.exists, true);
  assert.equal(state.current.data, '0x0');
  assert.equal(state.current.active, false);
  assert.equal(state.backup.available, false);
});

test('requires administrator, saves the original value and restores the previous state', async () => {
  const root = sandbox('power-throttling');
  const statePath = path.join(root, 'power-throttling-backup.json');
  const harness = makeHarness({ exists: true, data: '0x0' });

  await assert.rejects(
    () => applyPowerThrottling({ statePath, runner: harness.runner, isAdmin: false }),
    /Administrator/
  );
  assert.equal(readPowerThrottlingBackup(statePath).available, false);

  const applied = await applyPowerThrottling({
    statePath,
    runner: harness.runner,
    isAdmin: true,
  });
  assert.equal(applied.applied, true);
  assert.equal(applied.current.active, true);
  assert.equal(applied.backup.available, true);
  assert.equal(applied.backup.exists, true);
  assert.equal(applied.backup.data, '0x0');
  assert.ok(
    harness.commands.some(
      (entry) =>
        entry[0] === 'reg' &&
        entry[1] === 'add' &&
        entry[2] === POWER_THROTTLING.key &&
        entry.includes('PowerThrottlingOff')
    )
  );

  await assert.rejects(
    () => applyPowerThrottling({ statePath, runner: harness.runner, isAdmin: true }),
    /already exists/
  );

  const restored = await restorePowerThrottling({
    statePath,
    runner: harness.runner,
    isAdmin: true,
  });
  assert.equal(restored.restored, true);
  assert.equal(restored.removed, false);
  assert.equal(restored.current.exists, true);
  assert.equal(restored.current.data, '0x0');
  assert.equal(restored.backup.available, false);
});

test('restoring an absence treats an already missing value as restored', async () => {
  const root = sandbox('power-throttling-missing-value');
  const statePath = path.join(root, 'power-throttling-backup.json');
  const harness = makeHarness();

  await applyPowerThrottling({
    statePath,
    runner: harness.runner,
    isAdmin: true,
  });

  const restored = await restorePowerThrottling({
    statePath,
    isAdmin: true,
    runner: async (command, args) => {
      if (command === 'reg' && args[0] === 'query') {
        return { ok: false, stdout: '', stderr: 'value not found' };
      }
      if (command === 'reg' && args[0] === 'delete') {
        return {
          ok: false,
          stdout: '',
          stderr: 'ERROR: The system was unable to find the specified registry key or value.',
        };
      }
      return { ok: true, stdout: '', stderr: '' };
    },
  });

  assert.equal(restored.restored, true);
  assert.equal(restored.removed, true);
  assert.equal(restored.backup.available, false);
});

test('restores an absence by deleting the value and rejects non-existent backups', async () => {
  const root = sandbox('power-throttling-missing');
  const statePath = path.join(root, 'power-throttling-backup.json');
  const harness = makeHarness();

  const applied = await applyPowerThrottling({
    statePath,
    runner: harness.runner,
    isAdmin: true,
  });
  assert.equal(applied.current.active, true);

  const restored = await restorePowerThrottling({
    statePath,
    runner: harness.runner,
    isAdmin: true,
  });
  assert.equal(restored.removed, true);
  assert.equal(restored.current.exists, false);
  assert.equal(harness.getValue().exists, false);
  assert.equal(restored.backup.available, false);

  await assert.rejects(
    () => restorePowerThrottling({ statePath, runner: harness.runner, isAdmin: false }),
    /Administrator/
  );
  await assert.rejects(
    () => restorePowerThrottling({ statePath, runner: harness.runner, isAdmin: true }),
    /No saved/
  );
});
