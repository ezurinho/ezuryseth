'use strict';

// The README must name the real switches and the real npm commands. The app
// answers --help and --version before Electron opens a window, so this check
// reads the shipped entry point instead of a copied list.

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const electron = require('electron');
const args = process.platform === 'linux' ? ['--no-sandbox', '.'] : ['.'];

function run(flag) {
  const result = spawnSync(electron, [...args, flag], {
    cwd: root,
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${flag} exited ${result.status}: ${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

function flags(text) {
  const found = new Set();
  for (const line of text.split('\n')) {
    if (!/^\s{2,6}(?:-h, )?--/.test(line)) continue;
    for (const match of line.matchAll(/--([a-z][a-z0-9-]*)/g)) found.add(match[1]);
  }
  return found;
}

const help = run('--help');
const accepted = flags(help);
const documented = new Set([...readme.matchAll(/(?<![\w-])--([a-z][a-z0-9-]*)/g)]
  .map((match) => match[1]));
const missing = [...accepted].filter((flag) => !documented.has(flag)).sort();
const extra = [...documented].filter((flag) => !accepted.has(flag)).sort();

const versionText = run('--version').trim();
const version = (versionText.match(/\b(\d+\.\d+\.\d+)\b/) || [])[1];
const release = (readme.match(/releases\/tag\/v(\d+\.\d+\.\d+)/) || [])[1];
const current = (readme.match(/(?:Current local build: \*\*|Current build: \*\*|Release \[)(\d+\.\d+\.\d+)/) || [])[1];
const scripts = [...readme.matchAll(/npm run ([a-z][a-z0-9:-]*)/g)]
  .map((match) => match[1])
  .filter((name) => !pkg.scripts[name]);
const bare = [...readme.matchAll(/npm (start|test|ci)\b/g)].map((match) => match[1]);

const failures = [];
if (missing.length) failures.push(`README misses flags: ${missing.map((f) => `--${f}`).join(', ')}`);
if (extra.length) failures.push(`README names unknown flags: ${extra.map((f) => `--${f}`).join(', ')}`);
if (!version || version !== pkg.version) failures.push('--version does not match package.json');
if (!release) failures.push('README has no published release link');
if (!current || current !== pkg.version) failures.push('README current version does not match package.json');
if (scripts.length) failures.push(`README names missing npm scripts: ${scripts.join(', ')}`);
if (bare.some((name) => name !== 'ci' && !pkg.scripts[name])) {
  failures.push('README names an npm command that package.json does not have');
}
if (failures.length) {
  console.log('readme-cli: the README and the app disagree');
  for (const failure of failures) console.log(`- ${failure}`);
  process.exit(1);
}
console.log(`readme-cli: ${accepted.size} flags, npm commands and version ${version} agree`);
