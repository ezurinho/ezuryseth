'use strict';

// Build age is drawn in renderer/app.js, a browser script with no exports.
// Run the real function body in a small VM so the test does not copy it.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');
const start = source.indexOf('function buildAgeDays(');
assert.ok(start >= 0, 'buildAgeDays exists');
const bodyStart = source.indexOf('{', start);
let depth = 0;
let end = bodyStart;
for (; end < source.length; end += 1) {
  if (source[end] === '{') depth += 1;
  if (source[end] === '}') {
    depth -= 1;
    if (depth === 0) break;
  }
}
const sandbox = {};
vm.runInNewContext(source.slice(start, end + 1) + '\nthis.buildAgeDays = buildAgeDays;', sandbox);
const { buildAgeDays } = sandbox;
const day = 86400000;
const now = Date.parse('2026-12-13T12:00:00Z');

assert.equal(buildAgeDays('2026-12-13T12:00:00Z', now), 0, 'same day is 0 days');
assert.equal(buildAgeDays('2026-12-12T12:00:00Z', now), 1, 'one full day is 1');
assert.equal(buildAgeDays('2026-12-03T12:00:00Z', now), 10, 'N full days');
assert.equal(buildAgeDays('2026-12-12T18:00:00Z', now), 0, 'part of a day floors');
assert.equal(buildAgeDays('not a date', now), null, 'invalid date has no age');
assert.equal(buildAgeDays(null, now), null, 'null has no age');
assert.equal(buildAgeDays('2026-12-20T12:00:00Z', now), 0, 'a future date does not go negative');
assert.match(source, /\$\{age\} \$\{age === 1 \? 'day' : 'days'\} old/, 'Build history prints day/days old');

console.log('build-age ok');
