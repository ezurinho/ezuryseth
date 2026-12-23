'use strict';

/* exported cacheHostsElements, wireHostsFile */

// Hosts file card: read-only list of the custom hosts entries, redirected
// first. This file loads after app.js and shares its global scope.

function cacheHostsElements() {
  els.hostsCard = $('#hostsCard');
  els.hostsState = $('#hostsState');
  els.hostsDetail = $('#hostsDetail');
  els.hostsLoad = $('#hostsLoad');
  els.hostsCopy = $('#hostsCopy');
  els.hostsList = $('#hostsList');
}

const HOSTS_IDLE_DETAIL = 'reads the hosts file and lists custom lines that change where site names go. read-only and off the boot path.';
const hostsFileState = { busy: false, shown: false, report: null, error: '' };

function paintHostsFile() {
  const report = hostsFileState.report;
  const shown = hostsFileState.shown && Boolean(report);
  if (els.hostsCard) {
    els.hostsCard.dataset.state = hostsFileState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.hostsCard.dataset.tone = shown && report.tone === 'warn' ? 'warn' : 'ok';
  }
  if (els.hostsState) {
    if (hostsFileState.busy) els.hostsState.textContent = 'reading the hosts file…';
    else if (shown) els.hostsState.textContent = report.summary || '';
    else if (hostsFileState.error) els.hostsState.textContent = hostsFileState.error;
    else els.hostsState.textContent = 'not read yet';
  }
  if (els.hostsDetail) {
    if (hostsFileState.busy) els.hostsDetail.textContent = HOSTS_IDLE_DETAIL;
    else if (shown) els.hostsDetail.textContent = report.detail || '';
    else if (hostsFileState.error) els.hostsDetail.textContent = 'the hosts file could not be read. nothing was changed.';
    else els.hostsDetail.textContent = HOSTS_IDLE_DETAIL;
  }
  if (els.hostsLoad) {
    els.hostsLoad.disabled = hostsFileState.busy;
    els.hostsLoad.textContent = hostsFileState.busy ? 'checking…' : hostsFileState.shown ? 'check again' : 'check hosts';
  }
  if (els.hostsCopy) {
    els.hostsCopy.disabled = hostsFileState.busy || !shown || !report.text;
  }
  if (els.hostsList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.hostsList.replaceChildren();
    els.hostsList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'hosts-row';
      item.dataset.kind = row.kind === 'redirected' ? 'redirected' : 'blocked';
      const copy = document.createElement('div');
      copy.className = 'hosts-copy';
      const title = document.createElement('strong');
      title.textContent = row.hostText || '';
      const meta = document.createElement('span');
      meta.textContent = row.kind === 'redirected' ? 'redirected to a fixed address' : 'blocked on this PC';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'hosts-state';
      state.textContent = row.ip || '';
      item.append(copy, state);
      els.hostsList.append(item);
    }
  }
}

async function scanHostsUi() {
  if (hostsFileState.busy || !els.hostsLoad) return;
  if (!api || typeof api.getHostsFile !== 'function') {
    showToast('The hosts file check is not available in this build.', 'warn');
    return;
  }
  hostsFileState.busy = true;
  hostsFileState.error = '';
  paintHostsFile();
  try {
    const report = await invoke(api.getHostsFile);
    hostsFileState.busy = false;
    hostsFileState.report = report || null;
    hostsFileState.shown = true;
    hostsFileState.error = '';
    paintHostsFile();
  } catch (error) {
    hostsFileState.busy = false;
    hostsFileState.report = null;
    hostsFileState.shown = true;
    hostsFileState.error = 'windows did not return the hosts file. try again.';
    paintHostsFile();
    showToast(error.message, 'error');
  }
}

async function copyHostsUi() {
  const report = hostsFileState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check hosts first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Hosts file summary copied.');
  } catch {
    showToast('Could not copy the hosts file summary.', 'error');
  }
}

function wireHostsFile() {
  if (!els.hostsLoad) return;
  els.hostsLoad.addEventListener('click', scanHostsUi);
  els.hostsCopy?.addEventListener('click', copyHostsUi);
}
