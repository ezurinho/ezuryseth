'use strict';

/* exported cacheServicesElements, wireServices */

// Services card: read-only list of the state and the start type of twelve
// key Windows services: windows update, background transfers, delivery
// optimization, print spooler, windows search, sysmain, windows audio,
// windows time, dns client, windows firewall, windows event log and
// telemetry. This file loads after app.js and shares its global scope.

function cacheServicesElements() {
  els.servicesCard = $('#servicesCard');
  els.servicesState = $('#servicesState');
  els.servicesDetail = $('#servicesDetail');
  els.servicesLoad = $('#servicesLoad');
  els.servicesCopy = $('#servicesCopy');
  els.servicesRunning = $('#servicesRunning');
  els.servicesStopped = $('#servicesStopped');
  els.servicesDisabled = $('#servicesDisabled');
  els.servicesAutomatic = $('#servicesAutomatic');
  els.servicesList = $('#servicesList');
  els.servicesNote = $('#servicesNote');
}

const SERVICES_IDLE_DETAIL = 'reads the state and the start type of twelve key Windows services. read-only and off the boot path.';
const SERVICES_IDLE_NOTE = 'services start with windows or on demand. change them in services.msc. the advanced panel can turn off a few optional services and restore them.';
const servicesInfoState = { busy: false, shown: false, report: null, error: '' };

function paintServices() {
  const report = servicesInfoState.report;
  const shown = servicesInfoState.shown && Boolean(report);
  if (els.servicesCard) {
    els.servicesCard.dataset.state = servicesInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.servicesCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.servicesState) {
    if (servicesInfoState.busy) els.servicesState.textContent = 'reading the services…';
    else if (shown) els.servicesState.textContent = report.summary || '';
    else if (servicesInfoState.error) els.servicesState.textContent = servicesInfoState.error;
    else els.servicesState.textContent = 'not read yet';
  }
  if (els.servicesDetail) {
    if (servicesInfoState.busy) els.servicesDetail.textContent = SERVICES_IDLE_DETAIL;
    else if (shown) els.servicesDetail.textContent = report.detail || '';
    else if (servicesInfoState.error) els.servicesDetail.textContent = 'the service status could not be read. nothing was changed.';
    else els.servicesDetail.textContent = SERVICES_IDLE_DETAIL;
  }
  if (els.servicesLoad) {
    els.servicesLoad.disabled = servicesInfoState.busy;
    els.servicesLoad.textContent = servicesInfoState.busy ? 'checking…' : servicesInfoState.shown ? 'check again' : 'check services';
  }
  if (els.servicesCopy) {
    els.servicesCopy.disabled = servicesInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.servicesRunning) els.servicesRunning.textContent = stats ? stats.running : '—';
  if (els.servicesStopped) els.servicesStopped.textContent = stats ? stats.stopped : '—';
  if (els.servicesDisabled) els.servicesDisabled.textContent = stats ? stats.disabled : '—';
  if (els.servicesAutomatic) els.servicesAutomatic.textContent = stats ? stats.automatic : '—';
  if (els.servicesList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.servicesList.replaceChildren();
    els.servicesList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'services-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'services-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'services-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.servicesList.append(item);
    }
  }
  if (els.servicesNote) {
    els.servicesNote.textContent = SERVICES_IDLE_NOTE;
  }
}

async function scanServicesUi() {
  if (servicesInfoState.busy || !els.servicesLoad) return;
  if (!api || typeof api.getServicesCheck !== 'function') {
    showToast('The services check is not available in this build.', 'warn');
    return;
  }
  servicesInfoState.busy = true;
  servicesInfoState.error = '';
  paintServices();
  try {
    const report = await invoke(api.getServicesCheck);
    servicesInfoState.busy = false;
    servicesInfoState.report = report || null;
    servicesInfoState.shown = true;
    servicesInfoState.error = '';
    paintServices();
  } catch (error) {
    servicesInfoState.busy = false;
    servicesInfoState.report = null;
    servicesInfoState.shown = true;
    servicesInfoState.error = 'windows did not return the service status. try again.';
    paintServices();
    showToast(error.message, 'error');
  }
}

async function copyServicesUi() {
  const report = servicesInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check services first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Services summary copied.');
  } catch {
    showToast('Could not copy the services summary.', 'error');
  }
}

function wireServices() {
  if (!els.servicesLoad) return;
  els.servicesLoad.addEventListener('click', scanServicesUi);
  els.servicesCopy?.addEventListener('click', copyServicesUi);
}
