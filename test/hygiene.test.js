'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { DEFAULT_TWEAKS, REGISTRY_TWEAKS, REMOVED_TWEAKS } = require('../src/system-tweaks');
const { getCleanTargetGroups } = require('../src/optimizer');
const {
  applyServiceTweaks,
  readServiceBackup,
  restoreServiceBackup,
} = require('../src/service-tweaks');
const { completeSnapshot } = require('../src/windows-rollback');
const { parseProcessOutput } = require('../src/process-list');
const {
  BACKUP_VERSION: NETWORK_BACKUP_VERSION,
  applyTcpProfile,
  buildNetworkItems,
  buildTcpTargets,
  parseNetworkAudit,
  readNetworkBackup,
  restoreTcpProfile,
} = require('../src/network-audit');
const {
  listStartupApps,
  parseRunOutput,
  readStartupState,
  setStartupAppEnabled,
} = require('../src/startup-apps');

const bs = String.fromCharCode(92);
const sandboxes = [];

function sandbox(name) {
  const dir = fs.mkdtempSync(path.join(__dirname, `.tmp-${name}-`));
  sandboxes.push(dir);
  return dir;
}

test.after(() => {
  for (const dir of sandboxes) fs.rmSync(dir, { recursive: true, force: true });
});

function fakeRegistry(entries) {
  let values = entries.map((entry) => ({ ...entry }));
  const commands = [];
  const userRunKey = ['HKCU', 'Software', 'Microsoft', 'Windows', 'CurrentVersion', 'Run'].join(bs);

  const runner = async (command, args) => {
    commands.push([command, ...args]);
    if (command !== 'reg') return { ok: false, stdout: '', stderr: '' };

    if (args[0] === 'query' && args.length === 2) {
      if (args[1] === userRunKey) {
        const lines = [
          '',
          args[1],
          ...values.map((entry) => `    ${entry.name}    ${entry.type}    ${entry.data}`),
          '',
        ];
        return { ok: true, stdout: lines.join('\r\n'), stderr: '' };
      }
      return { ok: false, stdout: '', stderr: 'not found' };
    }

    if (args[0] === 'query' && args[2] === '/v') {
      const found = values.find((entry) => entry.name === args[3]);
      if (!found) return { ok: false, stdout: '', stderr: 'not found' };
      return {
        ok: true,
        stdout: ['', args[1], `    ${found.name}    ${found.type}    ${found.data}`, ''].join('\r\n'),
        stderr: '',
      };
    }

    if (args[0] === 'delete') {
      const name = args[3];
      values = values.filter((entry) => entry.name !== name);
      return { ok: true, stdout: '', stderr: '' };
    }

    if (args[0] === 'add') {
      values = values
        .filter((entry) => entry.name !== args[3])
        .concat({ name: args[3], type: args[5], data: args[7] });
      return { ok: true, stdout: '', stderr: '' };
    }

    return { ok: true, stdout: '', stderr: '' };
  };

  return { runner, commands, values: () => values };
}

test('parses boot entries with spaces and expanded types', () => {
  const oneDrive = `"C:${bs}Program Files${bs}Microsoft OneDrive${bs}OneDrive.exe" /background`;
  const security = `%windir%${bs}system32${bs}SecurityHealthSystray.exe`;
  const parsed = parseRunOutput(
    [
      '',
      ['HKCU', 'Software', 'Microsoft', 'Windows', 'CurrentVersion', 'Run'].join(bs),
      `    SecurityHealth    REG_EXPAND_SZ    ${security}`,
      `    Adobe Creative Cloud    REG_SZ    ${oneDrive}`,
      '',
    ].join('\r\n')
  );

  assert.deepEqual(parsed, [
    { name: 'SecurityHealth', type: 'REG_EXPAND_SZ', data: security },
    { name: 'Adobe Creative Cloud', type: 'REG_SZ', data: oneDrive },
  ]);
});

