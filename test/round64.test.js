'use strict';

// Round 64 units: keep list, restore point step, large file scan and the
// saved preferences that drive them.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { normalizeKeepList, normalizeKeepPattern, isKept } = require('../src/keep-list');
const { purgeDirectory, runOptimization } = require('../src/optimizer');
const { createRestorePoint, restorePointStep, RESTORE_POINT_ARGS } = require('../src/restore-point');
const { scanLargeFiles } = require('../src/large-files');
const Store = require('../src/store');

function sandbox(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `ezuryseth-${name}-`));
}

test('keep patterns normalize, reject traversal and match names or relative paths', () => {
  assert.equal(normalizeKeepPattern('  *.LOG '), '*.log');
  assert.equal(normalizeKeepPattern('\\Dev-Cache\\'), 'dev-cache');
  assert.equal(normalizeKeepPattern('../secret'), '');
  assert.equal(normalizeKeepPattern(''), '');
  assert.equal(normalizeKeepPattern(null), '');
  assert.equal(normalizeKeepPattern('x'.repeat(65)), '');
  assert.deepEqual(normalizeKeepList(['*.log', '*.log', ' ', 'dev-cache']), ['*.log', 'dev-cache']);
  assert.equal(isKept('app.log', 'app.log', ['*.log']), true);
  assert.equal(isKept('nested/app.log', 'app.log', ['*.log']), true);
  assert.equal(isKept('nested/app.txt', 'app.txt', ['*.log']), false);
  assert.equal(isKept('sub/dev-cache/a.bin', 'a.bin', ['sub/dev-cache']), false);
  assert.equal(isKept('sub/dev-cache', 'dev-cache', ['sub/dev-cache']), true);
  assert.equal(isKept('a/b', 'b', ['dev-cache']), false);
  assert.equal(isKept('anything', 'anything', []), false);
});

