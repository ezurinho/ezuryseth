'use strict';

// The last pass answers "what did this run free?". The seven-day line answers
// "is that normal?" from the saved runs only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');

function extract(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} exists`);
  const open = source.indexOf('{', start);
  let depth = 0;
  let end = open;
  for (; end < source.length; end += 1) {
    if (source[end] === '{') depth += 1;
    if (source[end] === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  return source.slice(start, end + 1);
}

const sandbox = {};
vm.runInNewContext(
  `${extract('formatBytes')}\n${extract('passDayKey')}\n${extract('weeklyPasses')}\n`
    + 'this.weeklyPasses = weeklyPasses; this.passDayKey = passDayKey;',
  sandbox,
);

const now = new Date(2026, 11, 14, 12, 0, 0);
const at = (day, hour = 9, freedBytes = 0) => ({
  id: `${day}-${hour}`,
  date: new Date(2026, 11, day, hour).toISOString(),
  freedBytes,
  deletedFiles: 1,
  status: 'ok',
});

const empty = sandbox.weeklyPasses([], now);
assert.equal(empty.state, 'empty');
assert.equal(empty.value, 'No passes in the last 7 days');
assert.equal(empty.passes, 0);
assert.equal(empty.days.length, 7);
assert.equal(empty.text, '');
assert.equal(empty.doctor, 'No passes in the last 7 days.');

const week = sandbox.weeklyPasses([
  at(14, 9, 734003200),
  at(14, 18, 1048576),
  at(13, 9, 125829120),
  { ...at(11, 9), freedBytes: undefined }, // old record without a freed number
  at(9, 9, 52428800),
], now);
assert.equal(week.passes, 5);
assert.equal(week.measured, 4);
assert.equal(week.unmeasured, 1);
assert.equal(week.bytes, 734003200 + 1048576 + 125829120 + 52428800);
assert.equal(week.activeDays, 4);
assert.equal(week.state, 'ok');
assert.match(week.value, /^[\d.]+ (B|KB|MB|GB) in 5 passes$/);
assert.match(week.detail, /4 active days · 1 without a number/);
assert.match(week.doctor, /freed in 5 passes over 4 days, 1 without a number\.$/);
assert.match(week.text, /^Last 7 days: .* in 5 passes$/);
assert.equal(week.days.length, 7);
assert.equal(week.days.filter((day) => day.passes > 0).length, 4);
assert.equal(week.days[6].date, '2026-12-14');
assert.equal(week.days[6].passes, 2);
assert.equal(week.days[0].date, '2026-12-08');
assert.equal(week.days[0].passes, 0);

// The window ends today. An old pass is not part of the seven local days.
const outside = sandbox.weeklyPasses([at(6, 9, 999999999), at(1, 9, 1)], now);
assert.equal(outside.passes, 0);
assert.equal(outside.state, 'empty');

// A pass before the window and one after midnight both behave like a person
// expects: the day matters, not 168 hours from now.
const edge = sandbox.weeklyPasses([
  { id: 'early', date: new Date(2026, 11, 7, 23, 50).toISOString(), freedBytes: 2097152 },
  { id: 'late', date: new Date(2026, 11, 8, 0, 10).toISOString(), freedBytes: 2097152 },
], now);
assert.equal(edge.passes, 1);
assert.equal(edge.measured, 1);
assert.equal(edge.bytes, 2097152);

// Old rows keep the pass count, but a missing number is not a zero.
const unmeasured = sandbox.weeklyPasses([
  { ...at(14, 9), freedBytes: undefined },
  { ...at(13, 9), freedBytes: null },
], now);
assert.equal(unmeasured.state, 'unmeasured');
assert.equal(unmeasured.measured, 0);
assert.equal(unmeasured.value, '2 passes in the last 7 days');
assert.match(unmeasured.doctor, /no freed number saved/);
assert.match(unmeasured.text, /^Last 7 days: 2 passes, no freed number saved$/);

// A broken date or a non-object row cannot join the total.
const junk = sandbox.weeklyPasses([null, 'x', { id: 'bad', date: 'not a date', freedBytes: 5 }, at(14, 9, 1024)], now);
assert.equal(junk.passes, 1);
assert.equal(junk.bytes, 1024);

// One pass reads in the singular.
const single = sandbox.weeklyPasses([at(14, 9, 1024)], now);
assert.equal(single.value, '1 KB in 1 pass');
assert.equal(single.detail, '1 active day');

// A future row is outside the window, so it cannot inflate today.
const future = sandbox.weeklyPasses([at(15, 9, 1024)], now);
assert.equal(future.passes, 0);

console.log('weekly passes ok');
