'use strict';

/* exported cacheCrashDumpElements, wireCrashDump */

// Crash dump card: read-only list of what Windows does when the PC blue
// screens: the dump type, the auto restart switch, the minidump folder, the
// dump file and the overwrite switch. This file loads after app.js and
// shares its global scope.

function cacheCrashDumpElements() {
  els.crashDumpCard = $('#crashDumpCard');
  els.crashDumpState = $('#crashDumpState');
  els.crashDumpDetail = $('#crashDumpDetail');
  els.crashDumpLoad = $('#crashDumpLoad');
  els.crashDumpCopy = $('#crashDumpCopy');
  els.crashDumpType = $('#crashDumpType');
  els.crashDumpRestart = $('#crashDumpRestart');
  els.crashDumpMinidumps = $('#crashDumpMinidumps');
  els.crashDumpFile = $('#crashDumpFile');
  els.crashDumpList = $('#crashDumpList');
  els.crashDumpNote = $('#crashDumpNote');
}

const CRASH_DUMP_IDLE_DETAIL = 'reads the dump type, the auto restart switch, the minidump folder and the dump file from Windows. read-only and off the boot path.';
const CRASH_DUMP_IDLE_NOTE = 'windows writes a dump when the pc blue screens. the minidumps are in c:\\windows\\minidump and the full dump is c:\\windows\\memory.dmp. change these in system properties under advanced system settings and startup and recovery.';
const crashDumpInfoState = { busy: false, shown: false, report: null, error: '' };

function paintCrashDump() {
  const report = crashDumpInfoState.report;
  const shown = crashDumpInfoState.shown && Boolean(report);
  if (els.crashDumpCard) {
    els.crashDumpCard.dataset.state = crashDumpInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.crashDumpCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.crashDumpState) {
    if (crashDumpInfoState.busy) els.crashDumpState.textContent = 'reading the crash dump settings…';
    else if (shown) els.crashDumpState.textContent = report.summary || '';
    else if (crashDumpInfoState.error) els.crashDumpState.textContent = crashDumpInfoState.error;
    else els.crashDumpState.textContent = 'not read yet';
  }
  if (els.crashDumpDetail) {
    if (crashDumpInfoState.busy) els.crashDumpDetail.textContent = CRASH_DUMP_IDLE_DETAIL;
    else if (shown) els.crashDumpDetail.textContent = report.detail || '';
    else if (crashDumpInfoState.error) els.crashDumpDetail.textContent = 'the crash dump settings could not be read. nothing was changed.';
    else els.crashDumpDetail.textContent = CRASH_DUMP_IDLE_DETAIL;
  }
  if (els.crashDumpLoad) {
    els.crashDumpLoad.disabled = crashDumpInfoState.busy;
    els.crashDumpLoad.textContent = crashDumpInfoState.busy ? 'checking…' : crashDumpInfoState.shown ? 'check again' : 'check crash dump';
  }
  if (els.crashDumpCopy) {
    els.crashDumpCopy.disabled = crashDumpInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.crashDumpType) els.crashDumpType.textContent = stats ? stats.dumpType : '—';
  if (els.crashDumpRestart) els.crashDumpRestart.textContent = stats ? stats.autoRestart : '—';
  if (els.crashDumpMinidumps) els.crashDumpMinidumps.textContent = stats ? stats.minidumps : '—';
  if (els.crashDumpFile) els.crashDumpFile.textContent = stats ? stats.dumpFile : '—';
  if (els.crashDumpList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.crashDumpList.replaceChildren();
    els.crashDumpList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'crashdump-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'crashdump-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'crashdump-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.crashDumpList.append(item);
    }
  }
  if (els.crashDumpNote) {
    els.crashDumpNote.textContent = CRASH_DUMP_IDLE_NOTE;
  }
}

async function scanCrashDumpUi() {
  if (crashDumpInfoState.busy || !els.crashDumpLoad) return;
  if (!api || typeof api.getCrashDumpCheck !== 'function') {
    showToast('The crash dump check is not available in this build.', 'warn');
    return;
  }
  crashDumpInfoState.busy = true;
  crashDumpInfoState.error = '';
  paintCrashDump();
  try {
    const report = await invoke(api.getCrashDumpCheck);
    crashDumpInfoState.busy = false;
    crashDumpInfoState.report = report || null;
    crashDumpInfoState.shown = true;
    crashDumpInfoState.error = '';
    paintCrashDump();
  } catch (error) {
    crashDumpInfoState.busy = false;
    crashDumpInfoState.report = null;
    crashDumpInfoState.shown = true;
    crashDumpInfoState.error = 'windows did not return the crash dump settings. try again.';
    paintCrashDump();
    showToast(error.message, 'error');
  }
}

async function copyCrashDumpUi() {
  const report = crashDumpInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check crash dump first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Crash dump summary copied.');
  } catch {
    showToast('Could not copy the crash dump summary.', 'error');
  }
}

function wireCrashDump() {
  if (!els.crashDumpLoad) return;
  els.crashDumpLoad.addEventListener('click', scanCrashDumpUi);
  els.crashDumpCopy?.addEventListener('click', copyCrashDumpUi);
}
