'use strict';

// The elevation history csv is written from local storage, which can be old
// or hand-edited. Run the real functions in a small VM: null entries are
// skipped, a bad date is empty, and a formula stays text.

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

const sandbox = {};
vm.runInNewContext(
  `${['historyTime', 'elevationHistoryCsv'].map(functionSource).join('\n')}\nthis.api = { elevationHistoryCsv };`,
  sandbox
);
const { elevationHistoryCsv } = sandbox.api;

test('a corrupt entry is skipped and a bad date stays empty', () => {
  const csv = elevationHistoryCsv([
    null,
    { at: 'not a date', result: 'failed', reason: 'Access is denied' },
    { at: 1765500000000, result: 'failed', reason: 'Access is denied' },
  ]);
  const lines = csv.split('\r\n');
  assert.equal(lines[0], '"when","result","reason"');
  assert.equal(lines.length, 3);
  assert.match(lines[1], /^"","failed","Access is denied"$/);
  assert.doesNotMatch(csv, /Invalid Date|undefined/);
});

test('a formula reason stays text and a plain number stays a number', () => {
  const csv = elevationHistoryCsv([
    { at: 1765500000000, result: 'failed', reason: '＝cmd|calc' },
    { at: 1765500000000, result: 'failed', reason: '=1+1' },
    { at: 1765500000000, result: 'failed', reason: '-12' },
  ]);
  const lines = csv.split('\r\n');
  assert.match(lines[1], /"'＝cmd\|calc"$/);
  assert.match(lines[2], /"'=1\+1"$/);
  assert.match(lines[3], /"-12"$/);
});
