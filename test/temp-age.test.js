'use strict';

// Temp age rule: the cleanup pass keeps temp files newer than 24 hours so a
// running app or a pending update does not lose its files. Old files are
// cleared as before, browser caches have no age rule, and the estimate shows
// the same numbers as the pass.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const {
  TEMP_MIN_AGE_MS,
  getCleanTargetGroups,
  purgeDirectory,
  runOptimization,
  clearShaderCaches,
} = require('../src/optimizer');
const { estimateCleanup } = require('../src/cleanup-estimate');
const { estimateSummary } = require('../src/estimate-preview');
const { rendererSource } = require('../tools/renderer-source');

const HOUR = 60 * 60 * 1000;
const OLD = 48 * HOUR;

function sandbox(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `ezuryseth-${name}-`));
}

function setAge(target, ageMs) {
  const when = new Date(Date.now() - ageMs);
  fs.utimesSync(target, when, when);
}

function makeTree(root) {
  fs.writeFileSync(path.join(root, 'old.tmp'), Buffer.alloc(2048));
  setAge(path.join(root, 'old.tmp'), OLD);
  fs.writeFileSync(path.join(root, 'new.tmp'), Buffer.alloc(1024));

  fs.mkdirSync(path.join(root, 'old-dir'));
  fs.writeFileSync(path.join(root, 'old-dir', 'old.log'), Buffer.alloc(512));
  setAge(path.join(root, 'old-dir', 'old.log'), OLD);
  setAge(path.join(root, 'old-dir'), OLD);

  fs.mkdirSync(path.join(root, 'new-dir'));
  fs.writeFileSync(path.join(root, 'new-dir', 'new.log'), Buffer.alloc(256));

  fs.mkdirSync(path.join(root, 'mixed'));
  fs.writeFileSync(path.join(root, 'mixed', 'old.log'), Buffer.alloc(64));
  fs.writeFileSync(path.join(root, 'mixed', 'new.log'), Buffer.alloc(128));
  setAge(path.join(root, 'mixed', 'old.log'), OLD);
  setAge(path.join(root, 'mixed'), OLD);
}

test('temp targets carry the 24 hour rule and other targets do not', () => {
  assert.equal(TEMP_MIN_AGE_MS, 24 * HOUR);
  const groups = getCleanTargetGroups({ includeShaderCaches: true });
  const temp = groups.find((group) => group.id === 'temp');
  assert.equal(temp.targets.length, 2);
  for (const target of temp.targets) {
    assert.equal(target.minAgeMs, TEMP_MIN_AGE_MS, `${target.label} has the age rule`);
  }
  for (const group of groups.filter((entry) => entry.id !== 'temp')) {
    for (const target of group.targets) {
      assert.equal(target.minAgeMs, undefined, `${target.label} has no age rule`);
    }
  }
});

