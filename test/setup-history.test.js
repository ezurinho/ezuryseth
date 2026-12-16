'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');

function extract(name) {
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
}

const sandbox = {};
vm.runInNewContext(
  `${extract('setupHistoryEntry')}\n${extract('setupHistoryScore')}\n${extract('setupHistorySummary')}\n`
    + 'this.setupHistoryEntry = setupHistoryEntry; this.setupHistoryScore = setupHistoryScore; this.setupHistorySummary = setupHistorySummary;',
  sandbox,
);

const rows = [
  { state: 'pass' }, { state: 'pass' }, { state: 'pass' }, { state: 'warn' },
  { state: 'info' }, { state: 'info' }, { state: 'fail' },
];
const entry = sandbox.setupHistoryEntry(rows, { state: 'problem' }, '2026-12-16T08:00:00Z');
assert.equal(entry.at, '2026-12-16T08:00:00Z');
assert.equal(entry.overall, 'problem');
assert.equal(entry.pass, 3);
assert.equal(entry.warn, 1);
assert.equal(entry.fail, 1);
assert.equal(entry.info, 2);
assert.equal(entry.checks, 7);
assert.equal(entry.score, 60);

const empty = sandbox.setupHistoryEntry([], null, '2026-12-16T08:01:00Z');
assert.equal(empty.score, 0);
assert.equal(empty.overall, 'attention');

assert.equal(sandbox.setupHistoryScore({ score: 140 }), 100);
assert.equal(sandbox.setupHistoryScore({ score: -3 }), 0);
assert.equal(sandbox.setupHistoryScore({ score: 'nope' }), 0);
assert.equal(sandbox.setupHistorySummary([]), '');
assert.equal(sandbox.setupHistorySummary([entry]), 'first check · 60% pass · problem');

const ready = sandbox.setupHistoryEntry([
  { state: 'pass' }, { state: 'pass' }, { state: 'pass' }, { state: 'pass' },
  { state: 'info' },
], { state: 'ready' }, '2026-12-16T08:02:00Z');
assert.equal(ready.score, 100);
const summary = sandbox.setupHistorySummary([entry, ready]);
assert.match(summary, /^last 2 checks · ready 1 · problem 1 · 100% pass · \+40 pts vs previous$/);

const dropped = sandbox.setupHistoryEntry([{ state: 'pass' }, { state: 'warn' }], { state: 'attention' }, '2026-12-16T08:03:00Z');
const down = sandbox.setupHistorySummary([ready, dropped]);
assert.match(down, /50% pass · -50 pts vs previous$/);
