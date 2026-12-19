'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  CHAIN_MAX,
  CMD_LIMIT,
  PATH_LIMIT,
  detailsScript,
  parsePortDetails,
  readPortDetails,
} = require('../src/port-details');

const SAMPLE = '\uFEFF{"pid":4321,"name":"node.exe","path":"C:\\\\\\\\Program Files\\\\\\\\nodejs\\\\\\\\node.exe","commandLine":"node server.js --port 3000","parentPid":1200,"parentName":"powershell.exe","user":"ezur","startedAt":"2026-12-19T08:15:02Z","chain":[{"name":"powershell.exe","pid":1200},{"name":"explorer.exe","pid":800},{"name":"userinit.exe","pid":300}]}';

test('parses a real Windows process details document', () => {
  const details = parsePortDetails(SAMPLE);
  assert.deepEqual(details, {
    pid: 4321,
    name: 'node.exe',
    path: 'C:\\\\Program Files\\\\nodejs\\\\node.exe',
    commandLine: 'node server.js --port 3000',
    parentPid: 1200,
    parentName: 'powershell.exe',
    chain: [
      { pid: 1200, name: 'powershell.exe' },
      { pid: 800, name: 'explorer.exe' },
      { pid: 300, name: 'userinit.exe' },
    ],
    user: 'ezur',
    startedAt: '2026-12-19T08:15:02Z',
  });
});

test('protected processes without path or command line keep the readable fields', () => {
  const details = parsePortDetails('{"pid":4,"name":"System","path":null,"commandLine":null,"parentPid":0,"parentName":"","user":"","startedAt":""}');
  assert.equal(details.pid, 4);
  assert.equal(details.name, 'System');
  assert.equal(details.path, '');
  assert.equal(details.commandLine, '');
  assert.equal(details.parentPid, 0);
  assert.equal(details.startedAt, '');
});

test('long command lines are clipped and whitespace is folded', () => {
  const long = `node   ${'x'.repeat(600)}`;
  const details = parsePortDetails(JSON.stringify({ pid: 9, name: 'node.exe', commandLine: long }));
  assert.equal(details.commandLine.length, CMD_LIMIT);
  assert.ok(details.commandLine.endsWith('…'));
  assert.ok(!details.commandLine.includes('  '));
  const detailsPath = parsePortDetails(JSON.stringify({ pid: 9, name: 'node.exe', path: 'C:\\' + 'a'.repeat(500) }));
  assert.equal(detailsPath.path.length, PATH_LIMIT);
});

test('a finished process and broken output are rejected with a clear message', () => {
  assert.throws(() => parsePortDetails('{}'), /no longer running/);
  assert.throws(() => parsePortDetails(''), /readable process details/);
  assert.throws(() => parsePortDetails('{not json}'), /invalid process details/);
  assert.throws(() => parsePortDetails('[{"pid":1},{"pid":2}]'), /invalid process details/);
  assert.throws(() => parsePortDetails('[1,2]'), /readable process details/);
});

test('the script only carries a validated integer pid', () => {
  const script = detailsScript(4321);
  assert.match(script, /\$procId = 4321/);
  assert.equal(detailsScript(4), detailsScript('4'));
  assert.throws(() => detailsScript(0), /process id/);
  assert.throws(() => detailsScript('../x'), /process id/);
  assert.throws(() => detailsScript(5e10), /process id/);
  assert.ok(!detailsScript(4321).includes('Stop-Process'));
});

test('readPortDetails runs PowerShell hidden and maps results and failures', async () => {
  let seen = null;
  const runner = (command, args) => {
    seen = { command, args };
    return Promise.resolve({ ok: true, stdout: SAMPLE, stderr: '' });
  };
  const result = await readPortDetails(4321, { platform: 'win32', runner });
  assert.equal(seen.command, 'powershell.exe');
  assert.ok(seen.args.includes('-NoProfile'));
  assert.match(seen.args[seen.args.length - 1], /\$procId = 4321/);
  assert.equal(result.readable, true);
  assert.equal(result.name, 'node.exe');
  assert.equal(result.detail, '');

  const gone = await readPortDetails(4321, { platform: 'win32', runner: () => Promise.resolve({ ok: false, stdout: '{}', stderr: '' }) });
  assert.equal(gone.readable, false);
  assert.match(gone.detail, /no longer running/);

  const broken = await readPortDetails(4321, { platform: 'win32', runner: () => Promise.resolve({ ok: false, stdout: '', stderr: 'denied' }) });
  assert.equal(broken.readable, false);
  assert.match(broken.detail, /Could not read/);

  const other = await readPortDetails(4321, { platform: 'linux', runner });
  assert.equal(other.available, false);
  assert.match(other.detail, /Only available on Windows/);

  const bad = await readPortDetails('nope', { platform: 'win32', runner });
  assert.equal(bad.readable, false);
  assert.match(bad.detail, /process id/);
});

test('the ancestor chain accepts one object, cuts loops and repeats, and stays capped', () => {
  const one = parsePortDetails(JSON.stringify({ pid: 9, name: 'node.exe', parentPid: 1200, parentName: 'pwsh.exe', chain: { name: 'pwsh.exe', pid: 1200 } }));
  assert.deepEqual(one.chain, [{ pid: 1200, name: 'pwsh.exe' }]);
  const none = parsePortDetails(JSON.stringify({ pid: 9, name: 'node.exe', chain: [] }));
  assert.deepEqual(none.chain, []);
  const junk = parsePortDetails(JSON.stringify({ pid: 9, name: 'node.exe', chain: [{ pid: 5, name: 'a.exe' }, { pid: 5, name: 'dup.exe' }, { pid: 0, name: 'zero.exe' }, { pid: '../x', name: 'bad.exe' }, null, 'x', { pid: 6, name: 'b.exe' }] }));
  assert.deepEqual(junk.chain, [{ pid: 5, name: 'a.exe' }, { pid: 6, name: 'b.exe' }]);
  const many = Array.from({ length: 9 }, (_, i) => ({ pid: 100 + i, name: `p${i}.exe` }));
  const capped = parsePortDetails(JSON.stringify({ pid: 9, name: 'node.exe', chain: many }));
  assert.equal(capped.chain.length, CHAIN_MAX);
  assert.deepEqual(capped.chain.map((item) => item.pid), [100, 101, 102, 103, 104]);
  const longName = parsePortDetails(JSON.stringify({ pid: 9, name: 'node.exe', chain: [{ pid: 5, name: 'x'.repeat(200) }] }));
  assert.equal(longName.chain[0].name.length, 80);
});

test('the script walks the parent chain a bounded number of steps, read-only', () => {
  const script = detailsScript(4321);
  assert.match(script, /\$chain = @\(\)/);
  assert.match(script, /\$i -lt 5/);
  assert.match(script, /ConvertTo-Json -Compress -Depth 5/);
  assert.ok(!script.includes('Stop-Process'));
});
