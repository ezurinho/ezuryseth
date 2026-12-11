'use strict';

// A second click on the shield must not open a second UAC prompt while the
// first one is pending. The renderer runs in a child process so its whole
// source is not counted as a test file's uncovered code.

const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');

const CASE = path.join(__dirname, '..', 'tools', 'admin-pending-case.js');

test('a status refresh cannot re-enable the shield during a pending UAC prompt', () => {
  const env = { ...process.env };
  delete env.NODE_V8_COVERAGE;
  const result = spawnSync(process.execPath, [CASE], {
    encoding: 'utf8',
    timeout: 30000,
    env,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});
