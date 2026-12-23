'use strict';

/* exported cacheSharingElements, wireSharing */

// Sharing card: read-only list of how other devices can reach this PC: the
// Remote Desktop switch, the shared folders and the old SMB1 file sharing.
// This file loads after app.js and shares its global scope.

function cacheSharingElements() {
  els.sharingCard = $('#sharingCard');
  els.sharingState = $('#sharingState');
  els.sharingDetail = $('#sharingDetail');
  els.sharingLoad = $('#sharingLoad');
  els.sharingCopy = $('#sharingCopy');
  els.sharingRemote = $('#sharingRemote');
  els.sharingShares = $('#sharingShares');
  els.sharingSmb1 = $('#sharingSmb1');
  els.sharingStatus = $('#sharingStatus');
  els.sharingList = $('#sharingList');
  els.sharingNote = $('#sharingNote');
}

const SHARING_IDLE_DETAIL = 'reads the remote desktop switch, the shared folders and the old smb1 file sharing from Windows. read-only and off the boot path.';
const SHARING_IDLE_NOTE = 'remote desktop lets another device sign in to this pc. shared folders and the old smb1 file sharing let other devices read files. if you did not set them, turn them off in windows settings.';
const sharingInfoState = { busy: false, shown: false, report: null, error: '' };

function paintSharing() {
  const report = sharingInfoState.report;
  const shown = sharingInfoState.shown && Boolean(report);
  if (els.sharingCard) {
    els.sharingCard.dataset.state = sharingInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.sharingCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.sharingState) {
    if (sharingInfoState.busy) els.sharingState.textContent = 'reading the sharing settings…';
    else if (shown) els.sharingState.textContent = report.summary || '';
    else if (sharingInfoState.error) els.sharingState.textContent = sharingInfoState.error;
    else els.sharingState.textContent = 'not read yet';
  }
  if (els.sharingDetail) {
    if (sharingInfoState.busy) els.sharingDetail.textContent = SHARING_IDLE_DETAIL;
    else if (shown) els.sharingDetail.textContent = report.detail || '';
    else if (sharingInfoState.error) els.sharingDetail.textContent = 'the sharing settings could not be read. nothing was changed.';
    else els.sharingDetail.textContent = SHARING_IDLE_DETAIL;
  }
  if (els.sharingLoad) {
    els.sharingLoad.disabled = sharingInfoState.busy;
    els.sharingLoad.textContent = sharingInfoState.busy ? 'checking…' : sharingInfoState.shown ? 'check again' : 'check sharing';
  }
  if (els.sharingCopy) {
    els.sharingCopy.disabled = sharingInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.sharingRemote) els.sharingRemote.textContent = stats ? stats.remote : '—';
  if (els.sharingShares) els.sharingShares.textContent = stats ? stats.shares : '—';
  if (els.sharingSmb1) els.sharingSmb1.textContent = stats ? stats.smb1 : '—';
  if (els.sharingStatus) els.sharingStatus.textContent = stats ? stats.status : '—';
  if (els.sharingList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.sharingList.replaceChildren();
    els.sharingList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'sharing-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'sharing-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'sharing-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.sharingList.append(item);
    }
  }
  if (els.sharingNote) {
    els.sharingNote.textContent = SHARING_IDLE_NOTE;
  }
}

async function scanSharingUi() {
  if (sharingInfoState.busy || !els.sharingLoad) return;
  if (!api || typeof api.getSharingCheck !== 'function') {
    showToast('The sharing check is not available in this build.', 'warn');
    return;
  }
  sharingInfoState.busy = true;
  sharingInfoState.error = '';
  paintSharing();
  try {
    const report = await invoke(api.getSharingCheck);
    sharingInfoState.busy = false;
    sharingInfoState.report = report || null;
    sharingInfoState.shown = true;
    sharingInfoState.error = '';
    paintSharing();
  } catch (error) {
    sharingInfoState.busy = false;
    sharingInfoState.report = null;
    sharingInfoState.shown = true;
    sharingInfoState.error = 'windows did not return the sharing settings. try again.';
    paintSharing();
    showToast(error.message, 'error');
  }
}

async function copySharingUi() {
  const report = sharingInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check sharing first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Sharing summary copied.');
  } catch {
    showToast('Could not copy the sharing summary.', 'error');
  }
}

function wireSharing() {
  if (!els.sharingLoad) return;
  els.sharingLoad.addEventListener('click', scanSharingUi);
  els.sharingCopy?.addEventListener('click', copySharingUi);
}
