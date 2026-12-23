'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  CRASH_CONTROL_KEY,
  DUMP_TYPES,
  parseRegNumber,
  expandPath,
  parseCrashControl,
  readDumpFolder,
  readDumpFile,
  formatAge,
  buildCrashDumpReport,
  crashDumpText,
  readCrashDumpCheck,
} = require('../src/crash-dump-check');

const CRASH_REAL = [
  'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\CrashControl',
  '    AutoReboot    REG_DWORD    0x1',
  '    DumpFile    REG_EXPAND_SZ    %SystemRoot%\\MEMORY.DMP',
  '    DumpLogLevel    REG_DWORD    0x0',
  '    EnableLogFile    REG_DWORD    0x1',
  '    LogEvent    REG_DWORD    0x1',
  '    Overwrite    REG_DWORD    0x1',
  '    DumpFilters    REG_MULTI_SZ    dumpfve.sys',
  '    CrashDumpEnabled    REG_DWORD    0x3',
  '    MinidumpDir    REG_EXPAND_SZ    %SystemRoot%\\Minidump',
  '    MinidumpsCount    REG_DWORD    0x10',
  '    DisplayParameters    REG_DWORD    0x1',
].join('\r\n');

const CRASH_AUTO = [
  'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\CrashControl',
  '    AutoReboot    REG_DWORD    0x0',
  '    DumpFile    REG_EXPAND_SZ    D:\\dumps\\MEMORY.DMP',
  '    Overwrite    REG_DWORD    0x0',
  '    CrashDumpEnabled    REG_DWORD    0x7',
  '    MinidumpDir    REG_EXPAND_SZ    D:\\dumps\\Minidump',
].join('\r\n');

const CRASH_NONE = [
  'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\CrashControl',
  '    AutoReboot    REG_DWORD    0x1',
  '    DumpFile    REG_EXPAND_SZ    %SystemRoot%\\MEMORY.DMP',
  '    Overwrite    REG_DWORD    0x1',
  '    CrashDumpEnabled    REG_DWORD    0x0',
  '    MinidumpDir    REG_EXPAND_SZ    %SystemRoot%\\Minidump',
].join('\r\n');

test('parseRegNumber reads hex and decimal registry values', () => {
  assert.equal(parseRegNumber(CRASH_REAL, 'CrashDumpEnabled'), 3);
  assert.equal(parseRegNumber(CRASH_REAL, 'AutoReboot'), 1);
  assert.equal(parseRegNumber(CRASH_REAL, 'Overwrite'), 1);
  assert.equal(parseRegNumber(CRASH_AUTO, 'CrashDumpEnabled'), 7);
  assert.equal(parseRegNumber('    Count    REG_DWORD    16\r\n', 'Count'), 16);
  assert.equal(parseRegNumber('junk', 'AutoReboot'), null);
  assert.equal(parseRegNumber('', 'AutoReboot'), null);
});

test('expandPath expands the Windows folder variables', () => {
  assert.equal(expandPath('%SystemRoot%\\MEMORY.DMP', 'C:\\Windows'), 'C:\\Windows\\MEMORY.DMP');
  assert.equal(expandPath('%SystemRoot%\\Minidump', 'C:\\Windows'), 'C:\\Windows\\Minidump');
  assert.equal(expandPath('%SystemDrive%\\dumps\\MEMORY.DMP', 'C:\\Windows'), 'C:\\dumps\\MEMORY.DMP');
  assert.equal(expandPath('D:\\dumps\\MEMORY.DMP', 'C:\\Windows'), 'D:\\dumps\\MEMORY.DMP');
  assert.equal(expandPath('', 'C:\\Windows'), null);
  assert.equal(expandPath(null, 'C:\\Windows'), null);
});

test('parseCrashControl reads the real PC shape, automatic and none', () => {
  const real = parseCrashControl(CRASH_REAL, 'C:\\Windows');
  assert.equal(real.dumpType, 'small');
  assert.equal(real.autoRestart, 'on');
  assert.equal(real.overwrite, 'on');
  assert.equal(real.dumpFile, 'C:\\Windows\\MEMORY.DMP');
  assert.equal(real.minidumpDir, 'C:\\Windows\\Minidump');

  const auto = parseCrashControl(CRASH_AUTO, 'C:\\Windows');
  assert.equal(auto.dumpType, 'automatic');
  assert.equal(auto.autoRestart, 'off');
  assert.equal(auto.overwrite, 'off');
  assert.equal(auto.dumpFile, 'D:\\dumps\\MEMORY.DMP');
  assert.equal(auto.minidumpDir, 'D:\\dumps\\Minidump');

  const none = parseCrashControl(CRASH_NONE, 'C:\\Windows');
  assert.equal(none.dumpType, 'none');
  assert.equal(none.autoRestart, 'on');

  const odd = parseCrashControl('    CrashDumpEnabled    REG_DWORD    0x9\r\n', 'C:\\Windows');
  assert.equal(odd.dumpType, 'unknown');
  assert.equal(odd.autoRestart, 'unknown');
  assert.equal(odd.overwrite, 'unknown');
  assert.equal(odd.dumpFile, null);
  assert.equal(odd.minidumpDir, null);
  assert.deepEqual(DUMP_TYPES, { 0: 'none', 1: 'complete', 2: 'kernel', 3: 'small', 7: 'automatic' });
});

