'use strict';

/* exported cacheSecurityElements, wireSecurity */

// Security basics card: read-only checks from Windows settings. This file
// loads after app.js and shares its global scope.

function cacheSecurityElements() {
  els.securityCard = $('#securityCard');
  els.securityState = $('#securityState');
  els.securityDetail = $('#securityDetail');
  els.securityLoad = $('#securityLoad');
  els.securityCopy = $('#securityCopy');
  els.securityList = $('#securityList');
}

const SECURITY_IDLE_DETAIL = 'reads firewall, real-time protection, secure boot, memory integrity, user account control and smartscreen from Windows settings. read-only and off the boot path.';
const securityState = { busy: false, shown: false, report: null, error: '' };

function paintSecurity() {
  const report = securityState.report;
  const shown = securityState.shown && Boolean(report);
  if (els.securityCard) {
    els.securityCard.dataset.state = securityState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.securityCard.dataset.tone = shown && report.tone === 'warn' ? 'warn' : 'ok';
  }
  if (els.securityState) {
    if (securityState.busy) els.securityState.textContent = 'reading Windows security settings…';
    else if (shown) els.securityState.textContent = report.summary || '';
    else if (securityState.error) els.securityState.textContent = securityState.error;
    else els.securityState.textContent = 'not read yet';
  }
  if (els.securityDetail) {
    if (securityState.busy) els.securityDetail.textContent = SECURITY_IDLE_DETAIL;
    else if (shown) els.securityDetail.textContent = report.detail || '';
    else if (securityState.error) els.securityDetail.textContent = 'the security settings could not be read. nothing was changed.';
    else els.securityDetail.textContent = SECURITY_IDLE_DETAIL;
  }
  if (els.securityLoad) {
    els.securityLoad.disabled = securityState.busy;
    els.securityLoad.textContent = securityState.busy ? 'checking…' : securityState.shown ? 'check again' : 'check security';
  }
  if (els.securityCopy) {
    els.securityCopy.disabled = securityState.busy || !shown || !report.text;
  }
  if (els.securityList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.securityList.replaceChildren();
    els.securityList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'security-row';
      item.dataset.state = row.state || 'unknown';
      const copy = document.createElement('div');
      copy.className = 'security-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('span');
      meta.textContent = row.guidance || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'security-state';
      state.textContent = row.stateText || row.state || '';
      item.append(copy, state);
      els.securityList.append(item);
    }
  }
}

async function scanSecurityUi() {
  if (securityState.busy || !els.securityLoad) return;
  if (!api || typeof api.getSecurityCheck !== 'function') {
    showToast('The security check is not available in this build.', 'warn');
    return;
  }
  securityState.busy = true;
  securityState.error = '';
  paintSecurity();
  try {
    const report = await invoke(api.getSecurityCheck);
    securityState.busy = false;
    securityState.report = report || null;
    securityState.shown = true;
    securityState.error = '';
    paintSecurity();
  } catch (error) {
    securityState.busy = false;
    securityState.report = null;
    securityState.shown = true;
    securityState.error = 'windows did not return the security settings. try again.';
    paintSecurity();
    showToast(error.message, 'error');
  }
}

async function copySecurityUi() {
  const report = securityState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check security first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Security summary copied.');
  } catch {
    showToast('Could not copy the security summary.', 'error');
  }
}

function wireSecurity() {
  if (!els.securityLoad) return;
  els.securityLoad.addEventListener('click', scanSecurityUi);
  els.securityCopy?.addEventListener('click', copySecurityUi);
}