test('disable and restore a bootable app with an exact copy', async () => {
  const root = sandbox('startup');
  const statePath = path.join(root, 'startup-apps.json');
  const command = `"C:${bs}Program Files${bs}Microsoft OneDrive${bs}OneDrive.exe" /background`;
  const fake = fakeRegistry([{ name: 'OneDrive', type: 'REG_SZ', data: command }]);

  const listed = await listStartupApps({ statePath, runner: fake.runner, startupFolders: [] });
  assert.equal(listed.length, 1);
  assert.equal(listed[0].disabled, false);
  assert.equal(listed[0].requiresAdmin, false);
  assert.equal(listed[0].scope, 'user');

  const disabled = await setStartupAppEnabled({
    statePath,
    runner: fake.runner,
    startupFolders: [],
    scope: 'user',
    name: 'OneDrive',
    enabled: false,
  });
  assert.equal(disabled.length, 1);
  assert.equal(disabled[0].disabled, true);
  assert.equal(readStartupState(statePath).entries[0].data, command);
  assert.equal(fake.values().length, 0);
  assert.ok(
    fake.commands.some((args) => args[1] === 'delete' && args[4] === 'OneDrive'),
    'the Run value should be removed after the backup is written'
  );

  const restored = await setStartupAppEnabled({
    statePath,
    runner: fake.runner,
    startupFolders: [],
    scope: 'user',
    name: 'OneDrive',
    enabled: true,
  });
  assert.equal(restored.length, 1);
  assert.equal(restored[0].disabled, false);
  assert.equal(fake.values()[0].data, command);
  assert.equal(readStartupState(statePath).entries.length, 0);
});

test('excludes security entries and requires system administrator', async () => {
  const root = sandbox('startup-safe');
  const statePath = path.join(root, 'startup-apps.json');
  const fake = fakeRegistry([
    {
      name: 'SecurityHealth',
      type: 'REG_EXPAND_SZ',
      data: ['C:', 'Windows', 'System32', 'SecurityHealthSystray.exe'].join(bs),
    },
    {
      name: 'Ezuryseth',
      type: 'REG_SZ',
      data: ['C:', 'Apps', 'Ezuryseth.exe'].join(bs),
    },
    {
      name: 'ctfmon',
      type: 'REG_SZ',
      data: ['C:', 'Windows', 'System32', 'ctfmon.exe'].join(bs),
    },
    {
      name: 'RtkAudUService',
      type: 'REG_SZ',
      data: ['C:', 'Windows', 'System32', 'RtkAudUService64.exe'].join(bs),
    },
  ]);

  assert.deepEqual(await listStartupApps({ statePath, runner: fake.runner, startupFolders: [] }), []);
  await assert.rejects(
    () =>
      setStartupAppEnabled({
        statePath,
        runner: fake.runner,
        startupFolders: [],
        scope: 'system',
        name: 'SomeApp',
        enabled: false,
        isAdmin: false,
      }),
    /Administrator/
  );
});

