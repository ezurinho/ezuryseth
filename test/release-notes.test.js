'use strict';

// The release body is what the update card shows under "what's new". It must
// carry the newest CHANGELOG bullets and never the notes of an older version.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { changelogSection, releaseNotes } = require('../scripts/release-notes');

const SAMPLE = [
  '## 1.66.0 - 2026-12-23',
  '',
  '- **First change**: one line.',
  '- **Second change**: another line.',
  '',
  '## 1.65.0 - 2026-12-22',
  '',
  '- **Older change**: must not leak.',
  '',
].join('\n');

test('reads only the section for the requested version', () => {
  const section = changelogSection(SAMPLE, '1.66.0');
  assert.match(section, /First change/);
  assert.match(section, /Second change/);
  assert.doesNotMatch(section, /Older change/);
  assert.equal(changelogSection(SAMPLE, '9.9.9'), '');
});

test('the release body starts with the changelog bullets and keeps the preview note', () => {
  const body = releaseNotes({ changelog: SAMPLE, version: '1.66.0' });
  assert.ok(body.startsWith('- **First change**: one line.\n- **Second change**: another line.'));
  assert.match(body, /Unsigned Windows preview build for Ezuryseth 1\.66\.0\./);
  assert.match(body, /SHA256SUMS\.txt/);
  assert.doesNotMatch(body, /Older change/);
});

test('a version without a changelog section still gets the preview note', () => {
  const body = releaseNotes({ changelog: SAMPLE, version: '9.9.9' });
  assert.ok(body.startsWith('Unsigned Windows preview build for Ezuryseth 9.9.9.'));
});

test('the real changelog has a section for the package version', () => {
  const root = path.join(__dirname, '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  const section = changelogSection(changelog, pkg.version);
  assert.ok(section.length > 0, `CHANGELOG.md has no section for ${pkg.version}`);
  assert.match(section, /^- \*\*/m, 'the newest section has at least one bullet');
});
