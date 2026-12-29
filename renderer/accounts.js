'use strict';

/* exported cacheAccountsElements, wireAccounts */

// Accounts card: read-only list of the local user accounts on this PC, who is
// an administrator, the built-in and guest account state and the auto sign-in
// setting, risky rows first. This file loads after app.js and shares its
// global scope.

function cacheAccountsElements() {
  els.accountsCard = $('#accountsCard');
  els.accountsState = $('#accountsState');
  els.accountsDetail = $('#accountsDetail');
  els.accountsLoad = $('#accountsLoad');
  els.accountsCopy = $('#accountsCopy');
  els.accountsTotal = $('#accountsTotal');
  els.accountsAdmins = $('#accountsAdmins');
  els.accountsEnabled = $('#accountsEnabled');
  els.accountsRisks = $('#accountsRisks');
  els.accountsList = $('#accountsList');
  els.accountsNote = $('#accountsNote');
}

const ACCOUNTS_IDLE_DETAIL = 'reads the local user accounts and the sign-in settings on this PC. read-only and off the boot path.';
const ACCOUNTS_IDLE_NOTE = 'local accounts live in settings > accounts > other users. change a password or turn an account off there.';
const accountsInfoState = { busy: false, shown: false, report: null, error: '' };

function paintAccounts() {
  const report = accountsInfoState.report;
  const shown = accountsInfoState.shown && Boolean(report);
  if (els.accountsCard) {
    els.accountsCard.dataset.state = accountsInfoState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.accountsCard.dataset.tone = shown ? (report.tone || 'ok') : 'ok';
  }
  if (els.accountsState) {
    if (accountsInfoState.busy) els.accountsState.textContent = 'reading the local accounts…';
    else if (shown) els.accountsState.textContent = report.summary || '';
    else if (accountsInfoState.error) els.accountsState.textContent = accountsInfoState.error;
    else els.accountsState.textContent = 'not read yet';
  }
  if (els.accountsDetail) {
    if (accountsInfoState.busy) els.accountsDetail.textContent = ACCOUNTS_IDLE_DETAIL;
    else if (shown) els.accountsDetail.textContent = report.detail || '';
    else if (accountsInfoState.error) els.accountsDetail.textContent = 'the local accounts could not be read. nothing was changed.';
    else els.accountsDetail.textContent = ACCOUNTS_IDLE_DETAIL;
  }
  if (els.accountsLoad) {
    els.accountsLoad.disabled = accountsInfoState.busy;
    els.accountsLoad.textContent = accountsInfoState.busy ? 'checking…' : accountsInfoState.shown ? 'check again' : 'check accounts';
  }
  if (els.accountsCopy) {
    els.accountsCopy.disabled = accountsInfoState.busy || !shown || !report.text;
  }
  const stats = shown && report.stats ? report.stats : null;
  if (els.accountsTotal) els.accountsTotal.textContent = stats ? stats.accounts : '—';
  if (els.accountsAdmins) els.accountsAdmins.textContent = stats ? stats.admins : '—';
  if (els.accountsEnabled) els.accountsEnabled.textContent = stats ? stats.enabled : '—';
  if (els.accountsRisks) els.accountsRisks.textContent = stats ? stats.risks : '—';
  if (els.accountsList) {
    const rows = shown && Array.isArray(report.rows) ? report.rows : [];
    els.accountsList.replaceChildren();
    els.accountsList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'accounts-row';
      item.dataset.warn = row.warn ? 'true' : 'false';
      const copy = document.createElement('div');
      copy.className = 'accounts-copy';
      const title = document.createElement('strong');
      title.textContent = row.label || '';
      const meta = document.createElement('small');
      meta.textContent = row.detail || '';
      copy.append(title, meta);
      const state = document.createElement('span');
      state.className = 'accounts-state';
      state.textContent = row.state || '';
      item.append(copy, state);
      els.accountsList.append(item);
    }
  }
  if (els.accountsNote) {
    els.accountsNote.textContent = ACCOUNTS_IDLE_NOTE;
  }
}

async function scanAccountsUi() {
  if (accountsInfoState.busy || !els.accountsLoad) return;
  if (!api || typeof api.getAccountsCheck !== 'function') {
    showToast('The accounts check is not available in this build.', 'warn');
    return;
  }
  accountsInfoState.busy = true;
  accountsInfoState.error = '';
  paintAccounts();
  try {
    const report = await invoke(api.getAccountsCheck);
    accountsInfoState.busy = false;
    accountsInfoState.report = report || null;
    accountsInfoState.shown = true;
    accountsInfoState.error = '';
    paintAccounts();
  } catch (error) {
    accountsInfoState.busy = false;
    accountsInfoState.report = null;
    accountsInfoState.shown = true;
    accountsInfoState.error = 'windows did not return the local accounts. try again.';
    paintAccounts();
    showToast(error.message, 'error');
  }
}

async function copyAccountsUi() {
  const report = accountsInfoState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check accounts first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Accounts summary copied.');
  } catch {
    showToast('Could not copy the accounts summary.', 'error');
  }
}

function wireAccounts() {
  if (!els.accountsLoad) return;
  els.accountsLoad.addEventListener('click', scanAccountsUi);
  els.accountsCopy?.addEventListener('click', copyAccountsUi);
}