test('includes the Startup folders and moves their accesses reversibly', async () => {
  const root = sandbox('startup-folders');
  const statePath = path.join(root, 'startup-apps.json');
  const userDirectory = path.join(root, 'ezuryseth-user-startup');
  const commonDirectory = path.join(root, 'common-startup');
  fs.mkdirSync(userDirectory, { recursive: true });
  fs.mkdirSync(commonDirectory, { recursive: true });
  fs.writeFileSync(path.join(userDirectory, 'Chat.lnk'), 'shortcut');
  fs.writeFileSync(path.join(userDirectory, 'notes.txt'), 'not a startup file');
  fs.writeFileSync(path.join(userDirectory, 'SecurityHealth.lnk'), 'blocked');
  fs.writeFileSync(path.join(commonDirectory, 'Tool.lnk'), 'shortcut');

  const startupFolders = [
    {
      scope: 'startup-user',
      label: 'Startup folder · user',
      dir: userDirectory,
      requiresAdmin: false,
    },
    {
      scope: 'startup-common',
      label: 'Startup folder · all users',
      dir: commonDirectory,
      requiresAdmin: true,
    },
  ];
  const fake = fakeRegistry([]);

  const listed = await listStartupApps({
    statePath,
    runner: fake.runner,
    startupFolders,
  });
  assert.deepEqual(
    listed.map((entry) => entry.name),
    ['Tool.lnk', 'Chat.lnk'],
    'only safe shortcut files should be listed'
  );
  assert.equal(listed.find((entry) => entry.name === 'Chat.lnk').source, 'folder');
  assert.equal(listed.find((entry) => entry.name === 'Chat.lnk').requiresAdmin, false);
  assert.equal(listed.find((entry) => entry.name === 'Tool.lnk').requiresAdmin, true);

  await assert.rejects(
    () =>
      setStartupAppEnabled({
        statePath,
        runner: fake.runner,
        startupFolders,
        scope: 'startup-common',
        name: 'Tool.lnk',
        enabled: false,
        isAdmin: false,
      }),
    /Administrator/
  );

  const disabled = await setStartupAppEnabled({
    statePath,
    runner: fake.runner,
    startupFolders,
    scope: 'startup-user',
    name: 'Chat.lnk',
    enabled: false,
  });
  assert.equal(disabled.find((entry) => entry.name === 'Chat.lnk').disabled, true);
  assert.equal(fs.existsSync(path.join(userDirectory, 'Chat.lnk')), false);
  assert.equal(
    fs.existsSync(path.join(root, 'startup-disabled', 'startup-user', 'Chat.lnk')),
    true
  );
  assert.equal(readStartupState(statePath).entries.length, 0, 'folder files are not registry entries');

  const restored = await setStartupAppEnabled({
    statePath,
    runner: fake.runner,
    startupFolders,
    scope: 'startup-user',
    name: 'Chat.lnk',
    enabled: true,
  });
  assert.equal(restored.find((entry) => entry.name === 'Chat.lnk').disabled, false);
  assert.equal(fs.existsSync(path.join(userDirectory, 'Chat.lnk')), true);
  assert.equal(
    fs.existsSync(path.join(root, 'startup-disabled', 'startup-user', 'Chat.lnk')),
    false
  );
});

test('rejects Startup names outside the folder and unmanaged types', async () => {
  const root = sandbox('startup-file-validation');
  const startupDirectory = path.join(root, 'startup');
  fs.mkdirSync(startupDirectory, { recursive: true });
  const startupFolders = [
    {
      scope: 'startup-user',
      label: 'Startup folder · user',
      dir: startupDirectory,
      requiresAdmin: false,
    },
  ];
  const statePath = path.join(root, 'startup-apps.json');
  const fake = fakeRegistry([]);

  await assert.rejects(
    () =>
      setStartupAppEnabled({
        statePath,
        runner: fake.runner,
        startupFolders,
        scope: 'startup-user',
        name: `..${bs}outside.lnk`,
        enabled: false,
      }),
    /not valid/
  );
  await assert.rejects(
    () =>
      setStartupAppEnabled({
        statePath,
        runner: fake.runner,
        startupFolders,
        scope: 'startup-user',
        name: 'notes.txt',
        enabled: false,
      }),
    /not managed/
  );
});

test('Privacy settings and browser caches are secure and reversible', () => {
  const ids = [
    'advertising-id',
    'start-suggestions',
    'search-history',
    'input-collection',
    'contacts-harvest',
  ];
  for (const id of ids) {
    const tweak = REGISTRY_TWEAKS.find((entry) => entry.id === id);
    assert.ok(tweak, `${id} is missing`);
    assert.equal(tweak.type, 'REG_DWORD');
    assert.match(tweak.key, /^HKCU/);
  }

  const groups = getCleanTargetGroups();
  assert.deepEqual(
    groups.map((group) => group.id),
    ['temp', 'browsers']
  );

  const browserGroup = groups.find((group) => group.id === 'browsers');
  for (const target of browserGroup.targets) {
    assert.match(path.basename(target.dir), /^(Cache|Code Cache|GPUCache|cache2)$/);
  }
});

