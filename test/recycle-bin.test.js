'use strict';

// The Recycle Bin card reads the shell namespace (count, bytes, largest items)
// and empties only after the renderer asks twice. Every PowerShell call is
// injected here, so the test never touches the real Recycle Bin.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  MEASURE_SCRIPT,
  EMPTY_SCRIPT,
  formatBytes,
  clipName,
  parseRecycleSummary,
  recycleSummaryText,
  recycleConfirmText,
  measureRecycleBin,
  emptyRecycleBin,
} = require('../src/recycle-bin');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');

test('the summary parser reads count, bytes and the largest items', () => {
  const model = parseRecycleSummary(JSON.stringify({
    count: 12,
    bytes: 356515840,
    largest: [{ name: 'setup.exe', bytes: 125829120 }, { name: 'clip.mp4', bytes: 83886080 }],
  }));
  assert.deepEqual(model.largest, [
    { name: 'setup.exe', bytes: 125829120 },
    { name: 'clip.mp4', bytes: 83886080 },
  ]);
  assert.equal(model.count, 12);
  assert.equal(model.bytes, 356515840);
});

test('a single largest item from Windows PowerShell stays a list', () => {
  const model = parseRecycleSummary('{"count":1,"bytes":2048,"largest":{"name":"old.zip","bytes":2048}}');
  assert.deepEqual(model.largest, [{ name: 'old.zip', bytes: 2048 }]);
  assert.equal(recycleSummaryText(model), '1 item · 2 KB in the Recycle Bin · largest: old.zip (2 KB)');
});

test('an empty bin, junk numbers and bad json are handled', () => {
  assert.deepEqual(parseRecycleSummary('{"count":0,"bytes":4096,"largest":[{"name":"ghost.txt","bytes":4096}]}'), {
    count: 0,
    bytes: 0,
    largest: [],
  });
  assert.equal(recycleSummaryText({ count: 0, bytes: 0, largest: [] }), 'the Recycle Bin is empty.');
  assert.equal(parseRecycleSummary('{"count":-3,"bytes":-9}').count, 0);
  assert.throws(() => parseRecycleSummary('not json'), /not readable/);
  assert.throws(() => parseRecycleSummary('[]'), /not readable/);
});

test('summary and confirmation lines are plain text and clip long names', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5 MB');
  assert.equal(clipName('a very long installer name that keeps going and going.exe'), 'a very long installer name that kee…');
  const model = { count: 3, bytes: 5 * 1024 * 1024 * 1024, largest: [{ name: 'backup.iso', bytes: 4 * 1024 * 1024 * 1024 }] };
  assert.equal(recycleSummaryText(model), '3 items · 5 GB in the Recycle Bin · largest: backup.iso (4 GB)');
  assert.equal(recycleConfirmText(model), 'this permanently deletes 3 items (5 GB) from the Recycle Bin. it cannot be undone.');
  assert.equal(recycleConfirmText({ count: 1, bytes: 10 }), 'this permanently deletes 1 item (10 B) from the Recycle Bin. it cannot be undone.');
  assert.match(recycleConfirmText({ count: 0, bytes: 0 }), /is empty/);
});

test('measure runs the shell namespace script and reports failures cleanly', async () => {
  let script = '';
  const model = await measureRecycleBin({
    run: async (value) => {
      script = value;
      return '{"count":2,"bytes":4096,"largest":[]}';
    },
  });
  assert.equal(script, MEASURE_SCRIPT);
  assert.match(MEASURE_SCRIPT, /NameSpace\(10\)/);
  assert.match(MEASURE_SCRIPT, /ConvertTo-Json -Compress/);
  assert.equal(model.count, 2);
  assert.equal(model.bytes, 4096);
  await assert.rejects(
    () => measureRecycleBin({ run: async () => { throw new Error('boom'); } }),
    /could not be read/
  );
  await assert.rejects(
    () => measureRecycleBin({ run: async () => 'garbage' }),
    /could not be read/
  );
});

test('empty runs Clear-RecycleBin and treats an already empty bin as done', async () => {
  let script = '';
  const result = await emptyRecycleBin({
    run: async (value) => {
      script = value;
      return '';
    },
  });
  assert.equal(script, EMPTY_SCRIPT);
  assert.match(EMPTY_SCRIPT, /Clear-RecycleBin -Force -Confirm:\$false/);
  assert.deepEqual(result, { emptied: true });
  assert.deepEqual(await emptyRecycleBin({ run: async () => { throw new Error('The system cannot find the path specified'); } }), { emptied: true });
  await assert.rejects(
    () => emptyRecycleBin({ run: async () => { throw new Error('Access is denied'); } }),
    /could not be emptied/
  );
});

test('the Recycle Bin card is wired through preload, main, renderer and styles', () => {
  const html = read('renderer', 'index.html');
  const app = read('renderer', 'app.js');
  const preload = read('preload.js');
  const main = read('main.js');
  const css = read('renderer', 'flat.css');
  assert.ok(html.includes('id="storageRecycleScan"'));
  assert.ok(html.includes('id="storageRecycleEmptyBtn"'));
  assert.ok(html.includes('id="storageRecycleCancel"'));
  assert.ok(app.includes("els.storageRecycleScan = $('#storageRecycleScan')"));
  assert.ok(app.includes("els.storageRecycleEmptyBtn = $('#storageRecycleEmptyBtn')"));
  assert.ok(app.includes("els.storageRecycleScan.addEventListener('click', scanRecycleUi)"));
  assert.ok(app.includes('api.measureRecycleBin'));
  assert.ok(app.includes('api.emptyRecycleBin'));
  assert.ok(preload.includes("measureRecycleBin: () => invoke('storage:recycle')"));
  assert.ok(preload.includes("emptyRecycleBin: () => invoke('storage:recycle-empty')"));
  assert.ok(main.includes("require('./src/recycle-bin')"));
  assert.ok(main.includes("handle('storage:recycle'"));
  assert.ok(main.includes("handle('storage:recycle-empty'"));
  assert.ok(main.includes("['storage:recycle-empty', 'empty the Recycle Bin']"));
  assert.ok(css.includes('.btn-danger'));
  assert.ok(css.includes('.recycle-note-danger'));
});
