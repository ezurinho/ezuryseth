'use strict';

// The renderer keeps its recent score history in localStorage. A hand-edited
// or half-written store can hold entries that are not scores. Run the real
// parser in a small VM, the same way renderer-format.test.js checks the
// formatting rules, so the test never keeps a second copy of the rule.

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

function load(stored, limit = 24) {
  const sandbox = {
    localStorage: {
      getItem: () => (typeof stored === 'string' ? stored : JSON.stringify(stored)),
    },
  };
  vm.runInNewContext(
    `
      const SCORE_HISTORY_KEY = 'ezuryseth.performanceHistory.v1';
      const SCORE_HISTORY_LIMIT = ${limit};
      ${functionSource('scoreHistoryPoint')}
      ${functionSource('readScoreHistory')}
      ${functionSource('scoreTrendRangeText')}
      this.api = { scoreHistoryPoint, readScoreHistory, scoreTrendRangeText };
    `,
    sandbox
  );
  return sandbox.api;
}

// null, "" and true all pass Number() as 0. They are not scores and must not
// become a fake zero on the trend. A stored 0 is a real score.
const points = load([
  null,
  { score: null, at: '2026-01-01T00:00:00.000Z' },
  { score: '', at: '2026-01-01T00:00:00.000Z' },
  { score: true },
  { score: {} },
  { score: '87' },
  { score: 42, at: 'not a date' },
  { score: 250, at: '2026-01-02T00:00:00.000Z' },
  { score: -4 },
  { score: 0, at: '2026-01-03T00:00:00.000Z' },
]).readScoreHistory();

assert.deepEqual(
  Array.from(points, (point) => point.score),
  [87, 42, 0],
  'only real scores from 0 to 100 stay'
);
assert.equal(points[0].at, '', 'a missing date is empty, not the current time');
assert.equal(points[1].at, 'not a date', 'a bad date string is kept for the card to handle');
assert.equal(points[2].at, '2026-01-03T00:00:00.000Z', 'a stored zero is a real score');

const many = Array.from({ length: 30 }, (_, index) => ({ score: index, at: '' }));
assert.equal(load(many).readScoreHistory().length, 24, 'the stored list is capped on read');
assert.equal(load(many).readScoreHistory()[0].score, 6, 'the newest 24 points stay');

assert.equal(load('{').readScoreHistory().length, 0, 'broken json reads as no history');
assert.equal(
  load({ not: 'an array' }).readScoreHistory().length,
  0,
  'a non-array reads as none'
);

const { scoreTrendRangeText } = load([]);
assert.equal(scoreTrendRangeText([{ score: 60 }, { score: 74 }]), '60 → 74 (+14)');
assert.equal(scoreTrendRangeText([{ score: 70 }, { score: 70 }]), '70 → 70 (0)');
assert.equal(scoreTrendRangeText([{ score: 80 }, { score: 60 }]), '80 → 60 (-20)');
assert.equal(scoreTrendRangeText([{ score: 80 }]), '', 'one point has no range');
assert.equal(scoreTrendRangeText(null), '', 'no list has no range');

// The delta needs a span: +14 over three days and +14 in ten minutes were the
// same line. Only real dates on both ends name the days.
assert.equal(
  scoreTrendRangeText([
    { score: 60, at: '2026-01-01T09:00:00.000Z' },
    { score: 74, at: '2026-01-04T09:00:00.000Z' },
  ]),
  '60 → 74 (+14) · 3 days'
);
assert.equal(
  scoreTrendRangeText([
    { score: 60, at: '2026-01-01T09:00:00.000Z' },
    { score: 74, at: '2026-01-02T09:00:00.000Z' },
  ]),
  '60 → 74 (+14) · 1 day'
);
assert.equal(
  scoreTrendRangeText([
    { score: 60, at: '2026-01-01T09:00:00.000Z' },
    { score: 74, at: '2026-01-01T11:00:00.000Z' },
  ]),
  '60 → 74 (+14)',
  'a same-day change adds no day span'
);
assert.equal(
  scoreTrendRangeText([
    { score: 60, at: 'not a date' },
    { score: 74, at: '2026-01-04T09:00:00.000Z' },
  ]),
  '60 → 74 (+14)',
  'a corrupt date leaves the range line as it was'
);

console.log('renderer-score-history ok');
