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
  `${extract('nextSetupStep')}\nthis.nextSetupStep = nextSetupStep;`,
  sandbox,
);

const passRows = [
  { term: 'Installed build', state: 'pass', value: '1.40.0' },
  { term: 'Latest build', state: 'pass', value: 'This build is current.' },
  { term: 'This window', state: 'pass', value: 'Connected.' },
  { term: 'Account', state: 'pass', value: 'Not needed.' },
  { term: 'Battery chart', state: 'pass', value: '3 daily readings.' },
  { term: 'Missing data', state: 'pass', value: 'No required data is missing.' },
  { term: 'Last error', state: 'pass', value: 'No error recorded.' },
];

const ready = sandbox.nextSetupStep(passRows);
assert.equal(ready.state, 'ready');
assert.equal(ready.title, 'Setup is ready');
assert.equal(ready.action, '');
assert.equal(ready.label, '');

const battery = sandbox.nextSetupStep([
  ...passRows.slice(0, 4),
  { term: 'Battery chart', state: 'warn', value: 'Not read yet. Open Capacity history and press Read report.' },
  ...passRows.slice(5),
]);
assert.equal(battery.state, 'attention');
assert.equal(battery.title, 'Read the battery report');
assert.equal(battery.action, 'battery');
assert.equal(battery.label, 'Open battery report');

const newer = sandbox.nextSetupStep([
  passRows[0],
  { term: 'Latest build', state: 'fail', value: 'Could not check for a newer build.' },
  { term: 'Battery chart', state: 'warn', value: 'Not read yet.' },
]);
assert.equal(newer.state, 'problem');
assert.equal(newer.title, 'A newer build is available');
assert.equal(newer.action, 'release');
assert.equal(newer.label, 'Open build history');

const failed = sandbox.nextSetupStep([
  { term: 'Last error', state: 'fail', value: 'Release feed failed.' },
  { term: 'Battery chart', state: 'warn', value: 'Not read yet.' },
]);
assert.equal(failed.state, 'problem');
assert.equal(failed.action, 'doctor');
assert.equal(failed.label, 'review setup check');
assert.match(failed.title, /Last error needs attention/);

console.log('next setup step ok');
