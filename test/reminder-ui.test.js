'use strict';

// The reminder text and the saved-runs csv run from the real app.js functions
// in a VM, like the report export tests do.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { rendererSource } = require('../tools/renderer-source');

const source = rendererSource();

function functionSource(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} exists`);
  const bodyStart = source.indexOf('{', start);
  let depth = 0;
  for (let end = bodyStart; end < source.length; end += 1) {
    if (source[end] === '{') depth += 1;
    if (source[end] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, end + 1);
    }
  }
  throw new Error(`could not read ${name}`);
}

function sandbox() {
  const choices = source.match(/const REMIND_CHOICES = \[[^\]]+\];/);
  assert.ok(choices, 'REMIND_CHOICES exists');
  const box = {};
  vm.runInNewContext(
    `${choices[0]}\n${functionSource('normalizeRemindDays')}\n${functionSource('reminderText')}\n`
      + `${functionSource('historyCsv')}\nthis.reminderText = reminderText; this.historyCsv = historyCsv;`,
    box
  );
  return box;
}

const now = new Date('2026-12-15T12:00:00.000Z');
const daysAgo = (days) => new Date(now.getTime() - days * 86400000).toISOString();

test('reminderText names the next due pass and the due state', () => {
  const raw = sandbox().reminderText;
  const reminderText = (...args) => JSON.parse(JSON.stringify(raw(...args)));
  assert.deepEqual(reminderText([], 7, now), { state: 'never', text: 'Run one pass to start the reminder.' });
  assert.deepEqual(reminderText([{ date: daysAgo(0) }], 0, now), { state: 'off', text: 'Reminder is off.' });
  assert.deepEqual(reminderText([{ date: daysAgo(0) }], 7, now), {
    state: 'idle', text: 'Next reminder in 7 days · every 7 days.',
  });
  assert.deepEqual(reminderText([{ date: daysAgo(9) }], 14, now), {
    state: 'idle', text: 'Next reminder in 5 days · every 14 days.',
  });
  assert.deepEqual(reminderText([{ date: daysAgo(2) }], 3, now), {
    state: 'idle', text: 'Next reminder in 1 day · every 3 days.',
  });
  assert.deepEqual(reminderText([{ date: daysAgo(7) }], 7, now), {
    state: 'due', text: 'Cleanup is due · last pass 7 days ago.',
  });
  assert.deepEqual(reminderText([{ date: daysAgo(9) }, { date: daysAgo(30) }], 7, now), {
    state: 'due', text: 'Cleanup is due · last pass 9 days ago.',
  });
});

test('reminderText ignores junk rows, future dates and bad intervals', () => {
  const raw = sandbox().reminderText;
  const reminderText = (...args) => JSON.parse(JSON.stringify(raw(...args)));
  assert.equal(reminderText([null, { date: 'not a date' }, {}], 7, now).state, 'never');
  assert.deepEqual(reminderText([{ date: daysAgo(-2) }], 7, now), {
    state: 'idle', text: 'Next reminder in 7 days · every 7 days.',
  });
  assert.equal(reminderText([{ date: daysAgo(1) }], 99, now).text, 'Next reminder in 6 days · every 7 days.');
  assert.equal(reminderText([{ date: daysAgo(10) }], 7, '2026-12-15T12:00:00.000Z').state, 'due');
  assert.equal(reminderText([{ date: daysAgo(10) }], 7, 'junk').state, 'due');
});

test('historyCsv writes one quoted row per saved pass with raw numbers', () => {
  const { historyCsv } = sandbox();
  const csv = historyCsv([
    {
      date: '2026-12-15T09:00:00Z', profileName: 'Standard "optimization"', status: 'ok',
      freedBytes: 734003200, deletedFiles: 1240, failedFiles: 2, durationMs: 8400,
    },
    { date: '2026-12-14T09:00:00Z', status: 'warn' },
    null,
  ]);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], '"when","profile","status","freed_bytes","deleted_files","failed_files","duration_ms"');
  assert.equal(lines[1], '"2026-12-15T09:00:00Z","Standard ""optimization""","ok","734003200","1240","2","8400"');
  assert.equal(lines[2], '"2026-12-14T09:00:00Z","Optimization","warn","0","0","0","0"');
  assert.equal(historyCsv([]).split('\r\n').length, 1);
  assert.equal(historyCsv(null).split('\r\n').length, 1);
});
