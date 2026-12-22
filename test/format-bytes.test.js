'use strict';

// One byte formatter for the backend. The clipboard helpers keep short decimal
// text and the pass cards keep whole numbers with commas.

const test = require('node:test');
const assert = require('node:assert/strict');

const { formatBytes, formatBytesWhole } = require('../src/format-bytes');

test('formatBytes keeps short text for clipboard lines', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1024), '1 KB');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(1997), '1.95 KB');
  assert.equal(formatBytes(734003200), '700 MB');
  assert.equal(formatBytes(5 * 1024 ** 3), '5 GB');
  assert.equal(formatBytes(1024 ** 4), '1 TB');
  assert.equal(formatBytes(-50), '0 B');
  assert.equal(formatBytes('junk'), '0 B');
});

test('formatBytesWhole rounds whole numbers and steps up at 1023.5', () => {
  assert.equal(formatBytesWhole(0), '0 B');
  assert.equal(formatBytesWhole(10.5), '11 B');
  assert.equal(formatBytesWhole(1024), '1 KB');
  assert.equal(formatBytesWhole(1536), '2 KB');
  assert.equal(formatBytesWhole(1.3 * 1024 ** 3), '1 GB');
  assert.equal(formatBytesWhole(1023.6 * 1024 ** 2), '1 GB');
  assert.equal(formatBytesWhole(1023.6 * 1024 ** 3), '1 TB');
  assert.equal(formatBytesWhole(1024 ** 4 - 1), '1 TB');
  assert.equal(formatBytesWhole(123456789), '118 MB');
  assert.equal(formatBytesWhole(-50), '-50 B');
  assert.equal(formatBytesWhole('junk'), '0 B');
});

test('the old copies now share the one module', () => {
  assert.equal(require('../src/optimizer').formatBytes, formatBytesWhole);
  assert.equal(require('../src/installed-apps').formatBytes, formatBytesWhole);
  assert.equal(require('../src/estimate-preview').formatBytes, formatBytes);
  assert.equal(require('../src/pass-digest').formatBytes, formatBytes);
  assert.equal(require('../src/recycle-bin').formatBytes, formatBytes);
});
