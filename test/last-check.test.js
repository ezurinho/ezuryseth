'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const githubUpdate = require(path.join(__dirname, '..', 'src', 'github-update'));

test('last-check summary names the age and the outcome', () => {
  const now = 1_700_000_000_000;
  assert.equal(githubUpdate.updateCheckSummary(null, now), 'not checked yet');
  assert.equal(
    githubUpdate.updateCheckSummary({ checkedAt: now - 20_000, state: 'up-to-date', version: '1.44.0' }, now),
    'last checked just now · up to date'
  );
  assert.equal(
    githubUpdate.updateCheckSummary({ checkedAt: now - 5 * 60_000, state: 'available', version: '1.45.0' }, now),
    'last checked 5 min ago · update 1.45.0'
  );
  assert.equal(
    githubUpdate.updateCheckSummary({ checkedAt: now - 3 * 3600_000, state: 'error' }, now),
    'last checked 3 h ago · check failed'
  );
  assert.equal(
    githubUpdate.updateCheckSummary({ checkedAt: now - 2 * 86400_000, state: 'idle' }, now),
    'last checked 2 d ago'
  );
});

test('the remembered check rejects hand-edited values', () => {
  assert.deepEqual(githubUpdate.rememberedCheck('not json'), { checkedAt: 0, state: '', version: '' });
  assert.deepEqual(githubUpdate.rememberedCheck('{"checkedAt":"soon","state":"x","version":"<b>"}'), {
    checkedAt: 0, state: '', version: '',
  });
  assert.deepEqual(
    githubUpdate.rememberedCheck('{"checkedAt":1700000000000,"state":"available","version":"v1.45.0"}'),
    { checkedAt: 1700000000000, state: 'available', version: '1.45.0' }
  );
});

test('the latest release prefers a stable tag and keeps its page link', () => {
  const items = [
    { tag_name: 'v2.0.0', draft: false, prerelease: true },
    { tag_name: 'v1.45.0', draft: false, prerelease: false, html_url: 'https://github.com/ezurinho/ezuryseth/releases/tag/v1.45.0' },
  ];
  const picked = githubUpdate.pickRelease(items);
  assert.equal(picked.tag_name, 'v1.45.0');
  assert.equal(githubUpdate.pickRelease([{ tag_name: 'v2.0.0', draft: true }]), null);
  assert.equal(githubUpdate.releasePageUrl(picked), 'https://github.com/ezurinho/ezuryseth/releases/tag/v1.45.0');
  assert.equal(githubUpdate.releasePageUrl({ html_url: 'javascript:alert(1)' }), '');
});
