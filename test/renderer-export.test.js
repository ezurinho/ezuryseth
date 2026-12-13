'use strict';

// The renderer is a browser script with no exports. Run the real saveCsv
// body in a small VM so the test checks the click and the revoke, not a copy.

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

test('a csv export clicks an attached link and frees the blob after a delay', () => {
  const events = [];
  const children = [];
  let attachedAtClick = null;
  const link = {
    href: '',
    download: '',
    click() {
      attachedAtClick = children.includes(link);
      events.push('click');
    },
    remove() {
      events.push('remove');
    },
  };
  const document = {
    body: {
      appendChild(node) {
        children.push(node);
        events.push('append');
      },
    },
    createElement() {
      events.push('create');
      return link;
    },
  };
  const timers = [];
  const sandbox = {
    document,
    Blob: class {
      constructor(parts) {
        this.parts = parts;
      }
    },
    URL: {
      createObjectURL() {
        events.push('create-url');
        return 'blob:x';
      },
      revokeObjectURL() {
        events.push('revoke');
      },
    },
    setTimeout(callback) {
      timers.push(callback);
    },
  };

  vm.runInNewContext(`${functionSource('saveCsv')}\nthis.saveCsv = saveCsv;`, sandbox);
  sandbox.saveCsv('x.csv', 'a,b');

  assert.equal(link.href, 'blob:x');
  assert.equal(link.download, 'x.csv');
  assert.equal(attachedAtClick, true, 'the link is in the page when it is clicked');
  assert.deepEqual(events, ['create-url', 'create', 'append', 'click', 'remove']);
  assert.equal(timers.length, 1, 'the blob is freed by a timer');
  assert.equal(events.includes('revoke'), false, 'not freed before the click is handled');
  timers[0]();
  assert.equal(events.includes('revoke'), true);
});