test('formatAge reads today, one day and many days', () => {
  const now = Date.parse('2026-12-23T12:00:00Z');
  assert.equal(formatAge('2026-12-23T08:00:00Z', now), 'today');
  assert.equal(formatAge('2026-12-22T08:00:00Z', now), '1 day ago');
  assert.equal(formatAge('2026-12-18T08:00:00Z', now), '5 days ago');
  assert.equal(formatAge('', now), '');
  assert.equal(formatAge('not a date', now), '');
});

test('the real PC shape reads calm with a small dump and no dumps yet', () => {
  const report = buildCrashDumpReport({
    dumpType: 'small',
    autoRestart: 'on',
    overwrite: 'on',
    dumpFile: 'C:\\Windows\\MEMORY.DMP',
    minidumpDir: 'C:\\Windows\\Minidump',
    folder: { exists: true, count: 0, newest: null },
    file: { exists: false, size: 0, modified: null },
  });
  assert.equal(report.summary, 'crash dump small · auto restart on · 0 minidumps · dump file none.');
  assert.equal(report.detail, 'read from the Windows crash dump settings · read-only. nothing is changed.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { dumpType: 'small', autoRestart: 'on', minidumps: '0', dumpFile: 'none', status: 'clean' });
  assert.equal(report.rows.length, 5);
  assert.equal(report.rows[0].detail, 'windows saves a small memory dump when the pc blue screens.');
  assert.equal(report.rows[0].state, 'small');
  assert.equal(report.rows[1].detail, 'the pc restarts by itself after a blue screen.');
  assert.equal(report.rows[1].state, 'on');
  assert.equal(report.rows[2].detail, 'no minidump is saved in c:\\windows\\minidump yet.');
  assert.equal(report.rows[2].state, '0');
  assert.equal(report.rows[3].detail, 'the full dump goes to c:\\windows\\memory.dmp · not there yet.');
  assert.equal(report.rows[3].state, 'none');
  assert.equal(report.rows[4].detail, 'a new dump replaces the old one.');
  assert.equal(report.rows[4].state, 'on');
  assert.match(report.text, /^Ezuryseth crash dump\ncrash dump small · auto restart on · 0 minidumps · dump file none\./);
  assert.equal(crashDumpText(report), report.text);
});

test('saved minidumps and a full dump read with the count, the size and the age', () => {
  const now = Date.parse('2026-12-23T12:00:00Z');
  const report = buildCrashDumpReport({
    dumpType: 'automatic',
    autoRestart: 'off',
    overwrite: 'off',
    dumpFile: 'D:\\dumps\\MEMORY.DMP',
    minidumpDir: 'D:\\dumps\\Minidump',
    folder: { exists: true, count: 3, newest: '2026-12-21T12:00:00Z' },
    file: { exists: true, size: 1288490188, modified: '2026-12-20T12:00:00Z' },
    now,
  });
  assert.equal(report.summary, 'crash dump automatic · auto restart off · 3 minidumps · dump file 1.2 GB.');
  assert.equal(report.tone, 'ok');
  assert.equal(report.rows[0].detail, 'windows saves an automatic memory dump when the pc blue screens.');
  assert.equal(report.rows[1].detail, 'the pc stays on the blue screen until you restart it.');
  assert.equal(report.rows[1].state, 'off');
  assert.equal(report.rows[2].detail, '3 minidumps are saved in d:\\dumps\\minidump · newest 2 days ago.');
  assert.equal(report.rows[2].state, '3');
  assert.equal(report.rows[3].detail, 'the full dump is at d:\\dumps\\memory.dmp · 1.2 GB from 3 days ago.');
  assert.equal(report.rows[3].state, '1.2 GB');
  assert.equal(report.rows[4].detail, 'windows keeps the old dump.');
  assert.equal(report.rows[4].state, 'off');
  assert.equal(report.stats.dumpFile, '1.2 GB');
});

test('one minidump reads in the singular and a missing folder reads plainly', () => {
  const one = buildCrashDumpReport({
    dumpType: 'kernel',
    autoRestart: 'on',
    overwrite: 'on',
    folder: { exists: true, count: 1, newest: null },
    file: { exists: false, size: 0, modified: null },
  });
  assert.equal(one.summary, 'crash dump kernel · auto restart on · 1 minidump · dump file none.');
  assert.equal(one.rows[0].detail, 'windows saves a kernel memory dump when the pc blue screens.');
  assert.equal(one.rows[2].detail, '1 minidump is saved in c:\\windows\\minidump.');
  assert.equal(one.rows[2].state, '1');

  const missing = buildCrashDumpReport({
    dumpType: 'complete',
    autoRestart: 'on',
    overwrite: 'on',
    folder: { exists: false, count: 0, newest: null },
    file: { exists: false, size: 0, modified: null },
  });
  assert.equal(missing.rows[0].detail, 'windows saves a complete memory dump when the pc blue screens.');
  assert.equal(missing.rows[2].detail, 'the minidump folder does not exist yet.');
  assert.equal(missing.rows[2].state, 'none');
  assert.equal(missing.summary, 'crash dump complete · auto restart on · 0 minidumps · dump file none.');
});

test('no dump type turns the card amber', () => {
  const report = buildCrashDumpReport({
    dumpType: 'none',
    autoRestart: 'on',
    overwrite: 'on',
    folder: { exists: true, count: 0, newest: null },
    file: { exists: false, size: 0, modified: null },
  });
  assert.equal(report.summary, 'crash dump none · auto restart on · 0 minidumps · dump file none.');
  assert.equal(report.tone, 'warn');
  assert.equal(report.rows[0].detail, 'windows does not save a dump when the pc blue screens.');
  assert.equal(report.rows[0].state, 'none');
  assert.equal(report.rows[0].warn, true);
  assert.equal(report.stats.status, 'check');
});

test('unknown values read plainly and stay calm', () => {
  const report = buildCrashDumpReport();
  assert.equal(report.summary, 'crash dump unknown · auto restart unknown · minidumps unknown · dump file unknown.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { dumpType: 'unknown', autoRestart: 'unknown', minidumps: 'unknown', dumpFile: 'unknown', status: 'clean' });
  assert.equal(report.rows[0].detail, 'the dump type could not be read.');
  assert.equal(report.rows[1].detail, 'the auto restart setting could not be read.');
  assert.equal(report.rows[2].detail, 'the minidump folder could not be read.');
  assert.equal(report.rows[3].detail, 'the dump file could not be read.');
  assert.equal(report.rows[4].detail, 'the overwrite setting could not be read.');
});

test('readDumpFolder and readDumpFile read a real folder and a missing path', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-dump-'));
  try {
    const empty = readDumpFolder(dir);
    assert.deepEqual(empty, { exists: true, count: 0, newest: null });
    fs.writeFileSync(path.join(dir, '122326-01.dmp'), 'dump one');
    fs.writeFileSync(path.join(dir, '122426-01.dmp'), 'dump two');
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'not a dump');
    const two = readDumpFolder(dir);
    assert.equal(two.exists, true);
    assert.equal(two.count, 2);
    assert.ok(two.newest);
    const missing = readDumpFolder(path.join(dir, 'nope'));
    assert.deepEqual(missing, { exists: false, count: 0, newest: null });
    assert.equal(readDumpFolder(null), null);

    const file = path.join(dir, 'MEMORY.DMP');
    assert.deepEqual(readDumpFile(file), { exists: false, size: 0, modified: null });
    fs.writeFileSync(file, '12345');
    const found = readDumpFile(file);
    assert.equal(found.exists, true);
    assert.equal(found.size, 5);
    assert.ok(found.modified);
    assert.equal(readDumpFile(null), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('readCrashDumpCheck runs the runner once and names the failing and non-Windows paths', async () => {
  let calls = 0;
  const seen = {};
  const report = await readCrashDumpCheck({
    platform: 'win32',
    root: 'C:\\Windows',
    runReg: async () => { calls += 1; return CRASH_REAL; },
    readFolder: (dir) => { seen.folder = dir; return { exists: true, count: 0, newest: null }; },
    readFile: (file) => { seen.file = file; return { exists: false, size: 0, modified: null }; },
  });
  assert.equal(calls, 1);
  assert.equal(seen.folder, 'C:\\Windows\\Minidump');
  assert.equal(seen.file, 'C:\\Windows\\MEMORY.DMP');
  assert.equal(report.summary, 'crash dump small · auto restart on · 0 minidumps · dump file none.');
  assert.equal(report.tone, 'ok');

  const off = await readCrashDumpCheck({ platform: 'linux' });
  assert.equal(off.available, false);
  assert.equal(off.summary, 'Not available on this system.');
  assert.equal(off.text, '');

  await assert.rejects(
    () => readCrashDumpCheck({ platform: 'win32', runReg: async () => { throw new Error('nope'); } }),
    /Windows did not return the crash dump settings\./
  );

  const none = await readCrashDumpCheck({
    platform: 'win32',
    root: 'C:\\Windows',
    runReg: async () => CRASH_NONE,
    readFolder: () => ({ exists: false, count: 0, newest: null }),
    readFile: () => ({ exists: false, size: 0, modified: null }),
  });
  assert.equal(none.summary, 'crash dump none · auto restart on · 0 minidumps · dump file none.');
  assert.equal(none.tone, 'warn');
  assert.equal(CRASH_CONTROL_KEY, 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\CrashControl');
});
