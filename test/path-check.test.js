'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  PATH_TIMEOUT_MS,
  PATH_SOFT_LIMIT,
  PATH_HARD_LIMIT,
  USER_PATH_KEY,
  MACHINE_PATH_KEY,
  expandVars,
  splitPath,
  stripQuotes,
  isAbsoluteEntry,
  entryKey,
  buildPathReport,
  pathText,
  readPathCheck,
} = require('../src/path-check');

const ENV = { SystemRoot: 'C:\\Windows', USERPROFILE: 'C:\\Users\\ana' };

function folderSet(list) {
  const set = new Set(list.map((item) => item.replace(/[\\/]+$/, '').toLowerCase()));
  return (folder) => set.has(String(folder).replace(/[\\/]+$/, '').toLowerCase());
}

const REAL_USER = 'C:\\Users\\ana\\AppData\\Local\\Microsoft\\WindowsApps;C:\\Tools\\bin;C:\\Tools\\bin\\;"C:\\Program Files\\My App";bin;%NOPE%\\x';
const REAL_MACHINE = '%SystemRoot%\\system32;%SystemRoot%;C:\\Windows\\System32\\Wbem;C:\\Program Files\\Git\\cmd;C:\\Gone\\Old';
const REAL_EXISTS = folderSet([
  'C:\\Users\\ana\\AppData\\Local\\Microsoft\\WindowsApps',
  'C:\\Tools\\bin',
  'C:\\Windows\\system32',
  'C:\\Windows',
  'C:\\Windows\\System32\\Wbem',
  'C:\\Program Files\\Git\\cmd',
]);

test('expandVars reads the variables, ignores case and keeps unknown names', () => {
  assert.equal(expandVars('%SystemRoot%\\system32', ENV), 'C:\\Windows\\system32');
  assert.equal(expandVars('%systemroot%\\system32', ENV), 'C:\\Windows\\system32');
  assert.equal(expandVars('%USERPROFILE%\\bin;%SystemRoot%', ENV), 'C:\\Users\\ana\\bin;C:\\Windows');
  assert.equal(expandVars('%NOPE%\\x', ENV), '%NOPE%\\x');
  assert.equal(expandVars('C:\\plain', ENV), 'C:\\plain');
  assert.equal(expandVars('', ENV), '');
});

