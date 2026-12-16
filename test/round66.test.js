'use strict';

// Round 66 units: the read-only active power plan probe, the keep list tally
// in the cleanup estimate and the per-folder estimate breakdown.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  KNOWN_PLANS,
  parseSchemeName,
  classifyPlan,
  planDetail,
  readPowerPlan,
} = require('../src/power-plan');
const { measureCleanTargets } = require('../src/cleanup-estimate');
const { normalizeKeepPattern, normalizeKeepList, isKept } = require('../src/keep-list');
const {
  buildTrimScript,
  listStorageVolumes,
  parseStorageVolumes,
  trimStorageVolumes,
} = require('../src/storage-optimize');
const {
  benchmarkDns,
  clearDnsBackup,
  parseDnsBenchmark,
  readDnsBackup,
} = require('../src/dns-resolver');
const {
  BACKUP_VERSION: NETWORK_BACKUP_VERSION,
  applyTcpProfile,
  auditNetwork,
  buildNetworkItems,
  buildTcpTargets,
  parseNetworkAudit,
  readNetworkBackup,
  restoreTcpProfile,
} = require('../src/network-audit');
const { createRestorePoint, restorePointStep } = require('../src/restore-point');
const { createScanCache } = require('../src/scan-cache');

const BALANCED = '381b4222-f694-41f0-9685-ff5bb260df2e';
const SAVER = 'a1841308-3541-4fab-bc81-f71556f20b4a';
const HIGH = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';

function sandbox(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `ezuryseth-${name}-`));
}

test('power plan probe reads the active scheme and classifies known GUIDs', async () => {
  assert.equal(KNOWN_PLANS[BALANCED].kind, 'balanced');
  assert.equal(parseSchemeName('no scheme here'), null);
  assert.deepEqual(
    parseSchemeName(`Power Scheme GUID: ${BALANCED}  (Paragon Performance (V4))\r\n`),
    { guid: BALANCED, name: 'Paragon Performance (V4)' }
  );
  assert.deepEqual(
    parseSchemeName(`Power Scheme GUID: ${HIGH}\r\n`),
    { guid: HIGH, name: '' }
  );

  assert.equal(classifyPlan({ guid: SAVER, name: '' }).kind, 'saver');
  assert.equal(classifyPlan({ guid: SAVER, name: '' }).name, 'Power saver');
  assert.equal(classifyPlan({ guid: HIGH, name: 'Alto rendimiento' }).kind, 'performance');
  assert.equal(classifyPlan({ guid: '00000000-0000-0000-0000-000000000000', name: 'Power saver' }).kind, 'saver');
  assert.equal(classifyPlan({ guid: '00000000-0000-0000-0000-000000000000', name: 'Balanced' }).kind, 'balanced');
  assert.equal(classifyPlan({ guid: '00000000-0000-0000-0000-000000000000', name: 'High performance' }).kind, 'performance');
  assert.equal(classifyPlan({ guid: '00000000-0000-0000-0000-000000000000', name: 'OEM Turbo' }).kind, 'custom');
  assert.equal(classifyPlan({ guid: '00000000-0000-0000-0000-000000000000', name: '' }).name, 'Unnamed plan');

  assert.match(planDetail({ kind: 'saver', name: 'Power saver' }), /caps the CPU/);
  assert.match(planDetail({ kind: 'custom', name: 'OEM Turbo' }), /^Custom power plan: OEM Turbo\.$/);
  assert.equal(planDetail({ kind: 'balanced', name: 'Balanced' }), 'Balanced is the active power plan.');

  const nonWindows = await readPowerPlan({ platform: 'linux', runner: () => { throw new Error('must not run'); } });
  assert.equal(nonWindows.available, false);
  assert.equal(nonWindows.readable, false);
  assert.match(nonWindows.detail, /Only available on Windows/);

  const noRunner = await readPowerPlan({ platform: 'win32', runner: null });
  assert.equal(noRunner.available, false);
  assert.match(noRunner.detail, /reader is not available/);

  const seen = [];
  const balanced = await readPowerPlan({
    platform: 'win32',
    runner: async (command, args) => {
      seen.push([command, ...args]);
      return { ok: true, stdout: `Power Scheme GUID: ${BALANCED}  (Balanced)\r\n` };
    },
    now: 0,
  });
  assert.deepEqual(seen, [['powercfg', '/getactivescheme']]);
  assert.equal(balanced.available, true);
  assert.equal(balanced.readable, true);
  assert.equal(balanced.kind, 'balanced');
  assert.equal(balanced.name, 'Balanced');
  assert.equal(balanced.checkedAt, new Date(0).toISOString());

  const saver = await readPowerPlan({
    platform: 'win32',
    runner: async () => ({ ok: true, stdout: `Power Scheme GUID: ${SAVER}  (Power saver)` }),
  });
  assert.equal(saver.kind, 'saver');
  assert.match(saver.detail, /^Power saver is the active power plan/);

  const failed = await readPowerPlan({
    platform: 'win32',
    runner: async () => ({ ok: false, stdout: '' }),
  });
  assert.equal(failed.available, true);
  assert.equal(failed.readable, false);
  assert.equal(failed.detail, 'Could not read the active power plan.');

  const thrown = await readPowerPlan({
    platform: 'win32',
    runner: async () => { throw new Error('powercfg missing'); },
  });
  assert.equal(thrown.readable, false);

  const garbage = await readPowerPlan({
    platform: 'win32',
    runner: async () => ({ ok: true, stdout: 'not a scheme line' }),
  });
  assert.equal(garbage.readable, false);
});