test('purgeDirectory keeps recent files and folders and removes old ones', async () => {
  const root = sandbox('temp-age');
  try {
    makeTree(root);
    const stats = { deleted: 0, bytes: 0, failed: 0, folders: 0, kept: 0, recent: 0, timedOut: false };
    await purgeDirectory(root, stats, Date.now() + 10000, 0, root, [], TEMP_MIN_AGE_MS);

    assert.equal(fs.existsSync(path.join(root, 'old.tmp')), false, 'old file is deleted');
    assert.equal(fs.existsSync(path.join(root, 'new.tmp')), true, 'recent file stays');
    assert.equal(fs.existsSync(path.join(root, 'old-dir')), false, 'old folder is removed');
    assert.equal(fs.existsSync(path.join(root, 'new-dir', 'new.log')), true, 'recent folder stays');
    assert.equal(fs.existsSync(path.join(root, 'mixed', 'old.log')), false, 'old file in mixed folder is deleted');
    assert.equal(fs.existsSync(path.join(root, 'mixed', 'new.log')), true, 'recent file in mixed folder stays');
    assert.equal(stats.deleted, 3);
    assert.equal(stats.bytes, 2048 + 512 + 64);
    assert.equal(stats.folders, 1);
    assert.equal(stats.recent, 3, 'recent file, recent folder and recent file in mixed folder');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the deep walk with the age rule never removes a recent file', async () => {
  const root = sandbox('temp-age-deep');
  try {
    let current = root;
    for (let level = 0; level < 20; level += 1) {
      current = path.join(current, `level-${level}`);
      fs.mkdirSync(current);
    }
    fs.writeFileSync(path.join(current, 'old.log'), Buffer.alloc(4096));
    fs.writeFileSync(path.join(current, 'new.log'), Buffer.alloc(1024));
    setAge(path.join(current, 'old.log'), OLD);
    for (let level = 0; level <= 20; level += 1) {
      const dir = level === 0 ? root : path.join(root, ...Array.from({ length: level }, (_, index) => `level-${index}`));
      setAge(dir, OLD);
    }

    const stats = { deleted: 0, bytes: 0, failed: 0, folders: 0, kept: 0, recent: 0, timedOut: false };
    await purgeDirectory(root, stats, Date.now() + 10000, 0, root, [], TEMP_MIN_AGE_MS);

    assert.equal(fs.existsSync(path.join(current, 'old.log')), false, 'old file below depth 18 is deleted');
    assert.equal(fs.existsSync(path.join(current, 'new.log')), true, 'recent file below depth 18 stays');
    assert.equal(stats.deleted, 1);
    assert.equal(stats.recent, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('without the age rule a recent file is deleted as before', async () => {
  const root = sandbox('temp-no-age');
  try {
    fs.writeFileSync(path.join(root, 'new.tmp'), Buffer.alloc(100));
    const stats = { deleted: 0, bytes: 0, failed: 0, folders: 0, kept: 0, recent: 0, timedOut: false };
    await purgeDirectory(root, stats, Date.now() + 10000);
    assert.equal(stats.deleted, 1);
    assert.equal(stats.recent, 0);
    assert.deepEqual(fs.readdirSync(root), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the pass reports recent items in the step detail and the summary', async () => {
  const root = sandbox('temp-age-pass');
  try {
    makeTree(root);
    const runner = async () => ({ ok: true, stdout: '', stderr: '' });
    const report = await runOptimization({
      isAdmin: false,
      cleanGroups: [{
        id: 'temp',
        title: 'System temp files',
        targets: [{ dir: root, label: 'fixture', requiresAdmin: false, minAgeMs: TEMP_MIN_AGE_MS }],
      }],
      systemRunner: runner,
      networkRunner: runner,
    });
    assert.equal(report.summary.deletedFiles, 3);
    assert.equal(report.summary.recentItems, 3);
    const step = report.steps.find((entry) => entry.id === 'clean-temp');
    assert.match(step.detail, /3 recent items kept/);
    assert.equal(fs.existsSync(path.join(root, 'new.tmp')), true);
    assert.equal(fs.existsSync(path.join(root, 'old.tmp')), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the cleanup estimate skips recent items and names them', async () => {
  const root = sandbox('temp-age-estimate');
  try {
    makeTree(root);
    const result = await estimateCleanup({
      groups: [{
        id: 'temp',
        title: 'System temp files',
        targets: [{ dir: root, label: 'fixture', requiresAdmin: false, minAgeMs: TEMP_MIN_AGE_MS }],
      }],
    });
    assert.equal(result.files, 3, 'only old files are counted');
    assert.equal(result.bytes, 2048 + 512 + 64);
    assert.equal(result.recent, 3);
    assert.equal(result.groups[0].recent, 3);
    assert.match(estimateSummary(result), /3 recent items kept \(less than 24 hours old\)\./);
    assert.equal(
      estimateSummary({ files: 0, bytes: 0, recent: 2 }),
      'Nothing to clear in the chosen folders right now. 2 recent items kept (less than 24 hours old).'
    );
    assert.equal(estimateSummary({ files: 0, bytes: 0 }), 'Nothing to clear in the chosen folders right now.');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('shader caches have no age rule', async () => {
  const root = sandbox('temp-age-shader');
  try {
    fs.writeFileSync(path.join(root, 'cache.bin'), Buffer.alloc(4096));
    const result = await clearShaderCaches({
      groups: [{
        id: 'shader',
        title: 'Shader and GPU caches',
        targets: [{ label: 'Test cache', dir: root, requiresAdmin: false }],
      }],
    });
    assert.equal(result.deletedFiles, 1);
    assert.equal(result.freedBytes, 4096);
    assert.deepEqual(fs.readdirSync(root), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the page note and the estimate summary name the 24 hour rule', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8');
  assert.match(html, /tempPickNote[^>]*>[^<]*older than 24 hours/);
  const source = rendererSource();
  const extract = (name) => {
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `${name} exists`);
    let depth = 0;
    let end = source.indexOf('{', start);
    for (; end < source.length; end += 1) {
      if (source[end] === '{') depth += 1;
      if (source[end] === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    return source.slice(start, end + 1);
  };
  const box = {};
  vm.runInNewContext(
    `const CLEANUP_ESTIMATE_IDLE = 'idle';\n${extract('formatBytes')}\n${extract('cleanupEstimateSummary')}\nthis.cleanupEstimateSummary = cleanupEstimateSummary;`,
    box
  );
  assert.equal(
    box.cleanupEstimateSummary({ files: 1, bytes: 2048, recent: 1 }),
    '2 KB in 1 file can be freed by the pass. 1 recent item kept (less than 24 hours old).'
  );
  assert.equal(
    box.cleanupEstimateSummary({ files: 0, bytes: 0, recent: 2 }),
    'Nothing to clear in the chosen folders right now. 2 recent items kept (less than 24 hours old).'
  );
});
