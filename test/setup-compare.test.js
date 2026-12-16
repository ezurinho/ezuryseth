'use strict';

// Unit checks for the setup history row detail and the comparison between the
// last two saved read-only checks.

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
  `${extract('setupHistoryEntry')}\n${extract('setupHistoryScore')}\n${extract('setupHistoryChanges')}\n`
    + 'this.setupHistoryEntry = setupHistoryEntry; this.setupHistoryScore = setupHistoryScore; this.setupHistoryChanges = setupHistoryChanges;',
  sandbox,
);

const plain = (value) => JSON.parse(JSON.stringify(value));

const beforeRows = [
  { term: 'Power plan', state: 'warn' },
  { term: 'Startup apps', state: 'pass' },
  { term: 'Memory', state: 'pass' },
  { term: 'Uptime', state: 'pass' },
  { term: 'Last pass', state: 'info' },
];
const afterRows = [
  { term: 'Power plan', state: 'pass' },
  { term: 'Startup apps', state: 'warn' },
  { term: 'Memory', state: 'pass' },
  { term: 'Uptime', state: 'pass' },
  { term: 'Last pass', state: 'warn' },
];

const first = sandbox.setupHistoryEntry(beforeRows, { state: 'attention' }, '2026-12-16T10:00:00Z');
const second = sandbox.setupHistoryEntry(afterRows, { state: 'attention' }, '2026-12-16T10:05:00Z');
assert.equal(first.rows.length, 5);
assert.deepEqual(plain(second.rows[1]), { term: 'Startup apps', state: 'warn' });

const one = sandbox.setupHistoryChanges([first]);
assert.equal(one.available, false);
assert.equal(one.summary, 'run the check again to compare');

const diff = sandbox.setupHistoryChanges([first, second]);
assert.equal(diff.available, true);
assert.deepEqual(plain(diff.improved), [{ term: 'Power plan', from: 'warn', to: 'pass' }]);
assert.deepEqual(plain(diff.regressed), [
  { term: 'Startup apps', from: 'pass', to: 'warn' },
]);
assert.deepEqual(plain(diff.changed), [
  { term: 'Last pass', from: 'info', to: 'warn' },
]);
assert.equal(diff.same.length, 2);
assert.equal(diff.scoreDelta, -15);
assert.equal(diff.summary, '1 improved · 1 regressed · 1 changed · 2 unchanged · -15 pts');

const same = sandbox.setupHistoryChanges([
  first,
  sandbox.setupHistoryEntry(beforeRows, { state: 'attention' }, '2026-12-16T10:10:00Z'),
]);
assert.equal(same.available, true);
assert.equal(same.improved.length, 0);
assert.equal(same.regressed.length, 0);
assert.equal(same.summary, 'no row changes · 5 unchanged · +0 pts');

const legacy = [{ at: '2026-12-15T10:00:00Z', overall: 'attention', pass: 3, warn: 1, fail: 0, info: 1, score: 75, checks: 5 }, first];
const old = sandbox.setupHistoryChanges(legacy);
assert.equal(old.available, false);
assert.match(old.summary, /no row detail/);