test('splitPath, stripQuotes, isAbsoluteEntry and entryKey read the entry shapes', () => {
  assert.deepEqual(splitPath('a;b ; ;c'), ['a', 'b', 'c']);
  assert.deepEqual(splitPath(''), []);
  assert.deepEqual(stripQuotes('"C:\\Program Files\\App"'), { text: 'C:\\Program Files\\App', quoted: true });
  assert.deepEqual(stripQuotes('C:\\Tools\\bin'), { text: 'C:\\Tools\\bin', quoted: false });
  assert.deepEqual(stripQuotes('"C:\\half'), { text: '"C:\\half', quoted: false });
  assert.equal(isAbsoluteEntry('C:\\Tools'), true);
  assert.equal(isAbsoluteEntry('c:/tools'), true);
  assert.equal(isAbsoluteEntry('C:'), true);
  assert.equal(isAbsoluteEntry('\\\\server\\share\\tools'), true);
  assert.equal(isAbsoluteEntry('bin'), false);
  assert.equal(isAbsoluteEntry('.\\tools'), false);
  assert.equal(isAbsoluteEntry('%NOPE%\\x'), false);
  assert.equal(entryKey('C:\\Tools\\Bin\\'), 'c:\\tools\\bin');
  assert.equal(entryKey('C:\\Tools\\Bin'), 'c:\\tools\\bin');
  assert.equal(PATH_TIMEOUT_MS, 2500);
  assert.equal(PATH_SOFT_LIMIT, 2047);
  assert.equal(PATH_HARD_LIMIT, 4095);
  assert.equal(USER_PATH_KEY, 'HKCU\\Environment');
  assert.equal(MACHINE_PATH_KEY, 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment');
});

test('the real PC shape lists missing folders, duplicates, quotes, relative and unknown entries', () => {
  const report = buildPathReport({ user: REAL_USER, machine: REAL_MACHINE, env: ENV, exists: REAL_EXISTS });
  assert.equal(report.summary, '6 user entries \u00b7 5 machine entries \u00b7 2 missing \u00b7 1 duplicate \u00b7 1 quoted \u00b7 1 relative \u00b7 1 unknown variable.');
  assert.equal(report.detail, 'read from the user and machine PATH \u00b7 read-only. nothing is changed.');
  assert.equal(report.tone, 'warn');
  assert.deepEqual(report.stats, { user: '6', machine: '5', missing: '2', duplicates: '1', status: 'check' });
  assert.deepEqual(report.rows.map((row) => row.id), ['user', 'machine', 'missing', 'duplicates', 'quoted', 'relative', 'unknown', 'length']);
  assert.equal(report.rows[0].detail, '6 entries \u00b7 1 missing.');
  assert.equal(report.rows[0].state, 'check');
  assert.equal(report.rows[0].warn, true);
  assert.equal(report.rows[1].detail, '5 entries \u00b7 1 missing.');
  assert.equal(report.rows[1].state, 'check');
  assert.equal(report.rows[1].warn, true);
  assert.equal(report.rows[2].detail, 'C:\\Program Files\\My App; C:\\Gone\\Old');
  assert.equal(report.rows[2].state, 'missing');
  assert.equal(report.rows[2].warn, true);
  assert.equal(report.rows[3].detail, 'C:\\Tools\\bin (2\u00d7)');
  assert.equal(report.rows[3].state, 'duplicate');
  assert.equal(report.rows[3].warn, true);
  assert.equal(report.rows[4].detail, '"C:\\Program Files\\My App"');
  assert.equal(report.rows[4].state, 'quoted');
  assert.equal(report.rows[4].warn, true);
  assert.equal(report.rows[5].detail, 'bin');
  assert.equal(report.rows[5].state, 'relative');
  assert.equal(report.rows[5].warn, true);
  assert.equal(report.rows[6].detail, '%NOPE%\\x');
  assert.equal(report.rows[6].state, 'unknown');
  assert.equal(report.rows[6].warn, true);
  assert.equal(report.rows[7].state, 'ok');
  assert.equal(report.rows[7].warn, false);
  assert.match(report.rows[7].detail, /^[\d,]+ chars \u00b7 under the 2,047 limit\.$/);
});

test('a clean PC shape reads calm with every folder found', () => {
  const user = 'C:\\Users\\ana\\AppData\\Local\\Microsoft\\WindowsApps;C:\\Tools\\bin';
  const machine = 'C:\\Windows\\system32;C:\\Windows;C:\\Program Files\\Git\\cmd';
  const report = buildPathReport({ user, machine, env: ENV, exists: REAL_EXISTS });
  assert.equal(report.summary, '2 user entries \u00b7 3 machine entries \u00b7 all folders found.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { user: '2', machine: '3', missing: '0', duplicates: '0', status: 'clean' });
  assert.equal(report.rows.every((row) => row.state === 'ok' && row.warn === false), true);
  assert.equal(report.rows[2].detail, 'none \u2014 every folder exists.');
  assert.equal(report.rows[3].detail, 'none \u2014 every entry is unique.');
  assert.equal(report.rows[4].detail, 'none \u2014 no quotes around entries.');
  assert.equal(report.rows[5].detail, 'none \u2014 every entry is a full path.');
  assert.equal(report.rows[6].detail, 'none \u2014 every variable is known.');
});

test('a single entry reads singular and an empty PATH reads zero entries', () => {
  const one = buildPathReport({ user: '', machine: 'C:\\Windows', env: ENV, exists: () => true });
  assert.equal(one.summary, '0 user entries \u00b7 1 machine entry \u00b7 all folders found.');
  assert.equal(one.rows[0].detail, '0 entries \u00b7 0 missing.');
  assert.equal(one.rows[1].detail, '1 entry \u00b7 0 missing.');
  const none = buildPathReport({ user: '', machine: '', env: ENV, exists: () => true });
  assert.equal(none.summary, '0 user entries \u00b7 0 machine entries \u00b7 all folders found.');
  assert.equal(none.tone, 'ok');
});

test('a long merged PATH turns the card amber at the 2,047 limit', () => {
  const parts = [];
  for (let i = 0; i < 60; i += 1) parts.push(`C:\\Folder${String(i).padStart(2, '0')}${'x'.repeat(30)}`);
  const machine = parts.join(';');
  const report = buildPathReport({ user: '', machine, env: ENV, exists: () => true });
  assert.ok(machine.length > PATH_SOFT_LIMIT && machine.length < PATH_HARD_LIMIT);
  assert.equal(report.tone, 'warn');
  assert.equal(report.rows[7].state, 'long');
  assert.equal(report.rows[7].warn, true);
  assert.match(report.rows[7].detail, /^[\d,]+ chars \u00b7 over the 2,047 limit\.$/);
  assert.match(report.summary, /\u00b7 path [\d,]+ chars\.$/);
});

test('a PATH over the 4,095 limit names the hard limit', () => {
  const user = Array.from({ length: 300 }, (_, i) => `C:\\U${String(i).padStart(3, '0')}${'y'.repeat(10)}`).join(';');
  const report = buildPathReport({ user, machine: 'C:\\Windows', env: ENV, exists: () => true });
  assert.ok(user.length > PATH_HARD_LIMIT);
  assert.equal(report.tone, 'warn');
  assert.equal(report.rows[0].state, 'check');
  assert.equal(report.rows[0].warn, true);
  assert.equal(report.rows[7].state, 'long');
  assert.match(report.rows[7].detail, /^[\d,]+ chars \u00b7 over the 4,095 limit\.$/);
  assert.match(report.summary, /\u00b7 over the 4,095 limit\.$/);
});

test('long problem lists stop at four items and count the rest', () => {
  const missing = Array.from({ length: 6 }, (_, i) => `C:\\Gone${i}`).join(';');
  const report = buildPathReport({ user: '', machine: missing, env: ENV, exists: () => false });
  assert.equal(report.rows[2].detail, 'C:\\Gone0; C:\\Gone1; C:\\Gone2; C:\\Gone3; +2 more');
  assert.equal(report.stats.missing, '6');
});

test('pathText lists one plain line per row', () => {
  const report = buildPathReport({ user: REAL_USER, machine: REAL_MACHINE, env: ENV, exists: REAL_EXISTS });
  const lines = pathText(report).split('\n');
  assert.equal(lines[0], 'Ezuryseth path');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines.length, 3 + report.rows.length);
  assert.equal(lines[3], 'user path \u00b7 6 entries \u00b7 1 missing. \u00b7 check');
  assert.equal(lines[5], 'missing folders \u00b7 C:\\Program Files\\My App; C:\\Gone\\Old \u00b7 missing');
});

test('readPathCheck runs both queries and names the failing and non-Windows paths', async () => {
  const calls = [];
  const runQuery = async (key, value) => {
    calls.push([key, value]);
    if (key === USER_PATH_KEY) return '\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_EXPAND_SZ    C:\\Tools\\bin\r\n\r\n';
    return '\r\nHKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment\r\n    Path    REG_EXPAND_SZ    %SystemRoot%\\system32\r\n\r\n';
  };
  const real = await readPathCheck({ platform: 'win32', runQuery, env: ENV, exists: () => true });
  assert.deepEqual(calls, [[USER_PATH_KEY, 'Path'], [MACHINE_PATH_KEY, 'Path']]);
  assert.equal(real.summary, '1 user entry \u00b7 1 machine entry \u00b7 all folders found.');
  assert.equal(real.tone, 'ok');

  const noUser = await readPathCheck({
    platform: 'win32',
    runQuery: async (key) => {
      if (key === USER_PATH_KEY) throw new Error('not found');
      return '    Path    REG_EXPAND_SZ    C:\\Windows\r\n';
    },
    env: ENV,
    exists: () => true,
  });
  assert.equal(noUser.summary, '0 user entries \u00b7 1 machine entry \u00b7 all folders found.');

  await assert.rejects(
    () => readPathCheck({ platform: 'win32', runQuery: async () => { throw new Error('boom'); } }),
    /Windows did not return the PATH values\./
  );

  const other = await readPathCheck({ platform: 'linux', runQuery });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.deepEqual(other.stats, { user: '\u2014', machine: '\u2014', missing: '\u2014', duplicates: '\u2014', status: '\u2014' });
  assert.equal(other.rows.length, 0);
});
