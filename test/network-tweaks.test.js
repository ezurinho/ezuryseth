'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  BACKUP_VERSION,
  applyNetworkTweaks,
  parseNetworkState,
  restoreNetworkTweaks,
} = require('../src/network-tweaks');

const sandboxes = [];

function sandbox(name) {
  const dir = fs.mkdtempSync(path.join(__dirname, `.tmp-${name}-`));
  sandboxes.push(dir);
  return dir;
}

test.after(() => {
  for (const dir of sandboxes) fs.rmSync(dir, { recursive: true, force: true });
});

function makeRunner(
  commands,
  { capture = 'TCP|Restricted|Disabled\r\nPOWER|PCI\\VEN_1|Ethernet 4|1\r\n', fail = () => false } = {}
) {
  return async (command, args = []) => {
    const line = [command, ...args].join(' ');
    commands.push(line);
    if (fail(line)) return { ok: false, stdout: '', stderr: 'denied' };
    if (command === 'powershell.exe') {
      if (line.includes('AutoTuningLevelLocal')) return { ok: true, stdout: capture, stderr: '' };
      if (line.includes('RESTORED|1')) return { ok: true, stdout: 'RESTORED|1\r\n', stderr: '' };
      if (line.includes('MSPower_DeviceEnable')) {
        return { ok: true, stdout: 'ADAPTERS|1|Ethernet 4\r\n', stderr: '' };
      }
    }
    return { ok: true, stdout: '', stderr: '' };
  };
}

test('network tune-up saves the previous values and restores them', async () => {
  const root = sandbox('network-tweaks');
  const statePath = path.join(root, 'network-tweaks-backup.json');
  const commands = [];
  const runner = makeRunner(commands);

  const applied = await applyNetworkTweaks({
    isAdmin: true,
    skip: false,
    statePath,
    runner,
    now: new Date('2026-12-22T00:00:00.000Z'),
  });

  assert.deepEqual(applied.applied.sort(), ['adapter-power', 'autotuning', 'dns', 'rss']);
  assert.equal(applied.backup.available, true);
  assert.equal(applied.backup.autotuning, 'restricted');
  assert.equal(applied.backup.rss, 'disabled');
  assert.equal(applied.backup.adapterCount, 1);
  assert.ok(commands.some((line) => line.includes('autotuninglevel=normal')));
  assert.ok(commands.some((line) => line.includes('rss=enabled')));
  assert.ok(fs.existsSync(statePath));

  const saved = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.equal(saved.version, BACKUP_VERSION);
  assert.equal(saved.createdAt, '2026-12-22T00:00:00.000Z');
  assert.equal(saved.autotuning, 'restricted');
  assert.equal(saved.rss, 'disabled');
  assert.deepEqual(saved.adapters, [
    { instanceName: 'PCI\\VEN_1', name: 'Ethernet 4', enable: true },
  ]);

  const restored = await restoreNetworkTweaks({ isAdmin: true, statePath, runner });
  assert.equal(restored.restored, 3);
  assert.deepEqual(restored.failed, []);
  assert.equal(restored.backup.available, false);
  assert.equal(fs.existsSync(statePath), false);
  assert.ok(commands.some((line) => line.includes('autotuninglevel=restricted')));
  assert.ok(commands.some((line) => line.includes('rss=disabled')));
  assert.ok(commands.some((line) => line.includes('Enable = $true')));
  assert.ok(commands.some((line) => line.includes("$target = 'PCI\\VEN_1'")));
});

test('a failed capture leaves the TCP and adapter settings untouched', async () => {
  const root = sandbox('network-capture-fail');
  const statePath = path.join(root, 'network-tweaks-backup.json');
  const commands = [];
  const runner = makeRunner(commands, { capture: '' });

  const result = await applyNetworkTweaks({ isAdmin: true, skip: false, statePath, runner });

  assert.deepEqual(result.applied, ['dns']);
  assert.equal(result.backup.available, false);
  assert.equal(fs.existsSync(statePath), false);
  assert.ok(!commands.some((line) => line.includes('autotuninglevel=normal')));
  assert.ok(!commands.some((line) => line.includes('rss=enabled')));
  assert.ok(!commands.some((line) => line.includes('ADAPTERS')));
  assert.equal(result.steps.find((step) => step.id === 'network-autotuning').status, 'warn');
  assert.equal(result.steps.find((step) => step.id === 'network-rss').status, 'warn');
  assert.equal(result.steps.find((step) => step.id === 'network-adapter').status, 'info');
});

test('a second pass keeps the first saved values for restore', async () => {
  const root = sandbox('network-keep-backup');
  const statePath = path.join(root, 'network-tweaks-backup.json');
  await applyNetworkTweaks({
    isAdmin: true,
    skip: false,
    statePath,
    runner: makeRunner([]),
  });
  await applyNetworkTweaks({
    isAdmin: true,
    skip: false,
    statePath,
    runner: makeRunner([], {
      capture: 'TCP|Normal|Enabled\r\nPOWER|PCI\\VEN_1|Ethernet 4|0\r\n',
    }),
  });

  const saved = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.equal(saved.autotuning, 'restricted');
  assert.equal(saved.rss, 'disabled');
  assert.equal(saved.adapters[0].enable, true);
});

