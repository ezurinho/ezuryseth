'use strict';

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
  `${extract('versionParts')}\n${extract('compareVersions')}\n${extract('doctorReport')}\n${extract('releaseSizeRows')}\n`
    + 'this.doctorReport = doctorReport; this.releaseSizeRows = releaseSizeRows;',
  sandbox,
);

const report = sandbox.doctorReport({
  version: '1.38.46',
  releases: [{ version: '1.38.46' }, { version: '1.38.45' }],
});
assert.equal(report.version, '1.38.46');
assert.equal(report.latest, '1.38.46');
assert.equal(report.update, 'This build is current.');
assert.equal(report.missing, 'No required data is missing.');
assert.equal(report.error, 'No error recorded.');

const newer = sandbox.doctorReport({
  version: '1.38.45',
  releases: [{ version: '1.38.46' }],
  error: 'Release feed failed.',
});
assert.equal(newer.update, 'Build 1.38.46 is newer.');
assert.equal(newer.error, 'Release feed failed.');
assert.equal(newer.cause, 'Read the error above, then retry the card it names.');

const missing = sandbox.doctorReport({});
assert.equal(missing.version, 'Unknown');
assert.equal(missing.latest, 'Unknown');
assert.match(missing.missing, /version is missing/);
assert.match(missing.missing, /release list did not load/);

const rows = sandbox.releaseSizeRows({
  releases: [
    { version: '1.38.46', setup: { bytes: 90 * 1024 * 1024 } },
    { version: '1.38.45', setup: { bytes: 45 * 1024 * 1024 } },
    { version: '1.38.44', setup: { bytes: 0 } },
  ],
});
assert.equal(rows.length, 2);
assert.equal(rows[0].pct, 100);
assert.equal(rows[1].pct, 50);

console.log('doctor and setup size ok');
