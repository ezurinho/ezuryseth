'use strict';

/* exported cachePowerElements, wirePower */

// Power card: read-only list of the active power plan and the main power
// settings: the display timeout, the hard disk timeout, the processor state
// range, USB selective suspend and PCIe link power management. This file
// loads after app.js and shares its global scope.

function cachePowerElements() {
  els.powerCard = $('#powerCard');
  els.powerState = $('#powerState');
  els.powerDetail = $('#powerDetail');
  els.powerLoad = $('#powerLoad');
  els.powerCopy = $('#powerCopy');
  els.powerPlan = $('#powerPlan');
  els.powerDisplay = $('#powerDisplay');
  els.powerCpu = $('#powerCpu');
  els.powerUsb = $('#powerUsb');
  els.powerList = $('#powerList');
  els.powerNote = $('#powerNote');
}

const POWER_IDLE_DETAIL = 'reads the active power plan, the display timeout, the cpu state, usb suspend and the pcie link from Windows. read-only and off the boot path.';
const POWER_IDLE_NOTE = 'windows uses the active power plan for the display, the disk, the cpu and usb. change these in control panel > power options > change plan settings.';
const powerInfoState = { busy: false, shown: false, report: null, error: '' };

function paintPower() {
  const report = powerInfoState.report;
  const shown = powerInfoState.shown && Boolean(report);
  if (els.powerCard) {
    els.powerCard.dataset.state = powerInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.powerCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.powerState) {
    if (powerInfoState.busy) els.powerState.textContent = 'reading the power settings…';
    else if (shown) els.powerState.textContent = report.summary || '';
    else if (powerInfoState.error) els.powerState.textContent = powerInfoState.error;
    else els.powerState.textContent = 'not read yet';
  }
  if (els.powerDetail) {
    if (powerInfoState.busy) els.powerDetail.textContent = POWER_IDLE_DETAIL;
    else if (shown) els.powerDetail.textContent = report.detail || '';
    else if (powerInfoState.error) els.powerDetail.textContent = 'the power settings could not be read. nothing was changed.';
    else els.powerDetail.textContent = POWER_IDLE_DETAIL;
  }
  if (els.powerLoad) {
    els.powerLoad.disabled = powerInfoState.busy;
    els.powerLoad.textContent = powerInfoState.busy ? 'checking…' : powerInfoState.shown ? 'check again' : 'check power';
  }
  if (els.powerCopy) {
    els.powerCopy.disabled = powerInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.powerPlan) els.powerPlan.textContent = stats ? stats.plan : '—';
  if (els.powerDisplay) els.powerDisplay.textContent = stats ? stats.displayOff : '—';
  if (els.powerCpu) els.powerCpu.textContent = stats ? stats.cpuMax : '—';
  if (els.powerUsb) els.powerUsb.textContent = stats ? stats.usbSuspend : '—';
  if (els.powerList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.powerList.replaceChildren();
    els.powerList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'power-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'power-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'power-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.powerList.append(item);
    }
  }
  if (els.powerNote) {
    els.powerNote.textContent = POWER_IDLE_NOTE;
  }
}

async function scanPowerUi() {
  if (powerInfoState.busy || !els.powerLoad) return;
  if (!api || typeof api.getPowerCheck !== 'function') {
    showToast('The power check is not available in this build.', 'warn');
    return;
  }
  powerInfoState.busy = true;
  powerInfoState.error = '';
  paintPower();
  try {
    const report = await invoke(api.getPowerCheck);
    powerInfoState.busy = false;
    powerInfoState.report = report || null;
    powerInfoState.shown = true;
    powerInfoState.error = '';
    paintPower();
  } catch (error) {
    powerInfoState.busy = false;
    powerInfoState.report = null;
    powerInfoState.shown = true;
    powerInfoState.error = 'windows did not return the power settings. try again.';
    paintPower();
    showToast(error.message, 'error');
  }
}

async function copyPowerUi() {
  const report = powerInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check power first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Power summary copied.');
  } catch {
    showToast('Could not copy the power summary.', 'error');
  }
}

function wirePower() {
  if (!els.powerLoad) return;
  els.powerLoad.addEventListener('click', scanPowerUi);
  els.powerCopy?.addEventListener('click', copyPowerUi);
}
