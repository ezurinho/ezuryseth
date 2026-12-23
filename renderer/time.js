'use strict';

/* exported cacheTimeElements, wireTime */

// Time card: read-only list of how this PC keeps time: the time zone, the
// daylight saving state, the time sync type, the time server, the Windows
// Time service and the BIOS clock. This file loads after app.js and shares
// its global scope.

function cacheTimeElements() {
  els.timeCard = $('#timeCard');
  els.timeState = $('#timeState');
  els.timeDetail = $('#timeDetail');
  els.timeLoad = $('#timeLoad');
  els.timeCopy = $('#timeCopy');
  els.timeZone = $('#timeZone');
  els.timeDaylight = $('#timeDaylight');
  els.timeSync = $('#timeSync');
  els.timeServer = $('#timeServer');
  els.timeList = $('#timeList');
  els.timeNote = $('#timeNote');
}

const TIME_IDLE_DETAIL = 'reads the time zone, the daylight saving, the time sync, the time server and the bios clock from Windows. read-only and off the boot path.';
const TIME_IDLE_NOTE = 'windows sets the clock from the time server and the time zone. change these in settings > time and language > date and time.';
const timeInfoState = { busy: false, shown: false, report: null, error: '' };

function paintTime() {
  const report = timeInfoState.report;
  const shown = timeInfoState.shown && Boolean(report);
  if (els.timeCard) {
    els.timeCard.dataset.state = timeInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.timeCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.timeState) {
    if (timeInfoState.busy) els.timeState.textContent = 'reading the time settings…';
    else if (shown) els.timeState.textContent = report.summary || '';
    else if (timeInfoState.error) els.timeState.textContent = timeInfoState.error;
    else els.timeState.textContent = 'not read yet';
  }
  if (els.timeDetail) {
    if (timeInfoState.busy) els.timeDetail.textContent = TIME_IDLE_DETAIL;
    else if (shown) els.timeDetail.textContent = report.detail || '';
    else if (timeInfoState.error) els.timeDetail.textContent = 'the time settings could not be read. nothing was changed.';
    else els.timeDetail.textContent = TIME_IDLE_DETAIL;
  }
  if (els.timeLoad) {
    els.timeLoad.disabled = timeInfoState.busy;
    els.timeLoad.textContent = timeInfoState.busy ? 'checking…' : timeInfoState.shown ? 'check again' : 'check time';
  }
  if (els.timeCopy) {
    els.timeCopy.disabled = timeInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.timeZone) els.timeZone.textContent = stats ? stats.timeZone : '—';
  if (els.timeDaylight) els.timeDaylight.textContent = stats ? stats.daylight : '—';
  if (els.timeSync) els.timeSync.textContent = stats ? stats.sync : '—';
  if (els.timeServer) els.timeServer.textContent = stats ? stats.server : '—';
  if (els.timeList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.timeList.replaceChildren();
    els.timeList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'time-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'time-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'time-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.timeList.append(item);
    }
  }
  if (els.timeNote) {
    els.timeNote.textContent = TIME_IDLE_NOTE;
  }
}

async function scanTimeUi() {
  if (timeInfoState.busy || !els.timeLoad) return;
  if (!api || typeof api.getTimeCheck !== 'function') {
    showToast('The time check is not available in this build.', 'warn');
    return;
  }
  timeInfoState.busy = true;
  timeInfoState.error = '';
  paintTime();
  try {
    const report = await invoke(api.getTimeCheck);
    timeInfoState.busy = false;
    timeInfoState.report = report || null;
    timeInfoState.shown = true;
    timeInfoState.error = '';
    paintTime();
  } catch (error) {
    timeInfoState.busy = false;
    timeInfoState.report = null;
    timeInfoState.shown = true;
    timeInfoState.error = 'windows did not return the time settings. try again.';
    paintTime();
    showToast(error.message, 'error');
  }
}

async function copyTimeUi() {
  const report = timeInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check time first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Time summary copied.');
  } catch {
    showToast('Could not copy the time summary.', 'error');
  }
}

function wireTime() {
  if (!els.timeLoad) return;
  els.timeLoad.addEventListener('click', scanTimeUi);
  els.timeCopy?.addEventListener('click', copyTimeUi);
}
