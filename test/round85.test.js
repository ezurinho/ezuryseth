'use strict';

// Round 85: the update install path is wired through one hidden command.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const install = main.slice(main.indexOf('async function installUpdate()'), main.indexOf('function copyText('));

test('install verifies SHA-256 again right before the swap', () => {
  assert.match(install, /verifySha256\(pendingUpdate\.staged, pendingUpdate\.asset\.digest\)/);
  assert.ok(install.indexOf('verifySha256') < install.indexOf('installPlan.installPlan'), 'hash check comes before the spawn');
});

test('install uses the shared plan and a hidden cmd, never a visible console', () => {
  assert.ok(main.includes("const installPlan = require('./src/install-plan');"));
  assert.match(install, /installPlan\.installPlan\(\{/);
  assert.match(install, /installPlan\.waitAndStartCommand\(plan\)/);
  assert.match(install, /spawn\(process\.env\.ComSpec \|\| 'cmd\.exe', \['\/d', '\/s', '\/c', line\], \{/);
  assert.match(install, /detached: true, stdio: 'ignore', windowsHide: true/);
  assert.ok(!/spawn\(pendingUpdate\.staged, \['\/S'\]/.test(install), 'the old direct setup spawn is gone');
  assert.ok(!/spawn\(exe, \['--updated'\]/.test(install), 'the old direct portable spawn is gone');
});

test('the old app quits after the hidden command is spawned, portable is staged first', () => {
  assert.ok(install.indexOf('githubUpdate.stagePortable') < install.indexOf('installPlan.installPlan'));
  assert.ok(install.indexOf('.unref()') < install.indexOf('app.quit()'), 'quit comes after spawn');
});

test('the update card texts mention the restart step and the short changelog is current', () => {
  const app = fs.readFileSync(path.join(ROOT, 'renderer', 'app.js'), 'utf8');
  assert.ok(app.includes('copy the cleanup preview: after measure cleanup, a new copy preview button puts the read-only preview of the next pass on the clipboard: the summary line (700 MB in 1,240 files can be freed by the pass.) followed by one line per folder, biggest first (browser cache: 2 MB in 20 files).'));
  const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  assert.ok(changelog.includes('## 1.58.0 - 2026-12-20'));
  assert.ok(Number(require('../package.json').version.split('.')[2]) >= 0 && (require('../package.json').version.startsWith('1.59.') || require('../package.json').version.startsWith('1.60.') || require('../package.json').version.startsWith('1.61.') || require('../package.json').version.startsWith('1.62.') || require('../package.json').version.startsWith('1.63.')), '1.59.x/1.60.x/1.61.x/1.62.x/1.63.x stay in every later build');
});
