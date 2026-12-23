'use strict';

// The pending restart card reads the flags Windows sets when it wants a
// restart: an update, a servicing package, file changes queued for the next
// start and a computer rename. Every runner is injected, so the test never
// reads the real registry.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  RESTART_KEYS,
  NAME_KEY,
  ACTIVE_NAME_KEY,
  NAME_VALUE,
  RENAME_SCRIPT,
  parseRegValue,
  parseRenameJson,
  formatCount,
  joinNames,
  buildRestartReport,
  restartText,
  readPendingRestart,
} = require('../src/pending-restart');

const RENAME = { present: true, count: 28331, samples: ['gamingservicesproxy_19.dll.0', 'Un_A.exe', '~nsuA.tmp'] };

test('formatCount and joinNames read plain lists', () => {
  assert.equal(formatCount(28331), '28,331');
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(999), '999');
  assert.equal(formatCount(1000000), '1,000,000');
  assert.equal(formatCount('junk'), '0');
  assert.equal(joinNames(['a']), 'a');
  assert.equal(joinNames(['a', 'b']), 'a and b');
  assert.equal(joinNames(['a', 'b', 'c']), 'a, b and c');
  assert.equal(joinNames([]), '');
});

test('parseRegValue reads the value data and parseRenameJson reads the list', () => {
  const stdout = '\r\nHKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\ComputerName\\ComputerName\r\n    ComputerName    REG_SZ    DESKTOP-KAGKOOO\r\n\r\n';
  assert.equal(parseRegValue(stdout, NAME_VALUE), 'DESKTOP-KAGKOOO');
  assert.equal(parseRegValue(stdout, 'Other'), '');
  assert.equal(parseRegValue('', NAME_VALUE), '');
  assert.equal(parseRegValue('    ComputerName    REG_SZ    \r\n', NAME_VALUE), '');

  assert.deepEqual(parseRenameJson('{"present":true,"count":28331,"samples":["a.dll","b.exe"]}'), {
    present: true,
    count: 28331,
    samples: ['a.dll', 'b.exe'],
  });
  assert.deepEqual(parseRenameJson('noise\r\n{"present":true,"count":2,"samples":["a","b","c","d",5]}\r\n'), {
    present: true,
    count: 2,
    samples: ['a', 'b', 'c'],
  });
  assert.deepEqual(parseRenameJson('{"present":false,"count":9,"samples":["a"]}'), { present: false, count: 0, samples: [] });
  assert.equal(parseRenameJson('not json'), null);
  assert.equal(parseRenameJson(''), null);
});

test('the report names each waiting flag and puts waiting rows first', () => {
  const report = buildRestartReport({
    update: true,
    servicing: false,
    packages: false,
    pendingFile: false,
    rename: RENAME,
    nextName: 'DESKTOP-KAGKOOO',
    activeName: 'DESKTOP-XFACTWJ',
  });
  assert.equal(report.tone, 'warn');
  assert.equal(report.total, 3);
  assert.equal(report.unknown, 0);
  assert.equal(report.summary, '3 restart flags are set: windows update, file changes and computer name.');
  assert.equal(report.detail, 'read from the Windows restart flags · read-only. nothing is changed.');
  assert.deepEqual(report.rows.map((row) => row.id), ['update', 'files', 'name', 'servicing']);
  assert.deepEqual(report.rows.map((row) => row.state), ['waiting', 'waiting', 'waiting', 'clear']);
  assert.deepEqual(report.rows.map((row) => row.stateText), ['waiting', 'waiting', 'waiting', 'clear']);
  assert.equal(report.rows[0].detail, 'an update is waiting for a restart.');
  assert.equal(report.rows[1].detail, '28,331 file changes wait for the next start, like gamingservicesproxy_19.dll.0 and Un_A.exe.');
  assert.equal(report.rows[2].detail, 'the pc will be named DESKTOP-KAGKOOO at the next start (now DESKTOP-XFACTWJ).');
  assert.equal(report.rows[3].detail, 'no servicing change is waiting for a restart.');
  const lines = report.text.split('\n');
  assert.equal(lines[0], 'Ezuryseth pending restart');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines[3], 'windows update · waiting · an update is waiting for a restart.');
  assert.equal(lines[4], 'file changes · waiting · 28,331 file changes wait for the next start, like gamingservicesproxy_19.dll.0 and Un_A.exe.');
  assert.equal(lines[5], 'computer name · waiting · the pc will be named DESKTOP-KAGKOOO at the next start (now DESKTOP-XFACTWJ).');
  assert.equal(lines[6], 'windows servicing · clear · no servicing change is waiting for a restart.');
  assert.equal(restartText(report), report.text);
});

