'use strict';

// A download that never starts used to leave the action disabled with the
// label it had, so the only way to try again was to restart the app. Run the
// real update functions in a small VM, as the other renderer tests do.

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { rendererSource } = require('../tools/renderer-source');

const source = rendererSource();

function functionSource(name) {
  const at = source.indexOf(`function ${name}(`);
  assert.ok(at >= 0, `${name} exists`);
  // runUpdateAction is async; keep the keyword or the extracted body is not.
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

function loadUpdate() {
  const el = () => ({ textContent: '', style: {}, dataset: {}, hidden: false, disabled: false });
  const node = () => ({
    textContent: '',
    children: [],
    append(...items) {
      this.children.push(...items);
    },
    appendChild(item) {
      this.children.push(item);
      return item;
    },
  });
  const els = {
    updatePill: el(),
    updatePillLabel: el(),
    updateNotes: node(),
    updateCard: el(),
    updateVersion: el(),
    updateStatus: el(),
    updateProgress: el(),
    updateProgressBar: el(),
    updateAction: el(),
  };
  const toasts = [];
  const state = {
    update: {
      state: 'available',
      availableVersion: '1.39.0',
      currentVersion: '1.38.45',
      canCheck: true,
      canDownload: true,
      canInstall: false,
    },
  };
  const sandbox = {
    state,
    els,
    document: { createElement: () => node() },
    api: {
      downloadUpdate: async () => {
        throw new Error('the download could not start');
      },
    },
    invoke: async (method) => method(),
    showToast: (message, type) => toasts.push({ message, type }),
    window: { confirm: () => true },
  };
  vm.runInNewContext(
    `
      ${functionSource('updateActionLabel')}
      ${functionSource('updatePillText')}
      ${functionSource('renderUpdate')}
      ${functionSource('runUpdateAction')}
      this.hooks = { renderUpdate, runUpdateAction };
    `,
    sandbox
  );
  return { ...sandbox.hooks, els, state, toasts };
}

test('a download that fails to start leaves the update action usable', async () => {
  const app = loadUpdate();
  app.renderUpdate(app.state.update);
  assert.equal(app.els.updateAction.textContent, 'download');
  assert.equal(app.els.updateAction.disabled, false);
  assert.equal(app.els.updatePillLabel.textContent, 'v1.39.0 ready');
  assert.equal(app.els.updatePill.dataset.state, 'available');

  await app.runUpdateAction();

  assert.equal(app.toasts.length, 1);
  assert.equal(app.toasts[0].type, 'error');
  assert.match(app.toasts[0].message, /could not start/);
  assert.equal(app.els.updateAction.disabled, false, 'the button is not left dead');
  assert.equal(app.els.updateAction.textContent, 'download', 'the label is not left as Downloading');
  assert.equal(app.els.updateCard.dataset.state, 'available');
});

test('a downloaded update carries its short changelog to the pill and card', () => {
  const app = loadUpdate();
  app.renderUpdate({
    ...app.state.update,
    state: 'downloaded',
    version: '1.39.0',
    notes: 'faster startup · new startup filter',
  });
  assert.equal(app.els.updatePillLabel.textContent, 'restart to update');
  assert.equal(app.els.updatePill.title, 'faster startup · new startup filter');
  assert.equal(app.els.updateNotes.textContent, 'faster startup · new startup filter');
  assert.equal(app.els.updateNotes.hidden, false);
  assert.equal(app.els.updateAction.textContent, 'restart & install');
});

test('the update card lists the changelog bullets under a short title', () => {
  const app = loadUpdate();
  app.renderUpdate({
    ...app.state.update,
    state: 'available',
    version: '1.41.0',
    notes: 'Panel opens dark · Faster start',
    notesList: ['Panel opens dark', 'Faster start', 'Smaller installer'],
  });
  assert.equal(app.els.updateNotes.hidden, false);
  assert.equal(app.els.updatePill.title, 'Panel opens dark');
  const [title, list] = app.els.updateNotes.children;
  assert.equal(title.textContent, "what's new");
  assert.deepEqual(list.children.map((item) => item.textContent), [
    'Panel opens dark',
    'Faster start',
    'Smaller installer',
  ]);
});

test('a release without bullets keeps the one-line changelog', () => {
  const app = loadUpdate();
  app.renderUpdate({ ...app.state.update, state: 'available', notes: 'one line only' });
  assert.equal(app.els.updateNotes.hidden, false);
  assert.equal(app.els.updateNotes.textContent, 'one line only');
});