test('a later tune-up extends the backup for new adapters and missing values', async () => {
  const root = sandbox('network-extend-backup');
  const statePath = path.join(root, 'network-tweaks-backup.json');
  const firstCommands = [];
  const first = await applyNetworkTweaks({
    isAdmin: true,
    skip: false,
    statePath,
    runner: makeRunner(firstCommands, {
      capture: 'TCP||Enabled\r\nPOWER|PCI\\VEN_1|Ethernet 4|1\r\n',
    }),
  });
  assert.ok(!first.applied.includes('autotuning'));
  assert.equal(first.backup.autotuning, null);
  assert.equal(first.backup.adapterCount, 1);

  const secondCommands = [];
  const second = await applyNetworkTweaks({
    isAdmin: true,
    skip: false,
    statePath,
    runner: makeRunner(secondCommands, {
      capture:
        'TCP|Restricted|Enabled\r\nPOWER|PCI\\VEN_1|Ethernet 4|1\r\nPOWER|PCI\\VEN_2|Wi-Fi|0\r\n',
    }),
  });
  assert.ok(second.applied.includes('autotuning'));
  assert.equal(second.backup.autotuning, 'restricted');
  assert.equal(second.backup.adapterCount, 2);

  const saved = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.equal(saved.autotuning, 'restricted');
  assert.deepEqual(
    saved.adapters.map((entry) => entry.instanceName),
    ['PCI\\VEN_1', 'PCI\\VEN_2']
  );
  assert.equal(saved.adapters[1].enable, false);
  const applyLine = secondCommands.find(
    (line) => line.includes('MSPower_DeviceEnable') && !line.includes('AutoTuningLevelLocal')
  );
  assert.ok(applyLine.includes("$targets = @('PCI\\VEN_1', 'PCI\\VEN_2')"), applyLine);

  const restoreCommands = [];
  const restored = await restoreNetworkTweaks({
    isAdmin: true,
    statePath,
    runner: makeRunner(restoreCommands),
  });
  assert.equal(restored.restored, 4);
  assert.deepEqual(restored.failed, []);
  assert.ok(restoreCommands.some((line) => line.includes('autotuninglevel=restricted')));
  assert.ok(
    restoreCommands.some(
      (line) => line.includes("$target = 'PCI\\VEN_2'") && line.includes('Enable = $false')
    )
  );
});

test('restore needs admin and a backup, and keeps the backup on failure', async () => {
  const root = sandbox('network-restore-fail');
  const statePath = path.join(root, 'network-tweaks-backup.json');
  await assert.rejects(
    () => restoreNetworkTweaks({ isAdmin: true, statePath: '' }),
    /backup path is required/
  );
  await assert.rejects(
    () => restoreNetworkTweaks({ isAdmin: false, statePath }),
    /Administrator rights/
  );
  await assert.rejects(
    () => restoreNetworkTweaks({ isAdmin: true, statePath }),
    /No saved network backup/
  );

  await applyNetworkTweaks({
    isAdmin: true,
    skip: false,
    statePath,
    runner: makeRunner([]),
  });
  const failing = makeRunner([], {
    fail: (line) => line.includes('autotuninglevel=restricted'),
  });
  const restored = await restoreNetworkTweaks({ isAdmin: true, statePath, runner: failing });
  assert.equal(restored.restored, 2);
  assert.deepEqual(restored.failed, ['TCP autotuning']);
  assert.equal(restored.backup.available, true);
  assert.equal(fs.existsSync(statePath), true);
});

test('parses captured TCP and adapter values and ignores noise', () => {
  const state = parseNetworkState(
    [
      'WARNING: something',
      'TCP|HighlyRestricted|Enabled',
      'POWER|PCI\\VEN_1|Ethernet 4|0',
      'POWER|bad|line',
      'POWER|PCI\\VEN_2|Wi-Fi|1',
    ].join('\r\n')
  );
  assert.equal(state.autotuning, 'highlyrestricted');
  assert.equal(state.rss, 'enabled');
  assert.deepEqual(state.adapters, [
    { instanceName: 'PCI\\VEN_1', name: 'Ethernet 4', enable: false },
    { instanceName: 'PCI\\VEN_2', name: 'Wi-Fi', enable: true },
  ]);
});

test('network tune-up restore is wired through main, preload and the page', () => {
  const root = path.resolve(__dirname, '..');
  const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
  const main = read('main.js');
  const preload = read('preload.js');
  const html = read('renderer/index.html');
  const advanced = read('renderer/advanced.js');
  assert.match(main, /handle\('network:tweaks-restore'/);
  assert.match(main, /networkTweaksBackupPath\(\)/);
  assert.match(preload, /restoreNetworkTweaks: \(\) => invoke\('network:tweaks-restore'\)/);
  assert.ok(html.includes('id="networkTweaksRestore"'));
  assert.match(advanced, /els\.networkTweaksRestore/);
});
