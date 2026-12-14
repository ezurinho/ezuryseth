'use strict';

// The renderer is a browser script with no exports. Run the real function
// bodies in a small VM, the same way build-age.test.js checks buildAgeDays,
// so the test never keeps a second copy of the formatting rules.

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

const names = ['formatBytes', 'formatBatteryMinutes', 'sizeText', 'formatHistoryDate'];
const sandbox = {};
vm.runInNewContext(
  `${names.map(functionSource).join('\n')}\nthis.api = { ${names.join(', ')} };`,
  sandbox
);
const { formatBytes, formatBatteryMinutes, sizeText, formatHistoryDate } = sandbox.api;

// A size that rounds to 1024 at one unit has to step up: 1,048,575 bytes is
// 1 MB. The old formatter printed "1,024 KB", and the build card printed
// "1024 KB" for the same number.
assert.equal(formatBytes(1048575), '1 MB', 'just under 1 MB reads 1 MB');
assert.equal(formatBytes(1024 * 1024 * 1024 - 1), '1 GB', 'just under 1 GB reads 1 GB');
assert.equal(formatBytes(1024), '1 KB');
assert.equal(formatBytes(1023), '1023 B');
assert.equal(formatBytes(1024 * 1024), '1 MB');

assert.equal(sizeText(0), '', 'no size for zero bytes');
assert.equal(sizeText(null), '', 'no size for a missing value');
assert.equal(sizeText(1048575), '1 MB', 'the build card follows the same rule');
assert.equal(sizeText(2 * 1024 * 1024), '2 MB');

// 0x7fffffff minutes is a Windows "no estimate" sentinel. A laptop cannot
// last three days on one charge, so the tile shows no time instead.
assert.equal(formatBatteryMinutes(130), '2 h 10 min');
assert.equal(formatBatteryMinutes(43), '43 min');
assert.equal(formatBatteryMinutes(0), '—');
assert.equal(formatBatteryMinutes(-1), '—');
assert.equal(formatBatteryMinutes(71582788), '—', 'a driver sentinel is not a time left');
assert.equal(formatBatteryMinutes(4321), '—', 'above three days is not believable');
assert.equal(formatBatteryMinutes(2880), '48 h 0 min');

// The history keeps every run forever. A date with no year made last year's
// run read as this month, so the year appears only when it differs from now.
const historyNow = Date.parse('2026-06-15T18:30:00Z');
assert.ok(
  formatHistoryDate('2024-06-15T18:30:00Z', historyNow).includes('2024'),
  'a run from another year names it'
);
assert.ok(
  !formatHistoryDate('2026-06-15T18:30:00Z', historyNow).includes('2026'),
  'the current year stays short'
);
assert.equal(formatHistoryDate('not a date', historyNow), '—');

console.log('renderer-format ok');
