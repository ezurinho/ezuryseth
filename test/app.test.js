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
const { parseUpdateFeedUrl } = require('../src/update-feed');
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
  assert.deepEqual(fs.readdirSync(root), []);
  assert.equal(formatBytes(1536), '2 KB');
  assert.equal(formatBytes(10.5), '11 B');
  assert.equal(formatBytes(1.3 * 1024 ** 3), '1 GB');
});

test('la auditoría es honesta sobre HAGS, HVCI y el plan de energía', () => {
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

test('parsea la salida de PowerShell aunque incluya ruido', () => {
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

test('captura un snapshot de los valores HKCU y del plan de energía', async () => {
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

test('restaura valores existentes, elimina ausentes y devuelve el plan', async () => {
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

test('guarda, resume y elimina el snapshot de rollback', () => {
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

test('preserva un snapshot corrupto y bloquea la optimización', async () => {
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

test('archiva un snapshot corrupto sin borrar su contenido', () => {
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

test('no archiva un snapshot válido', () => {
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

test('serializa optimización y rollback en el proceso principal', async () => {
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

test('libera el bloqueo de operaciones si la acción falla', async () => {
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

test('aborta antes de optimizar si no puede guardar el snapshot de Windows', async () => {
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

test('optimiza solo después de guardar el snapshot de Windows', async () => {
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

test('la limpieza normal conserva los shaders y la reparación es explícita', () => {
  assert.deepEqual(
    getCleanTargetGroups().map((group) => group.id),
    ['temp', 'browsers'],
    'el flujo de un clic no borra cachés de shaders ni perfiles de navegador'
  );
  assert.deepEqual(
    getCleanTargetGroups({ includeShaderCaches: true }).map((group) => group.id),
    ['temp', 'shader', 'browsers']
  );
});

test('la reparación de shaders borra solo el grupo solicitado', async () => {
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

test('valida el canal de actualizaciones y exige HTTPS fuera de localhost', () => {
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

test('guarda la preferencia de auto optimize y arranca desactivada', () => {
  const root = sandbox('store-auto');
  const file = path.join(root, 'settings.json');
  const store = new Store(file);

  assert.equal(store.get().autoOptimize, false);
  store.set({ autoOptimize: true });
  assert.equal(new Store(file).get().autoOptimize, true);
});

test('guarda y limita el historial de optimizaciones', () => {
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
    'la app ya no guarda una preferencia de arranque oculto'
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

test('ignora la preferencia antigua de inicio en segundo plano', () => {
  const root = sandbox('store-background-migration');
  const file = path.join(root, 'settings.json');
  fs.writeFileSync(file, JSON.stringify({ startInBackground: true, profileId: 'equilibrado' }));

  const store = new Store(file);
  assert.equal(store.get().startInBackground, undefined);
  assert.equal(store.get().profileId, undefined);
});

test('conserva los ajustes actuales al abrir un settings.json anterior', () => {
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

test('simula los ajustes de Windows sin tocar el registro', async () => {
  let calls = 0;
  const result = await applySystemTweaks({
    dryRun: true,
    skip: false,
    runner: async () => {
      calls += 1;
      return { ok: true };
    },
  });

  assert.equal(calls, 0, 'no ejecuta ningún comando');
  assert.equal(result.simulated, true);
  assert.match(result.steps[0].detail, /Simulation/);
  assert.ok(REGISTRY_TWEAKS.length >= 6);
  assert.deepEqual(buildRegistryArguments(REGISTRY_TWEAKS[0]).slice(0, 2), [
    'add',
    REGISTRY_TWEAKS[0].key,
  ]);
});

test('aplica los ajustes con runner inyectado y activa Alto rendimiento', async () => {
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

test('el pase estándar aplica Windows y red sin modos ni guardas de juego', async () => {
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

test('avisa de que el plan de energía requiere administrador', async () => {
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

test('puede desactivar los ajustes del sistema en una ejecución', async () => {
  const result = await applySystemTweaks({
    skip: true,
    runner: async () => {
      throw new Error('no debe ejecutarse');
    },
  });

  assert.equal(result.simulated, true);
  assert.match(result.steps[0].detail, /disabled/);
});

test('parsea el resultado del recorte de RAM', () => {
  assert.deepEqual(parseTrimResult('noise\r\nTRIM_RESULT|3|104857600|7\r\n'), {
    trimmed: 3,
    workingSetFreedBytes: 104857600,
    attempted: 7,
  });
  assert.throws(() => parseTrimResult('nothing'), /did not return/);
});

test('el modo automático recorta RAM solo con presión sostenida y respeta el enfriamiento', async () => {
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

test('el modo automático no toca la RAM si no hay presión real', async () => {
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

test('recorta RAM con un runner inyectado', async () => {
  const result = await optimizeMemory({
    isAdmin: true,
    runner: async () => 'TRIM_RESULT|2|52428800|4',
  });

  assert.equal(result.trimmed, 2);
  assert.equal(result.workingSetFreedBytes, 52428800);
  assert.equal(result.attempted, 4);
  assert.equal(result.limited, false);
});

test('simula el recorte de RAM sin tocar procesos', async () => {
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

test('el script de RAM omite procesos críticos y usa EmptyWorkingSet', () => {
  const script = buildTrimScript();
  assert.match(script, /EmptyWorkingSet/);
  assert.match(script, /TRIM_RESULT/);
  assert.match(script, /explorer/);
  assert.match(script, /dwm/);
  assert.match(script, /Ezuryseth/);
});

test('simula los ajustes de red sin tocar el adaptador', async () => {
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

test('aplica DNS, TCP, RSS y energía del adaptador con administrador', async () => {
  const commands = [];
  const result = await applyNetworkTweaks({
    isAdmin: true,
    skip: false,
    runner: async (command, args) => {
      const line = [command, ...args].join(' ');
      commands.push(line);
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

test('un adaptador sin ahorro configurable no cuenta como aplicado', async () => {
  const result = await applyNetworkTweaks({
    isAdmin: true,
    skip: false,
    runner: async (command, args) => {
      const line = [command, ...args].join(' ');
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

test('la energía del adaptador usa MSPower_DeviceEnable y conserva Wake-on-LAN', () => {
  assert.match(ADAPTER_POWER_SCRIPT, /MSPower_DeviceEnable/);
  assert.match(ADAPTER_POWER_SCRIPT, /Set-CimInstance/);
  assert.match(ADAPTER_POWER_SCRIPT, /Enable = \$false/);
  assert.doesNotMatch(ADAPTER_POWER_SCRIPT, /Disable-NetAdapterPowerManagement/);
  assert.doesNotMatch(ADAPTER_POWER_SCRIPT, /WakeOnMagicPacket|WakeOnPattern/);
});

test('sin administrador solo limpia DNS y avisa de los ajustes pendientes', async () => {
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

test('el empaquetado publica la copia local sin un paso manual', () => {
  const pkg = require('../package.json');
  assert.match(pkg.scripts.pack, /electron-builder --dir/);
  assert.match(pkg.scripts.pack, /scripts\/publish-local\.js/);
  assert.equal(pkg.scripts['publish:local'], 'node scripts/publish-local.js');
});

test('publica la carpeta desempaquetada en Downloads\\ezuryseth y sobrescribe la copia anterior', () => {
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

// Un runner no tiene escritorio: publicar en su Downloads puede fallar (el
// smoke test deja el exe tomado) y no le sirve a nadie. El paso se salta salvo
// que se pida una ruta explicita.
test('en CI no publica en Downloads sin una ruta explicita', () => {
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

test('parsea latencia localizada, jitter y pérdida de paquetes', () => {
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

test('la prueba de conexión consulta gateway e internet en paralelo', async () => {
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

test('falla claramente si todavía no existe el build desempaquetado', () => {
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

test('verifica que latest.yml y app-update.yml coincidan con el instalador', () => {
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

test('rechaza un latest.yml con un hash distinto al instalador', () => {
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

test('la verificación de firma solo cubre los ejecutables de la versión actual', () => {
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

test('rechaza un app-update.yml sin publisherName', () => {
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

test('las optimizaciones de ventana fusionan SwapEffect y VRR sin perder ajustes', () => {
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

test('escribe las optimizaciones de ventana conservando el valor actual', async () => {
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

test('el benchmark DNS elige el resolver más rápido y descarta IDs desconocidos', () => {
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

test('benchmarkDns ejecuta PowerShell y devuelve el recomendado', async () => {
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

test('aplica y restaura DNS con backup y servidores permitidos', async () => {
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

test('DNS y TRIM exigen administrador', async () => {
  const root = sandbox('premium-admin');
  const statePath = path.join(root, 'dns-backup.json');

  await assert.rejects(
    () => applyDnsProvider({ providerId: 'cloudflare', isAdmin: false, statePath }),
    /Administrator/
  );
  await assert.rejects(() => trimStorageVolumes({ isAdmin: false }), /Administrator/);
});

test('detecta SSD y deja los HDD sin TRIM', async () => {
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

test('parsea salud, temperatura y desgaste del disco sin inventar valores', () => {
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

test('ejecuta ReTrim solo en SSD', async () => {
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