function fakeServices() {
  const state = {
    DiagTrack: 2,
    dmwappushservice: 2,
    DoSvc: 2,
    Fax: 3,
    MapsBroker: 3,
    RetailDemo: 2,
  };

  const runner = async (command, args) => {
    if (command !== 'sc.exe') return { ok: false, stdout: '', stderr: '' };
    if (args[0] === 'qc') {
      const name = args[1];
      if (!(name in state)) return { ok: false, stdout: '', stderr: '[SC] OpenService FAILED 1060' };
      return {
        ok: true,
        stdout: `SERVICE_NAME: ${name}\r\n        START_TYPE         : ${state[name]}   DEMAND_START\r\n`,
        stderr: '',
      };
    }
    if (args[0] === 'config') {
      const map = { boot: 0, system: 1, auto: 2, demand: 3, disabled: 4 };
      state[args[1]] = map[args[3]];
      return { ok: true, stdout: '', stderr: '' };
    }
    return { ok: true, stdout: '', stderr: '' };
  };

  return { runner, state };
}

test('applies and restore optional services with backup', async () => {
  const root = sandbox('services');
  const statePath = path.join(root, 'service-backup.json');
  const fake = fakeServices();

  await assert.rejects(
    () => applyServiceTweaks({ statePath, runner: fake.runner, isAdmin: false }),
    /Administrator/
  );

  const applied = await applyServiceTweaks({ statePath, runner: fake.runner, isAdmin: true });
  assert.ok(applied.changed.includes('DiagTrack'));
  assert.ok(applied.changed.includes('DoSvc'));
  assert.equal(fake.state.DiagTrack, 4);
  assert.equal(fake.state.DoSvc, 3);

  const backup = readServiceBackup(statePath);
  assert.equal(backup.entries.find((entry) => entry.name === 'DiagTrack').startType, 2);

  const restored = await restoreServiceBackup({
    statePath,
    runner: fake.runner,
    isAdmin: true,
  });
  assert.equal(restored.restored, 6);
  assert.equal(fake.state.DiagTrack, 2);
  assert.equal(fs.existsSync(statePath), false);
});

test('parses and sort the process panel by memory', () => {
  const parsed = parseProcessOutput(
    'noise\r\n[{"Name":"msedge","Id":2,"WorkingSet64":52428800},{"Name":"chrome","Id":1,"WorkingSet64":104857600}]\r\n'
  );
  assert.deepEqual(parsed, [
    { name: 'chrome', pid: 1, workingSet: 104857600 },
    { name: 'msedge', pid: 2, workingSet: 52428800 },
  ]);
  assert.throws(() => parseProcessOutput('nothing'), /readable/);
});

test('safe debloat cuts suggestions without uninstalling apps', () => {
  const ids = [
    'suggested-apps',
    'preinstalled-apps',
    'start-suggestions',
    'start-recommendations',
    'widgets',
    'tips-suggestions',
    'lock-screen-suggestions',
    'welcome-experience',
    'sync-provider-notifications',
  ];
  for (const id of ids) {
    const tweak = REGISTRY_TWEAKS.find((entry) => entry.id === id);
    assert.ok(tweak, `${id} is missing`);
    assert.match(tweak.key, /^HKCU/);
    assert.equal(tweak.data, '0');
  }
});

