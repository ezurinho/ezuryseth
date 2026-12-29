'use strict';

/* exported cacheWifiElements, wireWifi */

// Wi-Fi profiles card: read-only list of the saved Wi-Fi networks on this PC,
// with the security type and the connection mode, risky networks first. This
// file loads after app.js and shares its global scope.

function cacheWifiElements() {
  els.wifiCard = $('#wifiCard');
  els.wifiState = $('#wifiState');
  els.wifiDetail = $('#wifiDetail');
  els.wifiLoad = $('#wifiLoad');
  els.wifiCopy = $('#wifiCopy');
  els.wifiSaved = $('#wifiSaved');
  els.wifiSecure = $('#wifiSecure');
  els.wifiWeak = $('#wifiWeak');
  els.wifiAuto = $('#wifiAuto');
  els.wifiList = $('#wifiList');
  els.wifiNote = $('#wifiNote');
}

const WIFI_IDLE_DETAIL = 'reads the saved Wi-Fi networks on this PC. read-only and off the boot path.';
const WIFI_IDLE_NOTE = 'saved networks live in settings > network & internet > wi-fi > manage known networks. forget one there if you no longer use it.';
const wifiInfoState = { busy: false, shown: false, report: null, error: '' };

function paintWifi() {
  const report = wifiInfoState.report;
  const shown = wifiInfoState.shown && Boolean(report);
  if (els.wifiCard) {
    els.wifiCard.dataset.state = wifiInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.wifiCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.wifiState) {
    if (wifiInfoState.busy) els.wifiState.textContent = 'reading the saved Wi-Fi profiles…';
    else if (shown) els.wifiState.textContent = report.summary || '';
    else if (wifiInfoState.error) els.wifiState.textContent = wifiInfoState.error;
    else els.wifiState.textContent = 'not read yet';
  }
  if (els.wifiDetail) {
    if (wifiInfoState.busy) els.wifiDetail.textContent = WIFI_IDLE_DETAIL;
    else if (shown) els.wifiDetail.textContent = report.detail || '';
    else if (wifiInfoState.error) els.wifiDetail.textContent = 'the saved Wi-Fi profiles could not be read. nothing was changed.';
    else els.wifiDetail.textContent = WIFI_IDLE_DETAIL;
  }
  if (els.wifiLoad) {
    els.wifiLoad.disabled = wifiInfoState.busy;
    els.wifiLoad.textContent = wifiInfoState.busy ? 'checking…' : wifiInfoState.shown ? 'check again' : 'check wi-fi';
  }
  if (els.wifiCopy) {
    els.wifiCopy.disabled = wifiInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.wifiSaved) els.wifiSaved.textContent = stats ? stats.saved : '—';
  if (els.wifiSecure) els.wifiSecure.textContent = stats ? stats.secure : '—';
  if (els.wifiWeak) els.wifiWeak.textContent = stats ? stats.weak : '—';
  if (els.wifiAuto) els.wifiAuto.textContent = stats ? stats.auto : '—';
  if (els.wifiList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.wifiList.replaceChildren();
    els.wifiList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'wifi-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'wifi-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'wifi-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.wifiList.append(item);
    }
  }
  if (els.wifiNote) {
    els.wifiNote.textContent = WIFI_IDLE_NOTE;
  }
}

async function scanWifiUi() {
  if (wifiInfoState.busy || !els.wifiLoad) return;
  if (!api || typeof api.getWifiProfiles !== 'function') {
    showToast('The Wi-Fi check is not available in this build.', 'warn');
    return;
  }
  wifiInfoState.busy = true;
  wifiInfoState.error = '';
  paintWifi();
  try {
    const report = await invoke(api.getWifiProfiles);
    wifiInfoState.busy = false;
    wifiInfoState.report = report || null;
    wifiInfoState.shown = true;
    wifiInfoState.error = '';
    paintWifi();
  } catch (error) {
    wifiInfoState.busy = false;
    wifiInfoState.report = null;
    wifiInfoState.shown = true;
    wifiInfoState.error = 'windows did not return the saved Wi-Fi profiles. try again.';
    paintWifi();
    showToast(error.message, 'error');
  }
}

async function copyWifiUi() {
  const report = wifiInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check Wi-Fi first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Wi-Fi summary copied.');
  } catch {
    showToast('Could not copy the Wi-Fi summary.', 'error');
  }
}

function wireWifi() {
  if (!els.wifiLoad) return;
  els.wifiLoad.addEventListener('click', scanWifiUi);
  els.wifiCopy?.addEventListener('click', copyWifiUi);
}
