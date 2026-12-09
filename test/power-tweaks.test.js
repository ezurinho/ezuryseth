'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  POWER_TARGETS,
  applyPowerTweaks,
  parseActiveScheme,
  parsePowerQuery,
  readPowerBackup,
  readPowerTweaksState,
  restorePowerTweaks,
} = require('../src/power-tweaks');

const SCHEME = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
const OTHER_SCHEME = '381b4222-f694-41f0-9685-ff5bb260df2e';
const sandboxes = [];

function sandbox(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ezuryseth-${name}-`));
  sandboxes.push(dir);
  return dir;
}

test.after(() => {
  for (const dir of sandboxes) fs.rmSync(dir, { recursive: true, force: true });
});

function makeHarness(initial = {}) {
  const values = {
    'usb-selective-suspend': { ac: 1, dc: 1 },
    'pcie-link-state': { ac: 2, dc: 2 },
    ...initial,
  };
  let active = SCHEME;
  const commands = [];

  const runner = async (command, args) => {
    commands.push([command, ...args]);
    if (command !== 'powercfg') return { ok: false, stdout: '', stderr: 'wrong command' };

    const action = args[0];
    if (action === '/getactivescheme') {
      return {
        ok: true,
        stdout: `Esquema de energía actual: ${active}  (Plan de prueba)\r\n`,
        stderr: '',
      };
    }

    if (action === '/query') {
      const target = POWER_TARGETS.find(
        (entry) => entry.subgroup === args[2] && entry.setting === args[3]
      );
      if (!target) return { ok: false, stdout: '', stderr: 'unknown setting' };
      const value = values[target.id];
      const hex = (number) => `0x${number.toString(16).padStart(8, '0')}`;
      return {
        ok: true,
        stdout: [
          `Power Scheme GUID: ${active}  (Plan de prueba)`,
          `  Subgroup GUID: ${target.subgroup}`,
          `    Power Setting GUID: ${target.setting}  (${target.title})`,
          '      Possible Setting Index: 000',
          '      Possible Setting Friendly Name: Off',
          `    Índice actual de energía de CA: ${hex(value.ac)}`,
          `    Índice actual de energía de CC: ${hex(value.dc)}`,
          '',
        ].join('\r\n'),
        stderr: '',
      };
    }

    if (action === '/setacvalueindex' || action === '/setdcvalueindex') {
      const target = POWER_TARGETS.find(
        (entry) => entry.subgroup === args[2] && entry.setting === args[3]
      );
      if (!target) return { ok: false, stdout: '', stderr: 'unknown setting' };
      values[target.id][action === '/setacvalueindex' ? 'ac' : 'dc'] = Number(args[4]);
      return { ok: true, stdout: '', stderr: '' };
    }

    if (action === '/setactive') {
      active = args[1];
      return { ok: true, stdout: '', stderr: '' };
    }

    return { ok: false, stdout: '', stderr: 'unknown action' };
  };

  return {
    runner,
    values,
    commands,
    getActive: () => active,
    setActive: (guid) => {
      active = guid;
    },
  };
}

test('reads USB and PCIe indexes without depending on the Windows language', async () => {
  assert.equal(parseActiveScheme(`Esquema de energía actual: ${SCHEME} (Plan de prueba)`).guid, SCHEME);
  assert.deepEqual(
    parsePowerQuery(
      'Índice actual de energía de CA: 0x00000001\r\nÍndice actual de energía de CC: 0x00000002'
    ),
    { ac: 1, dc: 2 }
  );
  assert.throws(() => parsePowerQuery('sin valores'), /readable/);
  assert.throws(() => parseActiveScheme('sin GUID'), /readable/);

  const { runner } = makeHarness();
  const state = await readPowerTweaksState({ runner });
  assert.equal(state.available, true);
  assert.equal(state.scheme.guid, SCHEME);
  assert.equal(state.items.length, 2);
  assert.equal(state.items[0].title, 'USB selective suspend');
  assert.equal(state.items[0].value, 'AC Enabled · DC Enabled');
  assert.equal(state.items[1].value, 'AC Maximum · DC Maximum');
});

test('applies USB/PCIe with backup and restores original indexes', async () => {
  const root = sandbox('power');
  const statePath = path.join(root, 'power-backup.json');
  const { runner, values } = makeHarness();

  await assert.rejects(
    () => applyPowerTweaks({ statePath, runner, isAdmin: false }),
    /Administrator/
  );
  assert.equal(readPowerBackup(statePath).available, false);

  const applied = await applyPowerTweaks({ statePath, runner, isAdmin: true });
  assert.deepEqual(applied.changed.sort(), ['pcie-link-state', 'usb-selective-suspend']);
  assert.deepEqual(applied.failed, []);
  assert.equal(applied.backup.available, true);
  assert.equal(applied.backup.count, 2);
  assert.equal(applied.backup.scheme.guid, SCHEME);
  assert.equal(values['usb-selective-suspend'].ac, 0);
  assert.equal(values['usb-selective-suspend'].dc, 0);
  assert.equal(values['pcie-link-state'].ac, 0);
  assert.equal(values['pcie-link-state'].dc, 0);

  const backup = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.deepEqual(
    backup.entries.map((entry) => entry.id).sort(),
    ['pcie-link-state', 'usb-selective-suspend']
  );
  assert.equal(backup.entries.find((entry) => entry.id === 'usb-selective-suspend').dc, 1);
  assert.equal(backup.entries.find((entry) => entry.id === 'pcie-link-state').ac, 2);

  await assert.rejects(
    () => applyPowerTweaks({ statePath, runner, isAdmin: true }),
    /already exists/
  );

  const restored = await restorePowerTweaks({ statePath, runner, isAdmin: true });
  assert.equal(restored.restored, 2);
  assert.deepEqual(restored.failed, []);
  assert.equal(restored.backup.available, false);
  assert.equal(values['usb-selective-suspend'].ac, 1);
  assert.equal(values['usb-selective-suspend'].dc, 1);
  assert.equal(values['pcie-link-state'].ac, 2);
  assert.equal(values['pcie-link-state'].dc, 2);
});

test('restores to the active plan if the user changed plans', async () => {
  const root = sandbox('power-scheme');
  const statePath = path.join(root, 'power-backup.json');
  const harness = makeHarness();
  await applyPowerTweaks({ statePath, runner: harness.runner, isAdmin: true });

  harness.setActive(OTHER_SCHEME);
  const restored = await restorePowerTweaks({ statePath, runner: harness.runner, isAdmin: true });

  assert.equal(restored.schemeChanged, true);
  assert.equal(restored.scheme.guid, OTHER_SCHEME);
  assert.equal(restored.restored, 2);
  assert.ok(
    harness.commands.some(
      (entry) => entry[0] === 'powercfg' && entry[1] === '/setacvalueindex' && entry[2] === OTHER_SCHEME
    )
  );
  assert.ok(
    harness.commands.some(
      (entry) => entry[0] === 'powercfg' && entry[1] === '/setactive' && entry[2] === OTHER_SCHEME
    )
  );
});

test('rejects an unreadable backup and does not restore without an administrator', async () => {
  const root = sandbox('power-invalid');
  const statePath = path.join(root, 'power-backup.json');
  fs.writeFileSync(statePath, '{"version":1}', 'utf8');
  const { runner } = makeHarness();

  await assert.rejects(
    () => restorePowerTweaks({ statePath, runner, isAdmin: false }),
    /Administrator/
  );
  await assert.rejects(
    () => restorePowerTweaks({ statePath, runner, isAdmin: true }),
    /No saved/
  );
});
