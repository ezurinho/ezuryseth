'use strict';

// The listening ports list is read-only: it parses the TCP listeners, marks
// the ones reachable from the network and never stops or changes a process.
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  LIST_LIMIT,
  LISTENING_PORTS_SCRIPT,
  isLoopbackAddress,
  parseListeningPorts,
  summarizeListeningPorts,
  readListeningPorts,
} = require('../src/listening-ports');

test('the script only reads TCP listeners and process names', () => {
  assert.match(LISTENING_PORTS_SCRIPT, /Get-NetTCPConnection -State Listen/);
  assert.match(LISTENING_PORTS_SCRIPT, /Get-Process -Id/);
  assert.doesNotMatch(LISTENING_PORTS_SCRIPT, /Stop-Process|Start-Process|Remove-Item|Set-ItemProperty|New-NetFirewallRule/);
});

test('loopback addresses are told apart from reachable listeners', () => {
  for (const address of ['127.0.0.1', '127.0.0.53', '::1', '[::1]', 'localhost', '::ffff:127.0.0.1']) {
    assert.equal(isLoopbackAddress(address), true, address);
  }
  for (const address of ['0.0.0.0', '::', '192.168.1.20', '10.0.0.5', '::ffff:192.168.1.20', '']) {
    assert.equal(isLoopbackAddress(address), false, address);
  }
});

test('the parser dedupes, sorts by port and marks the scope', () => {
  const stdout = JSON.stringify([
    { address: '0.0.0.0', port: 445, pid: 4, process: 'System' },
    { address: '127.0.0.1', port: 3000, pid: 4321, process: 'node' },
    { address: '127.0.0.1', port: 3000, pid: 4321, process: 'node' },
    { address: '::1', port: 5432, pid: 555, process: 'postgres' },
    { address: '0.0.0.0', port: 0, pid: 1, process: 'bad-port' },
    { address: '0.0.0.0', port: 70000, pid: 1, process: 'bad-port' },
  ]);
  const ports = parseListeningPorts(stdout);
  assert.equal(ports.length, 3);
  assert.deepEqual(ports.map((port) => `${port.process}:${port.port}`), ['System:445', 'node:3000', 'postgres:5432']);
  assert.equal(ports[0].exposed, true);
  assert.equal(ports[0].scope, 'exposed');
  assert.equal(ports[1].exposed, false);
  assert.equal(ports[1].scope, 'loopback');
  assert.equal(ports[2].scope, 'loopback');
});

test('a single listener object and an unnamed process still become rows', () => {
  const ports = parseListeningPorts('{"address":"0.0.0.0","port":8080,"pid":4,"process":""}');
  assert.equal(ports.length, 1);
  assert.equal(ports[0].process, 'System');
  assert.equal(ports[0].exposed, true);
  assert.deepEqual(parseListeningPorts('[]'), []);
  assert.throws(() => parseListeningPorts('not json at all'), /readable port list/);
  assert.throws(() => parseListeningPorts('{ "address": '), /readable port list/);
});

test('the summary counts exposed, loopback and named processes', () => {
  const ports = [
    { address: '0.0.0.0', port: 445, pid: 4, process: 'System', exposed: true, scope: 'exposed' },
    { address: '127.0.0.1', port: 3000, pid: 4321, process: 'node', exposed: false, scope: 'loopback' },
    { address: '::', port: 5357, pid: 222, process: 'svchost', exposed: true, scope: 'exposed' },
    { address: '::1', port: 5432, pid: 555, process: 'postgres', exposed: false, scope: 'loopback' },
  ];
  const summary = summarizeListeningPorts(ports);
  assert.equal(summary.count, 4);
  assert.equal(summary.exposed, 2);
  assert.equal(summary.loopback, 2);
  assert.equal(summary.processes, 4);
  assert.equal(summary.detail, '4 listening ports · 2 reachable from the network · 2 loopback.');
  assert.equal(summary.truncated, false);
  const capped = summarizeListeningPorts(ports, { limit: 2 });
  assert.equal(capped.ports.length, 2);
  assert.equal(capped.truncated, true);
  assert.equal(summarizeListeningPorts([]).detail, 'No TCP listening ports found.');
  assert.equal(summarizeListeningPorts([]).count, 0);
  assert.equal(summarizeListeningPorts(null).readable, true);
});

test('the reader runs PowerShell hidden on Windows and returns the summary', async () => {
  const calls = [];
  const runner = async (command, args) => {
    calls.push({ command, args });
    return {
      ok: true,
      stdout: JSON.stringify([
        { address: '0.0.0.0', port: 445, pid: 4, process: 'System' },
        { address: '127.0.0.1', port: 3000, pid: 4321, process: 'node' },
      ]),
    };
  };
  const result = await readListeningPorts({ platform: 'win32', runner });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, 'powershell.exe');
  assert.ok(calls[0].args.includes('-NoProfile'));
  assert.equal(result.available, true);
  assert.equal(result.readable, true);
  assert.equal(result.count, 2);
  assert.equal(result.exposed, 1);
  assert.equal(result.loopback, 1);
  assert.equal(result.processes, 2);
  assert.match(result.detail, /^2 listening ports · 1 reachable from the network · 1 loopback\.$/);
});

test('the reader fails closed on other platforms and bad replies', async () => {
  const other = await readListeningPorts({ platform: 'linux', runner: () => { throw new Error('no'); } });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.ports.length, 0);

  const bad = await readListeningPorts({ platform: 'win32', runner: async () => ({ ok: false, stdout: '', stderr: 'denied' }) });
  assert.equal(bad.readable, false);
  assert.equal(bad.detail, 'Could not read the listening ports.');

  const junk = await readListeningPorts({ platform: 'win32', runner: async () => ({ ok: true, stdout: 'noise' }) });
  assert.equal(junk.readable, false);

  const crash = await readListeningPorts({ platform: 'win32', runner: async () => { throw new Error('boom'); } });
  assert.equal(crash.readable, false);
});

test('the default list limit is named', () => {
  assert.equal(LIST_LIMIT, 80);
});
