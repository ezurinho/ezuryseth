'use strict';

/* exported cacheNetworkElements, wireNetwork */

// Network card: read-only list of the active adapter, the IPv4 address, the
// gateway, the DNS servers, the network profile and the Wi-Fi state. This
// file loads after app.js and shares its global scope.

function cacheNetworkElements() {
  els.networkCard = $('#networkCard');
  els.networkState = $('#networkState');
  els.networkDetail = $('#networkDetail');
  els.networkLoad = $('#networkLoad');
  els.networkCopy = $('#networkCopy');
  els.networkAdapter = $('#networkAdapter');
  els.networkSpeed = $('#networkSpeed');
  els.networkAddress = $('#networkAddress');
  els.networkGateway = $('#networkGateway');
  els.networkList = $('#networkList');
  els.networkNote = $('#networkNote');
}

const NETWORK_IDLE_DETAIL = 'reads the active adapter, the ip address, the gateway, the dns servers and the wi-fi state from Windows. read-only and off the boot path.';
const NETWORK_IDLE_NOTE = 'the active adapter is the one windows uses for the internet. a weak wi-fi signal or a missing dns server can slow down every page. you can change these in windows settings under network and internet.';
const networkInfoState = { busy: false, shown: false, report: null, error: '' };

function paintNetwork() {
  const report = networkInfoState.report;
  const shown = networkInfoState.shown && Boolean(report);
  if (els.networkCard) {
    els.networkCard.dataset.state = networkInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.networkCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.networkState) {
    if (networkInfoState.busy) els.networkState.textContent = 'reading the network settings…';
    else if (shown) els.networkState.textContent = report.summary || '';
    else if (networkInfoState.error) els.networkState.textContent = networkInfoState.error;
    else els.networkState.textContent = 'not read yet';
  }
  if (els.networkDetail) {
    if (networkInfoState.busy) els.networkDetail.textContent = NETWORK_IDLE_DETAIL;
    else if (shown) els.networkDetail.textContent = report.detail || '';
    else if (networkInfoState.error) els.networkDetail.textContent = 'the network settings could not be read. nothing was changed.';
    else els.networkDetail.textContent = NETWORK_IDLE_DETAIL;
  }
  if (els.networkLoad) {
    els.networkLoad.disabled = networkInfoState.busy;
    els.networkLoad.textContent = networkInfoState.busy ? 'checking…' : networkInfoState.shown ? 'check again' : 'check network';
  }
  if (els.networkCopy) {
    els.networkCopy.disabled = networkInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.networkAdapter) els.networkAdapter.textContent = stats ? stats.adapter : '—';
  if (els.networkSpeed) els.networkSpeed.textContent = stats ? stats.speed : '—';
  if (els.networkAddress) els.networkAddress.textContent = stats ? stats.address : '—';
  if (els.networkGateway) els.networkGateway.textContent = stats ? stats.gateway : '—';
  if (els.networkList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.networkList.replaceChildren();
    els.networkList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'network-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'network-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'network-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.networkList.append(item);
    }
  }
  if (els.networkNote) {
    els.networkNote.textContent = NETWORK_IDLE_NOTE;
  }
}

async function scanNetworkUi() {
  if (networkInfoState.busy || !els.networkLoad) return;
  if (!api || typeof api.getNetworkInfo !== 'function') {
    showToast('The network check is not available in this build.', 'warn');
    return;
  }
  networkInfoState.busy = true;
  networkInfoState.error = '';
  paintNetwork();
  try {
    const report = await invoke(api.getNetworkInfo);
    networkInfoState.busy = false;
    networkInfoState.report = report || null;
    networkInfoState.shown = true;
    networkInfoState.error = '';
    paintNetwork();
  } catch (error) {
    networkInfoState.busy = false;
    networkInfoState.report = null;
    networkInfoState.shown = true;
    networkInfoState.error = 'windows did not return the network settings. try again.';
    paintNetwork();
    showToast(error.message, 'error');
  }
}

async function copyNetworkUi() {
  const report = networkInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check network first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Network summary copied.');
  } catch {
    showToast('Could not copy the network summary.', 'error');
  }
}

function wireNetwork() {
  if (!els.networkLoad) return;
  els.networkLoad.addEventListener('click', scanNetworkUi);
  els.networkCopy?.addEventListener('click', copyNetworkUi);
}