test('purge keeps matching files and folders and counts them', async () => {
  const root = sandbox('keep-purge');
  try {
    fs.writeFileSync(path.join(root, 'keep.log'), 'keep');
    fs.writeFileSync(path.join(root, 'drop.tmp'), 'drop');
    fs.mkdirSync(path.join(root, 'keep-me', 'inside'), { recursive: true });
    fs.writeFileSync(path.join(root, 'keep-me', 'inside', 'note.txt'), 'keep');
    fs.mkdirSync(path.join(root, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(root, 'sub', 'b.tmp'), 'drop');
    fs.writeFileSync(path.join(root, 'sub', 'c.log'), 'keep');

    const stats = { deleted: 0, bytes: 0, failed: 0, folders: 0, kept: 0, timedOut: false };
    await purgeDirectory(root, stats, Date.now() + 5000, 0, root, normalizeKeepList(['*.log', 'keep-me']));

    assert.ok(fs.existsSync(path.join(root, 'keep.log')), 'kept file survives');
    assert.ok(fs.existsSync(path.join(root, 'keep-me', 'inside', 'note.txt')), 'kept folder survives');
    assert.ok(fs.existsSync(path.join(root, 'sub', 'c.log')), 'nested kept file survives');
    assert.equal(fs.existsSync(path.join(root, 'drop.tmp')), false, 'unkept file is deleted');
    assert.equal(fs.existsSync(path.join(root, 'sub', 'b.tmp')), false, 'nested unkept file is deleted');
    assert.ok(stats.deleted >= 2);
    assert.equal(stats.kept, 3);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the deep folder cap walks instead of removing a subtree when keep rules exist', async () => {
  const root = sandbox('keep-deep');
  try {
    let current = root;
    for (let i = 0; i < 20; i += 1) {
      current = path.join(current, `d${i}`);
    }
    fs.mkdirSync(current, { recursive: true });
    fs.writeFileSync(path.join(current, 'keep.txt'), 'keep');
    fs.writeFileSync(path.join(current, 'drop.tmp'), 'drop');

    const stats = { deleted: 0, bytes: 0, failed: 0, folders: 0, kept: 0, timedOut: false };
    await purgeDirectory(root, stats, Date.now() + 5000, 0, root, normalizeKeepList(['keep.txt']));

    assert.ok(fs.existsSync(path.join(current, 'keep.txt')), 'kept file below depth 18 survives');
    assert.equal(fs.existsSync(path.join(current, 'drop.tmp')), false, 'other file below depth 18 is deleted');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the pass reports kept files in the step detail and the summary', async () => {
  const root = sandbox('keep-pass');
  try {
    fs.writeFileSync(path.join(root, 'keep.log'), 'keep');
    fs.writeFileSync(path.join(root, 'drop.tmp'), 'drop');
    const runner = async () => ({ ok: true, stdout: '', stderr: '' });
    const report = await runOptimization({
      isAdmin: false,
      cleanGroups: [{ id: 'temp', title: 'System temp files', targets: [{ dir: root, label: 'fixture', requiresAdmin: false }] }],
      systemRunner: runner,
      networkRunner: runner,
      keepList: ['*.log'],
    });
    assert.equal(report.summary.keptFiles, 1);
    const step = report.steps.find((entry) => entry.id === 'clean-temp');
    assert.match(step.detail, /1 kept by keep list/);
    assert.ok(fs.existsSync(path.join(root, 'keep.log')));
    assert.equal(fs.existsSync(path.join(root, 'drop.tmp')), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('restore point creation is opt-in, admin-gated and reports every outcome', async () => {
  assert.match(RESTORE_POINT_ARGS.join(' '), /Checkpoint-Computer/);
  const skippedPlatform = await createRestorePoint({ isAdmin: true, platform: 'linux' });
  assert.equal(skippedPlatform.status, 'skipped');
  const skippedAdmin = await createRestorePoint({ isAdmin: false, platform: 'win32' });
  assert.equal(skippedAdmin.status, 'skipped');
  assert.match(skippedAdmin.reason, /administrator/i);

  let called = null;
  const created = await createRestorePoint({
    isAdmin: true,
    platform: 'win32',
    runner: async (command, args) => { called = [command, ...args]; return { ok: true, stdout: '', stderr: '' }; },
  });
  assert.equal(created.status, 'created');
  assert.equal(called[0], 'powershell.exe');
  assert.equal(created.ok, true);

  const failed = await createRestorePoint({
    isAdmin: true,
    platform: 'win32',
    runner: async () => ({ ok: false, stdout: '', stderr: 'Access denied.' }),
  });
  assert.equal(failed.status, 'failed');
  assert.equal(failed.reason, 'Access denied.');

  assert.equal(restorePointStep(created).status, 'ok');
  assert.equal(restorePointStep(skippedAdmin).status, 'info');
  assert.match(restorePointStep(skippedAdmin).detail, /skipped/);
  assert.equal(restorePointStep(failed).status, 'warn');
  assert.match(restorePointStep(failed).detail, /Access denied/);
});

test('large file scan returns the biggest files first, capped and read-only', async () => {
  const root = sandbox('large-files');
  try {
    fs.mkdirSync(path.join(root, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(root, 'small.bin'), Buffer.alloc(16));
    fs.writeFileSync(path.join(root, 'big.bin'), Buffer.alloc(4096));
    fs.writeFileSync(path.join(root, 'sub', 'mid.bin'), Buffer.alloc(1024));
    const old = new Date(Date.now() - 12 * 86400000);
    fs.utimesSync(path.join(root, 'sub', 'mid.bin'), old, old);

    const result = await scanLargeFiles({ roots: [root, path.join(root, 'missing')], limit: 2, now: Date.now() });
    assert.deepEqual(result.files.map((file) => file.name), ['big.bin', 'mid.bin']);
    assert.equal(result.files[0].size, 4096);
    assert.equal(result.files[1].ageDays, 12);
    assert.ok(result.scanned >= 3);
    assert.equal(result.timedOut, false);
    assert.ok(fs.existsSync(path.join(root, 'big.bin')), 'nothing is deleted');

    const capped = await scanLargeFiles({ roots: [root], limit: 5, maxEntries: 1 });
    assert.equal(capped.truncated, true);
    assert.equal(capped.scanned, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the store keeps the keep list and the restore point pick across restarts', () => {
  const dir = sandbox('prefs-64');
  try {
    const file = path.join(dir, 'prefs.json');
    fs.writeFileSync(file, JSON.stringify({ keepList: ['*.log', '*.log', '../bad'], restorePointPick: true }));
    const store = new Store(file);
    assert.deepEqual(store.get().keepList, ['*.log']);
    assert.equal(store.get().restorePointPick, true);

    store.set({ keepList: ['dev-cache'], restorePointPick: false });
    const reloaded = new Store(file).get();
    assert.deepEqual(reloaded.keepList, ['dev-cache']);
    assert.equal(reloaded.restorePointPick, false);

    fs.writeFileSync(file, JSON.stringify({ keepList: 'nope', restorePointPick: 'yes' }));
    const clean = new Store(file).get();
    assert.deepEqual(clean.keepList, []);
    assert.equal(clean.restorePointPick, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('main sanitizes and forwards the new preferences', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /safe\.keepList = normalizeKeepList\(input\.keepList\)/);
  assert.match(main, /safe\.restorePointPick = input\.restorePointPick === true/);
  assert.match(main, /keepList: store\.get\(\)\.keepList/);
  assert.match(main, /payload\?\.restorePoint === true/);
  assert.match(main, /handle\('storage:large-files'/);
  assert.match(main, /handle\('storage:show-file'/);
  assert.match(main, /shell\.showItemInFolder\(raw\)/);
  const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  assert.match(preload, /scanLargeFiles: \(options\) => invoke\('storage:large-files', options\)/);
  assert.match(preload, /showLargeFile: \(filePath\) => invoke\('storage:show-file', \{ path: filePath \}\)/);
});
