'use strict';

/* exported cacheLogonElements, wireLogonTasks */

// The startup budget cards live here: the boot times card stays in app.js and
// the logon tasks card is a separate classic script loaded after app.js. Both
// share the global scope, so this file uses the same els, api, invoke and
// showToast helpers.

function cacheLogonElements() {
  els.logonCard = $('#logonCard');
  els.logonState = $('#logonState');
  els.logonDetail = $('#logonDetail');
  els.logonLoad = $('#logonLoad');
  els.logonCopy = $('#logonCopy');
  els.logonCount = $('#logonCount');
  els.logonLogon = $('#logonLogon');
  els.logonBoot = $('#logonBoot');
  els.logonDisabled = $('#logonDisabled');
  els.logonList = $('#logonList');
  els.logonEmpty = $('#logonEmpty');
  els.logonNote = $('#logonNote');
}

const LOGON_IDLE_DETAIL = 'reads scheduled tasks that run at logon or boot. read-only and off the boot path.';
const LOGON_IDLE_NOTE = 'these tasks run at logon or boot and do not show in Task Manager startup apps. open Task Scheduler to review them. microsoft tasks are left out.';
const logonTasksState = { busy: false, shown: false, report: null, error: '' };

function logonRowState(row) {
  if (!row.enabled) return 'disabled';
  if (row.hidden) return 'hidden';
  return 'enabled';
}

function paintLogonTasks() {
  const report = logonTasksState.report;
  const shown = logonTasksState.shown && Boolean(report);
  if (els.logonCard) {
    els.logonCard.dataset.state = logonTasksState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.logonCard.dataset.tone = shown && report.tone === 'warn' ? 'warn' : 'ok';
  }
  if (els.logonState) {
    if (logonTasksState.busy) els.logonState.textContent = 'reading the task list…';
    else if (shown) els.logonState.textContent = report.summary || '';
    else if (logonTasksState.error) els.logonState.textContent = logonTasksState.error;
    else els.logonState.textContent = 'not read yet';
  }
  if (els.logonDetail) {
    if (logonTasksState.busy) els.logonDetail.textContent = LOGON_IDLE_DETAIL;
    else if (shown) els.logonDetail.textContent = report.detail || '';
    else if (logonTasksState.error) els.logonDetail.textContent = 'the task list could not be read. nothing was changed.';
    else els.logonDetail.textContent = LOGON_IDLE_DETAIL;
  }
  if (els.logonLoad) {
    els.logonLoad.disabled = logonTasksState.busy;
    els.logonLoad.textContent = logonTasksState.busy ? 'checking…' : logonTasksState.shown ? 'check again' : 'check logon tasks';
  }
  if (els.logonCopy) {
    els.logonCopy.disabled = logonTasksState.busy || !shown || !report.text;
  }
  const rows = shown && Array.isArray(report.rows) ? report.rows : [];
  if (els.logonCount) els.logonCount.textContent = shown ? String(Number(report.total) || rows.length) : '—';
  if (els.logonLogon) els.logonLogon.textContent = shown ? String(Number(report.logon) || 0) : '—';
  if (els.logonBoot) els.logonBoot.textContent = shown ? String(Number(report.boot) || 0) : '—';
  if (els.logonDisabled) els.logonDisabled.textContent = shown ? String(Number(report.disabled) || 0) : '—';
  if (els.logonList) {
    els.logonList.replaceChildren();
    els.logonList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'logon-row';
      item.dataset.state = logonRowState(row);
      const copy = document.createElement('div');
      copy.className = 'logon-copy';
      const title = document.createElement('strong');
      title.textContent = row.path || '';
      const meta = document.createElement('small');
      meta.textContent = `${row.triggerLabel || ''} · ${row.commandLine || ''}`;
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'logon-state';
      state.textContent = logonRowState(row);
      item.append(copy, state);
      els.logonList.append(item);
    }
  }
  if (els.logonEmpty) {
    els.logonEmpty.hidden = !shown || rows.length > 0;
  }
  if (els.logonNote) {
    els.logonNote.textContent = LOGON_IDLE_NOTE;
  }
}

async function scanLogonTasksUi() {
  if (logonTasksState.busy || !els.logonLoad) return;
  if (!api || typeof api.getLogonTasks !== 'function') {
    showToast('The logon task check is not available in this build.', 'warn');
    return;
  }
  logonTasksState.busy = true;
  logonTasksState.error = '';
  paintLogonTasks();
  try {
    const report = await invoke(api.getLogonTasks);
    logonTasksState.busy = false;
    logonTasksState.report = report || null;
    logonTasksState.shown = true;
    logonTasksState.error = '';
    paintLogonTasks();
  } catch (error) {
    logonTasksState.busy = false;
    logonTasksState.report = null;
    logonTasksState.shown = true;
    logonTasksState.error = 'windows did not return the task list. try again.';
    paintLogonTasks();
    showToast(error.message, 'error');
  }
}

async function copyLogonTasksUi() {
  const report = logonTasksState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check logon tasks first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Logon tasks summary copied.');
  } catch {
    showToast('Could not copy the logon tasks summary.', 'error');
  }
}

function wireLogonTasks() {
  if (!els.logonLoad) return;
  els.logonLoad.addEventListener('click', scanLogonTasksUi);
  els.logonCopy?.addEventListener('click', copyLogonTasksUi);
}
