'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const {
  purgeDirectory,
  formatBytes,
  getCleanTargetGroups,
  clearShaderCaches,
  runOptimization,
} = require('../src/optimizer');
const { parseUpdateFeedUrl, downloadPercent } = require('../src/update-feed');
const { measureConnection, parseConnectionOutput, parsePingOutput } = require('../src/latency');
const {
  applySystemTweaks,
  buildRegistryArguments,
  DEFAULT_TWEAKS,
  mergeDirectXGlobalSettings,
  REGISTRY_TWEAKS,
} = require('../src/system-tweaks');
const { buildTrimScript, optimizeMemory, parseTrimResult } = require('../src/memory-optimizer');
const { AutoOptimizer } = require('../src/auto-optimizer');
const { ADAPTER_POWER_SCRIPT, applyNetworkTweaks } = require('../src/network-tweaks');
const {
  applyDnsProvider,
  benchmarkDns,
  parseDnsBenchmark,
  readDnsBackup,
  restoreDns,
} = require('../src/dns-resolver');
const { parseStorageVolumes, trimStorageVolumes } = require('../src/storage-optimize');
const { AUDIT_SCRIPT, buildAuditItems, parseAuditOutput } = require('../src/system-audit');
const {
  archiveSnapshotFile,
  captureSystemSnapshot,
  clearSnapshot,
  ensureSnapshotFile,
  inspectSnapshot,
  readSnapshot,
  restoreSystemSnapshot,
  runWithSnapshotGate,
  snapshotStateSummary,
  snapshotSummary,
  writeSnapshot,
} = require('../src/windows-rollback');
const Store = require('../src/store');
const { createOperationLock } = require('../src/operation-lock');
const { publishLocal } = require('../scripts/publish-local');
const { verifyReleaseArtifacts } = require('../scripts/verify-release');
const { releaseExecutables } = require('../scripts/verify-signature');

const sandboxes = [];

function sandbox(name) {
  const dir = fs.mkdtempSync(path.join(__dirname, `.tmp-${name}-`));
  sandboxes.push(dir);
  return dir;
}

function writeReleaseFixture(root, { mismatch = false, publisher = 'CN=Ezuryseth' } = {}) {
  const version = '1.10.0';
  const setupName = `Ezuryseth-Setup-${version}.exe`;
  const dist = path.join(root, 'dist');
  const resources = path.join(dist, 'win-unpacked', 'resources');
  fs.mkdirSync(resources, { recursive: true });

  const setup = Buffer.from('signed-installer-fixture');
  fs.writeFileSync(path.join(dist, setupName), setup);
  fs.writeFileSync(path.join(dist, `${setupName}.blockmap`), 'blockmap');
  fs.writeFileSync(path.join(dist, `Ezuryseth-Portable-${version}.exe`), 'portable');

  const hash = crypto.createHash('sha512').update(setup).digest('base64');
  const recorded = mismatch ? `${hash.slice(0, -4)}AAAA` : hash;
  fs.writeFileSync(
    path.join(dist, 'latest.yml'),
    [
      `version: ${version}`,
      'files:',
      `  - url: ${setupName}`,
      `    sha512: ${recorded}`,
      `    size: ${setup.length}`,
      `path: ${setupName}`,
      `sha512: ${recorded}`,
      "releaseDate: '2026-11-08T00:00:00.000Z'",
    ].join(String.fromCharCode(10)),
  );

  const appUpdate = [
    'provider: generic',
    'url: https://updates.example.com/ezuryseth',
    'updaterCacheDirName: ezuryseth-updater',
  ];
  if (publisher) appUpdate.push(`publisherName: ${publisher}`);
  fs.writeFileSync(path.join(resources, 'app-update.yml'), appUpdate.join('\n'));

  return dist;
}

test.after(() => {
  for (const dir of sandboxes) fs.rmSync(dir, { recursive: true, force: true });
});

test('purges a folder recursively and counts bytes', async () => {
  const root = sandbox('clean');
  fs.mkdirSync(path.join(root, 'nested', 'deeper'), { recursive: true });
  fs.writeFileSync(path.join(root, 'a.tmp'), Buffer.alloc(2048));
  fs.writeFileSync(path.join(root, 'nested', 'b.log'), Buffer.alloc(1024));
  fs.writeFileSync(path.join(root, 'nested', 'deeper', 'c.bin'), Buffer.alloc(512));

  const stats = { deleted: 0, bytes: 0, failed: 0, timedOut: false };
  await purgeDirectory(root, stats, Date.now() + 10000);

  assert.equal(stats.deleted, 3);
  assert.equal(stats.bytes, 3584);
  assert.equal(stats.folders, 2);
  assert.deepEqual(fs.readdirSync(root), []);
  assert.equal(formatBytes(1536), '2 KB');
  assert.equal(formatBytes(10.5), '11 B');
  assert.equal(formatBytes(1.3 * 1024 ** 3), '1 GB');
  assert.equal(formatBytes(1023.6 * 1024 ** 2), '1 GB');
  assert.equal(formatBytes(1023.6 * 1024 ** 3), '1 TB');
  assert.equal(formatBytes(1024 ** 4 - 1), '1 TB');
});

test('a tree past the walk cap still counts every file it removes', async () => {
  const root = sandbox('deep');
  let current = root;
  for (let level = 0; level < 22; level += 1) {
    current = path.join(current, `level-${level}`);
    fs.mkdirSync(current);
  }
  fs.writeFileSync(path.join(current, 'deep.log'), Buffer.alloc(4096));

  const stats = { deleted: 0, bytes: 0, failed: 0, folders: 0, timedOut: false };
  await purgeDirectory(root, stats, Date.now() + 10000);

  // The cap used to remove the whole subtree and report it as one file.
  assert.equal(stats.deleted, 1);
  assert.equal(stats.bytes, 4096);
  assert.equal(stats.folders, 22);
  assert.deepEqual(fs.readdirSync(root), []);
});

test('audit is honest about HAGS, HVCI and power plan', () => {
  const items = buildAuditItems({
    gameMode: 1,
    gameDvr: 1,
    appCapture: 0,
    hagsMode: 2,
    vbsStatus: 2,
    hvciRunning: false,
    windowedOptimizations: 0,
    vrrOptimizations: 0,
    powerPlan: 'Balanced',
  });
  const byId = Object.fromEntries(items.map((item) => [item.id, item]));

  assert.equal(byId['game-mode'].state, 'ok');
  assert.equal(byId.capture.value, 'Mixed');
  assert.equal(byId.hags.value, 'On');
  assert.equal(byId.hags.state, 'info', 'HAGS se informa, no se recomienda a ciegas');
  assert.equal(byId['memory-integrity'].state, 'warn');
  assert.match(byId['memory-integrity'].detail, /VBS is running/);
  assert.match(byId['memory-integrity'].detail, /never disables security features/);
  assert.equal(byId['windowed-optimizations'].state, 'warn');
  assert.equal(byId['power-plan'].value, 'Balanced');
  assert.equal(byId['pcie-link'].value, 'Unavailable', 'sin datos del driver el enlace se informa, no se inventa');
  assert.equal(byId['pcie-link'].state, 'info');
  assert.doesNotMatch(AUDIT_SCRIPT, /Set-ItemProperty|Remove-Item|New-Item|reg add/i);

  const flipOnly = buildAuditItems({
    windowedOptimizations: 1,
    vrrOptimizations: 0,
  }).find((item) => item.id === 'windowed-optimizations');
  assert.match(flipOnly.detail, /VRR optimization is off/);

  const optimized = buildAuditItems({
    windowedOptimizations: 1,
    vrrOptimizations: 1,
    powerPlan: 'High performance',
  }).find((item) => item.id === 'windowed-optimizations');
  assert.equal(optimized.state, 'ok');
  assert.match(optimized.detail, /VRR optimization is on/);

  const gen3 = buildAuditItems(
    {},
    { pcie: { gen: 3, genMax: 3, width: 8, widthMax: 8 } }
  ).find((item) => item.id === 'pcie-link');
  assert.equal(gen3.value, 'Gen3 x8');
  assert.equal(gen3.state, 'info', 'un techo de plataforma no es un fallo del usuario');
  assert.match(gen3.detail, /cannot raise it/);
  assert.match(gen3.detail, /half the bandwidth/);

  const gen4 = buildAuditItems(
    {},
    { pcie: { gen: 4, genMax: 4, width: 16, widthMax: 16 } }
  ).find((item) => item.id === 'pcie-link');
  assert.equal(gen4.value, 'Gen4 x16');
  assert.equal(gen4.state, 'ok');
});

