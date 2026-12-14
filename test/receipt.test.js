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
  `${extract('formatBytes')}\n${extract('receiptModel')}\nthis.receiptModel = receiptModel;`,
  sandbox,
);

const clean = sandbox.receiptModel({
  durationMs: 8400,
  steps: [{ status: 'ok' }],
  summary: { freedBytes: 734003200, deletedFiles: 1240, failedFiles: 2, systemTweaks: { count: 7 } },
});
assert.equal(clean.state, 'ok');
assert.equal(clean.title, 'Clean pass');
assert.equal(clean.big, '700 MB');
assert.match(clean.detail, /1,240 files deleted/);
assert.match(clean.detail, /7 Windows values/);
assert.match(clean.detail, /2 files in use/);
assert.match(clean.detail, /8 s/);
assert.match(clean.text, /^Ezuryseth cleanup receipt$/m);
assert.match(clean.text, /^Freed: 700 MB$/m);
assert.match(clean.text, /^Files deleted: 1240$/m);

const quiet = sandbox.receiptModel({ steps: [{ status: 'ok' }], summary: { freedBytes: 0 } });
assert.equal(quiet.state, 'ok');
assert.equal(quiet.big, 'Nothing to free');
assert.match(quiet.detail, /No files deleted/);

const warned = sandbox.receiptModel({ steps: [{ status: 'warn' }], summary: { freedBytes: 1024 } });
assert.equal(warned.state, 'warn');
assert.equal(warned.title, 'Finished with warnings');

const failed = sandbox.receiptModel({ error: 'Access denied.' });
assert.equal(failed.state, 'error');
assert.equal(failed.big, 'No receipt');
assert.match(failed.detail, /Access denied/);
assert.match(failed.text, /Result: did not finish/);

const idle = sandbox.receiptModel(null);
assert.equal(idle.state, 'idle');
assert.equal(idle.text, '');

console.log('cleanup receipt ok');
