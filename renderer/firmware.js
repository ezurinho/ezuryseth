'use strict';

/* exported cacheFirmwareElements, wireFirmware */

// Firmware card: read-only list of the board, the BIOS version and date and
// the PC type. This file loads after app.js and shares its global scope.

function cacheFirmwareElements() {
  els.firmwareCard = $('#firmwareCard');
  els.firmwareState = $('#firmwareState');
  els.firmwareDetail = $('#firmwareDetail');
  els.firmwareLoad = $('#firmwareLoad');
  els.firmwareCopy = $('#firmwareCopy');
  els.firmwareBios = $('#firmwareBios');
  els.firmwareBiosDate = $('#firmwareBiosDate');
  els.firmwareBoard = $('#firmwareBoard');
  els.firmwareType = $('#firmwareType');
  els.firmwareList = $('#firmwareList');
  els.firmwareNote = $('#firmwareNote');
}

const FIRMWARE_IDLE_DETAIL = 'reads the board, the bios version and date and the pc type from Windows. read-only and off the boot path.';
const FIRMWARE_IDLE_NOTE = 'windows reads these values from the board and the bios. a newer bios can fix bugs and security issues. check the maker site before you update.';
const firmwareInfoState = { busy: false, shown: false, report: null, error: '' };

function paintFirmware() {
  const report = firmwareInfoState.report;
  const shown = firmwareInfoState.shown && Boolean(report);
  if (els.firmwareCard) {
    els.firmwareCard.dataset.state = firmwareInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.firmwareCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.firmwareState) {
    if (firmwareInfoState.busy) els.firmwareState.textContent = 'reading the firmware…';
    else if (shown) els.firmwareState.textContent = report.summary || '';
    else if (firmwareInfoState.error) els.firmwareState.textContent = firmwareInfoState.error;
    else els.firmwareState.textContent = 'not read yet';
  }
  if (els.firmwareDetail) {
    if (firmwareInfoState.busy) els.firmwareDetail.textContent = FIRMWARE_IDLE_DETAIL;
    else if (shown) els.firmwareDetail.textContent = report.detail || '';
    else if (firmwareInfoState.error) els.firmwareDetail.textContent = 'the firmware list could not be read. nothing was changed.';
    else els.firmwareDetail.textContent = FIRMWARE_IDLE_DETAIL;
  }
  if (els.firmwareLoad) {
    els.firmwareLoad.disabled = firmwareInfoState.busy;
    els.firmwareLoad.textContent = firmwareInfoState.busy ? 'checking…' : firmwareInfoState.shown ? 'check again' : 'check firmware';
  }
  if (els.firmwareCopy) {
    els.firmwareCopy.disabled = firmwareInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.firmwareBios) els.firmwareBios.textContent = stats ? stats.bios : '—';
  if (els.firmwareBiosDate) els.firmwareBiosDate.textContent = stats ? stats.biosDate : '—';
  if (els.firmwareBoard) els.firmwareBoard.textContent = stats ? stats.board : '—';
  if (els.firmwareType) els.firmwareType.textContent = stats ? stats.type : '—';
  if (els.firmwareList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.firmwareList.replaceChildren();
    els.firmwareList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'firmware-row';
      item.dataset.old = row.old ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'firmware-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'firmware-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.firmwareList.append(item);
    }
  }
  if (els.firmwareNote) {
    els.firmwareNote.textContent = FIRMWARE_IDLE_NOTE;
  }
}

async function scanFirmwareUi() {
  if (firmwareInfoState.busy || !els.firmwareLoad) return;
  if (!api || typeof api.getFirmwareInfo !== 'function') {
    showToast('The firmware check is not available in this build.', 'warn');
    return;
  }
  firmwareInfoState.busy = true;
  firmwareInfoState.error = '';
  paintFirmware();
  try {
    const report = await invoke(api.getFirmwareInfo);
    firmwareInfoState.busy = false;
    firmwareInfoState.report = report || null;
    firmwareInfoState.shown = true;
    firmwareInfoState.error = '';
    paintFirmware();
  } catch (error) {
    firmwareInfoState.busy = false;
    firmwareInfoState.report = null;
    firmwareInfoState.shown = true;
    firmwareInfoState.error = 'windows did not return the firmware list. try again.';
    paintFirmware();
    showToast(error.message, 'error');
  }
}

async function copyFirmwareUi() {
  const report = firmwareInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check firmware first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Firmware summary copied.');
  } catch {
    showToast('Could not copy the firmware summary.', 'error');
  }
}

function wireFirmware() {
  if (!els.firmwareLoad) return;
  els.firmwareLoad.addEventListener('click', scanFirmwareUi);
  els.firmwareCopy?.addEventListener('click', copyFirmwareUi);
}
