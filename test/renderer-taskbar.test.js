'use strict';

// A restore returns what it changed, not the backup record. The renderer used
// to store that summary as the taskbar state, so a successful restore made the
// card say "No taskbar backup", disabled Restore and forgot the backup date.
// Run the real functions in a small VM, as the other renderer tests do.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');

function functionSource(name) {
  const at = source.indexOf(`function ${name}(`);
  assert.ok(at >= 0, `${name} exists`);
  const start = source.slice(Math.max(0, at - 6), at) === 'async ' ? at - 6 : at;
  const bodyStart = source.indexOf('{', start);
  let depth = 0;
  for (let end = bodyStart; end < source.length; end += 1) {
    if (source[end] === '{') depth += 1;
    if (source[end] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, end + 1);
    }
  }
  throw new Error(`could not read ${name}`);
}

function loadTaskbar() {
  const el = () => ({ textContent: '', title: '', dataset: {}, disabled: false });
  const els = {
    taskbarTool: el(),
    taskbarBadge: el(),
    taskbarStatus: el(),
    taskbarSummary: el(),
    taskbarBackup: el(),
    taskbarRestore: el(),
  };
  const calls = { restore: 0, state: 0 };
  const state = {
    taskbar: {
      available: true,
      supported: true,
      shortcutCount: 2,
      createdAt: '2026-12-13T10:00:00.000Z',
    },
    taskbarBusy: false,
    taskbarRestoredAt: 0,
  };
  const sandbox = {
    state,
    els,
    api: {
      restoreTaskbarLayout: async () => {
        calls.restore += 1;
        return { restoredShortcuts: 2, explorerRestarted: false, undoAvailable: true };
      },
      getTaskbarLayout: async () => {
        calls.state += 1;
        return {
          available: true,
          supported: true,
          shortcutCount: 2,
          createdAt: '2026-12-13T10:00:00.000Z',
        };
      },
    },
    invoke: async (method, ...args) => method(...args),
    window: { confirm: () => true },
    addLog: () => {},
    showToast: () => {},
  };
  vm.runInNewContext(
    `
      ${functionSource('formatBackupDate')}
      ${functionSource('relativeAge')}
      ${functionSource('renderTaskbarLayout')}
      ${functionSource('loadTaskbarLayout')}
      ${functionSource('restoreTaskbarLayout')}
      this.hooks = { renderTaskbarLayout, restoreTaskbarLayout };
    `,
    sandbox
  );
  return { ...sandbox.hooks, els, state, calls };
}

test('a restore keeps the saved backup and its restore action', async () => {
  const app = loadTaskbar();
  app.renderTaskbarLayout();
  assert.equal(app.els.taskbarBadge.textContent, 'Saved');
  assert.equal(app.els.taskbarRestore.disabled, false);

  await app.restoreTaskbarLayout();

  assert.equal(app.calls.restore, 1);
  assert.equal(app.els.taskbarRestore.disabled, false, 'the backup is still restorable');
  assert.equal(app.els.taskbarBackup.textContent, 'Update backup', 'a backup still exists');
  assert.equal(app.els.taskbarBadge.textContent, 'Saved');
  assert.match(app.els.taskbarStatus.textContent, /Saved 2 shortcut files/);
  assert.match(app.els.taskbarStatus.textContent, /Restored just now\./);
  assert.match(app.els.taskbarSummary.textContent, /Backup from Dec 13, 2026/);
});
