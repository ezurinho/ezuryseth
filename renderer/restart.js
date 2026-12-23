'use strict';

/* exported cacheRestartElements, wireRestart */

// Pending restart card: read-only list of the flags Windows sets when it
// wants a restart. This file loads after app.js and shares its global scope.

function cacheRestartElements() {
  els.restartCard = $('#restartCard');
  els.restartState = $('#restartState');
  els.restartDetail = $('#restartDetail');
  els.restartLoad = $('#restartLoad');
  els.restartCopy = $('#restartCopy');
  els.restartList = $('#restartList');
  els.restartNote = $('#restartNote');
}

const RESTART_IDLE_DETAIL = 'reads the flags Windows sets when it wants a restart: updates, servicing, file changes and a computer rename. read-only and off the boot path.';
const RESTART_IDLE_NOTE = 'windows sets these flags before it asks for a restart. a restart clears them. nothing is changed here.';
const pendingRestartState = { busy: false, shown: false, report: null, error: '' };

function paintRestart() {
  const report = pendingRestartState.report;
  const shown = pendingRestartState.shown && Boolean(report);
  if (els.restartCard) {
    els.restartCard.dataset.state = pendingRestartState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.restartCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.restartState) {
    if (pendingRestartState.busy) els.restartState.textContent = 'reading the restart flags…';
    else if (shown) els.restartState.textContent = report.summary || '';
    else if (pendingRestartState.error) els.restartState.textContent = pendingRestartState.error;
    else els.restartState.textContent = 'not read yet';
  }
  if (els.restartDetail) {
    if (pendingRestartState.busy) els.restartDetail.textContent = RESTART_IDLE_DETAIL;
    else if (shown) els.restartDetail.textContent = report.detail || '';
    else if (pendingRestartState.error) els.restartDetail.textContent = 'the restart flags could not be read. nothing was changed.';
    else els.restartDetail.textContent = RESTART_IDLE_DETAIL;
  }
  if (els.restartLoad) {
    els.restartLoad.disabled = pendingRestartState.busy;
    els.restartLoad.textContent = pendingRestartState.busy ? 'checking…' : pendingRestartState.shown ? 'check again' : 'check restart flags';
  }
  if (els.restartCopy) {
    els.restartCopy.disabled = pendingRestartState.busy || !shown || !report.text;
  }
  const rows = shown && Array.isArray(report.rows) ? report.rows : [];
  if (els.restartList) {
    els.restartList.replaceChildren();
    els.restartList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'restart-row';
      item.dataset.state = row.state || 'clear';
      const copy = document.createElement('div');
      copy.className = 'restart-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'restart-state';
      state.textContent = row.stateText || '';
      item.append(copy, state);
      els.restartList.append(item);
    }
  }
  if (els.restartNote) {
    els.restartNote.textContent = RESTART_IDLE_NOTE;
  }
}

async function scanRestartUi() {
  if (pendingRestartState.busy || !els.restartLoad) return;
  if (!api || typeof api.getPendingRestart !== 'function') {
    showToast('The restart flag check is not available in this build.', 'warn');
    return;
  }
  pendingRestartState.busy = true;
  pendingRestartState.error = '';
  paintRestart();
  try {
    const report = await invoke(api.getPendingRestart);
    pendingRestartState.busy = false;
    pendingRestartState.report = report || null;
    pendingRestartState.shown = true;
    pendingRestartState.error = '';
    paintRestart();
  } catch (error) {
    pendingRestartState.busy = false;
    pendingRestartState.report = null;
    pendingRestartState.shown = true;
    pendingRestartState.error = 'windows did not return the restart flags. try again.';
    paintRestart();
    showToast(error.message, 'error');
  }
}

async function copyRestartUi() {
  const report = pendingRestartState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check restart flags first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Restart flags summary copied.');
  } catch {
    showToast('Could not copy the restart flags summary.', 'error');
  }
}

function wireRestart() {
  if (!els.restartLoad) return;
  els.restartLoad.addEventListener('click', scanRestartUi);
  els.restartCopy?.addEventListener('click', copyRestartUi);
}
