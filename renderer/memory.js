'use strict';

/* exported cacheMemoryElements, wireMemory */

// Memory card: read-only list of the memory sticks, speed, channels and
// slots. This file loads after app.js and shares its global scope.

function cacheMemoryElements() {
  els.memoryCard = $('#memoryCard');
  els.memoryState = $('#memoryState');
  els.memoryDetail = $('#memoryDetail');
  els.memoryLoad = $('#memoryLoad');
  els.memoryCopy = $('#memoryCopy');
  els.memoryTotal = $('#memoryTotal');
  els.memorySticks = $('#memorySticks');
  els.memorySpeed = $('#memorySpeed');
  els.memorySlots = $('#memorySlots');
  els.memoryList = $('#memoryList');
  els.memoryNote = $('#memoryNote');
}

const MEMORY_IDLE_DETAIL = 'reads the memory sticks, speed, channels and slots from Windows. read-only and off the boot path.';
const MEMORY_IDLE_NOTE = 'windows reads these values from the memory sticks. if the speed is lower than the rated speed, xmp or expo may be off in the bios. two sticks in one channel run slower than two channels.';
const memoryInfoState = { busy: false, shown: false, report: null, error: '' };

function paintMemory() {
  const report = memoryInfoState.report;
  const shown = memoryInfoState.shown && Boolean(report);
  if (els.memoryCard) {
    els.memoryCard.dataset.state = memoryInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.memoryCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.memoryState) {
    if (memoryInfoState.busy) els.memoryState.textContent = 'reading the memory sticks…';
    else if (shown) els.memoryState.textContent = report.summary || '';
    else if (memoryInfoState.error) els.memoryState.textContent = memoryInfoState.error;
    else els.memoryState.textContent = 'not read yet';
  }
  if (els.memoryDetail) {
    if (memoryInfoState.busy) els.memoryDetail.textContent = MEMORY_IDLE_DETAIL;
    else if (shown) els.memoryDetail.textContent = report.detail || '';
    else if (memoryInfoState.error) els.memoryDetail.textContent = 'the memory list could not be read. nothing was changed.';
    else els.memoryDetail.textContent = MEMORY_IDLE_DETAIL;
  }
  if (els.memoryLoad) {
    els.memoryLoad.disabled = memoryInfoState.busy;
    els.memoryLoad.textContent = memoryInfoState.busy ? 'checking…' : memoryInfoState.shown ? 'check again' : 'check memory';
  }
  if (els.memoryCopy) {
    els.memoryCopy.disabled = memoryInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.memoryTotal) els.memoryTotal.textContent = stats ? stats.total : '—';
  if (els.memorySticks) els.memorySticks.textContent = stats ? stats.sticks : '—';
  if (els.memorySpeed) els.memorySpeed.textContent = stats ? stats.speed : '—';
  if (els.memorySlots) els.memorySlots.textContent = stats ? stats.slots : '—';
  if (els.memoryList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.memoryList.replaceChildren();
    els.memoryList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'memory-row';
      item.dataset.slow = row.slow ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'memory-copy';
      const title = document.createElement('strong');
      title.textContent = row.title || '';
      const meta = document.createElement('small');
      meta.textContent = row.meta || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'memory-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.memoryList.append(item);
    }
  }
  if (els.memoryNote) {
    els.memoryNote.textContent = MEMORY_IDLE_NOTE;
  }
}

async function scanMemoryUi() {
  if (memoryInfoState.busy || !els.memoryLoad) return;
  if (!api || typeof api.getMemoryInfo !== 'function') {
    showToast('The memory check is not available in this build.', 'warn');
    return;
  }
  memoryInfoState.busy = true;
  memoryInfoState.error = '';
  paintMemory();
  try {
    const report = await invoke(api.getMemoryInfo);
    memoryInfoState.busy = false;
    memoryInfoState.report = report || null;
    memoryInfoState.shown = true;
    memoryInfoState.error = '';
    paintMemory();
  } catch (error) {
    memoryInfoState.busy = false;
    memoryInfoState.report = null;
    memoryInfoState.shown = true;
    memoryInfoState.error = 'windows did not return the memory list. try again.';
    paintMemory();
    showToast(error.message, 'error');
  }
}

async function copyMemoryUi() {
  const report = memoryInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check memory first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Memory summary copied.');
  } catch {
    showToast('Could not copy the memory summary.', 'error');
  }
}

function wireMemory() {
  if (!els.memoryLoad) return;
  els.memoryLoad.addEventListener('click', scanMemoryUi);
  els.memoryCopy?.addEventListener('click', copyMemoryUi);
}