test('deep pass expands gaming and privacy without touching security', () => {
  assert.ok(REGISTRY_TWEAKS.length >= 40, 'the registry should keep the historical definitions');
  assert.equal(DEFAULT_TWEAKS.length, 70);
  assert.equal(REMOVED_TWEAKS.length, 18);
  for (const removed of REMOVED_TWEAKS) {
    assert.ok(REGISTRY_TWEAKS.some((tweak) => tweak.id === removed.id));
    assert.equal(DEFAULT_TWEAKS.some((tweak) => tweak.id === removed.id), false);
  }

  const expected = {
    'win32-priority': '38',
    'system-responsiveness': '10',
    'games-scheduling': 'High',
    'windowed-optimizations': 'SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;',
    'start-recommendations': '0',
    'widgets': '0',
    'network-throttling': '4294967295',
    'ntfs-last-access': '1',
    'background-apps-policy': '0',
    'taskbar-animations': '0',
    'aero-shake': '1',
    'delivery-optimization': '0',
    'tailored-experiences': '0',
    'search-history': '0',
    'input-collection': '1',
    'no-auto-restart': '1',
  };
  for (const [id, data] of Object.entries(expected)) {
    const tweak = REGISTRY_TWEAKS.find((entry) => entry.id === id);
    assert.ok(tweak, `${id} is missing`);
    assert.equal(tweak.data, data, `${id} has an unexpected value`);
  }

  for (const id of [
    'win32-priority',
    'games-scheduling',
    'telemetry-policy',
    'no-auto-restart',
    'network-throttling',
    'ntfs-last-access',
    'background-apps-policy',
    'delivery-optimization',
  ]) {
    assert.equal(REGISTRY_TWEAKS.find((entry) => entry.id === id)?.requiresAdmin, true);
  }
  for (const id of [
    'advertising-id',
    'search-history',
    'windowed-optimizations',
    'mouse-acceleration',
    'taskbar-animations',
    'aero-shake',
  ]) {
    assert.notEqual(REGISTRY_TWEAKS.find((entry) => entry.id === id)?.requiresAdmin, true);
  }

  const serialized = JSON.stringify(REGISTRY_TWEAKS).toLowerCase();
  for (const forbidden of ['defender', 'hvci', 'bitlocker', 'enablelua', 'ipv6', 'hags', 'hpet']) {
    assert.doesNotMatch(serialized, new RegExp(forbidden), `unsafe tweak: ${forbidden}`);
  }
});

test('complete an old snapshot before applying new values', async () => {
  const snapshot = {
    version: 1,
    createdAt: '2026-11-08T00:00:00.000Z',
    powerPlan: null,
    registry: [
      {
        id: 'game-mode',
        key: String.raw`HKCUSoftwareMicrosoftGameBar`,
        name: 'AutoGameModeEnabled',
        exists: true,
        type: 'REG_DWORD',
        data: '0x1',
      },
    ],
  };

  const completed = await completeSnapshot(snapshot, {
    runner: async (command, args) => ({
      ok: true,
      stdout: `    ${args[3]}    REG_DWORD    0x0\r\n`,
      stderr: '',
    }),
  });

  assert.equal(completed.registry.length, DEFAULT_TWEAKS.length);
  assert.equal(completed.registry[0].id, 'game-mode');
  assert.equal(completed.registry[0].data, '0x1');
  assert.equal(snapshot.registry.length, 1, 'the original snapshot is not mutated');
  assert.ok(completed.registry.some((entry) => entry.id === 'telemetry-policy'));
  assert.equal(completed.registry.some((entry) => entry.id === 'telemetry'), false);
});

test('parses network audit and summarize active adapter', () => {
  const parsed = parseNetworkAudit(
    '\uFEFFnoise\r\n{"available":true,"adapter":{"name":"Ethernet","interfaceGuid":"11111111-2222-3333-8444-555555555555","linkSpeed":"1 Gbps","wireless":false,"driverVersion":"1.2.3"},"properties":[{"name":"Interrupt Moderation","keyword":"*InterruptModeration","value":"Enabled"},{"name":"Energy Efficient Ethernet","keyword":"*EEE","value":"Disabled"}],"rss":"True","dns":["1.1.1.1"],"tcp":{"ackFrequency":1,"noDelay":1},"initialRto":300,"doMode":0}\r\n'
  );

  assert.equal(parsed.available, true);
  assert.equal(parsed.adapter.name, 'Ethernet');
  assert.equal(parsed.adapter.interfaceGuid, '{11111111-2222-3333-8444-555555555555}');

  const items = buildNetworkItems(parsed);
  assert.equal(items.length, 6);
  assert.equal(items.find((item) => item.id === 'network-tcp').value, 'Low latency');
  assert.match(items.find((item) => item.id === 'network-tcp').detail, /TCP only/);
  assert.match(items.find((item) => item.id === 'network-adapter').detail, /Wired/);
  assert.match(items.find((item) => item.id === 'network-dns').detail, /HTTP only/);
});

