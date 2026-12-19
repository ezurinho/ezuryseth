'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isCriticalProcess,
  repairTargets,
  repairPlan,
  repairListeners,
} = require('../src/repair-listeners');

const PORTS = [
  { address: '0.0.0.0', port: 445, pid: 4, process: 'System', exposed: true, scope: 'exposed' },
  { address: '127.0.0.1', port: 3000, pid: 4321, process: 'node', exposed: false, scope: 'loopback' },
  { address: '0.0.0.0', port: 27036, pid: 9012, process: 'steam', exposed: true, scope: 'exposed' },
  { address: '::', port: 8080, pid: 9012, process: 'steam', exposed: true, scope: 'exposed' },
  { address: '0.0.0.0', port: 135, pid: 880, process: 'svchost', exposed: true, scope: 'exposed' },
  { address: '0.0.0.0', port: 6660, pid: 7000, process: 'explorer', exposed: true, scope: 'exposed' },
  { address: '0.0.0.0', port: 9000, pid: 4242, process: 'ezuryseth', exposed: true, scope: 'exposed' },
  { address: '0.0.0.0', port: 9001, pid: 4243, process: 'unknown', exposed: true, scope: 'exposed' },
  { address: '192.168.1.20', port: 5000, pid: 6100, process: 'python', exposed: true, scope: 'exposed' },
];

test('critical names and small pids are refused', () => {
  assert.equal(isCriticalProcess('System', 4, 100), true);
  assert.equal(isCriticalProcess('svchost', 880, 100), true);
  assert.equal(isCriticalProcess('Explorer.exe', 7000, 100), true);
  assert.equal(isCriticalProcess('node', 100, 100), true, 'own pid');
  assert.equal(isCriticalProcess('unknown', 4321, 100), true);
  assert.equal(isCriticalProcess('', 4321, 100), true);
  assert.equal(isCriticalProcess('steam', 8, 100), false, 'pid 8 is past the kernel range');
  assert.equal(isCriticalProcess('steam', 7, 100), true);
  assert.equal(isCriticalProcess('node', 4321, 100), false);
});

test('targets include exposed user listeners only, one entry per pid', () => {
  const targets = repairTargets(PORTS, { selfPid: 100 });
  assert.deepEqual(targets, [
    { pid: 6100, process: 'python', ports: [5000], addresses: ['192.168.1.20'] },
    { pid: 9012, process: 'steam', ports: [8080, 27036], addresses: ['0.0.0.0', '::'] },
  ]);
  assert.deepEqual(repairTargets([], {}), []);
  assert.deepEqual(repairTargets(null, {}), []);
});

test('plan refuses pids that are not flagged and reports why', () => {
  const { plan, skipped } = repairPlan(PORTS, [9012, 880, 4321, 4], { selfPid: 100 });
  assert.deepEqual(plan.map((t) => t.pid), [9012]);
  assert.deepEqual(skipped.map((s) => [s.pid, s.reason]), [
    [880, 'protected process'],
    [4321, 'not a flagged listener'],
    [4, 'protected process'],
  ]);
  const all = repairPlan(PORTS, null, { selfPid: 100 });
  assert.deepEqual(all.plan.map((t) => t.pid), [6100, 9012]);
});

test('repair closes each allowed process once and reports failures', async () => {
  const killed = [];
  const result = await repairListeners({
    ports: PORTS,
    pids: [9012, 6100, 880],
    selfPid: 100,
    platform: 'win32',
    kill: async (pid) => {
      killed.push(pid);
      return pid === 6100 ? { ok: false, detail: 'Access is denied.' } : { ok: true, detail: 'SUCCESS' };
    },
  });
  assert.deepEqual(killed, [6100, 9012]);
  assert.deepEqual(result.closed, [{ pid: 9012, process: 'steam', ports: [8080, 27036] }]);
  assert.equal(result.failed.length, 1);
  assert.equal(result.failed[0].pid, 6100);
  assert.equal(result.skipped[0].pid, 880);
  assert.equal(result.cancelled, false);
  assert.equal(result.detail, '1 closed · 1 failed · 1 skipped.');
});

test('cancel stops between processes and reports what is left', async () => {
  let calls = 0;
  const result = await repairListeners({
    ports: PORTS,
    pids: null,
    selfPid: 100,
    platform: 'win32',
    isCancelled: () => calls >= 1,
    kill: async () => {
      calls += 1;
      return { ok: true, detail: 'SUCCESS' };
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.cancelled, true);
  assert.deepEqual(result.closed.map((c) => c.pid), [6100]);
  assert.deepEqual(result.remaining.map((r) => r.pid), [9012]);
  assert.match(result.detail, /cancelled/);
});

test('repair refuses non-Windows and never kills an unlisted pid', async () => {
  const none = await repairListeners({ ports: PORTS, pids: null, platform: 'linux' });
  assert.equal(none.ok, false);
  let killed = false;
  const result = await repairListeners({
    ports: PORTS,
    pids: [4, 445],
    selfPid: 100,
    platform: 'win32',
    kill: async () => {
      killed = true;
      return { ok: true };
    },
  });
  assert.equal(killed, false);
  assert.deepEqual(result.closed, []);
});
