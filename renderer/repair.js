'use strict';

/* exported cacheRepairElements, wireRepair */

// Recovery and repair card: reads the Windows Recovery Environment state and
// lists the repair steps with copy buttons. This file loads after app.js and
// shares its global scope.

function cacheRepairElements() {
  els.repairCard = $('#repairCard');
  els.repairState = $('#repairState');
  els.repairDetail = $('#repairDetail');
  els.repairLoad = $('#repairLoad');
  els.repairCopy = $('#repairCopy');
  els.repairList = $('#repairList');
}

const REPAIR_IDLE_DETAIL = 'reads the Windows recovery environment state and shows the repair steps to copy. read-only and off the boot path.';
const repairCardState = { busy: false, shown: false, report: null, error: '' };

function paintRepair() {
  const report = repairCardState.report;
  const shown = repairCardState.shown && Boolean(report);
  if (els.repairCard) {
    els.repairCard.dataset.state = repairCardState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.repairCard.dataset.tone = shown && report.tone === 'warn' ? 'warn' : 'ok';
  }
  if (els.repairState) {
    if (repairCardState.busy) els.repairState.textContent = 'reading the recovery state…';
    else if (shown) els.repairState.textContent = report.summary || '';
    else if (repairCardState.error) els.repairState.textContent = repairCardState.error;
    else els.repairState.textContent = 'not read yet';
  }
  if (els.repairDetail) {
    if (repairCardState.busy) els.repairDetail.textContent = REPAIR_IDLE_DETAIL;
    else if (shown) els.repairDetail.textContent = report.detail || '';
    else if (repairCardState.error) els.repairDetail.textContent = 'the recovery state could not be read. nothing was changed.';
    else els.repairDetail.textContent = REPAIR_IDLE_DETAIL;
  }
  if (els.repairLoad) {
    els.repairLoad.disabled = repairCardState.busy;
    els.repairLoad.textContent = repairCardState.busy ? 'checking…' : repairCardState.shown ? 'check again' : 'check recovery';
  }
  if (els.repairCopy) {
    els.repairCopy.disabled = repairCardState.busy || !shown || !report.text;
  }
  if (els.repairList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.repairList.replaceChildren();
    els.repairList.hidden = rows.length === 0;
    let step = 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'repair-row';
      item.dataset.recovery = row.recovery ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'repair-copy';
      const title = document.createElement('strong');
      if (row.recovery) {
        title.textContent = row.title || '';
      } else {
        step += 1;
        title.textContent = `${step}. ${row.title || ''}`;
      }
      const command = document.createElement('code');
      command.className = 'repair-command';
      command.textContent = row.command || '';
      const note = document.createElement('span');
      note.textContent = row.note || '';
      copy.append(title, command, note);
      const button = document.createElement('button');
      button.className = 'battery-report-button repair-copy-button';
      button.type = 'button';
      button.dataset.command = row.command || '';
      button.textContent = 'copy';
      button.setAttribute('aria-label', `copy ${row.command || 'command'}`);
      item.append(copy, button);
      els.repairList.append(item);
    }
  }
}

async function scanRepairUi() {
  if (repairCardState.busy || !els.repairLoad) return;
  if (!api || typeof api.getRecoveryRepair !== 'function') {
    showToast('The recovery check is not available in this build.', 'warn');
    return;
  }
  repairCardState.busy = true;
  repairCardState.error = '';
  paintRepair();
  try {
    const report = await invoke(api.getRecoveryRepair);
    repairCardState.busy = false;
    repairCardState.report = report || null;
    repairCardState.shown = true;
    repairCardState.error = '';
    paintRepair();
  } catch (error) {
    repairCardState.busy = false;
    repairCardState.report = null;
    repairCardState.shown = true;
    repairCardState.error = 'windows did not return the recovery state. try again.';
    paintRepair();
    showToast(error.message, 'error');
  }
}

async function copyRepairUi() {
  const report = repairCardState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check recovery first, then copy the steps.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Repair steps copied.');
  } catch {
    showToast('Could not copy the repair steps.', 'error');
  }
}

async function copyRepairCommand(event) {
  const button = event.target?.closest?.('.repair-copy-button');
  if (!button || !api?.copyText) return;
  const command = button.dataset.command || '';
  if (!command) return;
  try {
    await invoke(api.copyText, command);
    showToast('Repair command copied.');
  } catch {
    showToast('Could not copy the repair command.', 'error');
  }
}

function wireRepair() {
  if (!els.repairLoad) return;
  els.repairLoad.addEventListener('click', scanRepairUi);
  els.repairCopy?.addEventListener('click', copyRepairUi);
  els.repairList?.addEventListener('click', copyRepairCommand);
}
