'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const packageInfo = require('../package.json');
const lock = require('../package-lock.json');

test('package, lock and changelog name the same release version', () => {
  assert.equal(lock.version, packageInfo.version);
  assert.equal(lock.packages[''].version, packageInfo.version);

  const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  const heading = changelog.match(/^##\s+(\d+\.\d+\.\d+)(?:\s+-\s+.*)?$/m);
  assert.ok(heading, 'CHANGELOG.md needs a version heading');
  assert.equal(heading[1], packageInfo.version);
});

test('the renderer does not ship a stale version string', () => {
  const html = fs.readFileSync(path.join(root, 'renderer', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /id="appVersion">v\d+\.\d+\.\d+</);
  assert.doesNotMatch(html, /id="updateVersion">v\d+\.\d+\.\d+</);
  assert.match(html, /id="appVersion">v\.\.\.</);
});
