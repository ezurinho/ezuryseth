'use strict';

/* exported cacheProxyElements, wireProxy */

// Proxy card: read-only list of the Windows proxy switch, the proxy server,
// the setup script and the bypass list. This file loads after app.js and
// shares its global scope.

function cacheProxyElements() {
  els.proxyCard = $('#proxyCard');
  els.proxyState = $('#proxyState');
  els.proxyDetail = $('#proxyDetail');
  els.proxyLoad = $('#proxyLoad');
  els.proxyCopy = $('#proxyCopy');
  els.proxyProxy = $('#proxyProxy');
  els.proxyScript = $('#proxyScript');
  els.proxyBypass = $('#proxyBypass');
  els.proxyStatus = $('#proxyStatus');
  els.proxyList = $('#proxyList');
  els.proxyNote = $('#proxyNote');
}

const PROXY_IDLE_DETAIL = 'reads the Windows proxy settings and the setup script that sends browser traffic through another server. read-only and off the boot path.';
const PROXY_IDLE_NOTE = 'a proxy or setup script sends browser traffic through another server. if you did not set it, it may be a hijack. you can change it in windows settings under network and internet.';
const proxyInfoState = { busy: false, shown: false, report: null, error: '' };

function paintProxy() {
  const report = proxyInfoState.report;
  const shown = proxyInfoState.shown && Boolean(report);
  if (els.proxyCard) {
    els.proxyCard.dataset.state = proxyInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.proxyCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.proxyState) {
    if (proxyInfoState.busy) els.proxyState.textContent = 'reading the proxy settings…';
    else if (shown) els.proxyState.textContent = report.summary || '';
    else if (proxyInfoState.error) els.proxyState.textContent = proxyInfoState.error;
    else els.proxyState.textContent = 'not read yet';
  }
  if (els.proxyDetail) {
    if (proxyInfoState.busy) els.proxyDetail.textContent = PROXY_IDLE_DETAIL;
    else if (shown) els.proxyDetail.textContent = report.detail || '';
    else if (proxyInfoState.error) els.proxyDetail.textContent = 'the proxy settings could not be read. nothing was changed.';
    else els.proxyDetail.textContent = PROXY_IDLE_DETAIL;
  }
  if (els.proxyLoad) {
    els.proxyLoad.disabled = proxyInfoState.busy;
    els.proxyLoad.textContent = proxyInfoState.busy ? 'checking…' : proxyInfoState.shown ? 'check again' : 'check proxy';
  }
  if (els.proxyCopy) {
    els.proxyCopy.disabled = proxyInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.proxyProxy) els.proxyProxy.textContent = stats ? stats.proxy : '—';
  if (els.proxyScript) els.proxyScript.textContent = stats ? stats.script : '—';
  if (els.proxyBypass) els.proxyBypass.textContent = stats ? stats.bypass : '—';
  if (els.proxyStatus) els.proxyStatus.textContent = stats ? stats.status : '—';
  if (els.proxyList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.proxyList.replaceChildren();
    els.proxyList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'proxy-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'proxy-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'proxy-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.proxyList.append(item);
    }
  }
  if (els.proxyNote) {
    els.proxyNote.textContent = PROXY_IDLE_NOTE;
  }
}

async function scanProxyUi() {
  if (proxyInfoState.busy || !els.proxyLoad) return;
  if (!api || typeof api.getProxySettings !== 'function') {
    showToast('The proxy check is not available in this build.', 'warn');
    return;
  }
  proxyInfoState.busy = true;
  proxyInfoState.error = '';
  paintProxy();
  try {
    const report = await invoke(api.getProxySettings);
    proxyInfoState.busy = false;
    proxyInfoState.report = report || null;
    proxyInfoState.shown = true;
    proxyInfoState.error = '';
    paintProxy();
  } catch (error) {
    proxyInfoState.busy = false;
    proxyInfoState.report = null;
    proxyInfoState.shown = true;
    proxyInfoState.error = 'windows did not return the proxy settings. try again.';
    paintProxy();
    showToast(error.message, 'error');
  }
}

async function copyProxyUi() {
  const report = proxyInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check proxy first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Proxy summary copied.');
  } catch {
    showToast('Could not copy the proxy summary.', 'error');
  }
}

function wireProxy() {
  if (!els.proxyLoad) return;
  els.proxyLoad.addEventListener('click', scanProxyUi);
  els.proxyCopy?.addEventListener('click', copyProxyUi);
}
