'use strict';

/* exported cachePageFileElements, wirePageFile */

// Page file card: read-only list of the page file size, the current use, the
// peak use and how Windows sets the size. This file loads after app.js and
// shares its global scope.

function cachePageFileElements() {
  els.pageFileCard = $('#pageFileCard');
  els.pageFileState = $('#pageFileState');
  els.pageFileDetail = $('#pageFileDetail');
  els.pageFileLoad = $('#pageFileLoad');
  els.pageFileCopy = $('#pageFileCopy');
  els.pageFileSize = $('#pageFileSize');
  els.pageFileInUse = $('#pageFileInUse');
  els.pageFilePeak = $('#pageFilePeak');
  els.pageFileManaged = $('#pageFileManaged');
  els.pageFileList = $('#pageFileList');
  els.pageFileNote = $('#pageFileNote');
}

const PAGE_FILE_IDLE_DETAIL = 'reads the page file size, the current use, the peak use and how windows sets the size. read-only and off the boot path.';
const PAGE_FILE_IDLE_NOTE = 'the page file is the hidden file windows uses when ram is full. windows sets the size by default. you can change it in advanced system settings under performance.';
const pageFileInfoState = { busy: false, shown: false, report: null, error: '' };

function paintPageFile() {
  const report = pageFileInfoState.report;
  const shown = pageFileInfoState.shown && Boolean(report);
  if (els.pageFileCard) {
    els.pageFileCard.dataset.state = pageFileInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.pageFileCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.pageFileState) {
    if (pageFileInfoState.busy) els.pageFileState.textContent = 'reading the page file settings…';
    else if (shown) els.pageFileState.textContent = report.summary || '';
    else if (pageFileInfoState.error) els.pageFileState.textContent = pageFileInfoState.error;
    else els.pageFileState.textContent = 'not read yet';
  }
  if (els.pageFileDetail) {
    if (pageFileInfoState.busy) els.pageFileDetail.textContent = PAGE_FILE_IDLE_DETAIL;
    else if (shown) els.pageFileDetail.textContent = report.detail || '';
    else if (pageFileInfoState.error) els.pageFileDetail.textContent = 'the page file settings could not be read. nothing was changed.';
    else els.pageFileDetail.textContent = PAGE_FILE_IDLE_DETAIL;
  }
  if (els.pageFileLoad) {
    els.pageFileLoad.disabled = pageFileInfoState.busy;
    els.pageFileLoad.textContent = pageFileInfoState.busy ? 'checking…' : pageFileInfoState.shown ? 'check again' : 'check page file';
  }
  if (els.pageFileCopy) {
    els.pageFileCopy.disabled = pageFileInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.pageFileSize) els.pageFileSize.textContent = stats ? stats.size : '—';
  if (els.pageFileInUse) els.pageFileInUse.textContent = stats ? stats.inUse : '—';
  if (els.pageFilePeak) els.pageFilePeak.textContent = stats ? stats.peak : '—';
  if (els.pageFileManaged) els.pageFileManaged.textContent = stats ? stats.managed : '—';
  if (els.pageFileList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.pageFileList.replaceChildren();
    els.pageFileList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'pagefile-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'pagefile-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'pagefile-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.pageFileList.append(item);
    }
  }
  if (els.pageFileNote) {
    els.pageFileNote.textContent = PAGE_FILE_IDLE_NOTE;
  }
}

async function scanPageFileUi() {
  if (pageFileInfoState.busy || !els.pageFileLoad) return;
  if (!api || typeof api.getPageFile !== 'function') {
    showToast('The page file check is not available in this build.', 'warn');
    return;
  }
  pageFileInfoState.busy = true;
  pageFileInfoState.error = '';
  paintPageFile();
  try {
    const report = await invoke(api.getPageFile);
    pageFileInfoState.busy = false;
    pageFileInfoState.report = report || null;
    pageFileInfoState.shown = true;
    pageFileInfoState.error = '';
    paintPageFile();
  } catch (error) {
    pageFileInfoState.busy = false;
    pageFileInfoState.report = null;
    pageFileInfoState.shown = true;
    pageFileInfoState.error = 'windows did not return the page file settings. try again.';
    paintPageFile();
    showToast(error.message, 'error');
  }
}

async function copyPageFileUi() {
  const report = pageFileInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check page file first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Page file summary copied.');
  } catch {
    showToast('Could not copy the page file summary.', 'error');
  }
}

function wirePageFile() {
  if (!els.pageFileLoad) return;
  els.pageFileLoad.addEventListener('click', scanPageFileUi);
  els.pageFileCopy?.addEventListener('click', copyPageFileUi);
}
