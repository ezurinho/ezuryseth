'use strict';

/* exported cachePathElements, wirePath */

// Path card: read-only list of the user and machine PATH entries, missing
// folders, duplicates, quoted entries, relative entries, unknown variables
// and the merged length. This file loads after app.js and shares its global
// scope.

function cachePathElements() {
  els.pathCard = $('#pathCard');
  els.pathState = $('#pathState');
  els.pathDetail = $('#pathDetail');
  els.pathLoad = $('#pathLoad');
  els.pathCopy = $('#pathCopy');
  els.pathUser = $('#pathUser');
  els.pathMachine = $('#pathMachine');
  els.pathMissing = $('#pathMissing');
  els.pathDuplicates = $('#pathDuplicates');
  els.pathList = $('#pathList');
  els.pathNote = $('#pathNote');
}

const PATH_IDLE_DETAIL = 'reads the user and machine PATH and checks every folder. read-only and off the boot path.';
const PATH_IDLE_NOTE = 'windows builds the PATH from the machine list and the user list. change it in system properties > environment variables.';
const pathInfoState = { busy: false, shown: false, report: null, error: '' };

function paintPath() {
  const report = pathInfoState.report;
  const shown = pathInfoState.shown && Boolean(report);
  if (els.pathCard) {
    els.pathCard.dataset.state = pathInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.pathCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.pathState) {
    if (pathInfoState.busy) els.pathState.textContent = 'reading the PATH…';
    else if (shown) els.pathState.textContent = report.summary || '';
    else if (pathInfoState.error) els.pathState.textContent = pathInfoState.error;
    else els.pathState.textContent = 'not read yet';
  }
  if (els.pathDetail) {
    if (pathInfoState.busy) els.pathDetail.textContent = PATH_IDLE_DETAIL;
    else if (shown) els.pathDetail.textContent = report.detail || '';
    else if (pathInfoState.error) els.pathDetail.textContent = 'the PATH values could not be read. nothing was changed.';
    else els.pathDetail.textContent = PATH_IDLE_DETAIL;
  }
  if (els.pathLoad) {
    els.pathLoad.disabled = pathInfoState.busy;
    els.pathLoad.textContent = pathInfoState.busy ? 'checking…' : pathInfoState.shown ? 'check again' : 'check path';
  }
  if (els.pathCopy) {
    els.pathCopy.disabled = pathInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.pathUser) els.pathUser.textContent = stats ? stats.user : '—';
  if (els.pathMachine) els.pathMachine.textContent = stats ? stats.machine : '—';
  if (els.pathMissing) els.pathMissing.textContent = stats ? stats.missing : '—';
  if (els.pathDuplicates) els.pathDuplicates.textContent = stats ? stats.duplicates : '—';
  if (els.pathList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.pathList.replaceChildren();
    els.pathList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'path-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'path-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'path-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.pathList.append(item);
    }
  }
  if (els.pathNote) {
    els.pathNote.textContent = PATH_IDLE_NOTE;
  }
}

async function scanPathUi() {
  if (pathInfoState.busy || !els.pathLoad) return;
  if (!api || typeof api.getPathCheck !== 'function') {
    showToast('The PATH check is not available in this build.', 'warn');
    return;
  }
  pathInfoState.busy = true;
  pathInfoState.error = '';
  paintPath();
  try {
    const report = await invoke(api.getPathCheck);
    pathInfoState.busy = false;
    pathInfoState.report = report || null;
    pathInfoState.shown = true;
    pathInfoState.error = '';
    paintPath();
  } catch (error) {
    pathInfoState.busy = false;
    pathInfoState.report = null;
    pathInfoState.shown = true;
    pathInfoState.error = 'windows did not return the PATH values. try again.';
    paintPath();
    showToast(error.message, 'error');
  }
}

async function copyPathUi() {
  const report = pathInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check path first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('PATH summary copied.');
  } catch {
    showToast('Could not copy the PATH summary.', 'error');
  }
}

function wirePath() {
  if (!els.pathLoad) return;
  els.pathLoad.addEventListener('click', scanPathUi);
  els.pathCopy?.addEventListener('click', copyPathUi);
}
