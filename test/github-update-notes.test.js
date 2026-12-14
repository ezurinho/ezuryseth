'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const updater = require('../src/github-update');

test('a release body becomes one short lowercase changelog line', () => {
  const notes = updater.releaseNotes({
    body: '## What changed\n\n- **faster** startup\n- new startup filter\n',
  });
  assert.equal(notes, 'What changed · faster startup · new startup filter');
});

test('a long release body is cut with an ellipsis', () => {
  const notes = updater.releaseNotes({ body: 'x'.repeat(400) }, 40);
  assert.equal(notes.length, 40);
  assert.ok(notes.endsWith('…'));
});

test('a release without notes shows nothing', () => {
  assert.equal(updater.releaseNotes({}), '');
  assert.equal(updater.releaseNotes(null), '');
  assert.equal(updater.releaseNotes({ body: '   ' }), '');
});
