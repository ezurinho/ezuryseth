'use strict';

/* exported cacheDefenderElements, wireDefender */

// Defender card: read-only list of the Windows Defender status: the
// real-time protection, the signatures and their age, the last quick and
// full scans, the exclusions, the PUA protection and the tamper protection.
// This file loads after app.js and shares its global scope.

function cacheDefenderElements() {
  els.defenderCard = $('#defenderCard');
  els.defenderState = $('#defenderState');
  els.defenderDetail = $('#defenderDetail');
  els.defenderLoad = $('#defenderLoad');
  els.defenderCopy = $('#defenderCopy');
  els.defenderRealTime = $('#defenderRealTime');
  els.defenderSignatures = $('#defenderSignatures');
  els.defenderExclusions = $('#defenderExclusions');
  els.defenderLastScan = $('#defenderLastScan');
  els.defenderList = $('#defenderList');
  els.defenderNote = $('#defenderNote');
}

const DEFENDER_IDLE_DETAIL = 'reads the real-time protection, the signatures, the last scans, the exclusions and the tamper protection from Windows Defender. read-only and off the boot path.';
const DEFENDER_IDLE_NOTE = 'windows defender checks files, updates its signatures and scans on a schedule. change these in windows security > virus and threat protection.';
const defenderInfoState = { busy: false, shown: false, report: null, error: '' };

function paintDefender() {
  const report = defenderInfoState.report;
  const shown = defenderInfoState.shown && Boolean(report);
  if (els.defenderCard) {
    els.defenderCard.dataset.state = defenderInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.defenderCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.defenderState) {
    if (defenderInfoState.busy) els.defenderState.textContent = 'reading the Defender status…';
    else if (shown) els.defenderState.textContent = report.summary || '';
    else if (defenderInfoState.error) els.defenderState.textContent = defenderInfoState.error;
    else els.defenderState.textContent = 'not read yet';
  }
  if (els.defenderDetail) {
    if (defenderInfoState.busy) els.defenderDetail.textContent = DEFENDER_IDLE_DETAIL;
    else if (shown) els.defenderDetail.textContent = report.detail || '';
    else if (defenderInfoState.error) els.defenderDetail.textContent = 'the Defender status could not be read. nothing was changed.';
    else els.defenderDetail.textContent = DEFENDER_IDLE_DETAIL;
  }
  if (els.defenderLoad) {
    els.defenderLoad.disabled = defenderInfoState.busy;
    els.defenderLoad.textContent = defenderInfoState.busy ? 'checking…' : defenderInfoState.shown ? 'check again' : 'check defender';
  }
  if (els.defenderCopy) {
    els.defenderCopy.disabled = defenderInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.defenderRealTime) els.defenderRealTime.textContent = stats ? stats.realTime : '—';
  if (els.defenderSignatures) els.defenderSignatures.textContent = stats ? stats.signatures : '—';
  if (els.defenderExclusions) els.defenderExclusions.textContent = stats ? stats.exclusions : '—';
  if (els.defenderLastScan) els.defenderLastScan.textContent = stats ? stats.lastScan : '—';
  if (els.defenderList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.defenderList.replaceChildren();
    els.defenderList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'defender-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'defender-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'defender-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.defenderList.append(item);
    }
  }
  if (els.defenderNote) {
    els.defenderNote.textContent = DEFENDER_IDLE_NOTE;
  }
}

async function scanDefenderUi() {
  if (defenderInfoState.busy || !els.defenderLoad) return;
  if (!api || typeof api.getDefenderCheck !== 'function') {
    showToast('The Defender check is not available in this build.', 'warn');
    return;
  }
  defenderInfoState.busy = true;
  defenderInfoState.error = '';
  paintDefender();
  try {
    const report = await invoke(api.getDefenderCheck);
    defenderInfoState.busy = false;
    defenderInfoState.report = report || null;
    defenderInfoState.shown = true;
    defenderInfoState.error = '';
    paintDefender();
  } catch (error) {
    defenderInfoState.busy = false;
    defenderInfoState.report = null;
    defenderInfoState.shown = true;
    defenderInfoState.error = 'windows did not return the Defender status. try again.';
    paintDefender();
    showToast(error.message, 'error');
  }
}

async function copyDefenderUi() {
  const report = defenderInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check defender first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Defender summary copied.');
  } catch {
    showToast('Could not copy the Defender summary.', 'error');
  }
}

function wireDefender() {
  if (!els.defenderLoad) return;
  els.defenderLoad.addEventListener('click', scanDefenderUi);
  els.defenderCopy?.addEventListener('click', copyDefenderUi);
}