test('parses PowerShell output even if it includes noise', () => {
  const parsed = parseAuditOutput(
    '\uFEFFnoise\r\n{"gameMode":1,"gameDvr":0,"appCapture":0,"hagsMode":2,"vbsStatus":2,"hvciRunning":true,"windowedOptimizations":1,"vrrOptimizations":1,"powerPlan":"High performance"}\r\n'
  );

  assert.deepEqual(parsed, {
    gameMode: 1,
    gameDvr: 0,
    appCapture: 0,
    hagsMode: 2,
    vbsStatus: 2,
    hvciRunning: true,
    windowedOptimizations: 1,
    vrrOptimizations: 1,
    powerPlan: 'High performance',
  });
  assert.throws(() => parseAuditOutput('no json here'), /readable/);
});

test('captures a snapshot of the HKCU values and the power plan', async () => {
  const commands = [];
  const snapshot = await captureSystemSnapshot({
    now: new Date('2026-11-08T00:00:00.000Z'),
    runner: async (command, args) => {
      commands.push([command, ...args].join(' '));
      if (command === 'reg') {
        const name = args[3];
        const type = name === 'MouseSpeed' ? 'REG_SZ' : 'REG_DWORD';
        const data = type === 'REG_SZ' ? '1' : '0x1';
        return {
          ok: true,
          stdout: `HKEY_CURRENT_USER\\Control Panel\\Mouse\r\n    ${name}    ${type}    ${data}\r\n`,
          stderr: '',
        };
      }
      if (command === 'powercfg') {
        return {
          ok: true,
          stdout: 'Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)',
          stderr: '',
        };
      }
      return { ok: false, stdout: '', stderr: '' };
    },
  });

  assert.equal(snapshot.registry.length, DEFAULT_TWEAKS.length);
  assert.equal(snapshot.registry[0].exists, true);
  assert.equal(snapshot.registry[0].data, '0x1');
  assert.equal(snapshot.powerPlan, '381b4222-f694-41f0-9685-ff5bb260df2e');
  assert.equal(snapshot.createdAt, '2026-11-08T00:00:00.000Z');
  assert.equal(commands.filter((line) => line.startsWith('reg query')).length, DEFAULT_TWEAKS.length);
});

