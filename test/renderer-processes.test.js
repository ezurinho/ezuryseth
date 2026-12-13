'use strict';

// A failed refresh used to leave the old process list on screen as if it were
// current: the badge still said "2 shown" and nothing named the snapshot age.
// Keep the last good list, label it with its age, and say the refresh failed.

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

function element() {
  const node = {
    className: '',
    title: '',
    dataset: {},
    disabled: false,
    children: [],
    append(...nodes) { this.children.push(...nodes); },
  };
  let text = '';
  Object.defineProperty(node, 'textContent', {
    get: () => text,
    // Clearing the text in the real DOM also drops the child rows, which is how
    // renderProcesses rebuilds the list.
    set: (value) => { text = value; node.children.length = 0; },
  });
  return node;
}

function loadProcesses() {
  const els = {
    processList: element(),
    processBadge: element(),
    processStatus: element(),
    processRefresh: element(),
  };
  const state = {
    processes: [],
    processesAt: 0,
    processesError: '',
    processBusy: false,
  };
  const calls = { toast: [] };
  const api = {
    getProcesses: async () => {
      if (calls.replyError) throw calls.replyError;
      return calls.reply;
    },
  };
  const sandbox = {
    state,
    els,
    api,
    invoke: async (method) => method(),
    document: { createElement: () => element() },
    showToast: (message, type) => calls.toast.push({ message, type }),
  };
  vm.runInNewContext(
    `
      ${functionSource('formatBytes')}
      ${functionSource('relativeAge')}
      ${functionSource('renderProcesses')}
      ${functionSource('loadProcesses')}
      this.hooks = { renderProcesses, loadProcesses };
    `,
    sandbox
  );
  return { ...sandbox.hooks, els, state, calls };
}

test('a snapshot names how long ago it was read', () => {
  const app = loadProcesses();
  app.state.processes = [
    { name: 'game', pid: 10, workingSet: 104857600 },
    { name: 'browser', pid: 11, workingSet: 52428800 },
  ];
  app.state.processesAt = Date.now() - 5 * 60000;

  app.renderProcesses();

  assert.equal(app.els.processBadge.textContent, '2 shown');
  assert.equal(app.els.processBadge.dataset.state, 'ready');
  assert.match(app.els.processStatus.textContent, /^Read 5 min ago\./);
  assert.equal(app.els.processList.children.length, 2);
});

test('a failed refresh keeps the list and labels it as old', async () => {
  const app = loadProcesses();
  app.state.processes = [{ name: 'game', pid: 10, workingSet: 104857600 }];
  app.state.processesAt = Date.now() - 5 * 60000;
  app.calls.replyError = new Error('WMI service stopped');

  await app.loadProcesses();

  assert.equal(app.state.processes.length, 1, 'the last good list is kept');
  assert.equal(app.els.processList.children.length, 1);
  assert.equal(app.els.processBadge.dataset.state, 'warn');
  assert.match(app.els.processStatus.textContent, /^Refresh failed: WMI service stopped/);
  assert.match(app.els.processStatus.textContent, /showing the read from 5 min ago/);
  assert.equal(app.calls.toast.length, 1);
});

test('a malformed reply does not wipe the snapshot', async () => {
  const app = loadProcesses();
  app.state.processes = [{ name: 'game', pid: 10, workingSet: 104857600 }];
  app.state.processesAt = Date.now() - 2 * 60000;
  app.calls.reply = { processes: [] };

  await app.loadProcesses();

  assert.equal(app.state.processes.length, 1);
  assert.match(app.els.processStatus.textContent, /incomplete process list/);
  assert.match(app.els.processStatus.textContent, /showing the read from 2 min ago/);
});

test('a successful refresh records the new time and clears the error', async () => {
  const app = loadProcesses();
  app.state.processes = [{ name: 'old', pid: 1, workingSet: 1024 }];
  app.state.processesAt = Date.now() - 9 * 60000;
  app.state.processesError = 'WMI service stopped';
  app.calls.reply = [{ name: 'fresh', pid: 2, workingSet: 2048 }];

  await app.loadProcesses();

  assert.deepEqual(app.state.processes, app.calls.reply);
  assert.equal(app.state.processesError, '');
  assert.equal(app.state.processBusy, false);
  assert.equal(app.els.processRefresh.disabled, false);
  assert.match(app.els.processStatus.textContent, /^Read just now\./);
  assert.equal(app.els.processBadge.dataset.state, 'ready');
});
