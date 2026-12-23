'use strict';

/* exported cacheSleepElements, wireSleep */

// Sleep card: read-only list of how this PC sleeps and wakes: the sleep
// states, hibernation, fast startup, the sleep timeout, the wake timers and
// the devices that can wake the PC. This file loads after app.js and shares
// its global scope.

function cacheSleepElements() {
  els.sleepCard = $('#sleepCard');
  els.sleepState = $('#sleepState');
  els.sleepDetail = $('#sleepDetail');
  els.sleepLoad = $('#sleepLoad');
  els.sleepCopy = $('#sleepCopy');
  els.sleepStandby = $('#sleepStandby');
  els.sleepHibernate = $('#sleepHibernate');
  els.sleepFastStartup = $('#sleepFastStartup');
  els.sleepWakeTimers = $('#sleepWakeTimers');
  els.sleepList = $('#sleepList');
  els.sleepNote = $('#sleepNote');
}

const SLEEP_IDLE_DETAIL = 'reads the sleep states, the sleep timeout, the wake timers and the wake devices from Windows. read-only and off the boot path.';
const SLEEP_IDLE_NOTE = 'sleep keeps the session in memory. hibernate saves it to disk. wake timers let apps and windows wake the pc. change these in control panel > power options > change plan settings.';
const sleepInfoState = { busy: false, shown: false, report: null, error: '' };

function paintSleep() {
  const report = sleepInfoState.report;
  const shown = sleepInfoState.shown && Boolean(report);
  if (els.sleepCard) {
    els.sleepCard.dataset.state = sleepInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.sleepCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.sleepState) {
    if (sleepInfoState.busy) els.sleepState.textContent = 'reading the sleep settings…';
    else if (shown) els.sleepState.textContent = report.summary || '';
    else if (sleepInfoState.error) els.sleepState.textContent = sleepInfoState.error;
    else els.sleepState.textContent = 'not read yet';
  }
  if (els.sleepDetail) {
    if (sleepInfoState.busy) els.sleepDetail.textContent = SLEEP_IDLE_DETAIL;
    else if (shown) els.sleepDetail.textContent = report.detail || '';
    else if (sleepInfoState.error) els.sleepDetail.textContent = 'the sleep settings could not be read. nothing was changed.';
    else els.sleepDetail.textContent = SLEEP_IDLE_DETAIL;
  }
  if (els.sleepLoad) {
    els.sleepLoad.disabled = sleepInfoState.busy;
    els.sleepLoad.textContent = sleepInfoState.busy ? 'checking…' : sleepInfoState.shown ? 'check again' : 'check sleep';
  }
  if (els.sleepCopy) {
    els.sleepCopy.disabled = sleepInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.sleepStandby) els.sleepStandby.textContent = stats ? stats.sleep : '—';
  if (els.sleepHibernate) els.sleepHibernate.textContent = stats ? stats.hibernate : '—';
  if (els.sleepFastStartup) els.sleepFastStartup.textContent = stats ? stats.fastStartup : '—';
  if (els.sleepWakeTimers) els.sleepWakeTimers.textContent = stats ? stats.wakeTimers : '—';
  if (els.sleepList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.sleepList.replaceChildren();
    els.sleepList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'sleep-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'sleep-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'sleep-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.sleepList.append(item);
    }
  }
  if (els.sleepNote) {
    els.sleepNote.textContent = SLEEP_IDLE_NOTE;
  }
}

async function scanSleepUi() {
  if (sleepInfoState.busy || !els.sleepLoad) return;
  if (!api || typeof api.getSleepCheck !== 'function') {
    showToast('The sleep check is not available in this build.', 'warn');
    return;
  }
  sleepInfoState.busy = true;
  sleepInfoState.error = '';
  paintSleep();
  try {
    const report = await invoke(api.getSleepCheck);
    sleepInfoState.busy = false;
    sleepInfoState.report = report || null;
    sleepInfoState.shown = true;
    sleepInfoState.error = '';
    paintSleep();
  } catch (error) {
    sleepInfoState.busy = false;
    sleepInfoState.report = null;
    sleepInfoState.shown = true;
    sleepInfoState.error = 'windows did not return the sleep settings. try again.';
    paintSleep();
    showToast(error.message, 'error');
  }
}

async function copySleepUi() {
  const report = sleepInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check sleep first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Sleep summary copied.');
  } catch {
    showToast('Could not copy the sleep summary.', 'error');
  }
}

function wireSleep() {
  if (!els.sleepLoad) return;
  els.sleepLoad.addEventListener('click', scanSleepUi);
  els.sleepCopy?.addEventListener('click', copySleepUi);
}