test('a clean pc reads calm', () => {
  const report = buildRestartReport({
    update: false,
    servicing: false,
    packages: false,
    rename: { present: false, count: 0, samples: [] },
    nextName: 'DESKTOP-KAGKOOO',
    activeName: 'desktop-kagkooo',
  });
  assert.equal(report.tone, 'ok');
  assert.equal(report.total, 0);
  assert.equal(report.unknown, 0);
  assert.equal(report.summary, 'no restart flag is set right now.');
  assert.equal(report.detail, 'read from the Windows restart flags · read-only. nothing is changed.');
  assert.deepEqual(report.rows.map((row) => row.id), ['update', 'servicing', 'files', 'name']);
  assert.deepEqual(report.rows.map((row) => row.state), ['clear', 'clear', 'clear', 'clear']);
  assert.equal(report.rows[0].detail, 'no update is waiting for a restart.');
  assert.equal(report.rows[2].detail, 'no file change waits for the next start.');
  assert.equal(report.rows[3].detail, 'the computer name is desktop-kagkooo and no rename waits for the next start.');
});

test('one flag reads singular and a single file change reads singular', () => {
  const one = buildRestartReport({
    update: true,
    servicing: false,
    packages: false,
    rename: { present: true, count: 1, samples: ['a.tmp'] },
    nextName: 'PC',
    activeName: 'PC',
  });
  assert.equal(one.summary, '2 restart flags are set: windows update and file changes.');
  assert.equal(one.rows[1].detail, '1 file change waits for the next start, like a.tmp.');

  const single = buildRestartReport({
    update: true,
    servicing: false,
    packages: false,
    rename: { present: true, count: 5, samples: [] },
    nextName: 'PC',
    activeName: 'PC',
  });
  assert.equal(single.summary, '2 restart flags are set: windows update and file changes.');
  assert.equal(single.rows[1].detail, '5 file changes wait for the next start.');

  const onlyUpdate = buildRestartReport({
    update: true,
    servicing: false,
    packages: false,
    rename: { present: false, count: 0, samples: [] },
    nextName: 'PC',
    activeName: 'PC',
  });
  assert.equal(onlyUpdate.summary, '1 restart flag is set: windows update.');
});

test('servicing waits for a package or a pending file', () => {
  const pkg = buildRestartReport({
    update: false,
    servicing: false,
    packages: true,
    rename: { present: false, count: 0, samples: [] },
    nextName: 'PC',
    activeName: 'PC',
  });
  assert.equal(pkg.summary, '1 restart flag is set: windows servicing.');
  assert.equal(pkg.rows[0].id, 'servicing');
  assert.equal(pkg.rows[0].detail, 'windows servicing is waiting for a restart.');

  const file = buildRestartReport({
    update: false,
    servicing: false,
    packages: false,
    pendingFile: true,
    rename: { present: false, count: 0, samples: [] },
    nextName: 'PC',
    activeName: 'PC',
  });
  assert.equal(file.summary, '1 restart flag is set: windows servicing.');
  assert.equal(file.rows[0].detail, 'a servicing file (pending.xml) is still waiting for the next start.');
});

