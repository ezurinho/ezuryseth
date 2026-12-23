'use strict';

/* exported cacheImpactElements, wireImpact */

// Startup impact card: read-only list of the startup items Windows logged as
// slow at the last start. This file loads after app.js and shares its global
// scope.

function cacheImpactElements() {
  els.impactCard = $('#impactCard');
  els.impactState = $('#impactState');
  els.impactDetail = $('#impactDetail');
  els.impactLoad = $('#impactLoad');
  els.impactCopy = $('#impactCopy');
  els.impactCount = $('#impactCount');
  els.impactOver = $('#impactOver');
  els.impactSlowest = $('#impactSlowest');
  els.impactStart = $('#impactStart');
  els.impactList = $('#impactList');
  els.impactEmpty = $('#impactEmpty');
  els.impactNote = $('#impactNote');
}

const IMPACT_IDLE_DETAIL = 'reads the apps and services Windows logged as slow to start at the last start. read-only and off the boot path.';
const IMPACT_IDLE_NOTE = 'windows logs an item when it starts slower than usual. some items are windows services, so a big number is not always a fault.';
const startupImpactState = { busy: false, shown: false, report: null, error: '' };

function paintImpact() {
  const report = startupImpactState.report;
  const shown = startupImpactState.shown && Boolean(report);
  if (els.impactCard) {
    els.impactCard.dataset.state = startupImpactState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.impactCard.dataset.tone = 'ok';
  }
  if (els.impactState) {
    if (startupImpactState.busy) els.impactState.textContent = 'reading the startup log…';
    else if (shown) els.impactState.textContent = report.summary || '';
    else if (startupImpactState.error) els.impactState.textContent = startupImpactState.error;
    else els.impactState.textContent = 'not read yet';
  }
  if (els.impactDetail) {
    if (startupImpactState.busy) els.impactDetail.textContent = IMPACT_IDLE_DETAIL;
    else if (shown) els.impactDetail.textContent = report.detail || '';
    else if (startupImpactState.error) els.impactDetail.textContent = 'the startup log could not be read. nothing was changed.';
    else els.impactDetail.textContent = IMPACT_IDLE_DETAIL;
  }
  if (els.impactLoad) {
    els.impactLoad.disabled = startupImpactState.busy;
    els.impactLoad.textContent = startupImpactState.busy ? 'checking…' : startupImpactState.shown ? 'check again' : 'check startup impact';
  }
  if (els.impactCopy) {
    els.impactCopy.disabled = startupImpactState.busy || !shown || !report.text;
  }
  const rows = shown && Array.isArray(report.rows) ? report.rows : [];
  const stats = shown && report.stats ? report.stats : null;
  if (els.impactCount) els.impactCount.textContent = stats ? stats.items : '—';
  if (els.impactOver) els.impactOver.textContent = stats ? stats.over : '—';
  if (els.impactSlowest) els.impactSlowest.textContent = stats ? stats.slowest : '—';
  if (els.impactStart) els.impactStart.textContent = stats ? stats.start : '—';
  if (els.impactList) {
    els.impactList.replaceChildren();
    els.impactList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'impact-row';
      item.dataset.slow = row.slow ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'impact-copy';
      const title = document.createElement('strong');
      title.textContent = row.name || '';
      const meta = document.createElement('small');
      meta.textContent = `${row.friendly ? `${row.friendly} · ` : ''}${row.totalText || ''} to start`;
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'impact-state';
      state.textContent = `+${row.addedText || ''}`;
      item.append(copy, state);
      els.impactList.append(item);
    }
  }
  if (els.impactEmpty) {
    els.impactEmpty.hidden = !shown || rows.length > 0;
  }
  if (els.impactNote) {
    els.impactNote.textContent = IMPACT_IDLE_NOTE;
  }
}

async function scanImpactUi() {
  if (startupImpactState.busy || !els.impactLoad) return;
  if (!api || typeof api.getStartupImpact !== 'function') {
    showToast('The startup impact check is not available in this build.', 'warn');
    return;
  }
  startupImpactState.busy = true;
  startupImpactState.error = '';
  paintImpact();
  try {
    const report = await invoke(api.getStartupImpact);
    startupImpactState.busy = false;
    startupImpactState.report = report || null;
    startupImpactState.shown = true;
    startupImpactState.error = '';
    paintImpact();
  } catch (error) {
    startupImpactState.busy = false;
    startupImpactState.report = null;
    startupImpactState.shown = true;
    startupImpactState.error = 'windows did not return the startup log. try again.';
    paintImpact();
    showToast(error.message, 'error');
  }
}

async function copyImpactUi() {
  const report = startupImpactState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check startup impact first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Startup impact summary copied.');
  } catch {
    showToast('Could not copy the startup impact summary.', 'error');
  }
}

function wireImpact() {
  if (!els.impactLoad) return;
  els.impactLoad.addEventListener('click', scanImpactUi);
  els.impactCopy?.addEventListener('click', copyImpactUi);
}
