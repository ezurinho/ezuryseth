'use strict';

/* exported cacheShutdownElements, wireShutdown */

// Shutdown impact card: read-only list of the last Windows shutdown time and
// the apps or services that slowed it down. This file loads after app.js and
// shares its global scope.

function cacheShutdownElements() {
  els.shutdownCard = $('#shutdownCard');
  els.shutdownState = $('#shutdownState');
  els.shutdownDetail = $('#shutdownDetail');
  els.shutdownLoad = $('#shutdownLoad');
  els.shutdownCopy = $('#shutdownCopy');
  els.shutdownLast = $('#shutdownLast');
  els.shutdownAverage = $('#shutdownAverage');
  els.shutdownSlowest = $('#shutdownSlowest');
  els.shutdownItems = $('#shutdownItems');
  els.shutdownList = $('#shutdownList');
  els.shutdownEmpty = $('#shutdownEmpty');
  els.shutdownNote = $('#shutdownNote');
}

const SHUTDOWN_IDLE_DETAIL = 'reads the last Windows shutdown time and the apps or services that slowed it down. read-only and off the boot path.';
const SHUTDOWN_IDLE_NOTE = 'windows logs a shutdown item when it adds time to the shutdown. a slow shutdown is often a service that is still busy.';
const shutdownImpactState = { busy: false, shown: false, report: null, error: '' };

function paintShutdown() {
  const report = shutdownImpactState.report;
  const shown = shutdownImpactState.shown && Boolean(report);
  if (els.shutdownCard) {
    els.shutdownCard.dataset.state = shutdownImpactState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.shutdownCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.shutdownState) {
    if (shutdownImpactState.busy) els.shutdownState.textContent = 'reading the shutdown log…';
    else if (shown) els.shutdownState.textContent = report.summary || '';
    else if (shutdownImpactState.error) els.shutdownState.textContent = shutdownImpactState.error;
    else els.shutdownState.textContent = 'not read yet';
  }
  if (els.shutdownDetail) {
    if (shutdownImpactState.busy) els.shutdownDetail.textContent = SHUTDOWN_IDLE_DETAIL;
    else if (shown) els.shutdownDetail.textContent = report.detail || '';
    else if (shutdownImpactState.error) els.shutdownDetail.textContent = 'the shutdown log could not be read. nothing was changed.';
    else els.shutdownDetail.textContent = SHUTDOWN_IDLE_DETAIL;
  }
  if (els.shutdownLoad) {
    els.shutdownLoad.disabled = shutdownImpactState.busy;
    els.shutdownLoad.textContent = shutdownImpactState.busy ? 'checking…' : shutdownImpactState.shown ? 'check again' : 'check shutdown impact';
  }
  if (els.shutdownCopy) {
    els.shutdownCopy.disabled = shutdownImpactState.busy || !shown || !report.text;
  }
  const rows = shown && Array.isArray(report.rows) ? report.rows : [];
  const stats = shown && report.stats ? report.stats : null;
  if (els.shutdownLast) els.shutdownLast.textContent = stats ? stats.last : '—';
  if (els.shutdownAverage) els.shutdownAverage.textContent = stats ? stats.average : '—';
  if (els.shutdownSlowest) els.shutdownSlowest.textContent = stats ? stats.slowest : '—';
  if (els.shutdownItems) els.shutdownItems.textContent = stats ? stats.items : '—';
  if (els.shutdownList) {
    els.shutdownList.replaceChildren();
    els.shutdownList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'shutdown-row';
      item.dataset.slow = row.slow ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'shutdown-copy';
      const title = document.createElement('strong');
      title.textContent = row.name || '';
      const meta = document.createElement('small');
      meta.textContent = `${row.friendly ? `${row.friendly} · ` : ''}${row.totalText || ''} to stop`;
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'shutdown-state';
      state.textContent = `+${row.addedText || ''}`;
      item.append(copy, state);
      els.shutdownList.append(item);
    }
  }
  if (els.shutdownEmpty) {
    els.shutdownEmpty.hidden = !shown || rows.length > 0;
  }
  if (els.shutdownNote) {
    els.shutdownNote.textContent = SHUTDOWN_IDLE_NOTE;
  }
}

async function scanShutdownUi() {
  if (shutdownImpactState.busy || !els.shutdownLoad) return;
  if (!api || typeof api.getShutdownImpact !== 'function') {
    showToast('The shutdown impact check is not available in this build.', 'warn');
    return;
  }
  shutdownImpactState.busy = true;
  shutdownImpactState.error = '';
  paintShutdown();
  try {
    const report = await invoke(api.getShutdownImpact);
    shutdownImpactState.busy = false;
    shutdownImpactState.report = report || null;
    shutdownImpactState.shown = true;
    shutdownImpactState.error = '';
    paintShutdown();
  } catch (error) {
    shutdownImpactState.busy = false;
    shutdownImpactState.report = null;
    shutdownImpactState.shown = true;
    shutdownImpactState.error = 'windows did not return the shutdown log. try again.';
    paintShutdown();
    showToast(error.message, 'error');
  }
}

async function copyShutdownUi() {
  const report = shutdownImpactState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check shutdown impact first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Shutdown impact summary copied.');
  } catch {
    showToast('Could not copy the shutdown impact summary.', 'error');
  }
}

function wireShutdown() {
  if (!els.shutdownLoad) return;
  els.shutdownLoad.addEventListener('click', scanShutdownUi);
  els.shutdownCopy?.addEventListener('click', copyShutdownUi);
}
