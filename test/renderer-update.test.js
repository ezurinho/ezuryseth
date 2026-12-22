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
    _text: '',
    children: [],
    get textContent() { return this._text; },
    set textContent(value) { this._text = value; this.children = []; },
    append(...items) {
      this.children.push(...items);
    },
    appendChild(item) {
      this.children.push(item);
      return item;
    },
  });
  const stepNodes = [el(), el(), el(), el()];
  const els = {
    updatePill: el(),
    updatePillLabel: el(),
    updateNotes: node(),
    updateCard: el(),
    updateVersion: el(),
    updateStatus: el(),
    updateProgress: el(),
    updateProgressBar: el(),
    updateSteps: { hidden: true, querySelectorAll: () => stepNodes },
    updateAction: el(),
    updatePopStatus: el(),
    updatePopAction: el(),
    updatePopNotes: node(),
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
    updatePopOpen: () => false,
    closeUpdatePop: () => false,
    showToast: (message, type) => toasts.push({ message, type }),
    window: {
      confirm: () => true,
      ezurysethChangelog: { notes: ['cache picks for the cleanup pass', 'failed pass restores the snapshot'] },
    },
  };
  vm.runInNewContext(
    `
      ${functionSource('updateActionLabel')}
      ${functionSource('updatePillText')}
      ${functionSource('currentChangelogNotes')}
      ${functionSource('paintUpdateNotes')}
      ${functionSource('updateSteps')}
      ${functionSource('renderUpdateSteps')}
      ${functionSource('renderUpdate')}
      ${functionSource('runUpdateAction')}
      let lastUpdateNotice = '';
      ${functionSource('handleUpdateStatus')}
      this.hooks = { renderUpdate, runUpdateAction, handleUpdateStatus };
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
  assert.equal(app.els.updateSteps.hidden, false, 'the stage rail is shown once an update exists');
  assert.deepEqual(
    app.els.updateSteps.querySelectorAll().map((li) => li.dataset.state),
    ['done', 'done', 'done', 'now'],
    'download, verify and ready are done; restart is the current stage'
  );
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

test('the update popover carries the short changelog and its own action', () => {
  const app = loadUpdate();
  app.renderUpdate(app.state.update);
  assert.equal(app.els.updatePopAction.textContent, 'download');
  assert.equal(app.els.updatePopAction.disabled, false);
  assert.equal(app.els.updatePopStatus.textContent, app.state.update.message || 'Check for a new version.');
  // No release body yet: the popover shows the changelog of this build.
  assert.equal(app.els.updatePopNotes.hidden, false);
  const [title, list] = app.els.updatePopNotes.children;
  assert.equal(title.textContent, "what's new");
  assert.deepEqual(list.children.map((item) => item.textContent), [
    'cache picks for the cleanup pass',
    'failed pass restores the snapshot',
  ]);

  // A GitHub release body wins over the local fallback, up to three bullets.
  app.renderUpdate({
    ...app.state.update,
    notesList: ['Panel opens dark', 'Faster start', 'Smaller installer', 'Fourth line'],
  });
  const [, list2] = app.els.updatePopNotes.children;
  assert.deepEqual(list2.children.map((item) => item.textContent), [
    'Panel opens dark', 'Faster start', 'Smaller installer',
  ]);
});

function loadPopover() {
  const attrs = {};
  const focused = [];
  const pill = {
    attrs,
    setAttribute(name, value) { attrs[name] = String(value); },
    focus() { focused.push('pill'); },
  };
  const close = { focus() { focused.push('close'); } };
  const action = { disabled: false, focus() { focused.push('action'); } };
  const pop = { hidden: true };
  const sandbox = {
    els: { updatePop: pop, updatePill: pill, updatePopAction: action, updatePopClose: close },
    window: {},
  };
  vm.runInNewContext(
    `
      ${functionSource('updatePopOpen')}
      ${functionSource('openUpdatePop')}
      ${functionSource('closeUpdatePop')}
      ${functionSource('toggleUpdatePop')}
      this.hooks = { updatePopOpen, openUpdatePop, closeUpdatePop, toggleUpdatePop };
    `,
    sandbox
  );
  return { ...sandbox.hooks, els: sandbox.els, attrs, focused };
}

test('the update popover opens, traps focus on its first action and closes back to the pill', () => {
  const app = loadPopover();
  assert.equal(app.updatePopOpen(), false);
  app.closeUpdatePop(true);
  assert.equal(app.els.updatePop.hidden, true, 'closing a closed popover is a no-op');
  assert.deepEqual(app.focused, []);

  app.openUpdatePop();
  assert.equal(app.els.updatePop.hidden, false);
  assert.equal(app.attrs['aria-expanded'], 'true');
  assert.deepEqual(app.focused, ['action'], 'the action takes focus when it is usable');
  assert.equal(app.updatePopOpen(), true);

  app.toggleUpdatePop();
  assert.equal(app.els.updatePop.hidden, true);
  assert.equal(app.attrs['aria-expanded'], 'false');
  assert.deepEqual(app.focused, ['action', 'pill'], 'closing with toggle returns focus to the pill');

  app.toggleUpdatePop();
  assert.equal(app.els.updatePop.hidden, false);
  app.els.updatePopAction.disabled = true;
  app.closeUpdatePop(false);
  app.els.updatePopAction.disabled = true;
  app.openUpdatePop();
  assert.deepEqual(app.focused.slice(-1), ['close'], 'a disabled action leaves focus on close');
});

test('currentChangelogNotes reads at most three real lines and survives a missing source', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(`${functionSource('currentChangelogNotes')}\nthis.read = currentChangelogNotes;`, sandbox);
  assert.deepEqual(Array.from(sandbox.read()), []);
  sandbox.window.ezurysethChangelog = { notes: 'not a list' };
  assert.deepEqual(Array.from(sandbox.read()), []);
  sandbox.window.ezurysethChangelog = { notes: ['a', '', null, 'b', 'c', 'd'] };
  assert.deepEqual(Array.from(sandbox.read()), ['a', 'b', 'c']);
});

test('paintUpdateNotes keeps a plain line and reports when there is nothing to show', () => {
  const container = {
    _text: '',
    children: [],
    get textContent() { return this._text; },
    set textContent(value) { this._text = value; this.children = []; },
    append(...items) { this.children.push(...items); },
  };
  const sandbox = {
    document: {
      createElement: () => ({
        textContent: '',
        children: [],
        appendChild(item) { this.children.push(item); return item; },
      }),
    },
    window: {},
  };
  vm.runInNewContext(
    `${functionSource('currentChangelogNotes')}\n${functionSource('paintUpdateNotes')}\nthis.paint = paintUpdateNotes;`,
    sandbox
  );
  assert.equal(sandbox.paint(container, {}, false), false, 'no notes and no fallback');
  assert.equal(sandbox.paint(container, { notesList: [''] }, true), false, 'empty bullets do not count');
  assert.equal(sandbox.paint(container, { notes: 'one line' }, true), true);
  assert.equal(container.textContent, 'one line');
  assert.equal(sandbox.paint(container, { notesList: ['first'] }, false), true);
  assert.equal(container.children[0].textContent, "what's new");
});

test('a failed download shows retry download and the same button retries it', async () => {
  const app = loadUpdate();
  app.state.update = {
    ...app.state.update,
    state: 'error',
    message: 'The update server took too long to answer. Check the connection and try again.',
    canCheck: true,
    canDownload: true,
    canInstall: false,
  };
  app.renderUpdate(app.state.update);
  assert.equal(app.els.updateAction.textContent, 'retry download');
  assert.equal(app.els.updateAction.disabled, false, 'the retry stays clickable after a stall');
  assert.equal(app.els.updateCard.dataset.state, 'error');
  assert.equal(app.els.updatePill.hidden, true, 'the pill is still only for a newer release');

  await app.runUpdateAction();
  assert.equal(app.toasts.length, 1);
  assert.equal(app.toasts[0].type, 'error');
  assert.equal(app.els.updateAction.textContent, 'retry download', 'the label returns to retry download');
  assert.equal(app.els.updateAction.disabled, false);

  // A failed check with nothing pending keeps the old retry label.
  app.state.update = { ...app.state.update, state: 'error', canCheck: true, canDownload: false };
  app.renderUpdate(app.state.update);
  assert.equal(app.els.updateAction.textContent, 'retry update');
  assert.equal(app.els.updateAction.disabled, false);
});

test('the installing state locks the card and keeps the pill visible', () => {
  const app = loadUpdate();
  app.renderUpdate({
    ...app.state.update,
    state: 'installing',
    version: '1.39.0',
    percent: 100,
    canCheck: false,
    canDownload: false,
    canInstall: false,
  });
  assert.equal(app.els.updateAction.textContent, 'installing…');
  assert.equal(app.els.updateAction.disabled, true);
  assert.equal(app.els.updatePill.hidden, false);
  assert.equal(app.els.updatePillLabel.textContent, 'installing…');
  assert.equal(app.els.updatePill.disabled, true);
  assert.equal(app.els.updateProgress.hidden, false);
  assert.deepEqual(
    app.els.updateSteps.querySelectorAll().map((li) => li.dataset.state),
    ['done', 'done', 'done', 'now']
  );
});

test('the same update notice is not toasted again on every re-check', () => {
  const app = loadUpdate();
  const status = (patch) => ({ ...app.state.update, ...patch });
  app.handleUpdateStatus(status({ state: 'checking' }));
  app.handleUpdateStatus(status({ state: 'available', version: '1.39.0' }));
  assert.equal(app.toasts.length, 1);
  app.handleUpdateStatus(status({ state: 'checking' }));
  app.handleUpdateStatus(status({ state: 'available', version: '1.39.0' }));
  assert.equal(app.toasts.length, 1, 'a re-check of the same version does not toast again');
  app.handleUpdateStatus(status({ state: 'checking' }));
  app.handleUpdateStatus(status({ state: 'available', version: '1.40.0' }));
  assert.equal(app.toasts.length, 2, 'a newer version toasts once');
  app.handleUpdateStatus(status({ state: 'checking' }));
  app.handleUpdateStatus(status({ state: 'error', message: 'Could not reach the update server.' }));
  assert.equal(app.toasts.length, 3);
  app.handleUpdateStatus(status({ state: 'checking' }));
  app.handleUpdateStatus(status({ state: 'error', message: 'Could not reach the update server.' }));
  assert.equal(app.toasts.length, 3, 'the same check error does not toast again');
});