test('restores existing values, eliminates missing ones and returns the plan', async () => {
  const gameMode = REGISTRY_TWEAKS.find((tweak) => tweak.id === 'game-mode');
  const appCapture = REGISTRY_TWEAKS.find((tweak) => tweak.id === 'app-capture');
  const snapshot = {
    version: 1,
    createdAt: '2026-11-08T00:00:00.000Z',
    powerPlan: '381b4222-f694-41f0-9685-ff5bb260df2e',
    registry: [
      {
        id: gameMode.id,
        key: gameMode.key,
        name: gameMode.name,
        exists: true,
        type: 'REG_DWORD',
        data: '0x0',
      },
      {
        id: appCapture.id,
        key: appCapture.key,
        name: appCapture.name,
        exists: false,
        type: 'REG_DWORD',
        data: null,
      },
    ],
  };
  const commands = [];
  const result = await restoreSystemSnapshot(snapshot, {
    runner: async (command, args) => {
      commands.push([command, ...args].join(' '));
      return { ok: true, stdout: '', stderr: '' };
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.registryRestored, 1);
  assert.equal(result.registryRemoved, 1);
  assert.equal(result.powerPlanRestored, true);
  assert.deepEqual(result.errors, []);
  assert.ok(
    commands.some((line) =>
      line.startsWith(`reg add ${gameMode.key} /v ${gameMode.name} /t REG_DWORD /d 0x0 /f`)
    )
  );
  assert.ok(
    commands.some((line) => line.startsWith(`reg delete ${appCapture.key} /v ${appCapture.name} /f`))
  );
  assert.ok(commands.some((line) => line === 'powercfg /setactive 381b4222-f694-41f0-9685-ff5bb260df2e'));
});

test('a value that is already absent is not a restore failure', async () => {
  const gameMode = REGISTRY_TWEAKS.find((tweak) => tweak.id === 'game-mode');
  const snapshot = {
    version: 1,
    createdAt: '2026-11-08T00:00:00.000Z',
    powerPlan: null,
    registry: [{
      id: gameMode.id,
      key: gameMode.key,
      name: gameMode.name,
      exists: false,
      type: 'REG_DWORD',
      data: null,
    }],
  };
  const result = await restoreSystemSnapshot(snapshot, {
    runner: async () => ({
      ok: false,
      stdout: '',
      stderr: 'ERROR: The system was unable to find the specified registry key or value.',
    }),
  });

  assert.equal(result.ok, true);
  assert.equal(result.registryRemoved, 0);
  assert.equal(result.registrySkipped, 1);
  assert.deepEqual(result.errors, []);
});

test('a removal Windows refuses is an error, not a silent skip', async () => {
  const gameMode = REGISTRY_TWEAKS.find((tweak) => tweak.id === 'game-mode');
  const snapshot = {
    version: 1,
    createdAt: '2026-11-08T00:00:00.000Z',
    powerPlan: null,
    registry: [{
      id: gameMode.id,
      key: gameMode.key,
      name: gameMode.name,
      exists: false,
      type: 'REG_DWORD',
      data: null,
    }],
  };
  const result = await restoreSystemSnapshot(snapshot, {
    runner: async () => ({ ok: false, stdout: '', stderr: 'Access is denied.' }),
  });

  // The value is still there. Reporting ok here deleted the snapshot in main.js.
  assert.equal(result.ok, false);
  assert.equal(result.registryRemoved, 0);
  assert.equal(result.registrySkipped, 1);
  assert.match(result.errors[0], /Could not remove/);
  assert.match(result.errors[0], /Access is denied/);
});

test('a refused power-plan restore is named, not swallowed', async () => {
  // powercfg /setactive returns 1 when the plan is gone; the snapshot must not
  // read as restored just because every registry value went back.
  const snapshot = {
    version: 1,
    createdAt: '2026-11-08T00:00:00.000Z',
    powerPlan: '381b4222-f694-41f0-9685-ff5bb260df2e',
    registry: [],
  };
  const result = await restoreSystemSnapshot(snapshot, {
    runner: async () => ({ ok: false, stdout: '', stderr: 'plan missing' }),
  });

  assert.equal(result.ok, false);
  assert.equal(result.powerPlanRestored, false);
  assert.match(result.errors[0], /power plan/i);
});

test('restores an HKLM value when elevated and passes the exact command', async () => {
  // The live test can only touch HKCU. This pins the HKLM command shape the
  // elevated run uses, with a fake runner and no registry change.
  const policy = REGISTRY_TWEAKS.find((tweak) => tweak.id === 'game-dvr-policy');
  const snapshot = {
    version: 1,
    createdAt: '2026-11-08T00:00:00.000Z',
    powerPlan: null,
    registry: [{
      id: policy.id,
      key: policy.key,
      name: policy.name,
      exists: true,
      type: 'REG_DWORD',
      data: '0x0',
    }],
  };
  const commands = [];
  const result = await restoreSystemSnapshot(snapshot, {
    isAdmin: true,
    runner: async (command, args) => {
      commands.push([command, ...args].join(' '));
      return { ok: true, stdout: '', stderr: '' };
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.registryRestored, 1);
  assert.ok(commands[0].startsWith(
    `reg add ${policy.key} /v ${policy.name} /t REG_DWORD /d 0x0 /f`
  ));
});

test('an HKLM write Windows refuses is an error, not a restored value', async () => {
  // Elevated is not the same as allowed: a policy can still deny the write.
  const policy = REGISTRY_TWEAKS.find((tweak) => tweak.id === 'game-dvr-policy');
  const snapshot = {
    version: 1,
    createdAt: '2026-11-08T00:00:00.000Z',
    powerPlan: null,
    registry: [{
      id: policy.id,
      key: policy.key,
      name: policy.name,
      exists: true,
      type: 'REG_DWORD',
      data: '0x0',
    }],
  };
  const commands = [];
  const result = await restoreSystemSnapshot(snapshot, {
    isAdmin: true,
    runner: async (command, args) => {
      commands.push([command, ...args].join(' '));
      return { ok: false, stdout: '', stderr: 'Access is denied.' };
    },
  });

  assert.equal(result.ok, false);
  assert.equal(result.registryRestored, 0);
  assert.equal(result.registrySkipped, 1);
  assert.match(result.errors[0], /Could not restore/);
  assert.equal(commands.length, 1, 'the refused write is not retried or followed');
});

test('an HKLM delete Windows refuses keeps the restore red', async () => {
  const policy = REGISTRY_TWEAKS.find((tweak) => tweak.id === 'game-dvr-policy');
  const snapshot = {
    version: 1,
    createdAt: '2026-11-08T00:00:00.000Z',
    powerPlan: null,
    registry: [{
      id: policy.id,
      key: policy.key,
      name: policy.name,
      exists: false,
      type: 'REG_DWORD',
      data: null,
    }],
  };
  const result = await restoreSystemSnapshot(snapshot, {
    isAdmin: true,
    runner: async () => ({ ok: false, stdout: '', stderr: 'Access is denied.' }),
  });

  assert.equal(result.ok, false);
  assert.equal(result.registryRemoved, 0);
  assert.equal(result.registrySkipped, 1);
  assert.match(result.errors[0], /Could not remove/);
});

test('a saved power plan that is not a GUID is named and never run', async () => {
  const snapshot = {
    version: 1,
    createdAt: '2026-11-08T00:00:00.000Z',
    powerPlan: 'balanced',
    registry: [],
  };
  const commands = [];
  const result = await restoreSystemSnapshot(snapshot, {
    runner: async (command, args) => {
      commands.push([command, ...args].join(' '));
      return { ok: true, stdout: '', stderr: '' };
    },
  });

  assert.equal(result.ok, false);
  assert.equal(result.powerPlanRestored, false);
  assert.match(result.errors[0], /power plan is invalid/);
  assert.deepEqual(commands, []);
});

test('a system-wide snapshot is refused without elevation before any change', async () => {
  const policy = REGISTRY_TWEAKS.find((tweak) => tweak.id === 'game-dvr-policy');
  const snapshot = {
    version: 1,
    createdAt: '2026-11-08T00:00:00.000Z',
    powerPlan: null,
    registry: [{
      id: policy.id,
      key: policy.key,
      name: policy.name,
      exists: true,
      type: 'REG_DWORD',
      data: '0x0',
    }],
  };
  const commands = [];
  await assert.rejects(
    restoreSystemSnapshot(snapshot, {
      isAdmin: false,
      runner: async (command, args) => {
        commands.push([command, ...args].join(' '));
        return { ok: true, stdout: '', stderr: '' };
      },
    }),
    /Administrator rights are required/
  );
  assert.deepEqual(commands, [], 'nothing ran before the refusal');
});

test('saves, summarizes and deletes the rollback snapshot', () => {
  const root = sandbox('rollback');
  const file = path.join(root, 'windows-rollback.json');
  const snapshot = {
    version: 1,
    createdAt: '2026-11-08T00:00:00.000Z',
    powerPlan: null,
    registry: [
      {
        id: 'game-mode',
        key: 'HKCU\\Software\\Microsoft\\GameBar',
        name: 'AutoGameModeEnabled',
        exists: false,
        type: 'REG_DWORD',
        data: null,
      },
    ],
  };

  assert.equal(readSnapshot(file), null);
  writeSnapshot(file, snapshot);
  assert.equal(readSnapshot(file).registry.length, 1);
  assert.deepEqual(snapshotSummary(readSnapshot(file)), {
    available: true,
    createdAt: '2026-11-08T00:00:00.000Z',
    registryCount: 1,
    powerPlan: null,
  });
  assert.equal(clearSnapshot(file), true);
  assert.equal(readSnapshot(file), null);
  assert.equal(clearSnapshot(file), false);
});

test('preserves a corrupt snapshot and blocks optimization', async () => {
  const root = sandbox('rollback-corrupt');
  const file = path.join(root, 'windows-rollback.json');
  const corrupt = '{"version":1,"registry":[';
  fs.writeFileSync(file, corrupt, 'utf8');
  let captured = false;

  await assert.rejects(
    ensureSnapshotFile(file, {
      capture: async () => {
        captured = true;
        return {};
      },
      write: () => {
        throw new Error('write should not run for a corrupt snapshot');
      },
    }),
    (error) => {
      assert.match(error.message, /not valid JSON/);
      assert.match(error.message, /left untouched/);
      return true;
    }
  );

  assert.equal(captured, false);
  assert.equal(fs.readFileSync(file, 'utf8'), corrupt);
  assert.deepEqual(snapshotStateSummary(file), {
    available: false,
    corrupt: true,
    reason: 'The Windows rollback snapshot is not valid JSON.',
  });
});

test('archives a corrupt snapshot without deleting its contents', () => {
  const root = sandbox('rollback-archive');
  const file = path.join(root, 'windows-rollback.json');
  const corrupt = '{"version":1,"registry":[';
  fs.writeFileSync(file, corrupt, 'utf8');

  const result = archiveSnapshotFile(file, {
    now: new Date('2026-11-09T12:34:56.789Z'),
  });

  assert.equal(result.archived, true);
  assert.equal(
    result.fileName,
    'windows-rollback.corrupt-2026-11-09T12-34-56-789Z.json'
  );
  assert.equal(inspectSnapshot(file).status, 'missing');
  assert.equal(fs.readFileSync(path.join(root, result.fileName), 'utf8'), corrupt);
});

test('does not archive a valid snapshot', () => {
  const root = sandbox('rollback-archive-valid');
  const file = path.join(root, 'windows-rollback.json');
  writeSnapshot(file, {
    version: 1,
    createdAt: '2026-11-09T00:00:00.000Z',
    powerPlan: null,
    registry: [],
  });

  assert.throws(() => archiveSnapshotFile(file), /Only an unreadable/);
  assert.equal(inspectSnapshot(file).status, 'ready');
});

test('serializes optimization and rollback in the main process', async () => {
  const lock = createOperationLock();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const optimization = lock.run('an optimization', async () => {
    await gate;
    return 'optimized';
  });
  let rollbackRan = false;

  await assert.rejects(
    lock.run('a Windows rollback', async () => {
      rollbackRan = true;
      return 'restored';
    }),
    /Wait for an optimization to finish before starting a Windows rollback/
  );
  assert.equal(rollbackRan, false);
  assert.equal(lock.active, 'an optimization');
  release();
  assert.equal(await optimization, 'optimized');
  assert.equal(lock.active, null);
});

test('releases the operations lock if the action fails', async () => {
  const lock = createOperationLock();

  await assert.rejects(
    lock.run('a Windows rollback', async () => {
      throw new Error('restore failed');
    }),
    /restore failed/
  );
  assert.equal(await lock.run('an optimization', async () => 'optimized'), 'optimized');
  assert.equal(lock.active, null);
});

test('aborts before optimizing if unable to save Windows snapshot', async () => {
  let optimized = false;
  const failure = new Error('protected snapshot folder');

  await assert.rejects(
    runWithSnapshotGate({
      ensureSnapshot: async () => {
        throw failure;
      },
      run: async () => {
        optimized = true;
      },
    }),
    (error) => {
      assert.match(error.message, /stopped before changing anything/);
      assert.match(error.message, /protected snapshot folder/);
      assert.equal(error.cause, failure);
      return true;
    }
  );
  assert.equal(optimized, false);
});

test('optimizes only after saving Windows snapshot', async () => {
  const order = [];
  const result = await runWithSnapshotGate({
    ensureSnapshot: async () => order.push('snapshot'),
    run: async () => {
      order.push('optimize');
      return 'report';
    },
  });

  assert.equal(result, 'report');
  assert.deepEqual(order, ['snapshot', 'optimize']);
});

test('normal cleanup preserves shaders and repair is explicit', () => {
  assert.deepEqual(
    getCleanTargetGroups().map((group) => group.id),
    ['temp', 'browsers'],
    'the one-click flow does not delete shader caches or browser profiles'
  );
  assert.deepEqual(
    getCleanTargetGroups({ includeShaderCaches: true }).map((group) => group.id),
    ['temp', 'shader', 'browsers']
  );
});

test('shader repair deletes only the requested group', async () => {
  const root = sandbox('shader');
  fs.writeFileSync(path.join(root, 'cache.bin'), Buffer.alloc(4096));

  const result = await clearShaderCaches({
    groups: [
      {
        id: 'shader',
        title: 'Shader and GPU caches',
        targets: [{ label: 'Test cache', dir: root, requiresAdmin: false }],
      },
    ],
  });

  assert.equal(result.deletedFiles, 1);
  assert.equal(result.freedBytes, 4096);
  assert.equal(result.scannedTargets, 1);
  assert.deepEqual(fs.readdirSync(root), []);
});

test('a shader cache target that is a symlink is not followed', async () => {
  const root = sandbox('shader-link');
  const real = path.join(root, 'real');
  const link = path.join(root, 'link');
  fs.mkdirSync(real, { recursive: true });
  fs.writeFileSync(path.join(real, 'keep.bin'), Buffer.alloc(2048));
  fs.symlinkSync(real, link, process.platform === 'win32' ? 'junction' : 'dir');

  const result = await clearShaderCaches({
    groups: [
      {
        id: 'shader',
        title: 'Shader and GPU caches',
        targets: [{ label: 'Linked cache', dir: link, requiresAdmin: false }],
      },
    ],
  });

  assert.equal(result.scannedTargets, 0);
  assert.equal(result.deletedFiles, 0);
  assert.equal(fs.existsSync(path.join(real, 'keep.bin')), true);
});

test('the download percentage never reads 100 before the file is ready', () => {
  // electron-updater can report 99.6 while the file is still arriving. Rounding
  // that to 100 made the window say "Downloading the update… 100%" and look stuck.
  assert.equal(downloadPercent(0.4), 0);
  assert.equal(downloadPercent(42.9), 42);
  assert.equal(downloadPercent(99.6), 99);
  assert.equal(downloadPercent(100), 99);
  assert.equal(downloadPercent(-1), 0);
  assert.equal(downloadPercent('nonsense'), 0);
});

test('validates the update channel and require HTTPS outside of localhost', () => {
  assert.equal(
    parseUpdateFeedUrl('https://updates.example.com/ezuryseth/'),
    'https://updates.example.com/ezuryseth'
  );
  assert.equal(
    parseUpdateFeedUrl('http://127.0.0.1:8788/updates'),
    'http://127.0.0.1:8788/updates'
  );
  assert.throws(() => parseUpdateFeedUrl('http://updates.example.com/fps'), /HTTPS/);
  assert.throws(() => parseUpdateFeedUrl('ftp://updates.example.com/fps'), /HTTPS/);
  assert.throws(() => parseUpdateFeedUrl('https://user:secret@updates.example.com/fps'), /credentials/);
  assert.throws(() => parseUpdateFeedUrl('https://updates.example.com/fps/latest.yml'), /directory/);
  assert.throws(() => parseUpdateFeedUrl('https://updates.example.com/fps?token=1'), /query or fragment/);
  assert.throws(() => parseUpdateFeedUrl(''), /missing/);
});

test('saves the auto optimize preference and start disabled', () => {
  const root = sandbox('store-auto');
  const file = path.join(root, 'settings.json');
  const store = new Store(file);

  assert.equal(store.get().autoOptimize, false);
  store.set({ autoOptimize: true });
  assert.equal(new Store(file).get().autoOptimize, true);
});

test('saves and limits optimization history', () => {
  const root = sandbox('store');
  const file = path.join(root, 'settings.json');
  const store = new Store(file);

  for (let index = 0; index < 15; index += 1) {
    store.appendHistory({ id: String(index), profileName: 'Equilibrado', freedBytes: index });
  }

  assert.equal(store.history().length, 12);
  assert.equal(store.history()[0].id, '14');

  const reloaded = new Store(file);
  assert.equal(reloaded.history().length, 12);
  assert.equal(reloaded.history()[0].id, '14');

  reloaded.clearHistory();
  assert.equal(reloaded.history().length, 0);
  assert.equal(new Store(file).history().length, 0);
  assert.equal(
    reloaded.get().startInBackground,
    undefined,
    'the app no longer saves a hidden startup preference'
  );
});

test('reports a corrupt settings file and starts with defaults', () => {
  const root = sandbox('store-corrupt');
  const file = path.join(root, 'settings.json');
  fs.writeFileSync(file, '{not json');

  const store = new Store(file);
  assert.equal(store.warning, 'Settings could not be read; defaults restored.');
  assert.equal(store.get().autoOptimize, false);
  assert.deepEqual(store.history(), []);

  const missing = new Store(path.join(root, 'missing.json'));
  assert.equal(missing.warning, null);
});

test('ignores old background startup preference', () => {
  const root = sandbox('store-background-migration');
  const file = path.join(root, 'settings.json');
  fs.writeFileSync(file, JSON.stringify({ startInBackground: true, profileId: 'equilibrado' }));

  const store = new Store(file);
  assert.equal(store.get().startInBackground, undefined);
  assert.equal(store.get().profileId, undefined);
});

test('preserves current settings when opening a previous settings.json', () => {
  const root = sandbox('store-release-migration');
  const file = path.join(root, 'settings.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      startInBackground: true,
      profileId: 'equilibrado',
      launchFlags: ['-high'],
      customArgs: '--old',
      pauseBackgroundApps: true,
      autoOptimize: true,
      lastRunAt: '2026-12-01T10:00:00.000Z',
      history: [{ id: 'old-run', profileName: 'Equilibrado', freedBytes: 42 }],
    })
  );

  const store = new Store(file);
  assert.equal(store.get().autoOptimize, true);
  assert.equal(store.get().lastRunAt, '2026-12-01T10:00:00.000Z');
  assert.equal(store.history()[0].id, 'old-run');
  for (const removed of ['startInBackground', 'profileId', 'launchFlags', 'customArgs', 'pauseBackgroundApps']) {
    assert.equal(store.get()[removed], undefined, `${removed} should be dropped`);
  }
});

test('simulates Windows settings without touching the registry', async () => {
  let calls = 0;
  const result = await applySystemTweaks({
    dryRun: true,
    skip: false,
    runner: async () => {
      calls += 1;
      return { ok: true };
    },
  });

  assert.equal(calls, 0, 'it runs no command');
  assert.equal(result.simulated, true);
  assert.match(result.steps[0].detail, /Simulation/);
  assert.ok(REGISTRY_TWEAKS.length >= 6);
  assert.deepEqual(buildRegistryArguments(REGISTRY_TWEAKS[0]).slice(0, 2), [
    'add',
    REGISTRY_TWEAKS[0].key,
  ]);
});

test('applies the settings with injected runner and activate High performance', async () => {
  const commands = [];
  const runner = async (command, args) => {
    commands.push([command, ...args].join(' '));
    if (command === 'powercfg' && args[0] === '/getactivescheme') {
      return {
        ok: true,
        stdout: 'Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)',
        stderr: '',
      };
    }
    return { ok: true, stdout: '', stderr: '' };
  };

  const result = await applySystemTweaks({ isAdmin: true, skip: false, runner });
  assert.equal(result.applied.length, DEFAULT_TWEAKS.length);
  assert.equal(result.steps.find((step) => step.id === 'system').status, 'ok');
  assert.equal(result.steps.find((step) => step.id === 'power').status, 'ok');
  assert.ok(commands.some((line) => line.startsWith('powercfg /setactive SCHEME_MIN')));
});

test('standard pass applies Windows and network without modes or game saves', async () => {
  const commands = [];
  const runner = async (command, args = []) => {
    commands.push([command, ...args].join(' '));
    return { ok: true, stdout: '', stderr: '' };
  };

  const report = await runOptimization({
    isAdmin: true,
    cleanGroups: [],
    systemRunner: runner,
    networkRunner: runner,
  });

  assert.equal(report.profile.id, 'pc-care');
  assert.equal('mode' in report, false);
  assert.ok(report.steps.some((step) => step.id === 'system'));
  assert.ok(report.steps.some((step) => step.id.startsWith('network')));
  assert.ok(report.steps.some((step) => step.id === 'cleanup-shaders'));
  assert.equal(report.summary.deletedFiles, 0);
  assert.equal(report.steps.some((step) => step.id === 'live-safe' || step.id === 'cleanup'), false);
  assert.ok(commands.some((line) => line.startsWith('reg add') || line.startsWith('powercfg')));
});

test('warns that the power plan requires an administrator', async () => {
  const result = await applySystemTweaks({
    isAdmin: false,
    skip: false,
    runner: async () => ({ ok: true, stdout: '', stderr: '' }),
  });

  const power = result.steps.find((step) => step.id === 'power');
  assert.equal(power.status, 'warn');
  assert.match(power.detail, /administrator/);
  const system = result.steps.find((step) => step.id === 'system');
  assert.equal(system.status, 'info');
  assert.match(system.detail, /administrator/);
  assert.ok(result.applied.length < DEFAULT_TWEAKS.length);
  assert.ok(result.applied.includes('advertising-id'));
  assert.ok(!result.applied.includes('telemetry'));
  assert.ok(!result.applied.includes('win32-priority'));
  assert.ok(!result.applied.includes('telemetry-policy'));
});

test('you can disable system settings in one run', async () => {
  const result = await applySystemTweaks({
    skip: true,
    runner: async () => {
      throw new Error('no debe ejecutarse');
    },
  });

  assert.equal(result.simulated, true);
  assert.match(result.steps[0].detail, /disabled/);
});

test('parses the result of RAM trimming', () => {
  assert.deepEqual(parseTrimResult('noise\r\nTRIM_RESULT|3|104857600|7\r\n'), {
    trimmed: 3,
    workingSetFreedBytes: 104857600,
    attempted: 7,
  });
  assert.throws(() => parseTrimResult('nothing'), /did not return/);
});

test('automatic mode cuts RAM only with sustained pressure and respects cooling', async () => {
  let now = 1_000_000;
  let trims = 0;
  const optimizer = new AutoOptimizer({
    getMemory: () => ({ total: 100, free: 10 }),
    trimMemory: async () => {
      trims += 1;
      return { workingSetFreedBytes: 16 * 1024 * 1024 };
    },
    now: () => now,
    setIntervalFn: () => 1,
    clearIntervalFn: () => {},
  });

  optimizer.setEnabled(true);
  await optimizer.tick();
  assert.equal(trims, 0);

  await optimizer.tick();
  assert.equal(trims, 1);

  await optimizer.tick();
  assert.equal(trims, 1);

  now += 10 * 60 * 1000 + 1;
  await optimizer.tick();
  await optimizer.tick();
  assert.equal(trims, 2);
});

test('a skipped trim waits before it tries again', async () => {
  let now = 1_000_000;
  let trims = 0;
  const statuses = [];
  const optimizer = new AutoOptimizer({
    getMemory: () => ({ total: 100, free: 5 }),
    trimMemory: async () => {
      trims += 1;
      return { skipped: true, reason: 'needs administrator' };
    },
    onStatus: (status) => statuses.push(status),
    now: () => now,
    setIntervalFn: () => 1,
    clearIntervalFn: () => {},
  });

  optimizer.setEnabled(true);
  await optimizer.tick();
  await optimizer.tick();
  assert.equal(trims, 1);
  assert.match(statuses.at(-1).message, /Next attempt in 60 s/);
  assert.equal(statuses.at(-1).nextAttemptAt, new Date(now + 60_000).toISOString());

  // The old code kept the sample count at the threshold and retried every tick.
  now += 10_000;
  await optimizer.tick();
  assert.equal(trims, 1);

  now += 50_000;
  await optimizer.tick();
  await optimizer.tick();
  assert.equal(trims, 2);
});

test('a failed trim waits before it tries again', async () => {
  let now = 1_000_000;
  let trims = 0;
  const statuses = [];
  const optimizer = new AutoOptimizer({
    getMemory: () => ({ total: 100, free: 5 }),
    trimMemory: async () => {
      trims += 1;
      throw new Error('helper crashed');
    },
    onStatus: (status) => statuses.push(status),
    now: () => now,
    setIntervalFn: () => 1,
    clearIntervalFn: () => {},
  });

  optimizer.setEnabled(true);
  await optimizer.tick();
  await optimizer.tick();
  assert.equal(trims, 1);
  assert.match(statuses.at(-1).message, /helper crashed.*Next attempt in 60 s/);
  assert.equal(statuses.at(-1).lastError, 'helper crashed');
  assert.equal(statuses.at(-1).nextAttemptAt, new Date(now + 60_000).toISOString());

  // A helper that throws used to be retried on every 10 s tick.
  now += 10_000;
  await optimizer.tick();
  assert.equal(trims, 1);

  now += 50_000;
  await optimizer.tick();
  await optimizer.tick();
  assert.equal(trims, 2);
});

test('automatic mode does not touch RAM if there is no real pressure', async () => {
  let trims = 0;
  const optimizer = new AutoOptimizer({
    getMemory: () => ({ total: 100, free: 50 }),
    trimMemory: async () => {
      trims += 1;
      return { workingSetFreedBytes: 1024 };
    },
    setIntervalFn: () => 1,
    clearIntervalFn: () => {},
  });

  optimizer.setEnabled(true);
  await optimizer.tick();
  await optimizer.tick();

  assert.equal(trims, 0);
  optimizer.stop();
});

test('cuts RAM with an injected runner', async () => {
  const result = await optimizeMemory({
    isAdmin: true,
    runner: async () => 'TRIM_RESULT|2|52428800|4',
  });

  assert.equal(result.trimmed, 2);
  assert.equal(result.workingSetFreedBytes, 52428800);
  assert.equal(result.attempted, 4);
  assert.equal(result.limited, false);
});

test('simulates RAM trimming without touching processes', async () => {
  let calls = 0;
  const result = await optimizeMemory({
    skip: true,
    runner: async () => {
      calls += 1;
      return '';
    },
  });

  assert.equal(calls, 0);
  assert.equal(result.simulated, true);
});

test('RAM script skips critical processes and uses EmptyWorkingSet', () => {
  const script = buildTrimScript();
  assert.match(script, /EmptyWorkingSet/);
  assert.match(script, /TRIM_RESULT/);
  assert.match(script, /explorer/);
  assert.match(script, /dwm/);
  assert.match(script, /Ezuryseth/);
});

test('simulates network settings without touching the adapter', async () => {
  let calls = 0;
  const result = await applyNetworkTweaks({
    dryRun: true,
    skip: false,
    runner: async () => {
      calls += 1;
      return { ok: true, stdout: '', stderr: '' };
    },
  });

  assert.equal(calls, 0);
  assert.equal(result.simulated, true);
  assert.match(result.steps[0].detail, /Simulation/);
});

test('applies DNS, TCP, RSS and adapter power with administrator', async () => {
  const commands = [];
  const result = await applyNetworkTweaks({
    isAdmin: true,
    skip: false,
    runner: async (command, args) => {
      const line = [command, ...args].join(' ');
      commands.push(line);
      if (line.includes('AutoTuningLevelLocal')) {
        return { ok: true, stdout: 'TCP|Restricted|Disabled\r\nPOWER|PCI\\VEN_1|Ethernet 4|1\r\n', stderr: '' };
      }
      if (line.includes('MSPower_DeviceEnable')) {
        return { ok: true, stdout: 'ADAPTERS|1|Ethernet 4\r\n', stderr: '' };
      }
      return { ok: true, stdout: '', stderr: '' };
    },
  });

  assert.equal(result.applied.length, 4);
  assert.equal(result.limited, false);
  assert.ok(commands.some((line) => line.includes('flushdns')));
  assert.ok(commands.some((line) => line.includes('autotuninglevel=normal')));
  assert.ok(commands.some((line) => line.includes('rss=enabled')));
  assert.ok(commands.some((line) => line.includes('MSPower_DeviceEnable')));
  assert.ok(!commands.some((line) => line.includes('Disable-NetAdapterPowerManagement')));
  assert.match(result.steps.find((step) => step.id === 'network-adapter').detail, /Ethernet 4/);
});

test('an adapter without configurable savings does not count as applied', async () => {
  const result = await applyNetworkTweaks({
    isAdmin: true,
    skip: false,
    runner: async (command, args) => {
      const line = [command, ...args].join(' ');
      if (line.includes('AutoTuningLevelLocal')) {
        return { ok: true, stdout: 'TCP|Normal|Enabled\r\n', stderr: '' };
      }
      if (line.includes('MSPower_DeviceEnable')) {
        return { ok: true, stdout: 'ADAPTERS|0|\r\n', stderr: '' };
      }
      return { ok: true, stdout: '', stderr: '' };
    },
  });

  // The command exits 0, but no adapter was changed: the summary must not
  // count it as an applied tweak.
  assert.equal(result.applied.length, 3);
  assert.ok(!result.applied.includes('adapter-power'));
  const step = result.steps.find((entry) => entry.id === 'network-adapter');
  assert.equal(step.status, 'info');
  assert.match(step.detail, /No active adapters/);
});

test('adapter power uses MSPower_DeviceEnable and preserves Wake-on-LAN', () => {
  assert.match(ADAPTER_POWER_SCRIPT, /MSPower_DeviceEnable/);
  assert.match(ADAPTER_POWER_SCRIPT, /Set-CimInstance/);
  assert.match(ADAPTER_POWER_SCRIPT, /Enable = \$false/);
  assert.doesNotMatch(ADAPTER_POWER_SCRIPT, /Disable-NetAdapterPowerManagement/);
  assert.doesNotMatch(ADAPTER_POWER_SCRIPT, /WakeOnMagicPacket|WakeOnPattern/);
});

test('without administrator it only cleans DNS and warns of pending settings', async () => {
  const commands = [];
  const result = await applyNetworkTweaks({
    isAdmin: false,
    skip: false,
    runner: async (command, args) => {
      commands.push([command, ...args].join(' '));
      return { ok: true, stdout: '', stderr: '' };
    },
  });

  assert.equal(commands.length, 1);
  assert.equal(result.limited, true);
  assert.match(result.steps.find((step) => step.id === 'network-admin').detail, /Administrator/);
});

test('packaging publishes the local copy without a manual step', () => {
  const pkg = require('../package.json');
  assert.match(pkg.scripts.pack, /electron-builder --dir/);
  assert.match(pkg.scripts.pack, /scripts\/publish-local\.js/);
  assert.equal(pkg.scripts['publish:local'], 'node scripts/publish-local.js');
});

test('publishes the unpacked folder to Downloads\\\\\\\\ezuryseth and overwrites the previous copy', () => {
  const root = sandbox('publish-local');
  const downloads = path.join(root, 'Downloads');
  const source = path.join(root, 'win-unpacked');
  const target = path.join(downloads, 'ezuryseth', 'Ezuryseth.exe');

  fs.mkdirSync(source, { recursive: true });
  fs.writeFileSync(path.join(source, 'Ezuryseth.exe'), 'primera version');
  fs.writeFileSync(path.join(source, 'resources.bin'), 'recursos');
  const first = publishLocal({
    source,
    version: '1.9.0',
    downloadsDir: downloads,
    runSmoke: false,
    logger: () => {},
  });

  assert.equal(first.destination, target);
  assert.equal(first.format, 'unpacked');
  assert.equal(fs.readFileSync(target, 'utf8'), 'primera version');
  assert.equal(
    fs.readFileSync(path.join(downloads, 'ezuryseth', 'resources.bin'), 'utf8'),
    'recursos'
  );
  assert.match(first.sha256, /^[a-f0-9]{64}$/);
  assert.match(
    fs.readFileSync(path.join(downloads, 'ezuryseth', 'version.txt'), 'utf8'),
    /^1\.9\.0/
  );

  const stale = path.join(downloads, 'ezuryseth', 'stale.txt');
  fs.writeFileSync(stale, 'stale');
  fs.writeFileSync(path.join(source, 'Ezuryseth.exe'), 'segunda version');
  fs.writeFileSync(path.join(source, 'new-resource.bin'), 'nuevo');
  const second = publishLocal({
    source,
    version: '1.9.0',
    downloadsDir: downloads,
    runSmoke: false,
    logger: () => {},
  });

  assert.equal(fs.readFileSync(target, 'utf8'), 'segunda version');
  assert.equal(fs.existsSync(stale), false, 'la copia nueva no conserva archivos viejos');
  assert.equal(
    fs.readFileSync(path.join(downloads, 'ezuryseth', 'new-resource.bin'), 'utf8'),
    'nuevo'
  );
  assert.notEqual(first.sha256, second.sha256);
  const buildInfo = JSON.parse(
    fs.readFileSync(path.join(downloads, 'ezuryseth', 'build-info.json'), 'utf8')
  );
  assert.equal(buildInfo.version, '1.9.0');
  assert.equal(buildInfo.format, 'unpacked');
  assert.equal(buildInfo.sha256, second.sha256);
  assert.equal(buildInfo.size, Buffer.byteLength('segunda version'));
});

// A runner does not have a desktop: publishing to his Downloads may fail (the
// smoke test leaves the exe taken) and is of no use to anyone. The step is skipped safely
// ask for an explicit route.
test('in CI it does not publish to Downloads without an explicit path', () => {
  const previous = process.env.CI;
  process.env.CI = 'true';
  try {
    const skipped = publishLocal({ source: path.join('no', 'existe'), logger: () => {} });
    assert.equal(skipped.skipped, true);
    assert.equal(skipped.reason, 'ci');
    assert.equal(skipped.destination, undefined);
  } finally {
    if (previous === undefined) delete process.env.CI;
    else process.env.CI = previous;
  }
});

test('parses localized latency, jitter and packet loss', () => {
  const sample = [
    'Haciendo ping a 1.1.1.1 con 32 bytes de datos:',
    'Respuesta desde 1.1.1.1: bytes=32 tiempo=12ms TTL=57',
    'Respuesta desde 1.1.1.1: bytes=32 tiempo<1ms TTL=57',
    'Respuesta desde 1.1.1.1: bytes=32 tiempo=16ms TTL=57',
    'Respuesta desde 1.1.1.1: bytes=32 tiempo=14ms TTL=57',
    'Paquetes: enviados = 5, recibidos = 4, perdidos = 1 (20% perdidos),',
  ].join('\r\n');

  assert.deepEqual(parsePingOutput(sample, 5), {
    sent: 5,
    received: 4,
    lossCount: 1,
    lossPercent: 20,
    min: 1,
    max: 16,
    avg: 10.8,
    jitter: 9.3,
    quality: 'fair',
  });
  const mostlyLost = parsePingOutput(
    [
      'Respuesta desde 1.1.1.1: bytes=32 tiempo=12ms TTL=57',
      'Respuesta desde 1.1.1.1: bytes=32 tiempo=16ms TTL=57',
      'Paquetes: enviados = 5, recibidos = 2, perdidos = 3 (60% perdidos),',
    ].join('\r\n'),
    5
  );
  assert.equal(mostlyLost.lossCount, 3);
  assert.equal(mostlyLost.quality, 'poor');
  assert.equal(parsePingOutput('Request timed out.', 4).received, 0);
});

test('the connection test queries gateway and internet in parallel', async () => {
  const pings = [];
  const result = await measureConnection({
    count: 2,
    now: Date.now(),
    powershellRunner: async () => ({
      ok: true,
      stdout:
        '{"gateway":"10.0.0.1","adapter":"Ethernet 4","linkSpeed":"1 Gbps","mediaType":"802.3","wireless":false}\r\n',
      stderr: '',
    }),
    runner: async (command, args) => {
      assert.equal(command, 'ping.exe');
      pings.push(args.at(-1));
      const target = args.at(-1);
      const times = target === '10.0.0.1' ? [1, 2] : [12, 16];
      return {
        ok: true,
        stdout: times.map((time) => `Respuesta: tiempo=${time}ms TTL=57`).join('\r\n'),
        stderr: '',
      };
    },
  });

  assert.deepEqual(pings.sort(), ['1.1.1.1', '10.0.0.1']);
  assert.equal(result.targets.length, 2);
  assert.equal(result.connection.wireless, false);
  assert.equal(result.targets.find((target) => target.id === 'gateway').avg, 1.5);
  assert.equal(result.targets.find((target) => target.id === 'internet').avg, 14);
  assert.equal(result.quality, 'good');
  assert.equal(parseConnectionOutput('{}').gateway, null);
});

test('it clearly fails if the unpacked build does not yet exist', () => {
  const root = sandbox('publish-local-missing');
  assert.throws(
    () =>
      publishLocal({
        source: path.join(root, 'missing-unpacked'),
        version: '1.9.0',
        downloadsDir: path.join(root, 'Downloads'),
        runSmoke: false,
        logger: () => {},
      }),
    /Unpacked build not found/
  );
});

test('verifies that latest.yml and app-update.yml match the installer', () => {
  const dist = writeReleaseFixture(sandbox('release-verify'));
  const result = verifyReleaseArtifacts({
    distDir: dist,
    version: '1.10.0',
    feedUrl: 'https://updates.example.com/ezuryseth/',
    signatureCheck: () => true,
  });

  assert.equal(result.installer, 'Ezuryseth-Setup-1.10.0.exe');
  assert.equal(result.portable, 'Ezuryseth-Portable-1.10.0.exe');
  assert.equal(result.feedUrl, 'https://updates.example.com/ezuryseth');
  assert.equal(result.publisherName, 'CN=Ezuryseth');
});

test('rejects a latest.yml with a different hash than the installer', () => {
  const dist = writeReleaseFixture(sandbox('release-verify-hash'), { mismatch: true });
  assert.throws(
    () =>
      verifyReleaseArtifacts({
        distDir: dist,
        version: '1.10.0',
        feedUrl: 'https://updates.example.com/ezuryseth',
        signatureCheck: () => true,
      }),
    /sha512/
  );
});

test('signature verification only covers current version executables', () => {
  const root = sandbox('signature-scope');
  const dist = path.join(root, 'dist');
  const unpacked = path.join(dist, 'win-unpacked');
  fs.mkdirSync(unpacked, { recursive: true });

  for (const file of [
    'Ezuryseth-Setup-1.10.0.exe',
    'Ezuryseth-Setup-1.33.0.exe',
    'Ezuryseth-Portable-1.33.0.exe',
    'FPS-Booster-Pro-Setup-1.10.0.exe',
  ]) {
    fs.writeFileSync(path.join(dist, file), 'fixture');
  }
  fs.writeFileSync(path.join(unpacked, 'Ezuryseth.exe'), 'fixture');

  assert.deepEqual(
    releaseExecutables({ distDir: dist, version: '1.33.0' }).map((file) => path.basename(file)),
    ['Ezuryseth-Setup-1.33.0.exe', 'Ezuryseth-Portable-1.33.0.exe', 'Ezuryseth.exe']
  );
});

test('rejects an app-update.yml without publisherName', () => {
  const dist = writeReleaseFixture(sandbox('release-verify-publisher'), { publisher: '' });
  assert.throws(
    () =>
      verifyReleaseArtifacts({
        distDir: dist,
        version: '1.10.0',
        feedUrl: 'https://updates.example.com/ezuryseth',
        signatureCheck: () => true,
      }),
    /publisherName/
  );
});

test('window optimizations merge SwapEffect and VRR without losing settings', () => {
  assert.equal(
    mergeDirectXGlobalSettings(''),
    'SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;'
  );
  assert.equal(
    mergeDirectXGlobalSettings('AutoHDREnable=1;SwapEffectUpgradeEnable=0;'),
    'AutoHDREnable=1;SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;'
  );
  assert.equal(
    mergeDirectXGlobalSettings('VRROptimizeEnable=0;AutoHDREnable=0;SwapEffectUpgradeEnable=1;'),
    'AutoHDREnable=0;SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;'
  );
  assert.equal(
    mergeDirectXGlobalSettings('SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;'),
    'SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;'
  );
  assert.equal(
    mergeDirectXGlobalSettings('AutoHDREnable=0;'),
    'AutoHDREnable=0;SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;'
  );

  const tweak = REGISTRY_TWEAKS.find((entry) => entry.id === 'windowed-optimizations');
  const separator = String.fromCharCode(92);
  assert.equal(
    tweak.key,
    ['HKCU', 'Software', 'Microsoft', 'DirectX', 'UserGpuPreferences'].join(separator)
  );
  assert.equal(tweak.name, 'DirectXUserGlobalSettings');
  assert.equal(tweak.type, 'REG_SZ');
});

test('writes window optimizations preserving the current value', async () => {
  const commands = [];
  const result = await applySystemTweaks({
    isAdmin: false,
    skip: false,
    runner: async (command, args) => {
      commands.push([command, ...args].join(' '));
      if (command === 'reg' && args[0] === 'query') {
        return {
          ok: true,
          stdout: [
            String.raw`HKEY_CURRENT_USER\Software\Microsoft\DirectX\UserGpuPreferences`,
            '    DirectXUserGlobalSettings    REG_SZ    AutoHDREnable=1;',
            '',
          ].join(String.fromCharCode(13, 10)),
          stderr: '',
        };
      }
      return { ok: true, stdout: '', stderr: '' };
    },
  });

  assert.ok(result.applied.includes('windowed-optimizations'));
  assert.ok(
    commands.some(
      (line) =>
        line.includes('DirectXUserGlobalSettings') &&
        line.includes('AutoHDREnable=1;SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;')
    )
  );
});

test('DNS benchmark chooses the fastest resolver and discards unknown IDs', () => {
  const result = parseDnsBenchmark(
    JSON.stringify({
      checkedAt: '2026-11-09T00:00:00.000Z',
      providers: [
        { id: 'cloudflare', averageMs: 18.4, samples: 2 },
        { id: 'google', averageMs: 12.2, samples: 2 },
        { id: 'unknown', averageMs: 1, samples: 2 },
      ],
    })
  );

  assert.equal(result.providers.length, 2);
  assert.equal(result.recommended.id, 'google');
  assert.equal(result.recommended.averageMs, 12.2);
});

test('benchmarkDns runs PowerShell and returns the recommended', async () => {
  let command = '';
  const result = await benchmarkDns({
    runner: async (name, args) => {
      command = `${name} ${args.at(-1)}`;
      return {
        ok: true,
        stdout: JSON.stringify({
          checkedAt: '2026-11-09T00:00:00.000Z',
          providers: [{ id: 'quad9', averageMs: 9.5, samples: 2 }],
        }),
        stderr: '',
      };
    },
  });

  assert.match(command, /powershell\.exe/);
  assert.equal(result.recommended.id, 'quad9');
});

test('applies and restores DNS with backup and allowed servers', async () => {
  const root = sandbox('dns-apply');
  const statePath = path.join(root, 'dns-backup.json');
  const scripts = [];
  const runner = async (_command, args) => {
    scripts.push(args.at(-1));
    return { ok: true, stdout: '', stderr: '' };
  };

  const applied = await applyDnsProvider({
    providerId: 'cloudflare',
    isAdmin: true,
    statePath,
    runner,
    audit: {
      available: true,
      adapter: { name: 'Ethernet', interfaceIndex: 7 },
      dns: ['192.168.1.1'],
    },
  });

  assert.equal(applied.provider.name, 'Cloudflare');
  assert.equal(applied.backup.available, true);
  assert.deepEqual(readDnsBackup(statePath).servers, ['192.168.1.1']);
  assert.match(scripts[0], /InterfaceIndex 7/);
  assert.match(scripts[0], /1\.1\.1\.1/);

  const restored = await restoreDns({ isAdmin: true, statePath, runner });
  assert.equal(restored.restored, true);
  assert.equal(readDnsBackup(statePath).available, false);
  assert.match(scripts[1], /192\.168\.1\.1/);
});

test('a saved DNS backup must hold real addresses', async () => {
  const root = sandbox('dns-backup-ip');
  const statePath = path.join(root, 'dns-backup.json');
  const backup = (servers) => ({
    version: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    interfaceIndex: 7,
    adapter: 'Ethernet',
    servers,
  });
  fs.writeFileSync(statePath, JSON.stringify(backup(['::::'])));
  assert.equal(readDnsBackup(statePath).available, false);
  fs.writeFileSync(statePath, JSON.stringify(backup(['010.0.0.1'])));
  assert.equal(readDnsBackup(statePath).available, false);
  fs.writeFileSync(statePath, JSON.stringify(backup(['2001:db8::1', '1.1.1.1'])));
  assert.deepEqual(readDnsBackup(statePath).servers, ['2001:db8::1', '1.1.1.1']);
});

test('a blocked DNS apply names the saved backup', async () => {
  const root = sandbox('dns-blocked');
  const statePath = path.join(root, 'dns-backup.json');
  fs.writeFileSync(
    statePath,
    JSON.stringify({
      version: 1,
      createdAt: '2026-12-01T10:20:00.000Z',
      interfaceIndex: 7,
      adapter: 'Wi-Fi',
      servers: ['192.168.1.1'],
    })
  );

  await assert.rejects(
    applyDnsProvider({
      providerId: 'cloudflare',
      isAdmin: true,
      statePath,
      runner: async () => ({ ok: true, stdout: '', stderr: '' }),
    }),
    /Wi-Fi from 2026-12-01 10:20 UTC/
  );
});

test('DNS and TRIM require administrator', async () => {
  const root = sandbox('premium-admin');
  const statePath = path.join(root, 'dns-backup.json');

  await assert.rejects(
    () => applyDnsProvider({ providerId: 'cloudflare', isAdmin: false, statePath }),
    /Administrator/
  );
  await assert.rejects(() => trimStorageVolumes({ isAdmin: false }), /Administrator/);
});

test('detects SSD and leaves HDDs without TRIM', async () => {
  const volumes = parseStorageVolumes(
    JSON.stringify([
      { letter: 'C', label: 'System', fileSystem: 'NTFS', size: 1000, free: 400, media: 'SSD', bus: 'NVMe' },
      { letter: 'D', label: 'Data', fileSystem: 'NTFS', size: 2000, free: 800, media: 'HDD', bus: 'SATA' },
    ])
  );
  assert.equal(volumes.find((volume) => volume.letter === 'C').ssd, true);
  assert.equal(volumes.find((volume) => volume.letter === 'D').ssd, false);

  const skipped = await trimStorageVolumes({
    isAdmin: true,
    volumes: volumes.filter((volume) => !volume.ssd),
    runner: async () => {
      throw new Error('TRIM must not run on an HDD');
    },
  });
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.reason, 'no-ssd');
});

test('uses a readable label when Windows reports no volume name', () => {
  const volumes = parseStorageVolumes(
    JSON.stringify([
      { letter: 'D', label: '', fileSystem: 'NTFS', size: 2000, free: 800, media: 'HDD', bus: 'SATA' },
    ])
  );
  assert.equal(volumes[0].label, 'Local disk');
  assert.notEqual(volumes[0].label, 'D:');
});

test('parses disk health, temperature and wear without inventing values', () => {
  const volumes = parseStorageVolumes(
    JSON.stringify([
      {
        letter: 'C',
        label: 'System',
        fileSystem: 'NTFS',
        size: 1000,
        free: 400,
        media: 'SSD',
        bus: 'NVMe',
        health: 'Warning',
        operationalStatus: 'Degraded',
        temperatureC: 47,
        wearPercent: 9,
        powerOnHours: 1234,
        readErrors: 2,
        writeErrors: 0,
      },
      {
        letter: 'D',
        label: 'Data',
        fileSystem: 'NTFS',
        size: 2000,
        free: 800,
        media: 'HDD',
        bus: 'SATA',
        health: '',
      },
    ])
  );

  assert.deepEqual(volumes[0], {
    letter: 'C',
    label: 'System',
    fileSystem: 'NTFS',
    size: 1000,
    free: 400,
    media: 'SSD',
    bus: 'NVMe',
    health: 'Warning',
    operationalStatus: 'Degraded',
    temperatureC: 47,
    wearPercent: 9,
    powerOnHours: 1234,
    readErrors: 2,
    writeErrors: 0,
    ssd: true,
  });
  assert.equal(volumes[1].temperatureC, null);
  assert.equal(volumes[1].wearPercent, null);
  assert.equal(volumes[1].powerOnHours, null);
  assert.equal(volumes[1].readErrors, null);
  assert.equal(volumes[1].writeErrors, null);
});

test('runs ReTrim only on SSD', async () => {
  const volumes = parseStorageVolumes(
    JSON.stringify([
      { letter: 'C', label: 'System', fileSystem: 'NTFS', size: 1000, free: 400, media: 'SSD', bus: 'NVMe' },
      { letter: 'D', label: 'Data', fileSystem: 'NTFS', size: 2000, free: 800, media: 'HDD', bus: 'SATA' },
    ])
  );
  const scripts = [];
  const result = await trimStorageVolumes({
    isAdmin: true,
    volumes,
    runner: async (_command, args) => {
      scripts.push(args.at(-1));
      return { ok: true, stdout: 'TRIM|C|ok', stderr: '' };
    },
  });

  assert.deepEqual(result.trimmed, ['C']);
  assert.equal(scripts.length, 1);
  assert.match(scripts[0], /Optimize-Volume -DriveLetter C -ReTrim/);
});
