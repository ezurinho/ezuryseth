'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const updater = require('../src/github-update');
const { cacheSuccess } = require('../src/release-history');

test('a failed release history is retried on the next call', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) {
      return { ok: false, status: 503, json: async () => [] };
    }
    return { ok: true, status: 200, json: async () => [] };
  };
  const read = cacheSuccess(() => updater.listReleases(fetchImpl).then((releases) => ({ releases })));

  await assert.rejects(read(), /HTTP 503/);
  assert.deepEqual(await read(), { releases: [] });
  assert.equal(calls, 2, 'the second call goes to the network again');
  await read();
  assert.equal(calls, 2, 'a successful list stays cached');
});
