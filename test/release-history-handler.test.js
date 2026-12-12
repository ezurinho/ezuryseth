'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// main.js starts an Electron app when it loads. Run it in its own process so
// the unit runner does not share that module graph, and fail this test when
// the child fails.
test('the release history IPC handler retries after a failed fetch', () => {
  const child = path.join(__dirname, 'fixtures', 'release-history-handler-child.js');
  const env = { ...process.env };
  delete env.NODE_V8_COVERAGE;
  const result = spawnSync(process.execPath, [child], {
    encoding: 'utf8',
    timeout: 30000,
    env,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /release history handler ok/);
});
