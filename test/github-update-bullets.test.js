'use strict';

// The updates card lists up to three changes from the release body. A heading
// labels a block, not an item, so it never becomes a bullet. Every item keeps
// one line: long text is cut with an ellipsis and links keep their text.

const test = require('node:test');
const assert = require('node:assert/strict');
const updater = require('../src/github-update');

test('a release body becomes short bullets without the heading', () => {
  const bullets = updater.releaseBullets({
    body: '## What changed\n\n- **faster** startup\n- new startup filter\n- smaller installer\n- fourth line is dropped\n',
  });
  assert.deepEqual(bullets, [
    'faster startup',
    'new startup filter',
    'smaller installer',
  ]);
});

test('ordered items, links and markers are cleaned', () => {
  const bullets = updater.releaseBullets({
    body: '1. [Dark theme](https://example.test/1) is the default\n2. `npm test` passes\n',
  });
  assert.deepEqual(bullets, ['Dark theme is the default', 'npm test passes']);
});

test('a heading only body shows no bullet', () => {
  assert.deepEqual(updater.releaseBullets({ body: '## Changes\n### What changed\n' }), []);
  assert.deepEqual(updater.releaseBullets({}), []);
  assert.deepEqual(updater.releaseBullets(null), []);
});

test('a long item is cut to the width with an ellipsis', () => {
  const [line] = updater.releaseBullets({ body: `- ${'x'.repeat(200)}` }, 3, 40);
  assert.equal(line.length, 40);
  assert.ok(line.endsWith('…'));
});

test('the limit caps the list and zero returns none', () => {
  const body = '- one\n- two\n- three\n- four\n';
  assert.equal(updater.releaseBullets({ body }, 2).length, 2);
  assert.deepEqual(updater.releaseBullets({ body }, 0), []);
});

test('the one-line changelog still works next to the bullets', () => {
  const release = { body: '## What changed\n- faster startup\n' };
  assert.equal(updater.releaseNotes(release), 'What changed · faster startup');
  assert.deepEqual(updater.releaseBullets(release), ['faster startup']);
});
