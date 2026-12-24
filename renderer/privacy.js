'use strict';

/* exported cachePrivacyElements, wirePrivacy */

// Privacy card: read-only list of the main Windows privacy switches: the
// telemetry level, the advertising id, the activity history, the location,
// the tailored experiences and the suggested apps. This file loads after
// app.js and shares its global scope.

function cachePrivacyElements() {
  els.privacyCard = $('#privacyCard');
  els.privacyState = $('#privacyState');
  els.privacyDetail = $('#privacyDetail');
  els.privacyLoad = $('#privacyLoad');
  els.privacyCopy = $('#privacyCopy');
  els.privacyTelemetry = $('#privacyTelemetry');
  els.privacyAds = $('#privacyAds');
  els.privacyActivity = $('#privacyActivity');
  els.privacyLocation = $('#privacyLocation');
  els.privacyList = $('#privacyList');
  els.privacyNote = $('#privacyNote');
}

const PRIVACY_IDLE_DETAIL = 'reads the telemetry level, the advertising id, the activity history, the location and the suggested apps from Windows. read-only and off the boot path.';
const PRIVACY_IDLE_NOTE = 'windows shares diagnostic data and shows suggestions based on these switches. change them in settings > privacy and security.';
const privacyInfoState = { busy: false, shown: false, report: null, error: '' };

function paintPrivacy() {
  const report = privacyInfoState.report;
  const shown = privacyInfoState.shown && Boolean(report);
  if (els.privacyCard) {
    els.privacyCard.dataset.state = privacyInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.privacyCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.privacyState) {
    if (privacyInfoState.busy) els.privacyState.textContent = 'reading the privacy settings…';
    else if (shown) els.privacyState.textContent = report.summary || '';
    else if (privacyInfoState.error) els.privacyState.textContent = privacyInfoState.error;
    else els.privacyState.textContent = 'not read yet';
  }
  if (els.privacyDetail) {
    if (privacyInfoState.busy) els.privacyDetail.textContent = PRIVACY_IDLE_DETAIL;
    else if (shown) els.privacyDetail.textContent = report.detail || '';
    else if (privacyInfoState.error) els.privacyDetail.textContent = 'the privacy settings could not be read. nothing was changed.';
    else els.privacyDetail.textContent = PRIVACY_IDLE_DETAIL;
  }
  if (els.privacyLoad) {
    els.privacyLoad.disabled = privacyInfoState.busy;
    els.privacyLoad.textContent = privacyInfoState.busy ? 'checking…' : privacyInfoState.shown ? 'check again' : 'check privacy';
  }
  if (els.privacyCopy) {
    els.privacyCopy.disabled = privacyInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.privacyTelemetry) els.privacyTelemetry.textContent = stats ? stats.telemetry : '—';
  if (els.privacyAds) els.privacyAds.textContent = stats ? stats.ads : '—';
  if (els.privacyActivity) els.privacyActivity.textContent = stats ? stats.activity : '—';
  if (els.privacyLocation) els.privacyLocation.textContent = stats ? stats.location : '—';
  if (els.privacyList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.privacyList.replaceChildren();
    els.privacyList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'privacy-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'privacy-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'privacy-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.privacyList.append(item);
    }
  }
  if (els.privacyNote) {
    els.privacyNote.textContent = PRIVACY_IDLE_NOTE;
  }
}

async function scanPrivacyUi() {
  if (privacyInfoState.busy || !els.privacyLoad) return;
  if (!api || typeof api.getPrivacyCheck !== 'function') {
    showToast('The privacy check is not available in this build.', 'warn');
    return;
  }
  privacyInfoState.busy = true;
  privacyInfoState.error = '';
  paintPrivacy();
  try {
    const report = await invoke(api.getPrivacyCheck);
    privacyInfoState.busy = false;
    privacyInfoState.report = report || null;
    privacyInfoState.shown = true;
    privacyInfoState.error = '';
    paintPrivacy();
  } catch (error) {
    privacyInfoState.busy = false;
    privacyInfoState.report = null;
    privacyInfoState.shown = true;
    privacyInfoState.error = 'windows did not return the privacy settings. try again.';
    paintPrivacy();
    showToast(error.message, 'error');
  }
}

async function copyPrivacyUi() {
  const report = privacyInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check privacy first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Privacy summary copied.');
  } catch {
    showToast('Could not copy the privacy summary.', 'error');
  }
}

function wirePrivacy() {
  if (!els.privacyLoad) return;
  els.privacyLoad.addEventListener('click', scanPrivacyUi);
  els.privacyCopy?.addEventListener('click', copyPrivacyUi);
}
