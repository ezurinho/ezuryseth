'use strict';

/* exported cacheWinSettingsElements, wireWinSettings */

// Windows settings card: read-only snapshot of six Windows settings. This
// file loads after app.js and shares its global scope.

function cacheWinSettingsElements() {
  els.winSettingsCard = $('#winSettingsCard');
  els.winSettingsState = $('#winSettingsState');
  els.winSettingsDetail = $('#winSettingsDetail');
  els.winSettingsLoad = $('#winSettingsLoad');
  els.winSettingsCopy = $('#winSettingsCopy');
  els.winSettingsList = $('#winSettingsList');
}

const WIN_SETTINGS_IDLE_DETAIL = 'reads fast startup, hibernation, storage sense, reserved storage, the update pause and windows activation. read-only and off the boot path.';
const winSettingsState = { busy: false, shown: false, report: null, error: '' };

function paintWinSettings() {
  const report = winSettingsState.report;
  const shown = winSettingsState.shown && Boolean(report);
  if (els.winSettingsCard) {
    els.winSettingsCard.dataset.state = winSettingsState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.winSettingsCard.dataset.tone = shown && report.tone === 'warn' ? 'warn' : 'ok';
  }
  if (els.winSettingsState) {
    if (winSettingsState.busy) els.winSettingsState.textContent = 'reading Windows settings…';
    else if (shown) els.winSettingsState.textContent = report.summary || '';
    else if (winSettingsState.error) els.winSettingsState.textContent = winSettingsState.error;
    else els.winSettingsState.textContent = 'not read yet';
  }
  if (els.winSettingsDetail) {
    if (winSettingsState.busy) els.winSettingsDetail.textContent = WIN_SETTINGS_IDLE_DETAIL;
    else if (shown) els.winSettingsDetail.textContent = report.detail || '';
    else if (winSettingsState.error) els.winSettingsDetail.textContent = 'the settings could not be read. nothing was changed.';
    else els.winSettingsDetail.textContent = WIN_SETTINGS_IDLE_DETAIL;
  }
  if (els.winSettingsLoad) {
    els.winSettingsLoad.disabled = winSettingsState.busy;
    els.winSettingsLoad.textContent = winSettingsState.busy ? 'checking…' : winSettingsState.shown ? 'check again' : 'check settings';
  }
  if (els.winSettingsCopy) {
    els.winSettingsCopy.disabled = winSettingsState.busy || !shown || !report.text;
  }
  if (els.winSettingsList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.winSettingsList.replaceChildren();
    els.winSettingsList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'settings-row';
      item.dataset.id = row.id || '';
      item.dataset.state = row.state || 'unknown';
      const copy = document.createElement('div');
      copy.className = 'settings-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('span');
      meta.textContent = row.guidance || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'settings-state';
      state.textContent = row.stateText || row.state || '';
      item.append(copy, state);
      els.winSettingsList.append(item);
    }
  }
}

async function scanWinSettingsUi() {
  if (winSettingsState.busy || !els.winSettingsLoad) return;
  if (!api || typeof api.getWindowsSettings !== 'function') {
    showToast('The settings check is not available in this build.', 'warn');
    return;
  }
  winSettingsState.busy = true;
  winSettingsState.error = '';
  paintWinSettings();
  try {
    const report = await invoke(api.getWindowsSettings);
    winSettingsState.busy = false;
    winSettingsState.report = report || null;
    winSettingsState.shown = true;
    winSettingsState.error = '';
    paintWinSettings();
  } catch (error) {
    winSettingsState.busy = false;
    winSettingsState.report = null;
    winSettingsState.shown = true;
    winSettingsState.error = 'windows did not return the settings. try again.';
    paintWinSettings();
    showToast(error.message, 'error');
  }
}

async function copyWinSettingsUi() {
  const report = winSettingsState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check settings first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Settings summary copied.');
  } catch {
    showToast('Could not copy the settings summary.', 'error');
  }
}

function wireWinSettings() {
  if (!els.winSettingsLoad) return;
  els.winSettingsLoad.addEventListener('click', scanWinSettingsUi);
  els.winSettingsCopy?.addEventListener('click', copyWinSettingsUi);
}
