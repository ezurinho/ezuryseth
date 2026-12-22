'use strict';

// Build the release body from the newest CHANGELOG section. The update card
// reads the release body, so the changelog bullets show up under "what's new"
// instead of a one-line title.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function changelogSection(changelog, version) {
  const lines = String(changelog || '').replace(/\r\n/g, '\n').split('\n');
  const heading = `## ${version}`;
  const start = lines.findIndex((line) => (
    line === heading || line.startsWith(`${heading} `) || line.startsWith(`${heading} -`)
  ));
  if (start === -1) return '';
  const body = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^##\s+/.test(lines[index])) break;
    body.push(lines[index]);
  }
  return body.join('\n').trim();
}

function releaseNotes({ changelog, version, product = 'Ezuryseth' }) {
  const changes = changelogSection(changelog, version);
  const preview = [
    `Unsigned Windows preview build for ${product} ${version}.`,
    '',
    'This is a working .exe release, not a signed stable release. Windows SmartScreen may warn because no trusted code-signing certificate is configured. Verify downloads against SHA256SUMS.txt, and use the signed release process in docs/RELEASE.md before calling a build production-ready.',
    '',
    'The portable build is a self-extracting executable that needs no installer; it is not a raw application binary. The setup executable installs per-user, lets you choose the destination and creates Start Menu and desktop shortcuts.',
  ].join('\n');
  return changes ? `${changes}\n\n${preview}\n` : `${preview}\n`;
}

function main() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  const out = path.join(ROOT, 'dist', 'RELEASE_NOTES.txt');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, releaseNotes({ changelog, version: pkg.version }), 'utf8');
  console.log(`[release-notes] Wrote ${out}`);
}

if (require.main === module) main();

module.exports = { changelogSection, releaseNotes };
