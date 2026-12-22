'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { latencySummary, runFullOptimization } = require('../src/full-optimization');

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const sandboxes = [];

function sandbox(name) {
  const dir = fs.mkdtempSync(path.join(__dirname, `.tmp-${name}-`));
  sandboxes.push(dir);
  return dir;
}

test.after(() => {
  for (const dir of sandboxes) fs.rmSync(dir, { recursive: true, force: true });
});

function makeRunner(events) {
  return async (command, args = []) => {
    events.push([command, ...args].join(' '));

    if (command === 'reg') {
      if (args[0] === 'query') {
        if (args[3] === 'DirectXUserGlobalSettings') {
          return {
            ok: true,
            stdout: '    DirectXUserGlobalSettings    REG_SZ    AutoHDREnable=1;\r\n',
            stderr: '',
          };
        }
        return { ok: false, stdout: '', stderr: 'not found' };
      }
      return { ok: true, stdout: '', stderr: '' };
    }

    if (command === 'powercfg') {
      if (args[0] === '/getactivescheme') {
        return {
          ok: true,
          stdout: 'Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)\r\n',
          stderr: '',
        };
      }
      return { ok: true, stdout: '', stderr: '' };
    }

    if (command === 'ipconfig' || command === 'netsh') {
      return { ok: true, stdout: '', stderr: '' };
    }

    if (command === 'powershell.exe') {
      if (args.some((arg) => String(arg).includes('AutoTuningLevelLocal'))) {
        return {
          ok: true,
          stdout: 'TCP|Normal|Enabled\r\nPOWER|PCI\\VEN_1|Ethernet|1\r\n',
          stderr: '',
        };
      }
      return { ok: true, stdout: 'ADAPTERS|1|Ethernet\r\n', stderr: '' };
    }

    if (command === 'sc.exe') {
      if (args[0] === 'qc') {
        return {
          ok: true,
          stdout: `SERVICE_NAME: ${args[1]}\r\n        START_TYPE         : 2   AUTO_START\r\n`,
          stderr: '',
        };
      }
      return { ok: true, stdout: '', stderr: '' };
    }

    return { ok: true, stdout: '', stderr: '' };
  };
}

test('the network sample keeps whole milliseconds and percent', () => {
  const detail = latencySummary({
    targets: [{ id: 'internet', received: 3, avg: 14.5, jitter: 2.4, lossPercent: 0.5 }],
  });
  assert.match(detail, /^internet 15 ms · jitter 2 ms · loss 1%\./);
});

const guid = '11111111-2222-3333-8444-555555555555';

test('applies the complete flow with snapshot first and local backups', async () => {
  const root = sandbox('full-full');
  const networkStatePath = path.join(root, 'network-backup.json');
  const networkTweaksStatePath = path.join(root, 'network-tweaks-backup.json');
  const serviceStatePath = path.join(root, 'service-backup.json');
  const events = [];

  const report = await runFullOptimization({
    isAdmin: true,
    ensureSnapshot: async () => {
      events.push('snapshot');
    },
    networkStatePath,
    networkTweaksStatePath,
    serviceStatePath,
    systemRunner: makeRunner(events),
    networkRunner: makeRunner(events),
    serviceRunner: makeRunner(events),
    tcpRunner: makeRunner(events),
    tcpAudit: { available: true, adapter: { interfaceGuid: guid } },
    measureLatency: async () => ({
      quality: 'good',
      targets: [
        {
          id: 'internet',
          received: 5,
          avg: 14,
          jitter: 2.3,
          lossPercent: 0,
        },
      ],
    }),
    now: new Date('2026-11-08T00:00:00.000Z'),
  });

  assert.equal(events[0], 'snapshot', 'the snapshot must run before any mutation');
  assert.equal(report.profile.id, 'pc-care');
  assert.equal(report.startedAt, '2026-11-08T00:00:00.000Z');
  assert.ok(report.summary.windows > 10);
  assert.equal(report.summary.network, 4);
  assert.equal(report.summary.services, 6);
  assert.equal(report.summary.tcp, 3);
  assert.equal(report.summary.latency.quality, 'good');
  assert.ok(report.steps.some((step) => step.id === 'full-snapshot' && step.status === 'ok'));
  assert.ok(report.steps.some((step) => step.id === 'full-services' && step.status === 'ok'));
  assert.ok(report.steps.some((step) => step.id === 'full-tcp' && step.status === 'ok'));
  assert.ok(report.steps.some((step) => step.id === 'full-network-sample' && step.status === 'ok'));
  assert.ok(fs.existsSync(networkStatePath));
  assert.ok(fs.existsSync(networkTweaksStatePath));
  assert.ok(fs.existsSync(serviceStatePath));
  assert.ok(events.some((entry) => entry.startsWith('sc.exe config')));
  assert.ok(events.some((entry) => entry.includes('TcpAckFrequency')));
});

