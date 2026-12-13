'use strict';

// The gauge, the delta and the stored trend must agree on what a score is.
// A partial IPC payload used to show 0 on the card and store a fake zero,
// while the reader dropped values outside 0–100. Run the real functions in
// a small VM, the same way renderer-score-history.test.js does.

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

function loadWriter(limit = 24) {
  const writes = [];
  const sandbox = {
    localStorage: {
      setItem: (key, value) => writes.push({ key, value }),
    },
    state: { scoreHistory: [], scoreHistoryLoaded: true },
    renderScoreTrend: () => {},
  };
  vm.runInNewContext(
    `
      const SCORE_HISTORY_KEY = 'ezuryseth.performanceHistory.v1';
      const SCORE_HISTORY_LIMIT = ${limit};
      ${functionSource('scoreNumber')}
      ${functionSource('recordScoreHistory')}
      this.api = { scoreNumber, recordScoreHistory, state };
    `,
    sandbox
  );
  return { ...sandbox.api, writes };
}

const writer = loadWriter();

// Every value below reads as 0 or NaN through Number(); none is a score.
assert.equal(writer.scoreNumber(0), 0, 'a real zero is a score');
assert.equal(writer.scoreNumber(100), 100);
assert.equal(writer.scoreNumber('82'), 82);
assert.equal(writer.scoreNumber(101), null);
assert.equal(writer.scoreNumber(-1), null);
assert.equal(writer.scoreNumber(null), null);
assert.equal(writer.scoreNumber(''), null);
assert.equal(writer.scoreNumber('  '), null);
assert.equal(writer.scoreNumber(true), null);
assert.equal(writer.scoreNumber({}), null);
assert.equal(writer.scoreNumber(NaN), null);

for (const bad of [null, true, '', 250, -4, {}, undefined]) {
  writer.recordScoreHistory({ score: bad });
}
assert.deepEqual(Array.from(writer.state.scoreHistory), [], 'no fake point is stored');
assert.equal(writer.writes.length, 0, 'nothing reaches storage for a non-score');

writer.recordScoreHistory({ score: '87', checkedAt: '2026-01-01T10:00:00Z' });
writer.recordScoreHistory({ score: 0, checkedAt: '2026-01-01T10:01:00Z' });
assert.deepEqual(Array.from(writer.state.scoreHistory, (point) => point.score), [87, 0]);

// The same score inside 15 seconds is one check, not two.
writer.recordScoreHistory({ score: 0, checkedAt: '2026-01-01T10:01:10Z' });
assert.equal(writer.state.scoreHistory.length, 2, 'a repeated point is not added');
assert.ok(writer.writes.length > 0, 'a real score is written');
assert.equal(
  JSON.parse(writer.writes[writer.writes.length - 1].value).length,
  2,
  'storage holds the same two points'
);

const capped = loadWriter(2);
[70, 71, 72].forEach((score, index) => {
  capped.recordScoreHistory({ score, checkedAt: `2026-01-01T10:0${index}:00Z` });
});
assert.deepEqual(
  Array.from(capped.state.scoreHistory, (point) => point.score),
  [71, 72],
  'the stored list keeps the newest entries'
);

console.log('renderer-score-write ok');
