'use strict';

/* exported cacheDriverElements, wireDrivers */

// Driver dates card: read-only list of third-party drivers, oldest first.
// This file loads after app.js and shares its global scope.

function cacheDriverElements() {
  els.driverCard = $('#driverCard');
  els.driverState = $('#driverState');
  els.driverDetail = $('#driverDetail');
  els.driverLoad = $('#driverLoad');
  els.driverCopy = $('#driverCopy');
  els.driverList = $('#driverList');
}

const DRIVER_IDLE_DETAIL = 'reads the third-party drivers on this PC with their date, version and maker. read-only and off the boot path.';
const driverDatesState = { busy: false, shown: false, report: null, error: '' };

function paintDrivers() {
  const report = driverDatesState.report;
  const shown = driverDatesState.shown && Boolean(report);
  if (els.driverCard) {
    els.driverCard.dataset.state = driverDatesState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.driverCard.dataset.tone = shown && report.tone === 'warn' ? 'warn' : 'ok';
  }
  if (els.driverState) {
    if (driverDatesState.busy) els.driverState.textContent = 'reading driver dates…';
    else if (shown) els.driverState.textContent = report.summary || '';
    else if (driverDatesState.error) els.driverState.textContent = driverDatesState.error;
    else els.driverState.textContent = 'not read yet';
  }
  if (els.driverDetail) {
    if (driverDatesState.busy) els.driverDetail.textContent = DRIVER_IDLE_DETAIL;
    else if (shown) els.driverDetail.textContent = report.detail || '';
    else if (driverDatesState.error) els.driverDetail.textContent = 'the driver list could not be read. nothing was changed.';
    else els.driverDetail.textContent = DRIVER_IDLE_DETAIL;
  }
  if (els.driverLoad) {
    els.driverLoad.disabled = driverDatesState.busy;
    els.driverLoad.textContent = driverDatesState.busy ? 'checking…' : driverDatesState.shown ? 'check again' : 'check drivers';
  }
  if (els.driverCopy) {
    els.driverCopy.disabled = driverDatesState.busy || !shown || !report.text;
  }
  if (els.driverList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.driverList.replaceChildren();
    els.driverList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'driver-row';
      item.dataset.old = row.old ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'driver-copy';
      const title = document.createElement('strong');
      title.textContent = row.name || '';
      const meta = document.createElement('span');
      meta.textContent = `${row.provider || ''} · version ${row.version || ''}`;
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'driver-state';
      state.textContent = row.date || '';
      item.append(copy, state);
      els.driverList.append(item);
    }
  }
}

async function scanDriversUi() {
  if (driverDatesState.busy || !els.driverLoad) return;
  if (!api || typeof api.getDriverDates !== 'function') {
    showToast('The driver dates check is not available in this build.', 'warn');
    return;
  }
  driverDatesState.busy = true;
  driverDatesState.error = '';
  paintDrivers();
  try {
    const report = await invoke(api.getDriverDates);
    driverDatesState.busy = false;
    driverDatesState.report = report || null;
    driverDatesState.shown = true;
    driverDatesState.error = '';
    paintDrivers();
  } catch (error) {
    driverDatesState.busy = false;
    driverDatesState.report = null;
    driverDatesState.shown = true;
    driverDatesState.error = 'windows did not return the driver list. try again.';
    paintDrivers();
    showToast(error.message, 'error');
  }
}

async function copyDriversUi() {
  const report = driverDatesState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check drivers first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Driver dates summary copied.');
  } catch {
    showToast('Could not copy the driver dates summary.', 'error');
  }
}

function wireDrivers() {
  if (!els.driverLoad) return;
  els.driverLoad.addEventListener('click', scanDriversUi);
  els.driverCopy?.addEventListener('click', copyDriversUi);
}
