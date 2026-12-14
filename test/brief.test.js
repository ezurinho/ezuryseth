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
  `${extract('briefSentence')}\n${extract('briefText')}\n`
    + 'this.briefSentence = briefSentence; this.briefText = briefText;',
  sandbox,
);

const full = {
  version: '1.39.0',
  score: 82,
  grade: 'Good',
  free: '120 GB',
  total: '500 GB',
  percent: '24%',
  battery: '82%',
};

assert.equal(sandbox.briefSentence(full), 'Good condition · 120 GB free.');
assert.equal(
  sandbox.briefText(full),
  [
    'Ezuryseth system brief',
    'Version: 1.39.0',
    'PC health: 82/100 (Good)',
    'Free space: 120 GB of 500 GB (24%)',
    'Battery: 82%',
  ].join('\n'),
);

assert.equal(sandbox.briefSentence({ free: '120 GB' }), '120 GB free on this PC.');
assert.equal(sandbox.briefSentence({}), 'Reading this PC…');
assert.equal(sandbox.briefSentence({ score: 72 }), 'Fair condition.');
assert.equal(sandbox.briefSentence({ score: 41 }), 'Weak condition.');
assert.equal(sandbox.briefText({ version: '1.39.0' }), 'Ezuryseth system brief\nVersion: 1.39.0');
assert.equal(sandbox.briefText({ free: '120 GB' }), 'Ezuryseth system brief\nFree space: 120 GB');

console.log('system brief ok');