test('cleanup estimate tallies the entries the keep list leaves in place', async () => {
  const root = sandbox('estimate-kept');
  try {
    const cache = path.join(root, 'cache');
    const temp = path.join(root, 'temp');
    fs.mkdirSync(path.join(cache, 'keep-dir'), { recursive: true });
    fs.mkdirSync(temp, { recursive: true });
    fs.writeFileSync(path.join(cache, 'a.tmp'), Buffer.alloc(2048));
    fs.writeFileSync(path.join(cache, 'keep.log'), Buffer.alloc(4096));
    fs.writeFileSync(path.join(cache, 'keep-dir', 'nested.tmp'), Buffer.alloc(1024));
    fs.writeFileSync(path.join(temp, 't.tmp'), Buffer.alloc(512));
    fs.writeFileSync(path.join(temp, 't.log'), Buffer.alloc(256));

    const groups = [
      { id: 'temp', title: 'System temp files', targets: [{ dir: temp }] },
      { id: 'browsers', title: 'Browser caches', targets: [{ dir: cache }] },
    ];
    const result = await measureCleanTargets({ groups, keepList: ['*.log', 'keep-dir'] });
    assert.equal(result.files, 2);
    assert.equal(result.bytes, 2048 + 512);
    assert.equal(result.kept, 3);
    const tempGroup = result.groups.find((group) => group.id === 'temp');
    const browserGroup = result.groups.find((group) => group.id === 'browsers');
    assert.equal(tempGroup.kept, 1);
    assert.equal(browserGroup.kept, 2);
    assert.equal(tempGroup.files, 1);
    assert.equal(browserGroup.files, 1);

    const noRules = await measureCleanTargets({ groups });
    assert.equal(noRules.kept, 0);
    assert.equal(noRules.files, 5);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('keep list rejects bad rules and matches by name or relative path', () => {
  assert.equal(normalizeKeepPattern(null), '');
  assert.equal(normalizeKeepPattern('   '), '');
  assert.equal(normalizeKeepPattern('a'.repeat(65)), '');
  assert.equal(normalizeKeepPattern('../keep'), '');
  assert.equal(normalizeKeepPattern('***'), '***');
  assert.equal(normalizeKeepPattern('docs\\keep\\'), 'docs/keep');
  assert.deepEqual(normalizeKeepList(['*.log', '*.log', '', null, 'dev-cache']), ['*.log', 'dev-cache']);

  assert.equal(isKept('a/b.log', 'b.log', 'not-an-array'), false);
  assert.equal(isKept('', '', ['*.log']), false);
  assert.equal(isKept('a/b.log', 'b.log', ['', 'docs/keep', '*.log']), true);
  assert.equal(isKept('a/docs/keep/x.tmp', 'x.tmp', ['docs/keep']), false);
  assert.equal(isKept('docs/keep', 'keep', ['docs/keep']), true);
});

test('storage volumes parse torn output and trim reports every drive', async () => {
  assert.deepEqual(parseStorageVolumes(''), []);
  assert.throws(() => parseStorageVolumes('nothing here'), /readable storage scan/);
  assert.throws(() => parseStorageVolumes('{"letter":}'), /invalid storage scan/);

  const parsed = parseStorageVolumes(JSON.stringify([
    null,
    { letter: 'c:', media: 'SSD', bus: 'NVMe', size: '1000', free: '500', label: '', temperatureC: '' },
    { letter: '1' },
  ]));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].letter, 'C');
  assert.equal(parsed[0].label, 'Local disk');
  assert.equal(parsed[0].ssd, true);
  assert.equal(parsed[0].temperatureC, null);

  const single = parseStorageVolumes('{"letter":"d:","media":"HDD","temperatureC":"35","wearPercent":"x"}');
  assert.equal(single.length, 1);
  assert.equal(single[0].ssd, false);
  assert.equal(single[0].temperatureC, 35);
  assert.equal(single[0].wearPercent, null);

  await assert.rejects(
    () => listStorageVolumes({ runner: async () => ({ ok: false, stdout: '', stderr: '' }) }),
    /did not return the storage list/
  );
  await assert.rejects(
    () => listStorageVolumes({ runner: async () => ({ ok: false, stdout: '', stderr: 'denied' }) }),
    /denied/
  );
  const listed = await listStorageVolumes({
    runner: async () => ({ ok: false, stdout: '[{"letter":"C:"}]' }),
  });
  assert.equal(listed.volumes[0].letter, 'C');

  assert.match(buildTrimScript('c:'), /-DriveLetter C /);
  assert.throws(() => buildTrimScript('1'), /valid drive letter/);

  await assert.rejects(() => trimStorageVolumes({ isAdmin: false }), /Administrator rights/);
  const empty = await trimStorageVolumes({ isAdmin: true, volumes: 'nope' });
  assert.equal(empty.skipped, true);
  assert.equal(empty.reason, 'no-ssd');
  const noSsd = await trimStorageVolumes({ isAdmin: true, volumes: [{ letter: 'C', ssd: false }] });
  assert.equal(noSsd.skipped, true);

  const trimmed = await trimStorageVolumes({
    isAdmin: true,
    volumes: [{ letter: 'C', ssd: true }, { letter: 'D', ssd: true }],
    runner: async (_command, args) => ({ ok: /TRIM\|C\|ok/.test(args.join(' ')) }),
  });
  assert.deepEqual(trimmed.trimmed, ['C']);
  assert.equal(trimmed.failed[0].letter, 'D');
  assert.match(trimmed.failed[0].error, /rejected the TRIM/);
});

test('dns benchmark and backup readers handle damaged input', async () => {
  assert.throws(() => parseDnsBenchmark('nothing'), /readable DNS benchmark/);
  assert.throws(() => parseDnsBenchmark('{bad}'), /invalid DNS benchmark/);
  assert.throws(() => parseDnsBenchmark('{"providers":[]}'), /no supported resolvers/);

  const parsed = parseDnsBenchmark(JSON.stringify({
    checkedAt: 'not a date',
    providers: [
      null,
      { id: 'unknown', averageMs: 5, samples: 2 },
      { id: 'cloudflare', averageMs: -1, samples: 0 },
      { id: 'google', averageMs: 12.34, samples: 3 },
    ],
  }), new Date(0));
  assert.equal(parsed.providers.length, 2);
  assert.equal(parsed.providers[0].ok, false);
  assert.equal(parsed.recommended.id, 'google');
  assert.equal(parsed.providers[1].averageMs, 12.3);
  assert.equal(parsed.checkedAt, new Date(0).toISOString());

  await assert.rejects(
    () => benchmarkDns({ runner: async () => ({ ok: false, stdout: '', stderr: '' }) }),
    /did not return the DNS benchmark/
  );
  await assert.rejects(
    () => benchmarkDns({ runner: async () => ({ ok: false, stdout: '', stderr: 'offline' }) }),
    /offline/
  );
  const noisy = await benchmarkDns({
    runner: async () => ({
      ok: false,
      stdout: '{"providers":[{"id":"cloudflare","averageMs":10,"samples":2}]}',
      stderr: 'partial',
    }),
  });
  assert.equal(noisy.recommended.id, 'cloudflare');

  assert.deepEqual(readDnsBackup(''), { available: false });
  const root = sandbox('dns-branches');
  try {
    const statePath = path.join(root, 'dns-backup.json');
    assert.deepEqual(readDnsBackup(statePath), { available: false });
    fs.writeFileSync(statePath, '{not json');
    assert.deepEqual(readDnsBackup(statePath), { available: false });
    fs.writeFileSync(statePath, JSON.stringify({ version: 2 }));
    assert.deepEqual(readDnsBackup(statePath), { available: false });
    assert.equal(clearDnsBackup(statePath), true);
    assert.equal(clearDnsBackup(statePath), false);
    const folder = path.join(root, 'folder');
    fs.mkdirSync(folder);
    assert.throws(() => clearDnsBackup(folder));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('network audit and tcp backup report failed reads and writes', async () => {
  assert.throws(() => parseNetworkAudit('nothing'), /readable network audit/);
  assert.throws(() => parseNetworkAudit('{bad}'), /invalid network audit/);
  const offline = parseNetworkAudit('{"available":false}');
  assert.equal(offline.available, false);
  assert.deepEqual(offline.dns, []);

  const items = buildNetworkItems({ available: false });
  assert.equal(items[0].state, 'warn');
  assert.equal(items[0].value, 'No active adapter');
  assert.equal(items[4].value, 'Windows default');
  assert.throws(() => buildTcpTargets('not-a-guid'), /no usable interface GUID/);

  await assert.rejects(
    () => auditNetwork({ runner: async () => ({ ok: false, stdout: '', stderr: '' }) }),
    /did not return the network audit/
  );
  await assert.rejects(
    () => auditNetwork({ runner: async () => ({ ok: false, stdout: '', stderr: 'denied' }) }),
    /denied/
  );
  const audited = await auditNetwork({
    runner: async () => ({ ok: true, stdout: '{"available":false}' }),
  });
  assert.equal(audited.available, false);
  assert.deepEqual(audited.backup, { available: false });

  const root = sandbox('network-branches');
  try {
    const statePath = path.join(root, 'network-backup.json');
    assert.deepEqual(readNetworkBackup(''), { available: false });
    assert.deepEqual(readNetworkBackup(statePath), { available: false });

    await assert.rejects(() => applyTcpProfile({ isAdmin: true, statePath: '' }), /backup path is required/);
    await assert.rejects(() => applyTcpProfile({ isAdmin: false, statePath }), /Administrator rights/);
    await assert.rejects(
      () => applyTcpProfile({ isAdmin: true, statePath, audit: { available: false } }),
      /No active network adapter/
    );

    const guid = '11111111-2222-3333-4444-555555555555';
    let adds = 0;
    const applied = await applyTcpProfile({
      isAdmin: true,
      statePath,
      audit: { available: true, adapter: { interfaceGuid: `{${guid}}` } },
      runner: async (_command, args) => {
        if (args[0] === 'query') return { ok: true, stdout: '    TcpAckFrequency    REG_DWORD    0x1' };
        adds += 1;
        return { ok: adds !== 2, stdout: '', stderr: '' };
      },
    });
    assert.equal(applied.changed.length, 2);
    assert.equal(applied.failed.length, 1);
    assert.equal(applied.backup.available, true);
    assert.equal(applied.backup.count, 3);

    await assert.rejects(
      () => applyTcpProfile({ isAdmin: true, statePath, audit: { available: true, adapter: { interfaceGuid: guid } } }),
      /already exists/
    );

    await assert.rejects(() => restoreTcpProfile({ isAdmin: true, statePath: '' }), /backup path is required/);
    await assert.rejects(() => restoreTcpProfile({ isAdmin: false, statePath }), /Administrator rights/);

    const entries = [
      { key: 'K', name: 'TcpAckFrequency', type: 'REG_DWORD', exists: true, data: '1' },
      { key: 'K', name: 'TCPNoDelay', type: 'REG_DWORD', exists: true, data: 'oops' },
      { key: 'K', name: 'InitialRto', type: 'REG_DWORD', exists: true, data: '300' },
      { key: 'K', name: 'OldValue', type: 'REG_DWORD', exists: false, data: null },
      { key: 'K', name: 'OldFail', type: 'REG_DWORD', exists: false, data: null },
    ];
    fs.writeFileSync(statePath, JSON.stringify({
      version: NETWORK_BACKUP_VERSION,
      createdAt: new Date(0).toISOString(),
      interfaceGuid: guid,
      entries,
    }));
    const restored = await restoreTcpProfile({
      isAdmin: true,
      statePath,
      runner: async (_command, args) => ({
        ok: !args.includes('InitialRto') && !args.includes('OldFail'),
        stdout: '',
      }),
    });
    assert.equal(restored.restored, 2);
    assert.equal(restored.failed.length, 3);
    assert.equal(restored.backup.available, true);

    const cleaned = await restoreTcpProfile({
      isAdmin: true,
      statePath,
      runner: async (_command, args) => ({ ok: !args.includes('OldFail'), stdout: '' }),
    });
    assert.equal(cleaned.failed.length, 2);

    fs.writeFileSync(statePath, JSON.stringify({ version: 1, entries: [] }));
    await assert.rejects(
      () => restoreTcpProfile({ isAdmin: true, statePath }),
      /No saved TCP backup/
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('restore point and scan cache name every skip and failure', async () => {
  assert.equal((await createRestorePoint({ platform: 'linux' })).status, 'skipped');
  assert.equal((await createRestorePoint({ platform: 'win32', isAdmin: false })).reason, 'Needs administrator rights.');
  assert.equal((await createRestorePoint({ platform: 'win32', isAdmin: true, runner: null })).status, 'failed');
  assert.equal((await createRestorePoint({
    platform: 'win32',
    isAdmin: true,
    runner: async () => ({ ok: true, stdout: '', stderr: '' }),
  })).status, 'created');
  const failed = await createRestorePoint({
    platform: 'win32',
    isAdmin: true,
    runner: async () => ({ ok: false, stdout: '', stderr: '  policy   blocked  ' }),
  });
  assert.equal(failed.status, 'failed');
  assert.equal(failed.reason, 'policy blocked');
  const silent = await createRestorePoint({
    platform: 'win32',
    isAdmin: true,
    runner: async () => ({ ok: false, stdout: '', stderr: '' }),
  });
  assert.match(silent.reason, /Checkpoint-Computer failed/);
  const thrown = await createRestorePoint({
    platform: 'win32',
    isAdmin: true,
    runner: async () => { throw new Error('no powershell'); },
  });
  assert.equal(thrown.reason, 'no powershell');

  assert.equal(restorePointStep({ status: 'created' }).status, 'ok');
  assert.match(restorePointStep({ status: 'skipped', reason: 'Needs administrator rights.' }).detail, /skipped/);
  assert.match(restorePointStep({ status: 'failed', reason: 'nope' }).detail, /not created/);
  assert.match(restorePointStep(null).detail, /Not requested/);

  const root = sandbox('scan-cache-fail');
  try {
    const blocker = path.join(root, 'blocker');
    fs.writeFileSync(blocker, 'not a folder');
    const cache = createScanCache({ filePath: path.join(blocker, 'cache.json'), ttlMs: 50 });
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      const saved = await cache.set({ value: 1 });
      assert.equal(saved.value.value, 1);
    } finally {
      console.warn = originalWarn;
    }
    await cache.clear();
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
