'use strict';

// The update popover shows the short changelog of this build when GitHub has
// no release body yet. The lines are copied from the newest CHANGELOG section,
// so this test keeps them from drifting away from the file.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'renderer', 'app.js'), 'utf8');
const CHANGELOG = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');

function loadNotes() {
  const match = APP.match(/const CURRENT_CHANGELOG = \[([\s\S]*?)\];/);
  assert.ok(match, 'CURRENT_CHANGELOG is missing from app.js');
  const sandbox = {};
  vm.runInNewContext(`this.notes = [${match[1]}];`, sandbox);
  return sandbox.notes;
}

function newestBullets() {
  const lines = CHANGELOG.replace(/\r\n/g, '\n').split('\n');
  const bullets = [];
  let started = false;
  for (const line of lines) {
    if (/^##\s+/.test(line)) {
      if (started) break;
      started = true;
      continue;
    }
    if (!started) continue;
    const match = line.match(/^\s*[-*]\s+(.+)$/);
    if (match) {
      bullets.push(match[1]
        .replace(/\*\*/g, '')
        .replace(/`/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase());
    }
  }
  return bullets;
}

test('the short changelog lists up to three lines from the newest CHANGELOG section', () => {
  const notes = loadNotes();
  const bullets = newestBullets();
  assert.ok(Array.isArray(notes), 'notes is an array');
  assert.ok(notes.length >= 1 && notes.length <= 3, `${notes.length} notes`);
  assert.ok(bullets.length >= notes.length, 'the newest section has enough bullets');
  notes.forEach((note, index) => {
    const needle = String(note).toLowerCase();
    assert.ok(bullets[index].includes(needle), `note ${index} is not in the newest bullet: ${note}`);
  });
});

test('the renderer exposes the short changelog to the update popover', () => {
  assert.match(APP, /window\.ezurysethChangelog = \{ notes: CURRENT_CHANGELOG \}/);
  assert.match(APP, /function currentChangelogNotes\(\)/);
});
