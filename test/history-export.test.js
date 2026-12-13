'use strict';

// The renderer has no exports, so the real function bodies run in a VM, the
// same way renderer-format.test.js checks the formatters.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');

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

const names = ['csvText', 'csvCell', 'toCsv', 'historyTime', 'elevationHistoryCsv', 'runHistoryCsv'];
const sandbox = {};
vm.runInNewContext(
  `${names.map(functionSource).join('\n')}\nthis.api = { ${names.join(', ')} };`,
  sandbox
);
const { csvText, csvCell, toCsv, elevationHistoryCsv, runHistoryCsv } = sandbox.api;

test('a cell that starts a formula is exported as text', () => {
  for (const trigger of ['=1+1', '-1+2', '@cmd', '\t=1', '\r=1', '\n=1']) {
    assert.equal(csvText(trigger), `'${trigger}`);
  }
  assert.equal(csvText('plain'), 'plain');
});

test('a negative number stays a number', () => {
  assert.equal(csvText(-12), '-12');
  assert.equal(csvText('-12'), '-12');
  assert.equal(csvText('+1.5'), '+1.5');
});

test('quotes and commas stay inside one cell', () => {
  assert.equal(csvCell('a, "b"'), '"a, ""b"""');
  assert.equal(toCsv([['a', 'b']]), '"a","b"');
});

test('the run history has a header and one row per run', () => {
  const text = runHistoryCsv([
    {
      date: '2026-12-12T10:00:00.000Z',
      profileName: '=SUM(A1)',
      freedBytes: 2048,
      deletedFiles: 3,
      durationMs: 1500,
      status: 'warn',
    },
  ]);
  assert.match(text, /^"when","summary","freed_bytes","deleted_files","duration_ms","status"/);
  assert.match(text, /"2026-12-12T10:00:00.000Z","'=SUM\(A1\)","2048","3","1500","warn"/);
});

test('a run without a date or a name still has a row', () => {
  const text = runHistoryCsv([{}]);
  assert.match(text, /^"when","summary".*\r\n"","Optimization","","","","ok"$/);
});

test('the elevation export applies the same rule', () => {
  const text = elevationHistoryCsv([{ at: 1765500000000, result: 'failed', reason: '=cmd|test' }]);
  assert.match(text, /"'=cmd\|test"/);
});

test('a missing elevation date exports empty, not 1970', () => {
  // new Date(null) is the epoch and Number(null) is 0: both made a missing
  // date look like a real attempt on 1 January 1970.
  const text = elevationHistoryCsv([{ at: null, result: 'requested', reason: 'no date' }]);
  assert.match(text, /^"when","result","reason"\r\n"","requested","no date"$/);
});