test('applies and restore TCP profile with backup', async () => {
  const root = sandbox('tcp');
  const statePath = path.join(root, 'network-backup.json');
  const guid = '11111111-2222-3333-8444-555555555555';
  const targets = buildTcpTargets(guid);
  const values = new Map([
    [`${targets[0].key}|TcpAckFrequency`, '0x2'],
    [`${targets[1].key}|TCPNoDelay`, '0x0'],
  ]);

  const runner = async (command, args) => {
    if (command !== 'reg') return { ok: false, stdout: '', stderr: '' };
    const key = args[1];
    if (args[0] === 'query') {
      const name = args[3];
      const value = values.get(`${key}|${name}`);
      if (value === undefined) return { ok: false, stdout: '', stderr: 'not found' };
      return { ok: true, stdout: `    ${name}    REG_DWORD    ${value}`, stderr: '' };
    }
    if (args[0] === 'add') {
      values.set(`${key}|${args[3]}`, args[7]);
      return { ok: true, stdout: '', stderr: '' };
    }
    if (args[0] === 'delete') {
      values.delete(`${key}|${args[3]}`);
      return { ok: true, stdout: '', stderr: '' };
    }
    return { ok: false, stdout: '', stderr: '' };
  };

  await assert.rejects(
    () =>
      applyTcpProfile({
        statePath,
        runner,
        isAdmin: false,
        audit: { available: true, adapter: { interfaceGuid: guid } },
      }),
    /Administrator/
  );

  const applied = await applyTcpProfile({
    statePath,
    runner,
    isAdmin: true,
    audit: { available: true, adapter: { interfaceGuid: guid } },
  });
  assert.deepEqual(applied.changed.sort(), ['InitialRto', 'TCPNoDelay', 'TcpAckFrequency']);
  assert.equal(values.get(`${targets[0].key}|TcpAckFrequency`), '1');
  assert.equal(values.get(`${targets[1].key}|TCPNoDelay`), '1');
  assert.equal(values.get(`${targets[2].key}|InitialRto`), '300');
  assert.equal(readNetworkBackup(statePath).available, true);

  const restored = await restoreTcpProfile({ statePath, runner, isAdmin: true });
  assert.equal(restored.restored, 3);
  assert.equal(restored.backup.available, false);
  assert.equal(values.get(`${targets[0].key}|TcpAckFrequency`), '0x2');
  assert.equal(values.get(`${targets[1].key}|TCPNoDelay`), '0x0');
  assert.equal(values.has(`${targets[2].key}|InitialRto`), false);
});

test('TCP restore treats an already absent value as restored', async () => {
  const root = sandbox('tcp-missing');
  const statePath = path.join(root, 'network-backup.json');
  fs.writeFileSync(
    statePath,
    JSON.stringify({
      version: NETWORK_BACKUP_VERSION,
      createdAt: new Date(0).toISOString(),
      interfaceGuid: '11111111-2222-3333-8444-555555555555',
      entries: [{ key: 'K', name: 'OldValue', type: 'REG_DWORD', exists: false, data: null }],
    })
  );

  const restored = await restoreTcpProfile({
    isAdmin: true,
    statePath,
    runner: async () => ({
      ok: false,
      stdout: '',
      stderr: 'ERROR: The system was unable to find the specified registry key or value.',
    }),
  });

  assert.equal(restored.restored, 1);
  assert.deepEqual(restored.failed, []);
  assert.equal(restored.backup.available, false);
});

test('network audit rejects garbled data and invalid GUIDs', () => {
  assert.throws(() => parseNetworkAudit('nothing'), /readable/);
  assert.throws(() => buildTcpTargets('not-a-guid'), /GUID/);

  const empty = buildNetworkItems({ available: false, adapter: null, properties: [], tcp: {} });
  assert.equal(empty.length, 6);
  assert.equal(empty[0].value, 'No active adapter');
});
