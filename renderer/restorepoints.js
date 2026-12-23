'use strict';

/* exported cacheRestorePointElements, wireRestorePoints */

// Restore points card: read-only list of System Restore points. This file
// loads after app.js and shares its global scope.

function cacheRestorePointElements() {
  els.restoreCard = $('#restoreCard');
  els.restoreState = $('#restoreState');
  els.restoreDetail = $('#restoreDetail');
  els.restoreLoad = $('#restoreLoad');
  els.restoreCopy = $('#restoreCopy');
  els.restoreList = $('#restoreList');
}

const RESTORE_IDLE_DETAIL = 'reads the System Restore points on this PC with their date, description and type. read-only and off the boot path.';
const restorePointsState = { busy: false, shown: false, report: null, error: '' };

function paintRestorePoints() {
  const report = restorePointsState.report;
  const shown = restorePointsState.shown && Boolean(report);
  if (els.restoreCard) {
    els.restoreCard.dataset.state = restorePointsState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.restoreCard.dataset.tone = shown && report.tone === 'warn' ? 'warn' : 'ok';
  }
  if (els.restoreState) {
    if (restorePointsState.busy) els.restoreState.textContent = 'reading restore points…';
    else if (shown) els.restoreState.textContent = report.summary || '';
    else if (restorePointsState.error) els.restoreState.textContent = restorePointsState.error;
    else els.restoreState.textContent = 'not read yet';
  }
  if (els.restoreDetail) {
    if (restorePointsState.busy) els.restoreDetail.textContent = RESTORE_IDLE_DETAIL;
    else if (shown) els.restoreDetail.textContent = report.detail || '';
    else if (restorePointsState.error) els.restoreDetail.textContent = 'the restore point list could not be read. nothing was changed.';
    else els.restoreDetail.textContent = RESTORE_IDLE_DETAIL;
  }
  if (els.restoreLoad) {
    els.restoreLoad.disabled = restorePointsState.busy;
    els.restoreLoad.textContent = restorePointsState.busy ? 'checking…' : restorePointsState.shown ? 'check again' : 'check restore points';
  }
  if (els.restoreCopy) {
    els.restoreCopy.disabled = restorePointsState.busy || !shown || !report.text;
  }
  if (els.restoreList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.restoreList.replaceChildren();
    els.restoreList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'restore-row';
      const copy = document.createElement('div');
      copy.className = 'restore-copy';
      const title = document.createElement('strong');
      title.textContent = row.description || '';
      const meta = document.createElement('span');
      meta.textContent = row.typeLabel ? `${row.date || ''} · ${row.typeLabel}` : (row.date || '');
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'restore-state';
      state.textContent = row.sequence > 0 ? `#${row.sequence}` : '';
      item.append(copy, state);
      els.restoreList.append(item);
    }
  }
}

async function scanRestorePointsUi() {
  if (restorePointsState.busy || !els.restoreLoad) return;
  if (!api || typeof api.getRestorePoints !== 'function') {
    showToast('The restore points check is not available in this build.', 'warn');
    return;
  }
  restorePointsState.busy = true;
  restorePointsState.error = '';
  paintRestorePoints();
  try {
    const report = await invoke(api.getRestorePoints);
    restorePointsState.busy = false;
    restorePointsState.report = report || null;
    restorePointsState.shown = true;
    restorePointsState.error = '';
    paintRestorePoints();
  } catch (error) {
    restorePointsState.busy = false;
    restorePointsState.report = null;
    restorePointsState.shown = true;
    restorePointsState.error = 'windows did not return the restore points. try again.';
    paintRestorePoints();
    showToast(error.message, 'error');
  }
}

async function copyRestorePointsUi() {
  const report = restorePointsState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check restore points first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Restore points summary copied.');
  } catch {
    showToast('Could not copy the restore points summary.', 'error');
  }
}

function wireRestorePoints() {
  if (!els.restoreLoad) return;
  els.restoreLoad.addEventListener('click', scanRestorePointsUi);
  els.restoreCopy?.addEventListener('click', copyRestorePointsUi);
}