test('nothing applies if the Windows snapshot fails', async () => {
  const root = sandbox('full-snapshot-fail');
  const events = [];

  await assert.rejects(
    () =>
      runFullOptimization({
        isAdmin: true,
        ensureSnapshot: async () => {
          events.push('snapshot');
          throw new Error('disk full');
        },
        networkStatePath: path.join(root, 'network-backup.json'),
        serviceStatePath: path.join(root, 'service-backup.json'),
        systemRunner: makeRunner(events),
        networkRunner: makeRunner(events),
        serviceRunner: makeRunner(events),
        tcpRunner: makeRunner(events),
        tcpAudit: { available: true, adapter: { interfaceGuid: guid } },
      }),
    /snapshot.*disk full/i
  );

  assert.deepEqual(events, ['snapshot']);
});

test('without administrator applies the safe and warns of omitted steps', async () => {
  const root = sandbox('full-no-admin');
  const networkStatePath = path.join(root, 'network-backup.json');
  const serviceStatePath = path.join(root, 'service-backup.json');
  const events = [];

  const report = await runFullOptimization({
    isAdmin: false,
    ensureSnapshot: async () => {
      events.push('snapshot');
    },
    networkStatePath,
    serviceStatePath,
    systemRunner: makeRunner(events),
    networkRunner: makeRunner(events),
    serviceRunner: makeRunner(events),
    tcpRunner: makeRunner(events),
    tcpAudit: { available: true, adapter: { interfaceGuid: guid } },
  });

  assert.ok(report.summary.windows > 0);
  assert.equal(report.summary.network, 1);
  assert.equal(report.summary.services, 0);
  assert.equal(report.summary.tcp, 0);
  assert.ok(report.steps.some((step) => step.id === 'full-services' && step.status === 'warn'));
  assert.ok(report.steps.some((step) => step.id === 'full-tcp' && step.status === 'warn'));
  assert.equal(events.some((entry) => entry.startsWith('sc.exe')), false);
  assert.equal(events.some((entry) => entry.includes('TcpAckFrequency')), false);
  assert.ok(events.some((entry) => entry.startsWith('ipconfig')));
});

test('does not reapply TCP if a backup already exists', async () => {
  const root = sandbox('full-tcp-backup');
  const networkStatePath = path.join(root, 'network-backup.json');
  const serviceStatePath = path.join(root, 'service-backup.json');
  const events = [];

  fs.writeFileSync(
    networkStatePath,
    JSON.stringify({
      version: 1,
      createdAt: '2026-11-07T00:00:00.000Z',
      interfaceGuid: `{${guid}}`,
      entries: [],
    }),
    'utf8'
  );

  const report = await runFullOptimization({
    isAdmin: true,
    ensureSnapshot: async () => {
      events.push('snapshot');
    },
    networkStatePath,
    serviceStatePath,
    systemRunner: makeRunner(events),
    networkRunner: makeRunner(events),
    serviceRunner: makeRunner(events),
    tcpRunner: makeRunner(events),
    tcpAudit: { available: true, adapter: { interfaceGuid: guid } },
  });

  assert.equal(report.summary.tcp, 0);
  assert.ok(report.steps.some((step) => step.id === 'full-tcp' && step.status === 'info'));
  assert.equal(events.some((entry) => entry.includes('TcpAckFrequency')), false);
});

