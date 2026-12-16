'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');

test('every npm command the README names exists', () => {
  const missing = [...readme.matchAll(/npm run ([a-z][a-z0-9:-]*)/g)]
    .map((match) => match[1])
    .filter((name) => !pkg.scripts[name]);
  assert.deepEqual(missing, [], `README names scripts package.json does not have: ${missing.join(', ')}`);
});

test('the README current build, published release and artifact names agree', () => {
  const current = readme.match(/(?:Current local build: \*\*|Current build: \*\*|Release \[)(\d+\.\d+\.\d+)/);
  assert.ok(current, 'README has no current build version');
  assert.equal(current[1], pkg.version);
  const tag = readme.match(/releases\/tag\/v(\d+\.\d+\.\d+)/);
  assert.ok(tag, 'README has no release link');
  const artifacts = [...readme.matchAll(/`(Ezuryseth-[A-Za-z]+-\d+\.\d+\.\d+\.exe)`/g)].map((match) => match[1]);
  assert.ok(artifacts.length >= 2, 'README must name the setup and portable builds');
  assert.equal(new Set(artifacts).size, artifacts.length, 'README repeats an artifact name');
  for (const artifact of artifacts) {
    assert.ok(artifact.includes(tag[1]), `${artifact} does not carry the ${tag[1]} release version`);
  }
  assert.match(readme, /`SHA256SUMS\.txt`/);
});

test('the documented data folder is the one the app ships', () => {
  const folder = readme.match(/%APPDATA%\\([A-Za-z0-9]+)/);
  assert.ok(folder, 'README no longer documents the %APPDATA% folder');
  assert.equal(folder[1], pkg.build.productName);
  assert.match(fs.readFileSync(path.join(root, 'main.js'), 'utf8'), /app\.getPath\('userData'\)/);
});