test('unknown flags are named and all unknown reads plainly', () => {
  const allUnknown = buildRestartReport({
    update: null,
    servicing: null,
    packages: null,
    rename: null,
    nextName: '',
    activeName: '',
  });
  assert.equal(allUnknown.tone, 'ok');
  assert.equal(allUnknown.total, 0);
  assert.equal(allUnknown.unknown, 4);
  assert.equal(allUnknown.summary, 'the restart flags could not be read.');
  assert.equal(allUnknown.detail, 'the restart flags could not be read · read-only. nothing is changed.');
  assert.deepEqual(allUnknown.rows.map((row) => row.stateText), ['could not read', 'could not read', 'could not read', 'could not read']);

  const partial = buildRestartReport({
    update: null,
    servicing: false,
    packages: false,
    rename: { present: false, count: 0, samples: [] },
    nextName: 'PC',
    activeName: 'PC',
  });
  assert.equal(partial.summary, 'no restart flag is set right now.');
  assert.equal(partial.detail, 'read from the Windows restart flags · 1 could not be read · read-only. nothing is changed.');
  assert.equal(partial.rows[0].id, 'update');
  assert.equal(partial.rows[0].state, 'unknown');
  assert.equal(partial.rows[0].detail, 'the update restart flag could not be read.');
});

test('readPendingRestart runs reg and powershell and reads the pending file', async () => {
  const calls = [];
  const runner = async (command, args) => {
    calls.push([command, ...args]);
    if (command === 'powershell') {
      return { ok: true, stdout: '{"present":true,"count":2,"samples":["a.tmp","b.tmp"]}' };
    }
    if (args[1] === RESTART_KEYS.update) return { ok: false, stdout: '', stderr: 'not found' };
    if (args[1] === RESTART_KEYS.servicing) return { ok: true, stdout: 'HKEY_LOCAL_MACHINE' };
    if (args[1] === RESTART_KEYS.packages) return { ok: false, stdout: '', stderr: 'not found' };
    if (args[1] === NAME_KEY) return { ok: true, stdout: '    ComputerName    REG_SZ    DESKTOP-KAGKOOO\r\n' };
    if (args[1] === ACTIVE_NAME_KEY) return { ok: true, stdout: '    ComputerName    REG_SZ    DESKTOP-XFACTWJ\r\n' };
    return { ok: false, stdout: '' };
  };
  const seenFiles = [];
  const report = await readPendingRestart({
    platform: 'win32',
    runner,
    exists: (file) => { seenFiles.push(file); return true; },
    systemRoot: 'C:\\Windows',
  });
  assert.equal(report.available, true);
  assert.equal(report.readable, true);
  assert.equal(report.tone, 'warn');
  assert.equal(report.total, 3);
  assert.equal(report.summary, '3 restart flags are set: windows servicing, file changes and computer name.');
  assert.deepEqual(report.rows.map((row) => row.id), ['servicing', 'files', 'name', 'update']);
  assert.equal(seenFiles.length, 1);
  assert.match(seenFiles[0], /WinSxS[\\/]pending\.xml$/);
  assert.ok(calls.some((call) => call[0] === 'reg' && call.includes(RESTART_KEYS.update)));
  assert.ok(calls.some((call) => call[0] === 'powershell' && call.includes(RENAME_SCRIPT)));
  assert.ok(calls.every((call) => call[0] === 'reg' || call[0] === 'powershell'));

  const nonWindows = await readPendingRestart({ platform: 'linux', runner: () => { throw new Error('must not run'); } });
  assert.equal(nonWindows.available, false);
  assert.equal(nonWindows.summary, 'Not available on this system.');
  assert.deepEqual(nonWindows.rows, []);

  const failing = await readPendingRestart({
    platform: 'win32',
    runner: async () => { throw new Error('reg missing'); },
    exists: () => false,
  });
  assert.equal(failing.available, true);
  assert.equal(failing.summary, 'the restart flags could not be read.');
  assert.equal(failing.unknown, 4);
});
