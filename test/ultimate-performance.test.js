'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  ULTIMATE_TEMPLATE_GUID,
  applyUltimatePerformance,
  parseSchemes,
  readUltimatePerformanceBackup,
  readUltimatePerformanceState,
  restoreUltimatePerformance,
} = require('../src/ultimate-performance');

const BALANCED = {
  guid: '381b4222-f694-41f0-9685-ff5bb260df2e',
  name: 'Balanced',
};
const CREATED = {
  guid: '11111111-1111-4111-8111-111111111111',
  name: 'Ultimate Performance',
};

const sandboxes = [];

function sandbox(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ezuryseth-${name}-`));
  sandboxes.push(dir);
  return dir;
}

test.after(() => {
  for (const dir of sandboxes) fs.rmSync(dir, { recursive: true, force: true });
});

function makeHarness({ withTemplate = false, activeGuid = BALANCED.guid } = {}) {
  const schemes = [
    { ...BALANCED },
    ...(withTemplate ? [{ guid: ULTIMATE_TEMPLATE_GUID, name: 'Ultimate Performance' }] : []),
  ];
  let active = activeGuid;
  const commands = [];

  const runner = async (command, args) => {
    commands.push([command, ...args]);
    if (command !== 'powercfg') return { ok: false, stdout: '', stderr: 'wrong command' };

    if (args[0] === '/getactivescheme') {
      const scheme = schemes.find((entry) => entry.guid === active);
      if (!scheme) return { ok: false, stdout: '', stderr: 'active plan missing' };
      return {
        ok: true,
        stdout: `Power Scheme GUID: ${scheme.guid}  (${scheme.name})\r\n`,
        stderr: '',
      };
    }

    if (args[0] === '/list') {
      return {
        ok: true,
        stdout: [
          'Existing Power Schemes (* Active)',
          '-----------------------------------',
          ...schemes.map(
            (entry) => `Power Scheme GUID: ${entry.guid}  (${entry.name})${entry.guid === active ? ' *' : ''}`
          ),
          '',
        ].join('\r\n'),
        stderr: '',
      };
    }

    if (args[0] === '-duplicatescheme') {
      if (args[1] !== ULTIMATE_TEMPLATE_GUID) {
        return { ok: false, stdout: '', stderr: 'unknown template' };
      }
      if (!schemes.some((entry) => entry.guid === CREATED.guid)) schemes.push({ ...CREATED });
      return {
        ok: true,
        stdout: `Power Scheme GUID: ${CREATED.guid}  (${CREATED.name})\r\n`,
        stderr: '',
      };
    }

    if (args[0] === '/setactive') {
      if (!schemes.some((entry) => entry.guid === args[1])) {
        return { ok: false, stdout: '', stderr: 'plan missing' };
      }
      active = args[1];
      return { ok: true, stdout: '', stderr: '' };
    }

    if (args[0] === '/delete') {
      const index = schemes.findIndex((entry) => entry.guid === args[1]);
      if (index === -1) return { ok: false, stdout: '', stderr: 'plan missing' };
      if (schemes[index].guid === active) {
        return { ok: false, stdout: '', stderr: 'cannot delete active plan' };
      }
      schemes.splice(index, 1);
      return { ok: true, stdout: '', stderr: '' };
    }

    return { ok: false, stdout: '', stderr: 'unknown action' };
  };

  return {
    runner,
    commands,
    schemes,
    getActive: () => active,
  };
}

test('parses active plans and localized lists by GUID', () => {
  const parsed = parseSchemes(
    'Power Scheme GUID: 381B4222-F694-41F0-9685-FF5BB260DF2E  (Equilibrado)\r\n' +
      'Power Scheme GUID: e9a42b02-d5df-448d-aa00-03f14749eb61  (Máximo rendimiento) *\r\n'
  );
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0], {
    guid: BALANCED.guid,
    name: 'Equilibrado',
  });
  assert.equal(parsed[1].guid, ULTIMATE_TEMPLATE_GUID);
  assert.equal(parsed[1].name, 'Máximo rendimiento');
});

test('detects the template plan and activates and restores without deleting existing plans', async () => {
  const root = sandbox('ultimate-template');
  const statePath = path.join(root, 'ultimate-performance-backup.json');
  const harness = makeHarness({ withTemplate: true });

  const initial = await readUltimatePerformanceState({ statePath, runner: harness.runner });
  assert.equal(initial.isActive, false);
  assert.equal(initial.ultimate.guid, ULTIMATE_TEMPLATE_GUID);
  assert.equal(initial.backup.available, false);

  await assert.rejects(
    () => applyUltimatePerformance({ statePath, runner: harness.runner, isAdmin: false }),
    /Administrator/
  );

  const applied = await applyUltimatePerformance({
    statePath,
    runner: harness.runner,
    isAdmin: true,
  });
  assert.equal(applied.applied, true);
  assert.equal(applied.created, false);
  assert.equal(applied.isActive, true);
  assert.equal(applied.backup.previous.guid, BALANCED.guid);
  assert.equal(applied.backup.created, null);
  assert.equal(harness.getActive(), ULTIMATE_TEMPLATE_GUID);

  await assert.rejects(
    () => applyUltimatePerformance({ statePath, runner: harness.runner, isAdmin: true }),
    /already exists/
  );

  const restored = await restoreUltimatePerformance({
    statePath,
    runner: harness.runner,
    isAdmin: true,
  });
  assert.equal(restored.restored, true);
  assert.equal(restored.deleted, false);
  assert.equal(restored.active.guid, BALANCED.guid);
  assert.equal(restored.backup.available, false);
  assert.ok(harness.schemes.some((entry) => entry.guid === ULTIMATE_TEMPLATE_GUID));
});

test('creates a plan from the template and deletes it when restoring', async () => {
  const root = sandbox('ultimate-created');
  const statePath = path.join(root, 'ultimate-performance-backup.json');
  const harness = makeHarness();

  const applied = await applyUltimatePerformance({
    statePath,
    runner: harness.runner,
    isAdmin: true,
    now: new Date('2026-11-08T00:00:00.000Z'),
  });
  assert.equal(applied.applied, true);
  assert.equal(applied.created, true);
  assert.equal(applied.isActive, true);
  assert.equal(applied.ultimate.guid, CREATED.guid);
  assert.equal(applied.backup.created.guid, CREATED.guid);
  assert.equal(applied.backup.templateExisted, false);
  assert.equal(harness.getActive(), CREATED.guid);

  const restored = await restoreUltimatePerformance({
    statePath,
    runner: harness.runner,
    isAdmin: true,
  });
  assert.equal(restored.restored, true);
  assert.equal(restored.deleted, true);
  assert.equal(restored.deleteError, '');
  assert.equal(restored.active.guid, BALANCED.guid);
  assert.equal(harness.getActive(), BALANCED.guid);
  assert.ok(!harness.schemes.some((entry) => entry.guid === CREATED.guid));
  assert.equal(readUltimatePerformanceBackup(statePath).available, false);
});

test('does not create a backup if the plan is already active and requires admin to restore', async () => {
  const root = sandbox('ultimate-active');
  const statePath = path.join(root, 'ultimate-performance-backup.json');
  const harness = makeHarness({
    withTemplate: true,
    activeGuid: ULTIMATE_TEMPLATE_GUID,
  });

  const applied = await applyUltimatePerformance({
    statePath,
    runner: harness.runner,
    isAdmin: true,
  });
  assert.equal(applied.applied, false);
  assert.equal(applied.already, true);
  assert.equal(applied.created, false);
  assert.equal(applied.backup.available, false);
  assert.equal(readUltimatePerformanceBackup(statePath).available, false);

  await assert.rejects(
    () => restoreUltimatePerformance({ statePath, runner: harness.runner, isAdmin: false }),
    /Administrator/
  );
  await assert.rejects(
    () => restoreUltimatePerformance({ statePath, runner: harness.runner, isAdmin: true }),
    /No saved/
  );
});

const RESERVED_COMMANDS = ['/getactivescheme', '/list', '-duplicatescheme', '/setactive', '/delete'];

test('duplication command uses documented Windows template', async () => {
  const root = sandbox('ultimate-command');
  const statePath = path.join(root, 'ultimate-performance-backup.json');
  const harness = makeHarness();
  await applyUltimatePerformance({ statePath, runner: harness.runner, isAdmin: true });
  const duplicate = harness.commands.find((entry) => entry[1] === '-duplicatescheme');
  assert.ok(duplicate);
  assert.equal(duplicate[2], ULTIMATE_TEMPLATE_GUID);
  for (const entry of harness.commands) {
    if (entry[0] === 'powercfg') assert.ok(RESERVED_COMMANDS.includes(entry[1]));
  }
});
