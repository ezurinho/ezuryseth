'use strict';

/* exported cacheFeaturesElements, wireFeatures */

// Features card: read-only list of the Windows optional features that are on,
// grouped by family, with the legacy ones named first. This file loads after
// app.js and shares its global scope.

function cacheFeaturesElements() {
  els.featuresCard = $('#featuresCard');
  els.featuresState = $('#featuresState');
  els.featuresDetail = $('#featuresDetail');
  els.featuresLoad = $('#featuresLoad');
  els.featuresCopy = $('#featuresCopy');
  els.featuresOn = $('#featuresOn');
  els.featuresLegacy = $('#featuresLegacy');
  els.featuresVirtual = $('#featuresVirtual');
  els.featuresMedia = $('#featuresMedia');
  els.featuresList = $('#featuresList');
  els.featuresNote = $('#featuresNote');
}

const FEATURES_IDLE_DETAIL = 'reads the optional Windows features that are on. read-only and off the boot path.';
const FEATURES_IDLE_NOTE = 'windows features are grouped by family. change them in control panel > programs > turn windows features on or off.';
const featuresInfoState = { busy: false, shown: false, report: null, error: '' };

function paintFeatures() {
  const report = featuresInfoState.report;
  const shown = featuresInfoState.shown && Boolean(report);
  if (els.featuresCard) {
    els.featuresCard.dataset.state = featuresInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.featuresCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.featuresState) {
    if (featuresInfoState.busy) els.featuresState.textContent = 'reading the optional features…';
    else if (shown) els.featuresState.textContent = report.summary || '';
    else if (featuresInfoState.error) els.featuresState.textContent = featuresInfoState.error;
    else els.featuresState.textContent = 'not read yet';
  }
  if (els.featuresDetail) {
    if (featuresInfoState.busy) els.featuresDetail.textContent = FEATURES_IDLE_DETAIL;
    else if (shown) els.featuresDetail.textContent = report.detail || '';
    else if (featuresInfoState.error) els.featuresDetail.textContent = 'the optional features could not be read. nothing was changed.';
    else els.featuresDetail.textContent = FEATURES_IDLE_DETAIL;
  }
  if (els.featuresLoad) {
    els.featuresLoad.disabled = featuresInfoState.busy;
    els.featuresLoad.textContent = featuresInfoState.busy ? 'checking…' : featuresInfoState.shown ? 'check again' : 'check features';
  }
  if (els.featuresCopy) {
    els.featuresCopy.disabled = featuresInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.featuresOn) els.featuresOn.textContent = stats ? stats.enabled : '—';
  if (els.featuresLegacy) els.featuresLegacy.textContent = stats ? stats.legacy : '—';
  if (els.featuresVirtual) els.featuresVirtual.textContent = stats ? stats.virtual : '—';
  if (els.featuresMedia) els.featuresMedia.textContent = stats ? stats.media : '—';
  if (els.featuresList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.featuresList.replaceChildren();
    els.featuresList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'features-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'features-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'features-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.featuresList.append(item);
    }
  }
  if (els.featuresNote) {
    els.featuresNote.textContent = FEATURES_IDLE_NOTE;
  }
}

async function scanFeaturesUi() {
  if (featuresInfoState.busy || !els.featuresLoad) return;
  if (!api || typeof api.getFeaturesCheck !== 'function') {
    showToast('The features check is not available in this build.', 'warn');
    return;
  }
  featuresInfoState.busy = true;
  featuresInfoState.error = '';
  paintFeatures();
  try {
    const report = await invoke(api.getFeaturesCheck);
    featuresInfoState.busy = false;
    featuresInfoState.report = report || null;
    featuresInfoState.shown = true;
    featuresInfoState.error = '';
    paintFeatures();
  } catch (error) {
    featuresInfoState.busy = false;
    featuresInfoState.report = null;
    featuresInfoState.shown = true;
    featuresInfoState.error = 'windows did not return the optional features. try again.';
    paintFeatures();
    showToast(error.message, 'error');
  }
}

async function copyFeaturesUi() {
  const report = featuresInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check features first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Features summary copied.');
  } catch {
    showToast('Could not copy the features summary.', 'error');
  }
}

function wireFeatures() {
  if (!els.featuresLoad) return;
  els.featuresLoad.addEventListener('click', scanFeaturesUi);
  els.featuresCopy?.addEventListener('click', copyFeaturesUi);
}