test('includes RAM in single pass and only trims under pressure', async () => {
  const events = [];
  let memoryCalls = 0;

  const report = await runFullOptimization({
    isAdmin: true,
    ensureSnapshot: async () => events.push('snapshot'),
    networkStatePath: null,
    serviceStatePath: null,
    systemRunner: makeRunner(events),
    networkRunner: makeRunner(events),
    serviceRunner: makeRunner(events),
    tcpRunner: makeRunner(events),
    readMemory: () => ({ total: 16 * GB, free: 1 * GB }),
    optimizeMemory: async (options) => {
      memoryCalls += 1;
      assert.equal(options.isAdmin, true);
      assert.deepEqual(Object.keys(options).sort(), ['isAdmin']);
      return {
        trimmed: 2,
        workingSetFreedBytes: 256 * MB,
        attempted: 5,
        skipped: false,
        simulated: false,
      };
    },
  });

  assert.equal(memoryCalls, 1);
  assert.equal(report.summary.ram.usedPercent, 94);
  assert.equal(report.summary.ram.trimmed, 2);
  assert.equal(report.summary.freedBytes, 256 * MB);
  const ramStep = report.steps.find((step) => step.id === 'full-ram');
  assert.ok(ramStep && ramStep.status === 'ok');
  assert.match(ramStep.meta, /94% used/);
  assert.doesNotMatch(ramStep.meta, /\d\.\d%/);
});

test('does not trim RAM if pressure is low', async () => {
  const events = [];
  let memoryCalls = 0;

  const report = await runFullOptimization({
    isAdmin: false,
    ensureSnapshot: async () => events.push('snapshot'),
    networkStatePath: null,
    serviceStatePath: null,
    systemRunner: makeRunner(events),
    networkRunner: makeRunner(events),
    serviceRunner: makeRunner(events),
    tcpRunner: makeRunner(events),
    readMemory: () => ({ total: 16 * GB, free: 14 * GB }),
    optimizeMemory: async () => {
      memoryCalls += 1;
      return { trimmed: 1, workingSetFreedBytes: MB };
    },
  });

  assert.equal(memoryCalls, 0);
  assert.equal(report.summary.ram.skipped, true);
  assert.ok(report.steps.some((step) => step.id === 'full-ram' && /No trim was needed/.test(step.detail)));
});

test('a failed Windows pass restores the snapshot automatically', async () => {
  const root = sandbox('full-auto-rollback');
  const events = [];
  const failing = async (command, args = []) => {
    events.push([command, ...args].join(' '));
    if (command === 'reg' && args[0] === 'add') throw new Error('access denied');
    return { ok: true, stdout: '', stderr: '' };
  };
  let restored = 0;

  const report = await runFullOptimization({
    isAdmin: true,
    ensureSnapshot: async () => {
      events.push('snapshot');
    },
    restoreSnapshot: async () => {
      restored += 1;
      return { ok: true, registryRestored: 3 };
    },
    networkStatePath: path.join(root, 'network-backup.json'),
    serviceStatePath: path.join(root, 'service-backup.json'),
    systemRunner: failing,
    networkRunner: makeRunner(events),
    serviceRunner: makeRunner(events),
    tcpRunner: makeRunner(events),
    tcpAudit: { available: true, adapter: { interfaceGuid: guid } },
  });

  assert.equal(restored, 1, 'the snapshot must be restored once');
  const rollback = report.steps.find((step) => step.id === 'full-auto-rollback');
  assert.ok(rollback, 'the report must name the automatic rollback');
  assert.equal(rollback.status, 'ok');
  assert.match(rollback.meta, /3 values restored/);
  assert.ok(report.steps.some((step) => step.id === 'full-windows' && step.status === 'error'));
});

test('a failed rollback is reported and does not hide the Windows error', async () => {
  const root = sandbox('full-auto-rollback-fail');
  const events = [];
  const failing = async (command, args = []) => {
    events.push([command, ...args].join(' '));
    if (command === 'reg' && args[0] === 'add') throw new Error('access denied');
    return { ok: true, stdout: '', stderr: '' };
  };

  const report = await runFullOptimization({
    isAdmin: true,
    ensureSnapshot: async () => {},
    restoreSnapshot: async () => {
      throw new Error('snapshot is corrupt');
    },
    networkStatePath: path.join(root, 'network-backup.json'),
    serviceStatePath: path.join(root, 'service-backup.json'),
    systemRunner: failing,
    networkRunner: makeRunner(events),
    serviceRunner: makeRunner(events),
    tcpRunner: makeRunner(events),
    tcpAudit: { available: true, adapter: { interfaceGuid: guid } },
  });

  const rollback = report.steps.find((step) => step.id === 'full-auto-rollback');
  assert.ok(rollback, 'the report must name the failed rollback');
  assert.equal(rollback.status, 'error');
  assert.match(rollback.detail, /snapshot is corrupt/);
  assert.ok(report.steps.some((step) => step.id === 'full-windows' && step.status === 'error'));
});
