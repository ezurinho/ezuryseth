'use strict';

/*
 * Lazy chunk for the Advanced and restore panel.
 * app.js loads this file the first time the panel opens, so the launch path
 * parses and runs about half of the renderer code. Keep this file dependency
 * free: it only receives the app context from app.js.
 */
(function () {
  const TWEAK_AUDIT_PURPOSE_FILTERS = Object.freeze([
    { id: 'all', label: 'All' },
    { id: 'performance', label: 'Performance' },
    { id: 'privacy', label: 'Privacy' },
    { id: 'ui', label: 'UI/UX' },
  ]);

  const TWEAK_AUDIT_EVIDENCE_FILTERS = Object.freeze([
    { id: 'all', label: 'All' },
    { id: 'DF', label: 'Documented' },
    { id: 'RC', label: 'Conditional' },
    { id: 'CU', label: 'Cosmetic' },
    { id: 'SO', label: 'No effect' },
    { id: 'SD', label: 'No docs' },
  ]);

  window.EzurysethAdvanced = function createAdvanced(ctx) {
    const {
      api,
      els,
      state,
      invoke,
      formatBytes,
      formatBackupDate,
      loadAudit,
      loadHistory,
      loadUpdateState,
      addLog,
      showToast,
      saveCsv,
      saveTextFile,
      setAdvStatus,
    } = ctx;
    let advancedDataPromise = null;

function renderTweakAuditCard() {
  if (!els.tweakAuditTool || !state.tweakAudit) return;
  const { total, purposeCounts, skippedForOs, windowsName } = state.tweakAudit;
  const skipped = Array.isArray(skippedForOs) ? skippedForOs.length : 0;
  const osNote = skipped
    ? ` ${skipped} Windows 11-only value${skipped === 1 ? ' is' : 's are'} skipped on ${windowsName || 'this Windows version'}.`
    : '';
  els.tweakAuditTool.dataset.state = 'ready';
  if (els.tweakAuditTitle) {
    els.tweakAuditTitle.textContent = `${total} tweaks on this PC, by purpose`;
  }
  if (els.tweakAuditBadge) {
    els.tweakAuditBadge.dataset.state = 'ready';
    els.tweakAuditBadge.textContent = `${total} classified`;
  }
  if (els.tweakAuditStatus) {
    els.tweakAuditStatus.textContent = `${purposeCounts.performance} performance · ${purposeCounts.privacy} privacy · ${purposeCounts.ui} UI/UX.${osNote} Only Performance targets performance mechanisms; no specific performance guarantee.`;
  }
  if (els.openTweakAudit) {
    els.openTweakAudit.disabled = false;
    els.openTweakAudit.textContent = 'Open audit';
  }
}

function renderTweakAuditError() {
  if (els.tweakAuditTool) els.tweakAuditTool.dataset.state = 'error';
  if (els.tweakAuditBadge) {
    els.tweakAuditBadge.dataset.state = 'error';
    els.tweakAuditBadge.textContent = 'Unavailable';
  }
  if (els.tweakAuditStatus) {
    els.tweakAuditStatus.textContent = 'The audit could not be loaded. Open audit to retry.';
  }
  if (els.openTweakAudit) {
    els.openTweakAudit.disabled = false;
    els.openTweakAudit.textContent = 'Retry';
  }
}

function renderTweakAuditSummary() {
  if (!els.tweakAuditSummary || !state.tweakAudit) return;
  els.tweakAuditSummary.replaceChildren();
  for (const purpose of state.tweakAudit.purposes) {
    const card = document.createElement('div');
    card.className = 'tweak-audit-summary-card';
    card.dataset.purpose = purpose.id;

    const count = document.createElement('strong');
    count.textContent = String(purpose.count);
    const label = document.createElement('span');
    label.textContent = purpose.label;
    const detail = document.createElement('small');
    detail.textContent = purpose.description;
    const evidence = document.createElement('small');
    evidence.className = 'tweak-audit-summary-evidence';
    evidence.textContent = state.tweakAudit.groups
      .filter((group) => purpose.verdictCounts[group.id])
      .map((group) => `${purpose.verdictCounts[group.id]} ${group.short.toLowerCase()}`)
      .join(' · ');

    card.append(count, label, detail, evidence);
    els.tweakAuditSummary.append(card);
  }
}

function countTweakAuditItems(purpose, verdict) {
  return state.tweakAudit.items.filter(
    (item) =>
      (purpose === 'all' || item.purpose === purpose) &&
      (verdict === 'all' || item.verdict === verdict)
  ).length;
}

function renderTweakAuditFilters() {
  if (!state.tweakAudit) return;
  const purposeCounts = Object.fromEntries(
    TWEAK_AUDIT_PURPOSE_FILTERS.map((filter) => [
      filter.id,
      countTweakAuditItems(filter.id, state.tweakAuditVerdict),
    ])
  );
  const evidenceCounts = Object.fromEntries(
    TWEAK_AUDIT_EVIDENCE_FILTERS.map((filter) => [
      filter.id,
      countTweakAuditItems(state.tweakAuditPurpose, filter.id),
    ])
  );

  renderTweakAuditFilterSet(
    els.tweakAuditPurposeFilters,
    'purpose',
    TWEAK_AUDIT_PURPOSE_FILTERS,
    purposeCounts,
    state.tweakAuditPurpose
  );
  const visibleEvidenceFilters = TWEAK_AUDIT_EVIDENCE_FILTERS.filter(
    (filter) => filter.id === 'all' || evidenceCounts[filter.id] > 0
  );
  renderTweakAuditFilterSet(
    els.tweakAuditEvidenceFilters,
    'verdict',
    visibleEvidenceFilters,
    evidenceCounts,
    state.tweakAuditVerdict
  );
}

function renderTweakAuditFilterSet(container, kind, filters, counts, selected) {
  if (!container) return;
  container.replaceChildren();
  const className = kind === 'purpose' ? 'tweak-audit-purpose-filter' : 'tweak-audit-evidence-filter';

  for (const filter of filters) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `tweak-audit-filter ${className}`;
    button.dataset[kind] = filter.id;
    button.setAttribute('aria-pressed', String(selected === filter.id));

    const label = document.createElement('span');
    label.textContent = filter.label;
    const count = document.createElement('strong');
    count.textContent = String(counts[filter.id] || 0);
    button.append(label, count);
    container.append(button);
  }
}

function renderTweakAuditList() {
  if (!els.tweakAuditList || !state.tweakAudit) return;
  const groups = state.tweakAudit.purposes
    .filter(
      (purpose) => state.tweakAuditPurpose === 'all' || purpose.id === state.tweakAuditPurpose
    )
    .map((purpose) => ({
      purpose,
      items: state.tweakAudit.items.filter(
        (item) =>
          item.purpose === purpose.id &&
          (state.tweakAuditVerdict === 'all' || item.verdict === state.tweakAuditVerdict)
      ),
    }))
    .filter((group) => group.items.length > 0);

  els.tweakAuditList.replaceChildren();

  if (!groups.length) {
    const empty = document.createElement('p');
    empty.className = 'tweak-audit-empty';
    empty.textContent = 'No values match these filters.';
    els.tweakAuditList.append(empty);
    return;
  }

  for (const { purpose, items } of groups) {
    const intro = document.createElement('div');
    intro.className = 'tweak-audit-intro';
    intro.dataset.purpose = purpose.id;
    const title = document.createElement('strong');
    title.textContent = `${purpose.label} · ${items.length}${
      items.length === purpose.count ? '' : ` of ${purpose.count}`
    }`;
    const detail = document.createElement('span');
    detail.textContent = purpose.description;
    intro.append(title, detail);
    els.tweakAuditList.append(intro);

    for (const item of items) {
      const row = document.createElement('article');
      row.className = 'tweak-audit-row';
      row.dataset.verdict = item.verdict;
      row.dataset.purpose = item.purpose;

      const head = document.createElement('div');
      head.className = 'tweak-audit-row-head';
      const label = document.createElement('strong');
      label.textContent = item.label;
      const badge = document.createElement('span');
      badge.className = 'tweak-audit-badge';
      badge.dataset.verdict = item.verdict;
      badge.textContent = item.verdictLabel;
      head.append(label, badge);

      if (item.requiresAdmin) {
        const admin = document.createElement('span');
        admin.className = 'tweak-audit-admin';
        admin.textContent = 'Admin';
        head.append(admin);
      }

      const value = document.createElement('code');
      value.className = 'tweak-audit-value';
      value.textContent = `${item.name} = ${item.data}`;
      const path = document.createElement('small');
      path.className = 'tweak-audit-key';
      path.textContent = item.key;
      row.append(head, value, path);
      els.tweakAuditList.append(row);
    }
  }
}

function renderTweakAudit() {
  renderTweakAuditCard();
  renderTweakAuditSummary();
  renderTweakAuditFilters();
  renderTweakAuditList();
}

async function loadTweakAudit() {
  if (state.tweakAuditBusy) return;
  if (!api?.getTweakAudit) {
    renderTweakAuditError();
    return;
  }

  state.tweakAuditBusy = true;
  state.tweakAuditError = null;
  if (els.openTweakAudit) {
    els.openTweakAudit.disabled = true;
    els.openTweakAudit.textContent = 'Loading…';
  }

  try {
    const audit = await invoke(api.getTweakAudit);
    if (
      !audit ||
      !Array.isArray(audit.items) ||
      audit.items.length !== audit.total ||
      !Array.isArray(audit.purposes) ||
      audit.purposes.length !== 3
    ) {
      throw new Error('The tweak audit returned incomplete data.');
    }
    state.tweakAudit = audit;
    renderTweakAudit();
  } catch (error) {
    state.tweakAuditError = error.message;
    renderTweakAuditError();
    console.warn('Tweak audit:', error.message);
  } finally {
    state.tweakAuditBusy = false;
    if (els.openTweakAudit && !state.tweakAudit) els.openTweakAudit.disabled = false;
  }
}

async function openTweakAudit() {
  if (!els.tweakAuditDialog) return;
  if (!state.tweakAudit && !state.tweakAuditBusy) await loadTweakAudit();
  if (!state.tweakAudit) {
    showToast(state.tweakAuditError || 'The tweak audit is not available.', 'warn');
    return;
  }

  state.tweakAuditPurpose = 'all';
  state.tweakAuditVerdict = 'all';
  renderTweakAudit();
  if (!els.tweakAuditDialog.open) els.tweakAuditDialog.showModal();
  els.tweakAuditClose.focus();
}

function closeTweakAudit() {
  if (els.tweakAuditDialog?.open) els.tweakAuditDialog.close();
}

function setTweakAuditPurpose(purpose) {
  if (!state.tweakAudit) return;
  state.tweakAuditPurpose = TWEAK_AUDIT_PURPOSE_FILTERS.some((entry) => entry.id === purpose)
    ? purpose
    : 'all';
  renderTweakAuditFilters();
  renderTweakAuditList();
  els.tweakAuditPurposeFilters
    ?.querySelector(`button[data-purpose="${state.tweakAuditPurpose}"]`)
    ?.focus();
}

function setTweakAuditVerdict(verdict) {
  if (!state.tweakAudit) return;
  state.tweakAuditVerdict = TWEAK_AUDIT_EVIDENCE_FILTERS.some((entry) => entry.id === verdict)
    ? verdict
    : 'all';
  renderTweakAuditFilters();
  renderTweakAuditList();
  els.tweakAuditEvidenceFilters
    ?.querySelector(`button[data-verdict="${state.tweakAuditVerdict}"]`)
    ?.focus();
}

async function optimizeNetwork() {
  if (!api || !els.networkOptimizeBtn || state.networkBusy) return;

  state.networkBusy = true;
  const label = els.networkOptimizeBtn.querySelector('strong');
  const previousLabel = label ? label.textContent : '';
  els.networkOptimizeBtn.disabled = true;
  els.networkOptimizeBtn.classList.add('is-busy');
  if (els.networkTweaksRestore) els.networkTweaksRestore.disabled = true;
  if (label) label.textContent = 'Optimizing…';
  els.networkStatus.textContent = 'Applying DNS, TCP and adapter settings…';

  try {
    const result = await invoke(api.optimizeNetwork);

    if (result.simulated) {
      addLog({
        status: 'info',
        title: 'Network tuning simulated',
        detail: 'Test mode enabled: no network settings were changed.',
      });
      showToast('Network tuning simulated (test mode).', 'warn');
      els.networkStatus.textContent = 'Test mode: no network settings were changed.';
      return;
    }

    const steps = Array.isArray(result.steps) ? result.steps : [];
    for (const step of steps) {
      addLog({
        status: step.status || 'info',
        title: step.title || 'Network',
        detail: step.detail || '',
      });
    }

    const dnsFlushed = steps.some((step) => step.id === 'network-dns' && step.status === 'ok');
    const warnings = steps.filter((step) => step.status === 'warn' || step.status === 'error').length;
    const restoreNote = result.backup?.available ? ' Restore is available in the adapter audit.' : '';
    els.networkStatus.textContent = result.limited
      ? dnsFlushed
        ? 'DNS flushed. Elevate to apply the TCP and adapter tweaks.'
        : 'Network tuning needs attention. Elevate and try again.'
      : warnings
        ? 'Network tuning finished with warnings. Check the log for details.'
        : `DNS flushed, TCP autotuning verified and active adapters kept awake.${restoreNote}`;
    showToast(
      result.limited
        ? 'Network tuned partially. Elevate for all tweaks.'
        : warnings
          ? 'Network tuning finished with warnings.'
          : 'Network optimized.',
      result.limited || warnings ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not optimize the network', detail: error.message });
    showToast(error.message, 'error');
    els.networkStatus.textContent = 'Network optimization did not finish.';
  } finally {
    state.networkBusy = false;
    els.networkOptimizeBtn.disabled = false;
    els.networkOptimizeBtn.classList.remove('is-busy');
    if (label) label.textContent = previousLabel;
    await loadNetworkAudit();
  }
}

async function restoreNetworkTuneUp() {
  if (!api?.restoreNetworkTweaks || state.networkBusy) return;
  const confirmed = window.confirm(
    'Restore the previous network tune-up settings?\n\nThe TCP autotuning level, receive-side scaling and adapter power saving values saved before the last tune-up will be written back.'
  );
  if (!confirmed) return;

  state.networkBusy = true;
  if (els.networkTweaksRestore) els.networkTweaksRestore.disabled = true;
  try {
    const result = await invoke(api.restoreNetworkTweaks);
    const failed = Array.isArray(result.failed) ? result.failed : [];
    addLog({
      status: failed.length ? 'warn' : 'ok',
      title: 'Network tune-up restored',
      detail: `${result.restored} network setting${result.restored === 1 ? '' : 's'} restored.${
        failed.length ? ` ${failed.length} could not be restored: ${failed.join(', ')}.` : ''
      }`,
    });
    showToast(
      failed.length ? 'Some network settings could not be restored.' : 'Network settings restored.',
      failed.length ? 'warn' : 'ok'
    );
    els.networkStatus.textContent = failed.length
      ? 'Network restore finished with warnings. Check the log for details.'
      : 'Previous network settings restored.';
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore network settings', detail: error.message });
    showToast(error.message, 'error');
    els.networkStatus.textContent = 'Network restore did not finish.';
  } finally {
    state.networkBusy = false;
    await loadNetworkAudit();
  }
}

function latencyDeltaText(previous, current) {
  const previousInternet = previous?.targets?.find((target) => target.id === 'internet');
  const currentInternet = current?.targets?.find((target) => target.id === 'internet');
  if (!previousInternet?.received || !currentInternet?.received) return '';

  const signed = (value) => `${value > 0 ? '+' : ''}${Math.round(value)}`;
  const parts = [];
  if (Number.isFinite(previousInternet.avg) && Number.isFinite(currentInternet.avg)) {
    parts.push(`${signed(currentInternet.avg - previousInternet.avg)} ms internet`);
  }
  if (Number.isFinite(previousInternet.jitter) && Number.isFinite(currentInternet.jitter)) {
    parts.push(`${signed(currentInternet.jitter - previousInternet.jitter)} ms jitter`);
  }
  if (
    Number.isFinite(previousInternet.lossPercent) &&
    Number.isFinite(currentInternet.lossPercent)
  ) {
    parts.push(`${signed(currentInternet.lossPercent - previousInternet.lossPercent)}% loss`);
  }
  return parts.join(' · ');
}

function renderNetworkAudit(result) {
  if (!els.networkAudit || !els.networkAuditGrid) return;

  if (!result) {
    els.networkAudit.dataset.state = 'error';
    if (els.networkAuditTitle) els.networkAuditTitle.textContent = 'Network audit unavailable';
    if (els.networkAuditHint) els.networkAuditHint.textContent = 'The audit did not return any data.';
    return;
  }

  const items = Array.isArray(result.items) ? result.items : [];
  const backup = result.backup || { available: false };
  const tweaksBackup = result.tweaksBackup || { available: false };
  const admin = state.info?.isAdmin === true;

  els.networkAudit.dataset.state = result.available ? 'ready' : 'empty';
  if (els.networkAuditTitle) {
    els.networkAuditTitle.textContent = result.available
      ? `${result.adapter?.name || 'Active adapter'} · ${result.adapter?.linkSpeed || 'link speed unknown'}`
      : 'No active adapter detected';
  }

  els.networkAuditGrid.textContent = '';
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'latency-empty';
    empty.textContent = result.available
      ? 'Windows did not expose adapter details.'
      : 'No default IPv4 route was found. Connect to a network and refresh.';
    els.networkAuditGrid.append(empty);
  } else {
    for (const item of items) {
      const tile = document.createElement('div');
      tile.className = 'network-tile';
      if (item.state) tile.dataset.state = item.state;
      const label = document.createElement('span');
      label.textContent = item.title || 'Network';
      const value = document.createElement('strong');
      value.textContent = item.value || '—';
      const detail = document.createElement('small');
      detail.textContent = item.detail || '';
      tile.append(label, value, detail);
      els.networkAuditGrid.append(tile);
    }
  }

  if (els.tcpApply) {
    els.tcpApply.disabled = state.tcpBusy || !admin || backup.available || !result.available;
    els.tcpApply.title = admin
      ? 'Set Nagle off and Initial RTO 300 ms on the active adapter. A backup is saved first.'
      : 'Click Elevate to change TCP settings.';
  }
  if (els.tcpRestore) {
    els.tcpRestore.disabled = state.tcpBusy || !admin || !backup.available;
    els.tcpRestore.title = backup.available
      ? 'Write the saved TCP values back.'
      : 'No TCP backup is saved.';
  }
  if (els.networkTweaksRestore) {
    els.networkTweaksRestore.disabled = state.networkBusy || !admin || !tweaksBackup.available;
    els.networkTweaksRestore.title = tweaksBackup.available
      ? 'Write the previous TCP and adapter settings back.'
      : 'No network tune-up backup is saved.';
  }
  if (els.tcpToolStatus) {
    els.tcpToolStatus.textContent = !admin
      ? 'Requires administrator rights. The one-click mode applies the safe steps and skips TCP.'
      : backup.available
        ? 'A TCP backup is ready. Restore writes the previous Windows values back.'
        : 'The one-click mode applies this automatically. Apply lets you run it alone.';
  }
  if (els.tcpBadge) {
    els.tcpBadge.textContent = backup.available ? 'Backup ready' : admin ? 'Optional' : 'Admin';
    els.tcpBadge.dataset.state = backup.available ? 'ready' : admin ? 'empty' : 'warn';
  }
  if (els.networkAuditHint) {
    if (!result.available) {
      els.networkAuditHint.textContent = 'No active adapter was found. The audit is read-only.';
    } else if (!admin) {
      els.networkAuditHint.textContent =
        'The audit is read-only. Administrator rights are required to apply the TCP profile.';
    } else if (backup.available) {
      els.networkAuditHint.textContent =
        'A TCP backup is saved. Restore it to return to the saved Windows values.';
    } else {
      els.networkAuditHint.textContent =
        'Apply sets Nagle off and Initial RTO 300 ms on the active adapter. It affects TCP only; most real-time apps use UDP. Restart the app after applying. NIC driver features stay untouched.';
    }
  }
}

async function loadNetworkAudit() {
  if (!api?.getNetworkAudit || !els.networkAudit || state.networkAuditBusy) return;
  state.networkAuditBusy = true;
  els.networkAudit.dataset.state = 'loading';
  if (els.networkAuditTitle) els.networkAuditTitle.textContent = 'Reading the active adapter…';
  if (els.networkAuditGrid) {
    els.networkAuditGrid.innerHTML =
      '<div class="latency-empty"><span class="spinner" aria-hidden="true"></span> Reading adapter, driver and TCP values…</div>';
  }
  if (els.networkAuditHint) {
    els.networkAuditHint.textContent = 'Read-only audit. Nothing is changed.';
  }

  try {
    const result = await invoke(api.getNetworkAudit);
    state.networkAudit = result;
    renderNetworkAudit(result);
  } catch (error) {
    state.networkAudit = null;
    els.networkAudit.dataset.state = 'error';
    if (els.networkAuditTitle) els.networkAuditTitle.textContent = 'Network audit unavailable';
    if (els.networkAuditGrid) {
      els.networkAuditGrid.innerHTML = '';
      const empty = document.createElement('div');
      empty.className = 'latency-empty';
      empty.textContent = error.message;
      els.networkAuditGrid.append(empty);
    }
    if (els.networkAuditHint) els.networkAuditHint.textContent = error.message;
    if (els.tcpApply) els.tcpApply.disabled = true;
    if (els.tcpRestore) els.tcpRestore.disabled = true;
    if (els.networkTweaksRestore) els.networkTweaksRestore.disabled = true;
  } finally {
    state.networkAuditBusy = false;
    if (state.networkAudit) renderNetworkAudit(state.networkAudit);
  }
}

async function applyTcpLatencyProfile() {
  if (!api?.applyTcpProfile || state.tcpBusy) return;
  const confirmed = window.confirm(
    'Apply the TCP low-latency profile?\n\nNagle is disabled and Initial RTO is set to 300 ms on the active adapter. The previous values are saved first. This affects TCP only; most real-time apps use UDP. Restart the app after applying.'
  );
  if (!confirmed) return;

  state.tcpBusy = true;
  renderNetworkAudit(state.networkAudit);
  try {
    const result = await invoke(api.applyTcpProfile);
    const changed = Array.isArray(result.changed) ? result.changed.length : 0;
    const failed = Array.isArray(result.failed) ? result.failed.length : 0;
    addLog({
      status: failed ? 'warn' : 'ok',
      title: 'TCP low-latency profile',
      detail: changed
        ? `${changed} TCP value${changed === 1 ? '' : 's'} applied.${failed ? ` ${failed} failed.` : ''}`
        : 'No TCP values changed.',
      meta: result.interfaceGuid ? `Adapter ${result.interfaceGuid}` : '',
    });
    showToast(
      failed ? 'TCP profile applied with warnings.' : 'TCP profile applied.',
      failed ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not apply the TCP profile', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.tcpBusy = false;
    await loadNetworkAudit();
  }
}

async function restoreTcpLatencyProfile() {
  if (!api?.restoreTcpProfile || state.tcpBusy) return;
  const confirmed = window.confirm(
    'Restore the saved TCP values?\n\nThe Nagle and Initial RTO values saved before the first application will be written back.'
  );
  if (!confirmed) return;

  state.tcpBusy = true;
  renderNetworkAudit(state.networkAudit);
  try {
    const result = await invoke(api.restoreTcpProfile);
    const failed = Array.isArray(result.failed) ? result.failed.length : 0;
    addLog({
      status: failed ? 'warn' : 'ok',
      title: 'TCP profile restored',
      detail: `${result.restored} TCP value${result.restored === 1 ? '' : 's'} restored.${
        failed ? ` ${failed} could not be restored.` : ''
      }`,
    });
    showToast(
      failed ? 'Some TCP values could not be restored.' : 'TCP values restored.',
      failed ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore TCP settings', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.tcpBusy = false;
    await loadNetworkAudit();
  }
}

function renderDnsResults() {
  if (!els.dnsResults) return;
  const result = state.dnsResult;
  const backup = state.dnsBackup;
  const admin = state.info?.isAdmin === true;
  const providers = Array.isArray(result?.providers) ? result.providers : [];
  const recommended = result?.recommended || null;

  if (els.dnsTool) els.dnsTool.dataset.state = state.dnsBusy ? 'loading' : 'ready';
  els.dnsResults.textContent = '';
  if (!providers.length && !backup?.available) {
    const empty = document.createElement('div');
    empty.className = 'latency-empty';
    empty.textContent =
      'Run a benchmark to compare resolvers. DNS affects name resolution, not real-time UDP latency.';
    els.dnsResults.append(empty);
  } else {
    if (backup?.available) {
      const tile = document.createElement('div');
      tile.className = 'network-tile';
      tile.dataset.state = 'info';
      const label = document.createElement('span');
      label.textContent = 'Saved DNS';
      const value = document.createElement('strong');
      value.textContent = backup.servers?.length ? backup.servers.join(', ') : 'Automatic';
      const detail = document.createElement('small');
      detail.textContent = `Adapter ${backup.adapter || 'active'} · restore available`;
      tile.append(label, value, detail);
      els.dnsResults.append(tile);
    }

    for (const provider of providers) {
      const tile = document.createElement('div');
      tile.className = 'network-tile';
      const fastest = recommended?.id === provider.id;
      tile.dataset.state = fastest ? 'ok' : 'info';
      const label = document.createElement('span');
      label.textContent = fastest ? `${provider.name} · fastest` : provider.name;
      const value = document.createElement('strong');
      value.textContent = provider.ok ? `${provider.averageMs} ms` : 'Unavailable';
      const detail = document.createElement('small');
      detail.textContent = `${provider.servers.join(', ')} · ${provider.samples} sample${
        provider.samples === 1 ? '' : 's'
      }`;
      tile.append(label, value, detail);
      els.dnsResults.append(tile);
    }
  }

  if (els.dnsBenchmark) {
    els.dnsBenchmark.disabled = state.dnsBusy;
    els.dnsBenchmark.textContent = state.dnsBusy ? 'Benchmarking…' : 'Benchmark';
  }
  if (els.dnsApply) {
    els.dnsApply.disabled = state.dnsBusy || !admin || !recommended || Boolean(backup?.available);
    els.dnsApply.title = !admin
      ? 'Click Elevate to apply a DNS resolver.'
      : backup?.available
        ? 'Restore the saved DNS before applying another resolver.'
        : recommended
          ? `Apply ${recommended.name} and save the current DNS first.`
          : 'Run the benchmark first.';
  }
  if (els.dnsRestore) {
    els.dnsRestore.disabled = state.dnsBusy || !admin || !backup?.available;
    els.dnsRestore.title = backup?.available
      ? 'Restore the DNS addresses saved before applying a resolver.'
      : 'No DNS backup is saved.';
  }
  if (els.dnsBadge) {
    els.dnsBadge.textContent = backup?.available ? 'Backup ready' : result ? 'Benchmarked' : 'New';
    els.dnsBadge.dataset.state = backup?.available || result ? 'ready' : 'empty';
  }
  if (els.dnsStatus) {
    els.dnsStatus.textContent = state.dnsBusy
      ? 'Measuring resolver response times…'
      : !admin
        ? 'Benchmark works without admin. Applying or restoring DNS requires administrator rights.'
        : backup?.available
          ? 'A DNS backup is ready. Restore it before applying another resolver.'
          : recommended
            ? `Fastest: ${recommended.name} · ${recommended.averageMs} ms. DNS affects name resolution, not real-time UDP latency.`
            : 'Benchmark Cloudflare, Google, Quad9, OpenDNS and AdGuard. Applying saves the current DNS first.';
  }
}

async function loadDnsState() {
  if (!api?.getDnsState) return;
  try {
    const result = await invoke(api.getDnsState);
    state.dnsBackup = result?.backup?.available ? result.backup : null;
  } catch (error) {
    console.warn('Could not read the DNS backup:', error);
    state.dnsBackup = null;
  }
  renderDnsResults();
}

async function benchmarkDnsResolvers() {
  if (!api?.benchmarkDns || state.dnsBusy) return;
  state.dnsBusy = true;
  renderDnsResults();
  try {
    const result = await invoke(api.benchmarkDns);
    state.dnsResult = result;
    const fastest = result?.recommended;
    addLog({
      status: fastest ? 'ok' : 'warn',
      title: 'DNS resolver benchmark',
      detail: fastest
        ? `${fastest.name} answered fastest at ${fastest.averageMs} ms. No DNS change was made.`
        : 'No resolver returned a usable sample. No DNS change was made.',
    });
    showToast(
      fastest ? `${fastest.name} is the fastest resolver.` : 'No DNS sample was usable.',
      fastest ? 'ok' : 'warn'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'DNS benchmark failed', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.dnsBusy = false;
    renderDnsResults();
  }
}

async function applyFastestDns() {
  if (!api?.applyDns || state.dnsBusy) return;
  const provider = state.dnsResult?.recommended;
  if (!provider) {
    showToast('Run the DNS benchmark first.', 'warn');
    return;
  }

  const confirmed = window.confirm(
    `Apply ${provider.name} DNS?\n\nServers: ${provider.servers.join(', ')}\n\nThe current DNS addresses are saved first and can be restored from this card.`
  );
  if (!confirmed) return;

  state.dnsBusy = true;
  renderDnsResults();
  try {
    const result = await invoke(api.applyDns, provider.id);
    state.dnsBackup = result?.backup?.available ? result.backup : null;
    addLog({
      status: 'ok',
      title: 'DNS resolver applied',
      detail: `${provider.name} is now set on ${result?.adapter || 'the active adapter'}.`,
    });
    showToast(`${provider.name} DNS applied.`, 'ok');
    await loadNetworkAudit();
  } catch (error) {
    addLog({ status: 'error', title: 'Could not apply DNS', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.dnsBusy = false;
    renderDnsResults();
  }
}

async function restoreDnsSettings() {
  if (!api?.restoreDns || state.dnsBusy || !state.dnsBackup?.available) return;
  const confirmed = window.confirm('Restore the DNS addresses saved before applying a resolver?');
  if (!confirmed) return;

  state.dnsBusy = true;
  renderDnsResults();
  try {
    const result = await invoke(api.restoreDns);
    state.dnsBackup = null;
    addLog({
      status: 'ok',
      title: 'DNS restored',
      detail: `Previous DNS restored on ${result?.adapter || 'the active adapter'}.`,
    });
    showToast('Previous DNS restored.', 'ok');
    await loadNetworkAudit();
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore DNS', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.dnsBusy = false;
    renderDnsResults();
  }
}

function renderStorage() {
  if (!els.storageResults) return;
  const volumes = Array.isArray(state.storageVolumes) ? state.storageVolumes : [];
  const admin = state.info?.isAdmin === true;
  const ssds = volumes.filter((volume) => volume.ssd);
  const healthWarnings = volumes.filter((volume) =>
    /warning|unhealthy|degraded|failed/i.test(`${volume.health} ${volume.operationalStatus}`)
  );
  const error = typeof state.storageError === 'string' ? state.storageError : '';
  const checkedAt = state.storageCheckedAt ? new Date(state.storageCheckedAt) : null;
  const checkedLabel =
    checkedAt && !Number.isNaN(checkedAt.getTime())
      ? `Last scan ${checkedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
      : '';

  if (els.storageTool) {
    els.storageTool.dataset.state = state.storageBusy ? 'loading' : error ? 'error' : 'ready';
  }
  els.storageResults.setAttribute('aria-busy', String(state.storageBusy));
  els.storageResults.textContent = '';
  if (!volumes.length) {
    const empty = document.createElement('div');
    empty.className = 'latency-empty';
    empty.textContent = state.storageBusy
      ? 'Scanning fixed volumes…'
      : error || 'No fixed volumes were returned.';
    els.storageResults.append(empty);
  } else {
    for (const volume of volumes) {
      const tile = document.createElement('div');
      tile.className = 'network-tile';
      const unhealthy = /warning|unhealthy|degraded|failed/i.test(
        `${volume.health} ${volume.operationalStatus}`
      );
      tile.dataset.state = unhealthy ? 'warn' : volume.ssd ? 'ok' : 'info';
      const label = document.createElement('span');
      label.textContent = `${volume.letter}: ${volume.label}`;
      const value = document.createElement('strong');
      value.textContent = `${volume.media || 'Unknown'} · ${formatBytes(volume.free)} free`;
      const detail = document.createElement('small');
      const ioErrors = (Number(volume.readErrors) || 0) + (Number(volume.writeErrors) || 0);
      const health = [
        volume.health || 'Health not reported',
        volume.operationalStatus && volume.operationalStatus !== 'OK'
          ? volume.operationalStatus
          : '',
        volume.temperatureC !== null && volume.temperatureC !== undefined
          ? `${volume.temperatureC}°C`
          : '',
        volume.wearPercent !== null && volume.wearPercent !== undefined
          ? `wear ${volume.wearPercent}%`
          : '',
        ioErrors ? `${ioErrors} I/O errors` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      detail.textContent = `${volume.fileSystem || 'Unknown FS'} · ${formatBytes(
        volume.size
      )} total${volume.bus ? ` · ${volume.bus}` : ''}${volume.ssd ? ' · ReTrim supported' : ''} · ${health}`;
      detail.title = `${health}${
        volume.powerOnHours !== null && volume.powerOnHours !== undefined
          ? ` · ${volume.powerOnHours} power-on hours`
          : ''
      }`;
      tile.append(label, value, detail);
      els.storageResults.append(tile);
    }
  }

  if (els.storageRefresh) {
    els.storageRefresh.disabled = state.storageBusy;
    els.storageRefresh.textContent = state.storageBusy
      ? 'Scanning…'
      : error
        ? 'Retry scan'
        : 'Scan drives';
  }
  if (els.storageTrim) {
    els.storageTrim.disabled = state.storageBusy || Boolean(error) || !admin || !ssds.length;
    els.storageTrim.title = error
      ? 'Retry the storage scan before running TRIM.'
      : !admin
        ? 'Click Elevate to run SSD TRIM.'
        : ssds.length
          ? `Run Windows ReTrim on ${ssds.map((volume) => `${volume.letter}:`).join(', ')}.`
          : 'No SSD was detected. HDDs are left untouched.';
  }
  if (els.storageBadge) {
    els.storageBadge.textContent = state.storageBusy
      ? 'Scanning'
      : error
        ? 'Unavailable'
        : healthWarnings.length
          ? `${healthWarnings.length} health warn`
          : ssds.length
            ? `${ssds.length} SSD`
            : 'No SSD';
    els.storageBadge.dataset.state = state.storageBusy
      ? 'empty'
      : error
        ? 'error'
        : healthWarnings.length
          ? 'warn'
          : ssds.length
            ? 'ready'
            : 'info';
  }
  if (els.storageStatus) {
    let status;
    if (state.storageBusy) {
      status = 'Reading fixed volumes, media type and health counters…';
    } else if (error) {
      status = `Could not read storage: ${error}`;
    } else if (healthWarnings.length) {
      status =
        'Windows reports a storage health warning. Back up important files and check the drive before running maintenance.';
    } else if (!admin) {
      status = 'Scan works without admin. Running TRIM requires administrator rights.';
    } else if (!ssds.length) {
      status = 'No SSD detected. HDDs are left untouched.';
    } else {
      status =
        'Windows ReTrim is storage maintenance, not a speed boost. Close heavy apps before running it.';
    }
    els.storageStatus.textContent = checkedLabel && !state.storageBusy && !error
      ? `${status} ${checkedLabel}`
      : status;
  }
}

async function loadStorageState() {
  if (!api?.getStorageState) return;
  state.storageBusy = true;
  state.storageError = null;
  renderStorage();
  try {
    const result = await invoke(api.getStorageState);
    state.storageVolumes = Array.isArray(result?.volumes) ? result.volumes : [];
    state.storageCheckedAt = typeof result?.checkedAt === 'string' ? result.checkedAt : null;
  } catch (error) {
    console.warn('Could not read storage volumes:', error);
    state.storageVolumes = [];
    state.storageCheckedAt = null;
    state.storageError = error.message || 'Windows did not return the storage list.';
  } finally {
    state.storageBusy = false;
    renderStorage();
  }
}

async function trimSsdVolumes() {
  if (!api?.trimStorage || state.storageBusy) return;
  const ssds = state.storageVolumes.filter((volume) => volume.ssd);
  if (!ssds.length) return;

  const confirmed = window.confirm(
    `Run Windows ReTrim on ${ssds.map((volume) => `${volume.letter}:`).join(', ')}?\n\nThis is storage maintenance, not a speed boost. It can take a few minutes and needs administrator rights.`
  );
  if (!confirmed) return;

  state.storageBusy = true;
  renderStorage();
  try {
    const result = await invoke(api.trimStorage);
    const trimmed = Array.isArray(result?.trimmed) ? result.trimmed : [];
    const failed = Array.isArray(result?.failed) ? result.failed : [];
    addLog({
      status: failed.length ? 'warn' : 'ok',
      title: 'SSD TRIM',
      detail: trimmed.length
        ? `ReTrim completed on ${trimmed.map((letter) => `${letter}:`).join(', ')}.${
            failed.length ? ` ${failed.length} failed.` : ''
          }`
        : 'No SSD was trimmed.',
    });
    showToast(
      trimmed.length ? 'SSD TRIM completed.' : 'No SSD was trimmed.',
      failed.length ? 'warn' : 'ok'
    );
    await loadStorageState();
  } catch (error) {
    addLog({ status: 'error', title: 'Could not run SSD TRIM', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.storageBusy = false;
    renderStorage();
  }
}

function renderPowerThrottlingState(result) {
  if (!els.powerThrottlingValues) return;
  const available = result?.available === true;
  const admin = state.info?.isAdmin === true;
  const current = result?.current || { exists: false, data: null, active: false };
  const backup = result?.backup || { available: false };
  const active = current.active === true;
  const unmanagedActive = active && !backup.available;
  const key = result?.target?.key || 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling';

  els.powerThrottlingValues.textContent = '';
  if (!available) {
    const empty = document.createElement('div');
    empty.className = 'latency-empty';
    empty.textContent = 'The power-throttling state could not be read.';
    els.powerThrottlingValues.append(empty);
  } else {
    const currentTile = document.createElement('div');
    currentTile.className = 'network-tile';
    currentTile.dataset.state = active ? 'info' : 'ok';
    const currentLabel = document.createElement('span');
    currentLabel.textContent = 'PowerThrottlingOff';
    const currentValue = document.createElement('strong');
    currentValue.textContent = !current.exists
      ? 'Not configured'
      : `${current.data} · ${active ? 'power throttling off' : 'Windows managed'}`;
    const currentDetail = document.createElement('small');
    currentDetail.textContent = key;
    currentTile.append(currentLabel, currentValue, currentDetail);

    const backupTile = document.createElement('div');
    backupTile.className = 'network-tile';
    backupTile.dataset.state = backup.available ? 'ok' : 'info';
    const backupLabel = document.createElement('span');
    backupLabel.textContent = 'Backup';
    const backupValue = document.createElement('strong');
    backupValue.textContent = backup.available ? 'Restore available' : 'No backup';
    const backupDetail = document.createElement('small');
    backupDetail.textContent = backup.available
      ? `Previous: ${backup.exists ? backup.data : 'not set'}`
      : unmanagedActive
        ? 'No backup from this card; the value was already set.'
        : 'The current value is saved before enabling.';
    backupTile.append(backupLabel, backupValue, backupDetail);

    els.powerThrottlingValues.append(currentTile, backupTile);
  }

  if (els.powerThrottlingApply) {
    els.powerThrottlingApply.disabled =
      state.powerThrottlingBusy || !admin || !available || backup.available || active;
    els.powerThrottlingApply.title = !admin
      ? 'Click Elevate to enable the experimental power-throttling policy.'
      : active
        ? 'Power throttling is already disabled system-wide.'
        : backup.available
          ? 'Restore the saved value before enabling again.'
          : 'Enable PowerThrottlingOff=1. The current value is saved first.';
  }
  if (els.powerThrottlingRestore) {
    els.powerThrottlingRestore.disabled = state.powerThrottlingBusy || !admin || !backup.available;
    els.powerThrottlingRestore.title = backup.available
      ? 'Restore the registry value saved before enabling.'
      : 'No experimental power-throttling backup is saved.';
  }
  if (els.powerThrottlingBadge) {
    els.powerThrottlingBadge.textContent = !available
      ? 'Unavailable'
      : backup.available
        ? 'Backup ready'
        : unmanagedActive
          ? 'Already active'
          : active
            ? 'Active'
            : admin
              ? 'Experimental'
              : 'Admin';
    els.powerThrottlingBadge.dataset.state = !available
      ? 'warn'
      : backup.available
        ? 'ready'
        : unmanagedActive
          ? 'warn'
          : active
            ? 'ready'
            : admin
              ? 'empty'
              : 'warn';
  }
  if (els.powerThrottlingStatus) {
    els.powerThrottlingStatus.textContent = !available
      ? 'The experimental power-throttling state could not be read.'
      : !admin
        ? 'Requires administrator rights. Read-only until you elevate.'
        : backup.available
          ? 'A backup is ready. Restore writes the previous value back.'
          : unmanagedActive
            ? 'Power throttling is already disabled system-wide, but Ezuryseth has no backup from this card. It was not changed by this card; no restore is available.'
            : active
              ? 'Power throttling is disabled system-wide. Restore to return to the saved value.'
              : 'Off by default. Opt-in only. This documented policy can increase power use and heat; it is not a performance guarantee.';
  }
  if (els.powerThrottlingTool) {
    els.powerThrottlingTool.dataset.state = available ? 'ready' : 'error';
  }
}

async function loadPowerThrottlingState() {
  if (!api?.getPowerThrottlingState || !els.powerThrottlingValues || state.powerThrottlingBusy) {
    return;
  }
  state.powerThrottlingBusy = true;
  if (els.powerThrottlingTool) els.powerThrottlingTool.dataset.state = 'loading';
  if (els.powerThrottlingBadge) {
    els.powerThrottlingBadge.textContent = 'Loading';
    els.powerThrottlingBadge.dataset.state = 'empty';
  }
  if (els.powerThrottlingStatus) {
    els.powerThrottlingStatus.textContent = 'Reading the experimental power-throttling state…';
  }
  if (els.powerThrottlingApply) els.powerThrottlingApply.disabled = true;
  if (els.powerThrottlingRestore) els.powerThrottlingRestore.disabled = true;
  if (els.powerThrottlingValues) {
    els.powerThrottlingValues.innerHTML =
      '<div class="latency-empty"><span class="spinner" aria-hidden="true"></span> Reading the experimental power-throttling state…</div>';
  }

  try {
    state.powerThrottling = await invoke(api.getPowerThrottlingState);
    renderPowerThrottlingState(state.powerThrottling);
  } catch (error) {
    state.powerThrottling = null;
    if (els.powerThrottlingTool) els.powerThrottlingTool.dataset.state = 'error';
    if (els.powerThrottlingBadge) {
      els.powerThrottlingBadge.textContent = 'Unavailable';
      els.powerThrottlingBadge.dataset.state = 'warn';
    }
    if (els.powerThrottlingStatus) els.powerThrottlingStatus.textContent = error.message;
    if (els.powerThrottlingValues) {
      els.powerThrottlingValues.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'latency-empty';
      empty.textContent = error.message;
      els.powerThrottlingValues.append(empty);
    }
  } finally {
    state.powerThrottlingBusy = false;
    if (state.powerThrottling) renderPowerThrottlingState(state.powerThrottling);
  }
}

async function applyPowerThrottlingProfile() {
  if (!api?.applyPowerThrottling || state.powerThrottlingBusy) return;
  const confirmed = window.confirm(
    'Enable the experimental power-throttling policy?\n\nIt writes PowerThrottlingOff=1 to the documented machine key and saves the current value first. This is global, may increase power use and heat, and is not part of Optimize. No performance guarantee.'
  );
  if (!confirmed) return;

  state.powerThrottlingBusy = true;
  renderPowerThrottlingState(state.powerThrottling);
  try {
    await invoke(api.applyPowerThrottling);
    addLog({
      status: 'ok',
      title: 'Experimental power throttling enabled',
      detail: 'PowerThrottlingOff=1 was written to the documented policy key. A backup is ready for restore.',
      meta: 'Advanced · experimental',
    });
    showToast('Experimental power throttling enabled.', 'ok');
  } catch (error) {
    addLog({ status: 'error', title: 'Could not enable power throttling', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.powerThrottlingBusy = false;
    await loadPowerThrottlingState();
  }
}

async function restorePowerThrottlingProfile() {
  if (!api?.restorePowerThrottling || state.powerThrottlingBusy) return;
  const confirmed = window.confirm(
    'Restore the saved power-throttling value?\n\nThe registry value captured before enabling will be written back.'
  );
  if (!confirmed) return;

  state.powerThrottlingBusy = true;
  renderPowerThrottlingState(state.powerThrottling);
  try {
    const result = await invoke(api.restorePowerThrottling);
    addLog({
      status: 'ok',
      title: 'Experimental power throttling restored',
      detail: result.removed
        ? 'The value was absent before enabling and has been removed again.'
        : 'The previous registry value was restored.',
      meta: 'Advanced · experimental',
    });
    showToast('Experimental power throttling restored.', 'ok');
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore power throttling', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.powerThrottlingBusy = false;
    await loadPowerThrottlingState();
  }
}

function renderUltimatePerformanceState(result) {
  if (!els.ultimatePerformanceValues) return;
  const available = result?.available === true;
  const admin = state.info?.isAdmin === true;
  const active = result?.active || null;
  const ultimate = result?.ultimate || null;
  const backup = result?.backup || { available: false };
  const isActive = result?.isActive === true;
  const unmanagedActive = isActive && !backup.available;

  els.ultimatePerformanceValues.textContent = '';
  if (!available) {
    const empty = document.createElement('div');
    empty.className = 'latency-empty';
    empty.textContent = 'The Ultimate Performance state could not be read.';
    els.ultimatePerformanceValues.append(empty);
  } else {
    const activeTile = document.createElement('div');
    activeTile.className = 'network-tile';
    activeTile.dataset.state = isActive ? 'ready' : 'info';
    const activeLabel = document.createElement('span');
    activeLabel.textContent = 'Active plan';
    const activeValue = document.createElement('strong');
    activeValue.textContent = active ? active.name || 'Unnamed plan' : 'Unknown';
    const activeDetail = document.createElement('small');
    activeDetail.textContent = active
      ? `${active.guid}${isActive ? ' · Ultimate Performance is active' : ''}`
      : 'Windows did not return a plan.';
    activeTile.append(activeLabel, activeValue, activeDetail);

    const ultimateTile = document.createElement('div');
    ultimateTile.className = 'network-tile';
    ultimateTile.dataset.state = ultimate ? 'ok' : 'info';
    const ultimateLabel = document.createElement('span');
    ultimateLabel.textContent = 'Ultimate Performance';
    const ultimateValue = document.createElement('strong');
    ultimateValue.textContent = ultimate ? ultimate.name || 'Detected' : 'Not detected';
    const ultimateDetail = document.createElement('small');
    ultimateDetail.textContent = ultimate
      ? ultimate.guid
      : 'Enable to add it from the Windows template.';
    ultimateTile.append(ultimateLabel, ultimateValue, ultimateDetail);

    const backupTile = document.createElement('div');
    backupTile.className = 'network-tile';
    backupTile.dataset.state = backup.available ? 'ok' : 'info';
    const backupLabel = document.createElement('span');
    backupLabel.textContent = 'Backup';
    const backupValue = document.createElement('strong');
    backupValue.textContent = backup.available ? 'Restore available' : 'No backup';
    const backupDetail = document.createElement('small');
    backupDetail.textContent = backup.available
      ? `Previous: ${backup.previous.name || backup.previous.guid}`
      : unmanagedActive
        ? 'No backup from this card; the plan was already active.'
        : 'The active plan is saved before switching.';
    backupTile.append(backupLabel, backupValue, backupDetail);

    els.ultimatePerformanceValues.append(activeTile, ultimateTile, backupTile);
  }

  if (els.ultimatePerformanceApply) {
    els.ultimatePerformanceApply.disabled =
      state.ultimatePerformanceBusy || !admin || !available || backup.available || isActive;
    els.ultimatePerformanceApply.title = !admin
      ? 'Click Elevate to change the Windows power plan.'
      : isActive
        ? 'Ultimate Performance is already active.'
        : backup.available
          ? 'Restore the saved plan before enabling again.'
          : 'Add and activate the Windows Ultimate Performance plan. The current plan is saved first.';
  }
  if (els.ultimatePerformanceRestore) {
    els.ultimatePerformanceRestore.disabled =
      state.ultimatePerformanceBusy || !admin || !backup.available;
    els.ultimatePerformanceRestore.title = backup.available
      ? 'Return to the saved power plan and delete the plan Ezuryseth created.'
      : 'No Ultimate Performance backup is saved.';
  }
  if (els.ultimatePerformanceBadge) {
    els.ultimatePerformanceBadge.textContent = !available
      ? 'Unavailable'
      : backup.available
        ? 'Backup ready'
        : unmanagedActive
          ? 'Already active'
          : isActive
            ? 'Active'
            : admin
              ? 'Experimental'
              : 'Admin';
    els.ultimatePerformanceBadge.dataset.state = !available
      ? 'warn'
      : backup.available
        ? 'ready'
        : unmanagedActive
          ? 'warn'
          : isActive
            ? 'ready'
            : admin
              ? 'empty'
              : 'warn';
  }
  if (els.ultimatePerformanceStatus) {
    els.ultimatePerformanceStatus.textContent = !available
      ? 'The Ultimate Performance state could not be read.'
      : !admin
        ? 'Requires administrator rights. Read-only until you elevate.'
        : backup.available
          ? 'A backup is ready. Restore returns to the saved plan and removes the plan Ezuryseth created.'
          : unmanagedActive
            ? 'Ultimate Performance is already active, but Ezuryseth has no backup from this card. It was not changed by this card; no restore is available.'
            : isActive
              ? 'Ultimate Performance is active. Restore to return to the saved plan.'
              : 'Off by default. Adds and activates the Windows Ultimate Performance plan. This can increase power use and heat, especially on a laptop. No performance guarantee.';
  }
  if (els.ultimatePerformanceTool) {
    els.ultimatePerformanceTool.dataset.state = available ? 'ready' : 'error';
  }
}

async function loadUltimatePerformanceState() {
  if (!api?.getUltimatePerformanceState || !els.ultimatePerformanceValues || state.ultimatePerformanceBusy) {
    return;
  }
  state.ultimatePerformanceBusy = true;
  if (els.ultimatePerformanceTool) els.ultimatePerformanceTool.dataset.state = 'loading';
  if (els.ultimatePerformanceBadge) {
    els.ultimatePerformanceBadge.textContent = 'Loading';
    els.ultimatePerformanceBadge.dataset.state = 'empty';
  }
  if (els.ultimatePerformanceStatus) {
    els.ultimatePerformanceStatus.textContent = 'Reading the Ultimate Performance state…';
  }
  if (els.ultimatePerformanceApply) els.ultimatePerformanceApply.disabled = true;
  if (els.ultimatePerformanceRestore) els.ultimatePerformanceRestore.disabled = true;
  if (els.ultimatePerformanceValues) {
    els.ultimatePerformanceValues.innerHTML =
      '<div class="latency-empty"><span class="spinner" aria-hidden="true"></span> Reading the Ultimate Performance state…</div>';
  }

  try {
    state.ultimatePerformance = await invoke(api.getUltimatePerformanceState);
    renderUltimatePerformanceState(state.ultimatePerformance);
  } catch (error) {
    state.ultimatePerformance = null;
    if (els.ultimatePerformanceTool) els.ultimatePerformanceTool.dataset.state = 'error';
    if (els.ultimatePerformanceBadge) {
      els.ultimatePerformanceBadge.textContent = 'Unavailable';
      els.ultimatePerformanceBadge.dataset.state = 'warn';
    }
    if (els.ultimatePerformanceStatus) els.ultimatePerformanceStatus.textContent = error.message;
    if (els.ultimatePerformanceValues) {
      els.ultimatePerformanceValues.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'latency-empty';
      empty.textContent = error.message;
      els.ultimatePerformanceValues.append(empty);
    }
  } finally {
    state.ultimatePerformanceBusy = false;
    if (state.ultimatePerformance) renderUltimatePerformanceState(state.ultimatePerformance);
  }
}

async function applyUltimatePerformanceProfile() {
  if (!api?.applyUltimatePerformance || state.ultimatePerformanceBusy) return;
  const confirmed = window.confirm(
    'Enable the Windows Ultimate Performance plan?\n\nEzuryseth saves the current active plan first, then adds and activates the built-in Ultimate Performance template. This can increase power use and heat, especially on a laptop. It is not part of Optimize and is not a performance guarantee.'
  );
  if (!confirmed) return;

  state.ultimatePerformanceBusy = true;
  renderUltimatePerformanceState(state.ultimatePerformance);
  try {
    const result = await invoke(api.applyUltimatePerformance);
    addLog({
      status: 'ok',
      title: 'Ultimate Performance enabled',
      detail: result.created
        ? 'The plan was created from the Windows template and activated. The previous plan is saved for restore.'
        : 'The existing Ultimate Performance plan was activated. The previous plan is saved for restore.',
      meta: 'Advanced · experimental',
    });
    showToast('Ultimate Performance enabled.', 'ok');
  } catch (error) {
    addLog({ status: 'error', title: 'Could not enable Ultimate Performance', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.ultimatePerformanceBusy = false;
    await loadUltimatePerformanceState();
  }
}

async function restoreUltimatePerformanceProfile() {
  if (!api?.restoreUltimatePerformance || state.ultimatePerformanceBusy) return;
  const confirmed = window.confirm(
    'Restore the saved power plan?\n\nThe plan that was active before enabling will be restored. If Ezuryseth created an Ultimate Performance plan, it will be deleted; a plan that already existed is kept.'
  );
  if (!confirmed) return;

  state.ultimatePerformanceBusy = true;
  renderUltimatePerformanceState(state.ultimatePerformance);
  try {
    const result = await invoke(api.restoreUltimatePerformance);
    addLog({
      status: result.deleteError ? 'warn' : 'ok',
      title: 'Ultimate Performance restored',
      detail: result.deleteError || (result.deleted
        ? 'The previous plan was restored and the plan created by Ezuryseth was deleted.'
        : 'The previous plan was restored. The existing Ultimate Performance plan was kept.'),
      meta: 'Advanced · experimental',
    });
    showToast(
      result.deleteError ? 'Plan restored; the created plan could not be deleted.' : 'Ultimate Performance restored.',
      result.deleteError ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore Ultimate Performance', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.ultimatePerformanceBusy = false;
    await loadUltimatePerformanceState();
  }
}

function renderPowerState(result) {
  if (!els.powerValues) return;
  const available = result?.available === true;
  const admin = state.info?.isAdmin === true;
  const backup = result?.backup || { available: false };
  const items = Array.isArray(result?.items) ? result.items : [];

  els.powerValues.textContent = '';
  if (!available) {
    const empty = document.createElement('div');
    empty.className = 'latency-empty';
    empty.textContent = 'USB and PCIe power settings are unavailable.';
    els.powerValues.append(empty);
  } else if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'latency-empty';
    empty.textContent = 'Windows did not expose USB/PCIe power controls.';
    els.powerValues.append(empty);
  } else {
    for (const item of items) {
      const tile = document.createElement('div');
      tile.className = 'network-tile';
      if (item.state) tile.dataset.state = item.state;
      const label = document.createElement('span');
      label.textContent = item.title || 'Power setting';
      const value = document.createElement('strong');
      value.textContent = item.value || '—';
      const detail = document.createElement('small');
      detail.textContent = item.detail || '';
      tile.append(label, value, detail);
      els.powerValues.append(tile);
    }
  }

  if (els.powerApply) {
    els.powerApply.disabled =
      state.powerBusy || !admin || !available || backup.available;
    els.powerApply.title = !admin
      ? 'Click Elevate to change USB/PCIe power settings.'
      : backup.available
        ? 'Restore the saved power values before applying again.'
        : 'Disable USB selective suspend and PCIe link-state power saving. A backup is saved first.';
  }
  if (els.powerRestore) {
    els.powerRestore.disabled = state.powerBusy || !admin || !backup.available;
    els.powerRestore.title = backup.available
      ? 'Write the saved AC/DC indices back to the active power plan.'
      : 'No USB/PCIe power backup is saved.';
  }
  if (els.powerBadge) {
    els.powerBadge.textContent = backup.available
      ? 'Backup ready'
      : admin
        ? 'Advanced only'
        : 'Admin';
    els.powerBadge.dataset.state = backup.available ? 'ready' : admin ? 'empty' : 'warn';
  }
  if (els.powerStatus) {
    els.powerStatus.textContent = !available
      ? 'The USB/PCIe power controls could not be read.'
      : !admin
        ? 'Requires administrator rights. The values are read-only until you elevate.'
        : backup.available
          ? 'A power backup is ready. Restore writes the saved AC/DC indices back to the active plan.'
          : 'Advanced only. Disables USB selective suspend and PCIe link-state power saving. A backup is saved first.';
  }
  if (els.powerTool) {
    els.powerTool.dataset.state = available ? 'ready' : 'error';
  }
}

async function loadPowerState() {
  if (!api?.getPowerState || !els.powerValues || state.powerBusy) return;
  state.powerBusy = true;
  if (els.powerTool) els.powerTool.dataset.state = 'loading';
  if (els.powerValues) {
    els.powerValues.innerHTML =
      '<div class="latency-empty"><span class="spinner" aria-hidden="true"></span> Reading USB and PCIe power settings…</div>';
  }
  if (els.powerStatus) els.powerStatus.textContent = 'Reading USB and PCIe power settings…';
  if (els.powerApply) els.powerApply.disabled = true;
  if (els.powerRestore) els.powerRestore.disabled = true;

  try {
    state.power = await invoke(api.getPowerState);
    renderPowerState(state.power);
  } catch (error) {
    state.power = null;
    if (els.powerTool) els.powerTool.dataset.state = 'error';
    if (els.powerBadge) {
      els.powerBadge.textContent = 'Unavailable';
      els.powerBadge.dataset.state = 'warn';
    }
    if (els.powerStatus) els.powerStatus.textContent = error.message;
    if (els.powerValues) {
      els.powerValues.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'latency-empty';
      empty.textContent = error.message;
      els.powerValues.append(empty);
    }
  } finally {
    state.powerBusy = false;
    if (state.power) renderPowerState(state.power);
  }
}

async function applyPowerProfile() {
  if (!api?.applyPowerTweaks || state.powerBusy) return;
  const confirmed = window.confirm(
    'Disable USB selective suspend and PCIe link-state power saving?\n\nThe current AC/DC values are saved in a backup first. This is Advanced-only and may increase idle power or heat. Close heavy apps before applying.'
  );
  if (!confirmed) return;

  state.powerBusy = true;
  renderPowerState(state.power);
  try {
    const result = await invoke(api.applyPowerTweaks);
    const changed = Array.isArray(result.changed) ? result.changed.length : 0;
    const failed = Array.isArray(result.failed) ? result.failed.length : 0;
    addLog({
      status: failed ? 'warn' : 'ok',
      title: 'USB/PCIe power profile',
      detail: `${changed} setting${changed === 1 ? '' : 's'} applied.${failed ? ` ${failed} could not be applied.` : ''}`,
      meta: result.scheme?.name ? `Plan ${result.scheme.name}` : '',
    });
    showToast(
      failed ? 'USB/PCIe power applied with warnings.' : 'USB/PCIe power applied.',
      failed ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not apply USB/PCIe power', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.powerBusy = false;
    await loadPowerState();
  }
}

async function restorePowerProfile() {
  if (!api?.restorePowerTweaks || state.powerBusy) return;
  const confirmed = window.confirm(
    'Restore the saved USB/PCIe power values?\n\nThe AC/DC indices captured before the first application are written back to the active power plan.'
  );
  if (!confirmed) return;

  state.powerBusy = true;
  renderPowerState(state.power);
  try {
    const result = await invoke(api.restorePowerTweaks);
    const failed = Array.isArray(result.failed) ? result.failed.length : 0;
    const schemeNote = result.schemeChanged
      ? ' The active plan changed since the backup, so the saved values were applied to the current plan.'
      : '';
    addLog({
      status: failed ? 'warn' : 'ok',
      title: 'USB/PCIe power restored',
      detail: `${result.restored} setting${result.restored === 1 ? '' : 's'} restored.${failed ? ` ${failed} could not be restored.` : ''}${schemeNote}`,
    });
    showToast(
      failed ? 'Power restore completed with warnings.' : 'USB/PCIe power restored.',
      failed ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore USB/PCIe power', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.powerBusy = false;
    await loadPowerState();
  }
}

function formatLatencyValue(target) {
  if (!target || !target.ok || target.avg === null || target.avg === undefined) return '—';
  return `${Math.round(Number(target.avg))} ms`;
}

function formatLatencyMetric(value, suffix = '') {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return `${Math.round(Number(value))}${suffix}`;
}

function latencyLinkLabel(connection) {
  if (!connection || (!connection.adapter && !connection.linkSpeed)) return 'Link unknown';
  const kind = connection.wireless ? 'Wi-Fi' : 'Wired';
  return `${kind}${connection.linkSpeed ? ` · ${connection.linkSpeed}` : ''}`;
}

function renderLatency(result) {
  if (!els.latencyResult) return;
  const targets = Array.isArray(result?.targets) ? result.targets : [];
  const gateway = targets.find((target) => target.id === 'gateway');
  const internet = targets.find((target) => target.id === 'internet');
  const quality = result?.quality || 'unknown';
  const qualityLabels = {
    good: 'Stable path',
    fair: internet?.lossCount > 0 ? 'Some packet loss' : 'Some jitter',
    poor: 'Unstable path',
    unknown: 'No ICMP replies',
  };

  if (els.latencyProbe) els.latencyProbe.dataset.state = quality;
  els.latencyResult.dataset.state = quality;
  if (els.latencyQuality) {
    els.latencyQuality.textContent = qualityLabels[quality] || 'Unknown';
    els.latencyQuality.dataset.state = quality;
  }

  const tiles = [
    {
      label: 'Gateway',
      value: formatLatencyValue(gateway),
      detail: gateway ? `${formatLatencyMetric(gateway.jitter, ' ms')} jitter` : 'No gateway route',
      state: gateway?.quality,
    },
    {
      label: 'Internet',
      value: formatLatencyValue(internet),
      detail: internet ? `${formatLatencyMetric(internet.lossPercent, '%')} loss` : 'No replies',
      state: internet?.quality,
    },
    {
      label: 'Jitter',
      value: internet ? formatLatencyMetric(internet.jitter, ' ms') : '—',
      detail: 'lower is better',
      state: internet?.quality,
    },
    {
      label: 'Packet loss',
      value: internet ? formatLatencyMetric(internet.lossPercent, '%') : '—',
      detail: internet
        ? internet.lossCount
          ? `${internet.lossCount} of ${internet.sent} replies lost`
          : 'No replies lost'
        : 'No replies',
      state: quality,
    },
  ];

  els.latencyResult.innerHTML = '';
  for (const tile of tiles) {
    const element = document.createElement('div');
    element.className = 'latency-tile';
    if (tile.state) element.dataset.state = tile.state;
    const label = document.createElement('span');
    label.textContent = tile.label;
    const value = document.createElement('strong');
    value.textContent = tile.value;
    const detail = document.createElement('small');
    detail.textContent = tile.detail;
    element.append(label, value, detail);
    els.latencyResult.append(element);
  }

  let hint = `Link: ${latencyLinkLabel(result?.connection)}. ICMP to your gateway and 1.1.1.1; end-to-end latency depends on the server and ISP.`;
  if (result?.connection?.wireless) {
    hint += ' Wi-Fi adds jitter; Ethernet is the best fix for a stable ping.';
  }
  if (internet && !internet.received) {
    hint += ' ICMP may be blocked on this network; this does not prove the connection is bad.';
  } else if (internet?.lossCount >= 2) {
    hint += ' Multiple ICMP replies were lost; retest and check the link before playing.';
  } else if (internet?.lossCount === 1) {
    hint += ' One ICMP reply was lost; this can be transient. Retest during a match.';
  } else if (quality === 'good') {
    hint += ' Run it again during a match for a real-world sample.';
  }
  els.latencyHint.textContent = hint;
}

async function measureLatency() {
  if (!api?.measureLatency || !els.latencyTestBtn || state.latencyBusy) return;

  state.latencyBusy = true;
  const previousLabel = els.latencyTestBtn.textContent;
  els.latencyTestBtn.disabled = true;
  els.latencyTestBtn.textContent = 'Testing…';
  if (els.latencyQuality) {
    els.latencyQuality.textContent = 'Testing';
    els.latencyQuality.dataset.state = 'loading';
  }
  els.latencyResult.innerHTML =
    '<div class="latency-empty"><span class="spinner" aria-hidden="true"></span> Testing gateway and internet…</div>';

  const previous = state.latency;
  try {
    const result = await invoke(api.measureLatency);
    state.latency = result;
    renderLatency(result);
    const delta = latencyDeltaText(previous, result);
    if (delta && els.latencyHint) {
      els.latencyHint.textContent = `${els.latencyHint.textContent} Previous test: ${delta}.`;
    }

    const internet = result.targets?.find((target) => target.id === 'internet');
    const detail = internet?.received
      ? `Gateway ${formatLatencyValue(result.targets?.find((target) => target.id === 'gateway'))} · Internet ${formatLatencyValue(internet)} · jitter ${formatLatencyMetric(internet.jitter, ' ms')} · loss ${formatLatencyMetric(internet.lossPercent, '%')}.`
      : 'No ICMP replies. The network may block ping; check the link and try again.';
    addLog({
      status: result.quality === 'good' ? 'ok' : result.quality === 'unknown' ? 'info' : 'warn',
      title: 'Latency test',
      detail,
      meta: latencyLinkLabel(result.connection),
    });
    showToast(
      result.quality === 'good'
        ? 'Local connection looks stable.'
        : result.quality === 'unknown'
          ? 'Latency test finished without ICMP replies.'
          : 'Latency test found jitter or packet loss.',
      result.quality === 'good' ? 'ok' : 'warn'
    );
  } catch (error) {
    state.latency = null;
    if (els.latencyProbe) els.latencyProbe.dataset.state = 'error';
    if (els.latencyQuality) {
      els.latencyQuality.textContent = 'Error';
      els.latencyQuality.dataset.state = 'error';
    }
    els.latencyResult.innerHTML = '';
    const message = document.createElement('div');
    message.className = 'latency-empty';
    message.textContent = `Latency test failed: ${error.message}`;
    els.latencyResult.append(message);
    els.latencyHint.textContent = 'Could not measure the local path. Check the connection and try again.';
    addLog({ status: 'error', title: 'Latency test failed', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.latencyBusy = false;
    els.latencyTestBtn.disabled = false;
    els.latencyTestBtn.textContent = previousLabel;
  }
}

function setRollbackVisual(stateName, label) {
  if (els.rollbackBadge) {
    els.rollbackBadge.textContent = label;
    els.rollbackBadge.dataset.state = stateName;
  }
  if (els.rollbackTool) {
    els.rollbackTool.dataset.state = stateName;
    els.rollbackTool.dataset.loaded = 'true';
  }
}

function renderServices() {
  if (!els.serviceList) return;
  els.serviceList.textContent = '';
  const data = state.services;
  const services = Array.isArray(data?.services) ? data.services : [];
  const installed = services.filter((service) => service.installed);
  const pending = installed.filter((service) => service.changed).length;

  if (els.serviceBadge) {
    els.serviceBadge.textContent = data?.backup?.available
      ? 'Backup saved'
      : pending
        ? `${pending} pending`
        : 'Default';
    els.serviceBadge.dataset.state = data?.backup?.available
      ? 'ready'
      : pending
        ? 'warn'
        : 'empty';
  }
  if (els.serviceStatus) {
    els.serviceStatus.textContent = state.info?.isAdmin
      ? 'Optional telemetry, delivery and demo services only. Restore writes the saved start types back.'
      : 'Requires administrator rights. Windows Update, printing, Bluetooth, audio and search are never touched.';
  }
  if (els.serviceApply) {
    els.serviceApply.disabled = state.serviceBusy || !state.info?.isAdmin || !installed.length;
    els.serviceApply.title = state.info?.isAdmin
      ? 'Set the optional services to their quieter start type. Original values are saved first.'
      : 'Click Elevate to change Windows services.';
  }
  if (els.serviceRestore) {
    els.serviceRestore.disabled =
      state.serviceBusy || !state.info?.isAdmin || !data?.backup?.available;
  }

  if (!services.length) {
    const empty = document.createElement('div');
    empty.className = 'startup-empty';
    empty.textContent = 'Reading Windows services…';
    els.serviceList.append(empty);
    return;
  }

  for (const service of services) {
    const item = document.createElement('div');
    item.className = 'startup-item';
    if (!service.installed) item.dataset.disabled = 'true';

    const copy = document.createElement('div');
    copy.className = 'startup-copy';
    const label = document.createElement('strong');
    label.textContent = service.label;
    const detail = document.createElement('small');
    detail.textContent = service.installed
      ? `${service.name} · ${service.note}`
      : `${service.name} · not installed`;
    detail.title = detail.textContent;
    copy.append(label, detail);

    const status = document.createElement('span');
    status.className = 'service-state';
    if (service.installed) {
      status.textContent = `${service.startLabel} → ${service.target}`;
      status.dataset.changed = String(Boolean(service.changed));
    } else {
      status.textContent = 'N/A';
    }

    item.append(copy, status);
    els.serviceList.append(item);
  }
}

async function loadServiceState() {
  if (!api?.getServices) return;
  try {
    state.services = await invoke(api.getServices);
    renderServices();
  } catch (error) {
    if (els.serviceBadge) {
      els.serviceBadge.textContent = 'Unavailable';
      els.serviceBadge.dataset.state = 'error';
    }
    if (els.serviceStatus) els.serviceStatus.textContent = error.message;
  }
}

async function applyServiceProfile() {
  if (!api?.applyServices || state.serviceBusy) return;
  const confirmed = window.confirm(
    'Apply the optional service profile?\n\nEzuryseth saves the original start type of each service first. Windows Update, printing, Bluetooth, audio, networking and search are not touched.'
  );
  if (!confirmed) return;

  state.serviceBusy = true;
  renderServices();
  try {
    const result = await invoke(api.applyServices);
    state.services = result;
    const changed = Array.isArray(result.changed) ? result.changed.length : 0;
    const failed = Array.isArray(result.failed) ? result.failed.length : 0;
    addLog({
      status: failed ? 'warn' : 'ok',
      title: 'Background services',
      detail: changed
        ? `${changed} optional service${changed === 1 ? '' : 's'} moved to a quieter start type.${
            failed ? ` ${failed} failed; Restore can retry.` : ''
          }`
        : 'Optional services already matched the profile.',
      meta: result.backup?.available ? 'Original start types saved' : '',
    });
    showToast(
      failed ? 'Service profile applied with warnings.' : 'Service profile applied.',
      failed ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Service profile failed', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.serviceBusy = false;
    renderServices();
  }
}

async function restoreServiceProfile() {
  if (!api?.restoreServices || state.serviceBusy) return;
  const confirmed = window.confirm(
    'Restore the original start types for the optional services?\n\nThis uses the backup saved before the first service change.'
  );
  if (!confirmed) return;

  state.serviceBusy = true;
  renderServices();
  try {
    const result = await invoke(api.restoreServices);
    state.services = result;
    const restored = Number(result.restored) || 0;
    const failed = Array.isArray(result.failed) ? result.failed.length : 0;
    addLog({
      status: failed ? 'warn' : 'ok',
      title: 'Background services restored',
      detail: `${restored} service${restored === 1 ? '' : 's'} restored to the saved start type.${
        failed ? ` ${failed} could not be restored.` : ''
      }`,
    });
    showToast(
      failed ? 'Some services could not be restored.' : 'Service start types restored.',
      failed ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore services', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.serviceBusy = false;
    renderServices();
  }
}

function relativeAge(at, now = Date.now()) {
  const time = Number(at);
  if (!Number.isFinite(time)) return '';
  const minutes = Math.floor(Math.max(0, now - time) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

function renderProcesses() {
  if (!els.processList) return;
  els.processList.textContent = '';
  const items = Array.isArray(state.processes) ? state.processes : [];
  const error = typeof state.processesError === 'string' ? state.processesError : '';
  const age = state.processesAt ? relativeAge(state.processesAt) : '';

  if (els.processBadge) {
    els.processBadge.textContent = state.processBusy
      ? 'Reading…'
      : items.length ? `${items.length} shown` : '—';
    els.processBadge.dataset.state = error
      ? 'warn'
      : state.processBusy ? 'loading' : items.length ? 'ready' : 'empty';
  }
  if (els.processStatus) {
    // A failed refresh used to leave the old list on screen with no age, so it
    // read as current. Keep the last snapshot but name it as old.
    const base = 'Read-only snapshot. Killing a process can lose unsaved work, so Ezuryseth never does it automatically.';
    els.processStatus.textContent = error
      ? `Refresh failed: ${error}${age ? ` · showing the read from ${age}` : ''}. ${base}`
      : age ? `Read ${age}. ${base}` : base;
  }

  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'startup-empty';
    empty.textContent = state.processBusy ? 'Reading processes…' : 'No process data yet.';
    els.processList.append(empty);
    return;
  }

  for (const process of items) {
    const item = document.createElement('div');
    item.className = 'startup-item';

    const copy = document.createElement('div');
    copy.className = 'startup-copy';
    const name = document.createElement('strong');
    name.textContent = process.name;
    const detail = document.createElement('small');
    detail.textContent = `PID ${process.pid}`;
    copy.append(name, detail);

    const memory = document.createElement('span');
    memory.className = 'process-mem';
    memory.textContent = formatBytes(process.workingSet);

    item.append(copy, memory);
    els.processList.append(item);
  }
}

async function loadProcesses() {
  if (!api?.getProcesses || state.processBusy) return;
  state.processBusy = true;
  state.processesError = '';
  if (els.processRefresh) els.processRefresh.disabled = true;
  renderProcesses();
  try {
    const result = await invoke(api.getProcesses);
    // A malformed reply is not an empty process list: keeping the last good
    // snapshot and naming the failure is more honest than wiping the card.
    if (!Array.isArray(result)) throw new Error('Windows returned an incomplete process list.');
    state.processes = result;
    state.processesAt = Date.now();
    renderProcesses();
  } catch (error) {
    state.processesError = error.message;
    renderProcesses();
    showToast(`Could not read processes: ${error.message}`, 'error');
  } finally {
    state.processBusy = false;
    if (els.processRefresh) els.processRefresh.disabled = false;
    renderProcesses();
  }
}

// A name, its command or its scope is enough to find an entry. The filter
// is only a view: the counts and the backup still cover every entry.
function startupMatches(entries, query) {
  if (!Array.isArray(entries)) return [];
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return entries;
  return entries.filter((entry) =>
    [entry.name, entry.command, entry.scopeLabel].some((value) =>
      String(value || '').toLowerCase().includes(needle)
    )
  );
}

function renderStartupApps() {
  if (!els.startupList) return;
  els.startupList.textContent = '';
  const all = Array.isArray(state.startupApps) ? state.startupApps : [];
  const entries = startupMatches(all, state.startupFilter);
  const enabled = all.filter((entry) => !entry.disabled).length;
  const disabled = all.length - enabled;

  if (els.startupBadge) {
    els.startupBadge.textContent = all.length ? `${enabled} on · ${disabled} off` : 'None';
    els.startupBadge.dataset.state = all.length ? 'ready' : 'empty';
  }
  if (els.startupStatus) {
    els.startupStatus.textContent = all.length
      ? entries.length === all.length
        ? 'Run keys and Startup folder files are listed together. Disable keeps an exact copy; Enable restores it.'
        : `Showing ${entries.length} of ${all.length} entries. The filter does not change what Disable or Enable touches.`
      : 'No removable startup entries were found.';
  }

  if (!all.length) {
    const empty = document.createElement('div');
    empty.className = 'startup-empty';
    empty.textContent = 'Nothing to manage here.';
    els.startupList.append(empty);
    return;
  }
  if (!entries.length) {
    const empty = document.createElement('div');
    empty.className = 'startup-empty';
    empty.textContent = 'No startup entries match this filter.';
    els.startupList.append(empty);
    return;
  }

  for (const entry of entries) {
    const item = document.createElement('div');
    item.className = 'startup-item';
    item.dataset.disabled = String(Boolean(entry.disabled));

    const copy = document.createElement('div');
    copy.className = 'startup-copy';
    const name = document.createElement('strong');
    name.textContent = entry.name;
    const detail = document.createElement('small');
    detail.textContent = `${entry.scopeLabel}${entry.disabled ? ' · disabled by Ezuryseth' : ''} · ${entry.command}`;
    detail.title = entry.command;
    copy.append(name, detail);

    const needsAdmin = Boolean(entry.requiresAdmin && !state.info?.isAdmin);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mini-btn startup-toggle';
    button.textContent = entry.disabled ? 'Enable' : 'Disable';
    button.disabled = state.startupBusy || needsAdmin;
    button.title = needsAdmin
      ? 'Click Elevate to change all-users startup entries.'
      : `${entry.disabled ? 'Restore' : 'Remove'} ${entry.name} ${entry.disabled ? 'to' : 'from'} Windows startup.`;
    button.addEventListener('click', () => toggleStartupApp(entry));

    item.append(copy, button);
    els.startupList.append(item);
  }
}

async function loadStartupApps() {
  if (!api?.getStartupApps) return;
  try {
    const entries = await invoke(api.getStartupApps);
    state.startupApps = Array.isArray(entries) ? entries : [];
    renderStartupApps();
  } catch (error) {
    if (els.startupBadge) {
      els.startupBadge.textContent = 'Unavailable';
      els.startupBadge.dataset.state = 'error';
    }
    if (els.startupStatus) els.startupStatus.textContent = error.message;
  }
}

async function toggleStartupApp(entry) {
  if (!api?.setStartupApp || state.startupBusy) return;
  state.startupBusy = true;
  renderStartupApps();

  try {
    state.startupApps = await invoke(api.setStartupApp, {
      scope: entry.scope,
      name: entry.name,
      enabled: Boolean(entry.disabled),
    });
    addLog({
      status: 'ok',
      title: entry.disabled ? 'Startup app restored' : 'Startup app disabled',
      detail: entry.disabled
        ? `${entry.name} will open with Windows again.`
        : `${entry.name} was removed from Windows startup. An exact copy is saved for restoring it.`,
      meta: entry.scopeLabel,
    });
    showToast(entry.disabled ? `${entry.name} restored.` : `${entry.name} disabled at startup.`);
  } catch (error) {
    addLog({ status: 'error', title: 'Startup change failed', detail: error.message });
    showToast(error.message, 'error');
    await loadStartupApps();
  } finally {
    state.startupBusy = false;
    renderStartupApps();
  }
}

function renderTaskbarLayout() {
  if (!els.taskbarBadge) return;
  const data = state.taskbar;
  const available = Boolean(data?.available);
  const corrupt = Boolean(data?.corrupt);
  const busy = state.taskbarBusy;

  if (els.taskbarTool) {
    els.taskbarTool.dataset.state = busy
      ? 'busy'
      : corrupt
        ? 'error'
        : available
          ? 'ready'
          : 'empty';
  }
  els.taskbarBadge.textContent = busy
    ? 'Working…'
    : corrupt
      ? 'Unreadable'
      : available
        ? 'Saved'
        : 'No backup';
  els.taskbarBadge.dataset.state = corrupt ? 'error' : available ? 'ready' : 'empty';

  if (available) {
    const count = Number(data.shortcutCount) || 0;
    const label = count === 1 ? 'shortcut file' : 'shortcut files';
    // A restore keeps the backup: say when it last ran instead of dropping the
    // card back to "No taskbar backup" with the Restore button disabled.
    const restored = state.taskbarRestoredAt ? relativeAge(state.taskbarRestoredAt) : '';
    els.taskbarStatus.textContent = `Saved ${count} ${label} and the taskbar pin order.${
      restored ? ` Restored ${restored}.` : ''
    }`;
    els.taskbarSummary.textContent = `Backup from ${formatBackupDate(
      data.createdAt
    )}. Restore rewrites the pinned apps and restarts Explorer for a moment.`;
  } else if (corrupt) {
    els.taskbarStatus.textContent = 'The saved taskbar backup is unreadable.';
    els.taskbarSummary.textContent = `${data.reason} Make a new backup to replace it.`;
  } else if (data?.supported === false) {
    els.taskbarStatus.textContent = 'Taskbar backup is only available on Windows.';
    els.taskbarSummary.textContent = 'This PC does not expose a Windows taskbar to back up.';
  } else {
    els.taskbarStatus.textContent =
      'Save the pinned apps and their order. Restore puts them back if Windows resets the bar.';
    els.taskbarSummary.textContent =
      'No taskbar backup yet. Back up once to keep the current icons and their order.';
  }

  if (els.taskbarBackup) {
    els.taskbarBackup.disabled = busy || !data?.supported;
    els.taskbarBackup.textContent = available ? 'Update backup' : 'Back up';
  }
  if (els.taskbarRestore) {
    els.taskbarRestore.disabled = busy || !available;
    els.taskbarRestore.title = available
      ? 'Restore the saved pinned apps and taskbar order. Explorer will restart.'
      : 'Back up the taskbar layout first.';
  }
}

async function loadTaskbarLayout() {
  if (!api?.getTaskbarLayout) return;
  try {
    state.taskbar = await invoke(api.getTaskbarLayout);
    renderTaskbarLayout();
  } catch (error) {
    state.taskbar = { available: false, supported: true, corrupt: true, reason: error.message };
    renderTaskbarLayout();
    if (els.taskbarBadge) {
      els.taskbarBadge.textContent = 'Unavailable';
      els.taskbarBadge.dataset.state = 'error';
    }
  }
}

async function backupTaskbarLayout() {
  if (!api?.backupTaskbarLayout || state.taskbarBusy) return;
  state.taskbarBusy = true;
  renderTaskbarLayout();
  try {
    state.taskbar = await invoke(api.backupTaskbarLayout);
    // A new backup is the current answer; an older restore no longer describes it.
    state.taskbarRestoredAt = 0;
    const count = Number(state.taskbar?.shortcutCount) || 0;
    const label = count === 1 ? 'shortcut file' : 'shortcut files';
    addLog({
      status: 'ok',
      title: 'Taskbar layout saved',
      detail: `${count} ${label} and the taskbar pin order were saved.`,
      meta: 'Taskbar layout',
    });
    showToast('Taskbar layout saved.');
  } catch (error) {
    addLog({ status: 'error', title: 'Could not save the taskbar layout', detail: error.message });
    showToast(error.message, 'error');
    await loadTaskbarLayout();
  } finally {
    state.taskbarBusy = false;
    renderTaskbarLayout();
  }
}

async function restoreTaskbarLayout() {
  if (!api?.restoreTaskbarLayout || state.taskbarBusy || !state.taskbar?.available) return;
  const savedAt = formatBackupDate(state.taskbar.createdAt);
  const confirmed = window.confirm(
    `Restore the taskbar layout saved on ${savedAt}?\n\nEzuryseth will rewrite the pinned apps and taskbar order. Explorer will restart for a moment, so open File Explorer windows may close.`
  );
  if (!confirmed) return;

  state.taskbarBusy = true;
  renderTaskbarLayout();
  try {
    const result = await invoke(api.restoreTaskbarLayout);
    // The restore result only says what changed. The backup is still on disk,
    // and overwriting state.taskbar with the summary hid it: the card said "No
    // backup", disabled Restore and lost the backup date. Re-read the state.
    state.taskbarRestoredAt = Date.now();
    addLog({
      status: 'ok',
      title: 'Taskbar layout restored',
      detail: `${Number(result.restoredShortcuts) || 0} shortcut files and the taskbar order were restored.${
        result.explorerRestarted
          ? ' Explorer restarted.'
          : ' Restart Explorer or sign out to see the bar.'
      }`,
      meta: 'Taskbar layout',
    });
    showToast(result.explorerRestarted ? 'Taskbar layout restored.' : 'Taskbar layout restored. Restart Explorer.');
    await loadTaskbarLayout();
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore the taskbar layout', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.taskbarBusy = false;
    renderTaskbarLayout();
  }
}

async function loadRollbackState() {
  if (!api?.getRollbackState || !els.restoreWindowsBtn) return;
  try {
    const rollback = await invoke(api.getRollbackState);
    state.rollback = rollback;
    if (rollback.available) {
      const plan = rollback.powerPlan ? ' + power plan' : '';
      els.rollbackStatus.textContent = `Snapshot from ${formatBackupDate(
        rollback.createdAt
      )} · ${rollback.registryCount} Windows values${plan}.`;
      setRollbackVisual('ready', 'Snapshot ready');
      els.restoreWindowsBtn.textContent = 'Restore settings';
      els.restoreWindowsBtn.disabled = state.busy || state.rollbackBusy;
      els.restoreWindowsBtn.title =
        'Restore the HKCU values and power plan captured before optimization';
    } else if (rollback.corrupt) {
      els.rollbackStatus.textContent = `${rollback.reason} The file was preserved; archive it to allow a new snapshot on the next optimization.`;
      setRollbackVisual('error', 'Unreadable snapshot');
      els.restoreWindowsBtn.textContent = 'Archive snapshot';
      els.restoreWindowsBtn.disabled = state.busy || state.rollbackBusy;
      els.restoreWindowsBtn.title =
        'Preserve the unreadable file and allow the next optimization to capture a new snapshot';
    } else {
      els.rollbackStatus.textContent =
        'No snapshot yet. It is saved automatically before your first Windows optimization.';
      setRollbackVisual('empty', 'No snapshot');
      els.restoreWindowsBtn.textContent = 'Restore settings';
      els.restoreWindowsBtn.disabled = true;
      els.restoreWindowsBtn.title = 'Available after your first Windows optimization';
    }
  } catch (error) {
    state.rollback = null;
    els.rollbackStatus.textContent = `Could not read rollback state: ${error.message}`;
    setRollbackVisual('error', 'Unavailable');
    els.restoreWindowsBtn.textContent = 'Restore settings';
    els.restoreWindowsBtn.disabled = true;
    els.restoreWindowsBtn.title = 'Rollback state could not be read';
  }
}

async function archiveCorruptSnapshot() {
  if (!api?.archiveRollbackSnapshot || !els.restoreWindowsBtn || state.busy || state.rollbackBusy) return;

  const confirmed = window.confirm(
    'Archive the unreadable rollback snapshot?\n\nThe damaged file is kept in the app data folder, but it cannot restore settings. The next optimization will capture a new snapshot.'
  );
  if (!confirmed) return;

  state.rollbackBusy = true;
  const previous = els.restoreWindowsBtn.textContent;
  els.restoreWindowsBtn.disabled = true;
  els.restoreWindowsBtn.textContent = 'Archiving…';

  try {
    const result = await invoke(api.archiveRollbackSnapshot);
    addLog({
      status: 'ok',
      title: 'Rollback snapshot archived',
      detail: `The unreadable file was preserved as ${result.fileName}. The next optimization will capture a new snapshot.`,
    });
    setAdvStatus('Unreadable snapshot archived. The next optimization will capture a new one.', 'ok');
    showToast('Unreadable snapshot archived.', 'ok');
  } catch (error) {
    addLog({
      status: 'error',
      title: 'Could not archive rollback snapshot',
      detail: error.message,
    });
    showToast(error.message, 'error');
  } finally {
    state.rollbackBusy = false;
    els.restoreWindowsBtn.textContent = previous;
    await loadRollbackState();
  }
}

async function restoreWindowsSettings() {
  if (!api?.restoreWindowsSettings || !els.restoreWindowsBtn || state.busy || state.rollbackBusy) return;
  if (state.rollback?.corrupt) {
    await archiveCorruptSnapshot();
    return;
  }
  if (!state.rollback?.available) return;

  const confirmed = window.confirm(
    'Restore the Windows settings from the saved rollback snapshot?\n\nThis changes HKCU values and the active power plan. Sign out and back in if some changes do not appear.'
  );
  if (!confirmed) return;

  state.rollbackBusy = true;
  const previous = els.restoreWindowsBtn.textContent;
  els.restoreWindowsBtn.disabled = true;
  els.restoreWindowsBtn.textContent = 'Restoring…';

  try {
    const result = await invoke(api.restoreWindowsSettings);
    const errors = Array.isArray(result.errors) ? result.errors : [];
    const parts = [];
    if (result.registryRestored) {
      parts.push(`${result.registryRestored} value${result.registryRestored === 1 ? '' : 's'} restored`);
    }
    if (result.registryRemoved) {
      parts.push(`${result.registryRemoved} value${result.registryRemoved === 1 ? '' : 's'} removed`);
    }
    if (result.powerPlanRestored) parts.push('power plan restored');
    if (result.registrySkipped && !errors.length) parts.push(`${result.registrySkipped} already matched`);
    const detail = parts.length ? `${parts.join(' · ')}.` : 'No Windows settings needed to change.';
    const warning = errors.length ? ` ${errors.join(' ')}` : '';

    addLog({
      status: errors.length ? 'warn' : 'ok',
      title: 'Windows rollback',
      detail: `${detail}${warning}`,
    });
    setAdvStatus(`${detail}${warning}`, errors.length ? 'warn' : 'ok');
    showToast(
      errors.length ? 'Windows settings restored with warnings.' : 'Windows settings restored.',
      errors.length ? 'warn' : 'ok'
    );
    await loadAudit();
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore Windows settings', detail: error.message });
    setAdvStatus(error.message, 'error');
    showToast(error.message, 'error');
  } finally {
    state.rollbackBusy = false;
    els.restoreWindowsBtn.textContent = previous;
    await loadRollbackState();
  }
}

async function repairGraphicsCaches() {
  if (!api?.clearShaderCaches || !els.clearShaderCaches || state.shaderBusy) return;
  const confirmed = window.confirm(
    'Clear DirectX, NVIDIA and AMD shader caches?\n\nThis is only for shader errors or a corrupted cache. Apps rebuild them, so the next launch may stutter.'
  );
  if (!confirmed) return;

  state.shaderBusy = true;
  const previous = els.clearShaderCaches.textContent;
  els.clearShaderCaches.disabled = true;
  els.clearShaderCaches.textContent = 'Clearing…';

  try {
    const result = await invoke(api.clearShaderCaches);
    const detail = result.deletedFiles
      ? `${result.deletedFiles.toLocaleString('en-US')} cache files cleared · ${formatBytes(
          result.freedBytes
        )} freed. The next app launch may rebuild them.`
      : result.scannedTargets
        ? 'Cache folders were already empty.'
        : 'No DirectX, NVIDIA or AMD cache folders were found.';
    const stateLabel = result.failedFiles || result.timedOut ? 'warn' : result.deletedFiles ? 'ok' : 'info';
    addLog({
      status: stateLabel === 'info' ? 'info' : stateLabel,
      title: 'Graphics caches',
      detail,
      meta: result.timedOut ? 'Time limit reached' : '',
    });
    setAdvStatus(detail, stateLabel);
    showToast(
      result.deletedFiles ? 'Graphics caches cleared.' : 'No graphics caches needed clearing.',
      stateLabel === 'warn' ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not clear graphics caches', detail: error.message });
    setAdvStatus(error.message, 'error');
    showToast(error.message, 'error');
  } finally {
    state.shaderBusy = false;
    els.clearShaderCaches.disabled = false;
    els.clearShaderCaches.textContent = previous;
  }
}


async function runLimited(tasks, limit = 3) {
  const queue = [...tasks];
  const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) {
      const task = queue.shift();
      try {
        await task();
      } catch {
        // Each loader owns its error state.
      }
    }
  });
  await Promise.all(workers);
}

// Advanced is a hidden details panel. Keep its registry, service, process and
// network scans out of the launch path; opening the panel starts them once.

function loadAdvancedData() {
  if (advancedDataPromise) return advancedDataPromise;
  advancedDataPromise = runLimited([
    // Fast local reads first: the taskbar and startup cards should never wait
    // behind several PowerShell scans.
    () => loadTaskbarLayout(),
    () => loadStartupApps(),
    () => loadRollbackState(),
    () => loadHistory(),
    () => loadTweakAudit(),
    // The storage card is a first-class health read. Start it with the second
    // local batch so it cannot sit behind every network and power scan.
    () => loadStorageState(),
    () => loadNetworkAudit(),
    () => loadDnsState(),
    () => loadServiceState(),
    () => loadProcesses(),
    () => loadPowerState(),
    () => loadPowerThrottlingState(),
    () => loadUltimatePerformanceState(),
    () => loadUpdateState(),
    () => loadPortProfiles(),
    () => loadPortWatch(),
  ]).then(() => undefined);
  return advancedDataPromise;
}

  async function refresh() {
    await Promise.all([
      loadNetworkAudit(),
      loadPowerState(),
      loadUltimatePerformanceState(),
      loadRollbackState(),
      typeof loadServiceState === 'function' ? loadServiceState() : Promise.resolve(),
    ]);
  }

  function refreshRollback() {
    return loadRollbackState();
  }

// ---- themes panel: direct picks that stay in step with the header toggle ----
function currentThemeName() {
  const driver = window.ezurysethTheme;
  if (driver && typeof driver.current === 'function') return driver.current();
  return document.documentElement.dataset.theme === 'light' ? 'light'
    : document.documentElement.dataset.theme === 'rgb' ? 'rgb' : 'dark';
}

function renderThemePanel(theme) {
  const active = theme === 'light' || theme === 'rgb' ? theme : theme === 'dark' ? 'dark' : currentThemeName();
  if (els.themePanel) els.themePanel.dataset.picked = active;
  if (els.themeBadge) els.themeBadge.textContent = active;
  if (els.themePicks) {
    for (const button of els.themePicks.querySelectorAll('button[data-theme-pick]')) {
      button.setAttribute('aria-checked', String(button.dataset.themePick === active));
    }
  }
  if (els.themeStatus) {
    els.themeStatus.textContent = active === 'rgb'
      ? 'rgb cycles the accent colours; reduced motion holds one colour.'
      : active === 'light' ? 'light is active. the choice is saved on this PC.'
        : 'dark is the default. rgb cycles the accent colours and holds one colour with reduced motion.';
  }
}

function pickTheme(theme) {
  const driver = window.ezurysethTheme;
  if (driver && typeof driver.set === 'function') driver.set(theme);
  renderThemePanel(theme);
}

function wireThemePanel() {
  renderThemePanel();
  if (els.themePicks && !els.themePicks.dataset.wired) {
    els.themePicks.dataset.wired = '1';
    els.themePicks.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-theme-pick]');
      if (button) pickTheme(button.dataset.themePick);
    });
  }
  // The header toggle walks the same three skins; the panel follows it.
  document.addEventListener('ezuryseth:theme', (event) => renderThemePanel(event.detail));
}

// ---- installed programs: read-only list from the uninstall keys ----
function installedAppMatches(app, query) {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return true;
  return `${app?.name || ''} ${app?.publisher || ''} ${app?.version || ''}`.toLowerCase().includes(needle);
}

function installedAppMeta(app) {
  const parts = [];
  if (app?.version) parts.push(app.version);
  if (app?.publisher) parts.push(app.publisher);
  if (app?.installDate) parts.push(app.installDate);
  return parts.length ? parts.join(' · ') : 'no version or publisher recorded';
}

function renderInstalledApps() {
  if (!els.installedAppsList) return;
  els.installedAppsList.replaceChildren();
  const data = state.installedApps;
  const apps = Array.isArray(data?.apps) ? data.apps : [];
  const error = typeof state.installedAppsError === 'string' ? state.installedAppsError : '';
  const query = els.installedAppsFilter ? els.installedAppsFilter.value : '';
  const filtered = apps.filter((app) => installedAppMatches(app, query));

  if (els.installedAppsBadge) {
    if (state.installedAppsBusy) {
      els.installedAppsBadge.textContent = 'reading…';
      els.installedAppsBadge.dataset.state = 'loading';
    } else if (error) {
      els.installedAppsBadge.textContent = 'error';
      els.installedAppsBadge.dataset.state = 'warn';
    } else if (data && Number(data.count) > 0) {
      els.installedAppsBadge.textContent = `${data.count} ${data.count === 1 ? 'program' : 'programs'}`;
      els.installedAppsBadge.dataset.state = 'ready';
    } else {
      els.installedAppsBadge.textContent = '—';
      els.installedAppsBadge.dataset.state = 'empty';
    }
  }
  if (els.installedAppsStatus) {
    const base = 'Read-only list from the Windows uninstall keys. Nothing is uninstalled.';
    if (error) {
      els.installedAppsStatus.textContent = `Scan failed: ${error}${data ? ' · showing the last read' : ''}. ${base}`;
    } else if (state.installedAppsBusy) {
      els.installedAppsStatus.textContent = 'Reading the installed programs…';
    } else if (data && data.readable === false) {
      els.installedAppsStatus.textContent = `${data.detail || 'Could not read the installed programs.'} ${base}`;
    } else if (data && Number(data.count) > 0) {
      const shown = query ? `${filtered.length} of ${apps.length} shown` : `${apps.length} shown`;
      const cap = data.truncated ? ' Only the largest programs are listed.' : '';
      const size = data.sized < data.count ? ` ${data.sized} of ${data.count} carry a size.` : '';
      els.installedAppsStatus.textContent = `${data.detail} ${shown}.${cap}${size} ${base}`;
    } else if (data) {
      els.installedAppsStatus.textContent = `${data.detail} ${base}`;
    } else {
      els.installedAppsStatus.textContent = 'Press scan programs to read the installed list. Nothing is uninstalled.';
    }
  }
  if (els.installedAppsCopy) {
    els.installedAppsCopy.disabled = state.installedAppsBusy || !filtered.length;
  }

  if (!filtered.length) {
    const empty = document.createElement('div');
    empty.className = 'startup-empty';
    empty.textContent = state.installedAppsBusy
      ? 'Reading the installed programs…'
      : data && Number(data.count) > 0
        ? 'No program matches the filter.'
        : 'No programs read yet. Press scan programs.';
    els.installedAppsList.append(empty);
    return;
  }

  for (const app of filtered) {
    const item = document.createElement('div');
    item.className = 'installed-app-row';

    const copy = document.createElement('div');
    copy.className = 'installed-app-copy';
    const name = document.createElement('strong');
    name.textContent = app.name;
    const detail = document.createElement('small');
    detail.textContent = installedAppMeta(app);
    copy.append(name, detail);

    const size = document.createElement('span');
    size.className = 'installed-app-size';
    size.textContent = Number(app.size) > 0 ? formatBytes(app.size) : '—';

    item.append(copy, size);
    els.installedAppsList.append(item);
  }
}

async function loadInstalledApps() {
  if (!api?.getInstalledApps || state.installedAppsBusy) return;
  state.installedAppsBusy = true;
  state.installedAppsError = '';
  if (els.installedAppsScan) els.installedAppsScan.disabled = true;
  renderInstalledApps();
  try {
    const result = await invoke(api.getInstalledApps);
    if (!result || typeof result !== 'object' || !Array.isArray(result.apps)) {
      throw new Error('Windows returned an incomplete program list.');
    }
    state.installedApps = result;
    state.installedAppsAt = Date.now();
    renderInstalledApps();
  } catch (error) {
    state.installedAppsError = error.message;
    renderInstalledApps();
    showToast(`Could not read programs: ${error.message}`, 'error');
  } finally {
    state.installedAppsBusy = false;
    if (els.installedAppsScan) els.installedAppsScan.disabled = false;
    renderInstalledApps();
  }
}

function installedAppListText() {
  const data = state.installedApps;
  const apps = Array.isArray(data?.apps) ? data.apps : [];
  const query = els.installedAppsFilter ? els.installedAppsFilter.value : '';
  const filtered = apps.filter((app) => installedAppMatches(app, query));
  const lines = [`ezuryseth installed programs · ${filtered.length} shown`];
  for (const app of filtered) {
    const size = Number(app.size) > 0 ? formatBytes(app.size) : 'no size';
    lines.push(`${app.name}${app.version ? ` ${app.version}` : ''} · ${size}`);
  }
  return lines.join('\n');
}

async function copyInstalledAppList() {
  if (!api?.copyText) return;
  const text = installedAppListText();
  if (text.split('\n').length < 2) {
    showToast('Scan programs first.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, text);
    showToast('Program list copied.', 'ok');
  } catch (error) {
    showToast(`Could not copy the program list: ${error.message}`, 'error');
  }
}

// ---- listening ports: read-only TCP listeners from Windows ----
function portScopeOf(port) {
  if (port?.scope === 'exposed' || port?.scope === 'loopback') return port.scope;
  return port?.exposed === true ? 'exposed' : 'loopback';
}

// Same rule as src/repair-listeners.js: exposed listeners owned by an ordinary
// user process. Windows services, Explorer, the app itself and unknown names
// are refused there too; this copy only decides the button count and label.
const PORT_REPAIR_CRITICAL = new Set([
  'system', 'system idle process', 'idle', 'registry', 'memory compression', 'memcompression',
  'smss', 'csrss', 'wininit', 'winlogon', 'services', 'lsass', 'lsaiso', 'lsm',
  'svchost', 'fontdrvhost', 'dwm', 'explorer', 'sihost', 'taskhostw', 'ctfmon',
  'runtimebroker', 'searchhost', 'startmenuexperiencehost', 'shellexperiencehost',
  'spoolsv', 'msmpeng', 'msmpsvc', 'nissrv', 'securityhealthservice', 'securityhealthsystray',
  'wudfhost', 'dashost', 'audiodg', 'conhost', 'wlanext', 'spooler',
  'antimalware service executable', 'ezuryseth', 'electron',
]);

function portRepairTargets(ports) {
  const byPid = new Map();
  for (const row of Array.isArray(ports) ? ports : []) {
    if (!row || portScopeOf(row) !== 'exposed') continue;
    const pid = Number(row.pid) || 0;
    const name = String(row.process || '').trim();
    const lower = name.toLowerCase().replace(/\.exe$/, '');
    if (pid < 8 || !lower || lower === 'unknown' || PORT_REPAIR_CRITICAL.has(lower)) continue;
    if (!byPid.has(pid)) byPid.set(pid, { pid, process: name, ports: [] });
    const port = Number(row.port);
    if (port && !byPid.get(pid).ports.includes(port)) byPid.get(pid).ports.push(port);
  }
  return [...byPid.values()].sort((left, right) => (left.ports[0] || 0) - (right.ports[0] || 0) || left.pid - right.pid);
}

function portRepairLine(result) {
  if (!result || typeof result !== 'object') return '';
  const closed = Array.isArray(result.closed) ? result.closed : [];
  const failed = Array.isArray(result.failed) ? result.failed : [];
  const skipped = Array.isArray(result.skipped) ? result.skipped : [];
  const parts = [];
  parts.push(closed.length
    ? `closed ${closed.map((item) => `${item.process || 'process'} :${(item.ports || []).join(',')}`).join(', ')}`
    : 'nothing closed');
  if (failed.length) parts.push(`${failed.length} failed (${failed.map((item) => item.process || item.pid).join(', ')})`);
  if (skipped.length) parts.push(`${skipped.length} skipped (protected)`);
  if (result.cancelled) {
    const left = Array.isArray(result.remaining) ? result.remaining.length : 0;
    parts.push(`cancelled · ${left} left`);
  }
  return `repair all: ${parts.join(' · ')}.`;
}

function portMatches(port, query, scope) {
  const wanted = scope === 'exposed' || scope === 'loopback' ? scope : 'all';
  if (wanted !== 'all' && portScopeOf(port) !== wanted) return false;
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return true;
  const haystack = `${port?.process || ''} ${port?.port || ''} ${port?.address || ''} ${port?.pid ?? ''}`.toLowerCase();
  return haystack.includes(needle);
}

function portService(port) {
  const known = {
    22: 'ssh', 23: 'telnet', 53: 'dns', 80: 'http', 135: 'rpc', 139: 'netbios',
    443: 'https', 445: 'smb', 3389: 'rdp', 3000: 'dev', 3306: 'mysql',
    5432: 'postgres', 6379: 'redis', 27036: 'steam', 8080: 'http alt',
  };
  return known[Number(port?.port)] || '';
}

// One line above the list: how many rows are shown and how they split by
// scope and by well-known service. It counts only the rows the filter, scope
// and search leave visible, so the line always matches the list under it.
function portsSummary(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const exposed = list.filter((port) => portScopeOf(port) === 'exposed').length;
  const loopback = list.filter((port) => portScopeOf(port) === 'loopback').length;
  const known = list.filter((port) => portService(port)).length;
  const total = list.length;
  return `${total} ${total === 1 ? 'port' : 'ports'} · ${exposed} exposed · ${loopback} loopback · ${known} well known`;
}

// Loopback listeners that speak HTTP can open in the browser. Ports whose
// known service is not a web page (ssh, dns, rpc, smb, rdp, databases, steam)
// stay without the button so a click never lands on a dead tab.
const PORT_NO_OPEN = new Set(['ssh', 'telnet', 'dns', 'rpc', 'netbios', 'smb', 'rdp', 'mysql', 'postgres', 'redis', 'steam']);
function portLocalUrl(port) {
  if (portScopeOf(port) !== 'loopback') return '';
  const number = Number(port?.port);
  if (!Number.isInteger(number) || number < 1 || number > 65535) return '';
  if (PORT_NO_OPEN.has(portService(port))) return '';
  return `http://localhost:${number}`;
}

// Copy the local URL of a loopback http port. Uses the Electron clipboard
// bridge first, then the browser clipboard so the browser test can check it.
async function copyPortUrl(url, btn) {
  let done = false;
  if (api?.copyText) {
    try {
      await invoke(api.copyText, url);
      done = true;
    } catch {
      done = false;
    }
  }
  if (!done && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      done = true;
    } catch {
      done = false;
    }
  }
  if (!done) {
    showToast(`Could not copy ${url}.`, 'error');
    return;
  }
  showToast(`Copied ${url}.`, 'ok');
  if (!btn) return;
  btn.classList.add('copied');
  btn.textContent = 'copied';
  clearTimeout(btn._copyTimer);
  btn._copyTimer = setTimeout(() => {
    btn.classList.remove('copied');
    btn.textContent = 'copy';
  }, 900);
}

async function openPortUrl(url) {
  if (!api?.openLocalUrl) return;
  try {
    await invoke(api.openLocalUrl, url);
    showToast(`Opened ${url} in the default browser.`, 'ok');
  } catch (error) {
    showToast(`Could not open ${url}: ${error.message}`, 'error');
  }
}

// Process details card: one read-only lookup for the pid of a port row.
// Shows the exe path, command line, owner and parent process, with copy
// buttons. A failed or finished process shows the reason, never stale data.
function portDetailWhen(iso) {
  if (!iso) return '';
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return '';
  return when.toLocaleString();
}

function portDetailRows(detail) {
  const rows = [];
  if (!detail || typeof detail !== 'object') return rows;
  rows.push(['process', detail.name || 'unknown']);
  rows.push(['pid', String(detail.pid ?? '')]);
  if (detail.user) rows.push(['owner', detail.user]);
  if (detail.path) rows.push(['path', detail.path]);
  if (detail.commandLine) rows.push(['command', detail.commandLine]);
  if (detail.parentPid) {
    rows.push(['parent', `${detail.parentName || 'process'} · pid ${detail.parentPid}`]);
  }
  // Full ancestry: this process, then its parent, grandparent and so on
  // (nearest first, capped by the main process). Answers "what started this?"
  if (Array.isArray(detail.chain) && detail.chain.length) {
    const steps = [{ name: detail.name || 'unknown', pid: detail.pid }, ...detail.chain]
      .filter((item) => item && item.pid)
      .map((item) => `${item.name || 'process'} (${item.pid})`);
    if (steps.length > 1) rows.push(['chain', steps.join(' ← ')]);
  }
  const started = portDetailWhen(detail.startedAt);
  if (started) rows.push(['started', started]);
  return rows;
}

function renderPortDetails() {
  if (!els.portsDetail) return;
  const pid = Math.trunc(Number(state.portDetailPid)) || 0;
  els.portsDetail.hidden = !pid;
  if (!pid) return;
  const title = `${state.portDetailProcess || 'process'} :${state.portDetailPort || ''} · pid ${pid}`;
  if (els.portsDetailTitle) els.portsDetailTitle.textContent = title;
  const detail = state.portDetail && Number(state.portDetail.pid) === pid ? state.portDetail : null;
  let line = '';
  let tone = 'ok';
  if (state.portDetailBusy) {
    line = 'reading process details…';
    tone = 'ok';
  } else if (state.portDetailError) {
    line = state.portDetailError;
    tone = 'warn';
  }
  if (els.portsDetailStatus) {
    els.portsDetailStatus.hidden = !line;
    els.portsDetailStatus.textContent = line;
    els.portsDetailStatus.dataset.state = tone;
  }
  if (els.portsDetailGrid) {
    els.portsDetailGrid.replaceChildren();
    for (const [label, value] of portDetailRows(detail)) {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      dd.title = value;
      dd.dataset.field = label;
      els.portsDetailGrid.append(dt, dd);
    }
  }
  if (els.portsDetailCopyPath) els.portsDetailCopyPath.disabled = !(detail && detail.path);
  if (els.portsDetailCopyCmd) els.portsDetailCopyCmd.disabled = !(detail && detail.commandLine);
  if (els.portsList) {
    for (const button of els.portsList.querySelectorAll('.port-info')) {
      const rowPid = Math.trunc(Number(button.dataset.pid)) || 0;
      button.setAttribute('aria-pressed', rowPid > 0 && rowPid === pid && detail ? 'true' : 'false');
    }
  }
}

async function loadPortDetails(port) {
  const pid = Math.trunc(Number(port?.pid)) || 0;
  if (!pid) return;
  if (state.portDetailPid === pid && state.portDetail && !state.portDetailError) {
    closePortDetails();
    return;
  }
  state.portDetailPid = pid;
  state.portDetailPort = Math.trunc(Number(port?.port)) || 0;
  state.portDetailProcess = String(port?.process || 'unknown');
  state.portDetail = null;
  state.portDetailError = '';
  state.portDetailBusy = true;
  renderPortDetails();
  if (!api?.getPortDetails) {
    state.portDetailBusy = false;
    state.portDetailError = 'Process details are not available in this build.';
    renderPortDetails();
    return;
  }
  try {
    const result = await invoke(api.getPortDetails, { pid });
    if (state.portDetailPid !== pid) return;
    if (result && result.readable === true) {
      state.portDetail = result;
    } else {
      state.portDetailError = (result && result.detail) || 'Could not read the process details.';
    }
  } catch (error) {
    if (state.portDetailPid === pid) state.portDetailError = error?.message || 'Could not read the process details.';
  } finally {
    if (state.portDetailPid === pid) {
      state.portDetailBusy = false;
      renderPortDetails();
    }
  }
}

function closePortDetails() {
  state.portDetailPid = 0;
  state.portDetail = null;
  state.portDetailError = '';
  state.portDetailBusy = false;
  renderPortDetails();
}

async function copyPortDetailField(field, label, btn) {
  const detail = state.portDetail;
  const value = detail && typeof detail[field] === 'string' ? detail[field] : '';
  if (!value) return;
  let done = false;
  if (api?.copyText) {
    try {
      await invoke(api.copyText, value);
      done = true;
    } catch {
      done = false;
    }
  }
  if (!done && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      done = true;
    } catch {
      done = false;
    }
  }
  if (!done) {
    showToast(`Could not copy the ${label}.`, 'error');
    return;
  }
  showToast(`Copied the ${label}.`, 'ok');
  if (!btn) return;
  btn.classList.add('copied');
  clearTimeout(btn._copyTimer);
  btn._copyTimer = setTimeout(() => btn.classList.remove('copied'), 900);
}

function portMeta(port) {
  return `pid ${port?.pid ?? 0} · ${port?.address || '*'}`;
}

function portSortValue(port) {
  const scope = portScopeOf(port);
  return { risk: scope === 'exposed' ? 0 : 1, port: Number(port?.port) || 0, process: String(port?.process || '').toLowerCase() };
}

function sortPorts(list, mode) {
  const wanted = mode === 'risk' || mode === 'process' ? mode : 'port';
  const copy = [...list];
  copy.sort((left, right) => {
    const a = portSortValue(left);
    const b = portSortValue(right);
    if (wanted === 'risk') return a.risk - b.risk || a.port - b.port || a.process.localeCompare(b.process);
    if (wanted === 'process') return a.process.localeCompare(b.process) || a.port - b.port;
    // Default order keeps the Windows read order: by port, then process name,
    // then address, the same order the scanner already delivers.
    return 0;
  });
  return copy;
}

function visiblePorts() {
  const data = state.ports;
  const ports = Array.isArray(data?.ports) ? data.ports : [];
  const query = els.portsFilter ? els.portsFilter.value : '';
  const scope = state.portsScope === 'exposed' || state.portsScope === 'loopback' ? state.portsScope : 'all';
  const sort = state.portsSort === 'risk' || state.portsSort === 'process' ? state.portsSort : 'port';
  return sortPorts(ports.filter((port) => portMatches(port, query, scope)), sort);
}

function portsCsv(ports) {
  const cell = (value) => {
    const text = String(value ?? '');
    const needsQuote = text.includes(',') || text.includes('"') || /[\r\n]/.test(text);
    return needsQuote ? '"' + text.split('"').join('""') + '"' : text;
  };
  const rows = [['process', 'port', 'address', 'pid', 'scope']];
  for (const port of ports) {
    rows.push([port.process || 'unknown', port.port, port.address || '*', port.pid ?? 0, portScopeOf(port)]);
  }
  return rows.map((row) => row.map(cell).join(',')).join('\r\n');
}


function portsMarkdown(ports) {
  const esc = (value) => String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const rows = [['process', 'port', 'address', 'pid', 'scope']];
  for (const port of ports) {
    rows.push([port.process || 'unknown', port.port, port.address || '*', port.pid ?? 0, portScopeOf(port)]);
  }
  const head = '| ' + rows[0].join(' | ') + ' |';
  const rule = '| ' + rows[0].map(() => '---').join(' | ') + ' |';
  const body = rows.slice(1).map((row) => '| ' + row.map(esc).join(' | ') + ' |');
  return [head, rule, ...body].join('\n');
}

// Saved port profiles: a named set of port numbers taken from the scan and
// kept in the preferences file. A click shows how many of them are running
// right now and marks the matching rows; the delete button removes it.
const MAX_PORT_PROFILES = 8;

function normalizePortProfiles(input) {
  const list = Array.isArray(input) ? input : [];
  const clean = [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const name = String(item.name == null ? '' : item.name).trim().slice(0, 32);
    if (!name) continue;
    if (clean.some((profile) => profile.name.toLowerCase() === name.toLowerCase())) continue;
    const ports = [...new Set((Array.isArray(item.ports) ? item.ports : [])
      .map((value) => Math.trunc(Number(value)))
      .filter((value) => value > 0 && value < 65536))]
      .sort((a, b) => a - b)
      .slice(0, 40);
    if (!ports.length) continue;
    clean.push({ name, ports });
    if (clean.length >= MAX_PORT_PROFILES) break;
  }
  return clean;
}

function portProfileSummary(profile, ports) {
  const list = Array.isArray(ports) ? ports : [];
  const wanted = new Set((profile && profile.ports) || []);
  const running = new Set();
  let exposed = 0;
  for (const port of list) {
    const number = Number(port && port.port);
    if (!wanted.has(number)) continue;
    running.add(number);
    if (portScopeOf(port) === 'exposed') exposed += 1;
  }
  const total = wanted.size;
  const missing = total - running.size;
  return {
    name: profile.name,
    total,
    running: running.size,
    exposed,
    missing,
    text: `${profile.name}: ${running.size} of ${total} ${total === 1 ? 'port' : 'ports'} running`
      + `${exposed ? ` · ${exposed} exposed` : ''}${missing ? ` · ${missing} closed` : ''}`,
  };
}

function buildPortReport(data) {
  const input = data || {};
  const ports = Array.isArray(input.ports) ? input.ports : [];
  const profiles = normalizePortProfiles(input.profiles);
  const lines = ['Ezuryseth report', `Version: ${input.version || 'unknown'}`, `Generated: ${input.generatedAt || ''}`, ''];
  lines.push('Listening ports');
  lines.push(input.portsDetail || 'No port scan yet.');
  const exposed = ports.filter((port) => portScopeOf(port) === 'exposed').length;
  lines.push(`${ports.length} ${ports.length === 1 ? 'port' : 'ports'} listed · ${exposed} exposed · ${ports.length - exposed} loopback`);
  for (const port of ports) {
    lines.push(`${port.process || 'unknown'} :${port.port} · ${port.address || '*'} · pid ${port.pid ?? 0} · ${portScopeOf(port)}`);
  }
  if (profiles.length) {
    lines.push('');
    lines.push('Port profiles');
    for (const profile of profiles) lines.push(portProfileSummary(profile, ports).text);
  }
  if (input.battery) {
    lines.push('');
    lines.push('Battery');
    lines.push(`${input.battery.state || 'unknown'} · ${input.battery.percent ?? '—'}% · health ${input.battery.health ?? '—'}%`);
  }
  if (input.performance) {
    lines.push('');
    lines.push('Performance score');
    lines.push(`${input.performance.score ?? '—'}/100 ${input.performance.grade || ''} · ${input.performance.summary || ''}`);
  }
  lines.push('');
  lines.push('Read-only report. Nothing was changed.');
  return lines.join('\n');
}

function renderPortProfiles(ports) {
  if (!els.portsProfiles) return;
  const profiles = normalizePortProfiles(state.portProfiles);
  els.portsProfiles.replaceChildren();
  els.portsProfiles.hidden = !profiles.length;
  for (const profile of profiles) {
    const info = portProfileSummary(profile, ports);
    const wrap = document.createElement('span');
    wrap.className = 'port-profile-chip';
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'large-file-chip port-chip port-profile';
    chip.dataset.profile = profile.name;
    chip.setAttribute('aria-pressed', state.portProfileActive === profile.name ? 'true' : 'false');
    chip.textContent = `${profile.name} ${info.running}/${info.total}`;
    chip.title = info.text;
    chip.addEventListener('click', () => {
      state.portProfileActive = state.portProfileActive === profile.name ? '' : profile.name;
      renderPorts();
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'port-profile-x';
    remove.dataset.profileX = profile.name;
    remove.textContent = '×';
    remove.title = `Delete profile ${profile.name}`;
    remove.setAttribute('aria-label', `Delete profile ${profile.name}`);
    remove.addEventListener('click', () => {
      state.portProfiles = normalizePortProfiles(state.portProfiles).filter((item) => item.name !== profile.name);
      if (state.portProfileActive === profile.name) state.portProfileActive = '';
      savePortProfiles();
      renderPorts();
      showToast(`Deleted ${profile.name}.`);
    });
    wrap.append(chip, remove);
    els.portsProfiles.append(wrap);
  }
}

function savePortProfiles() {
  if (!api || !api.savePrefs) return Promise.resolve();
  return Promise.resolve(api.savePrefs({ portProfiles: normalizePortProfiles(state.portProfiles) })).catch(() => {});
}

function loadPortProfiles() {
  if (!api || !api.getPrefs) return Promise.resolve();
  return Promise.resolve(api.getPrefs())
    .then((result) => {
      const prefs = result && typeof result === 'object' && result.ok !== false
        ? (Object.prototype.hasOwnProperty.call(result, 'data') ? result.data : result)
        : null;
      state.portProfiles = normalizePortProfiles(prefs && prefs.portProfiles);
      renderPorts();
    })
    .catch(() => {});
}

// Watched ports: pinned port numbers kept in prefs. After every scan the app
// compares which watched ports were listening before and which listen now, and
// says so in a toast and in the chips under the filter box.
const MAX_WATCH_PORTS = 24;

function normalizePortWatch(input) {
  const list = Array.isArray(input) ? input : [];
  const seen = new Set();
  for (const item of list) {
    const number = Math.trunc(Number(item));
    if (!Number.isFinite(number) || number < 1 || number > 65535) continue;
    seen.add(number);
    if (seen.size >= MAX_WATCH_PORTS) break;
  }
  return [...seen].sort((a, b) => a - b);
}

function openPortNames(ports) {
  const map = new Map();
  for (const port of Array.isArray(ports) ? ports : []) {
    const number = Math.trunc(Number(port && port.port));
    if (!Number.isFinite(number) || number < 1) continue;
    if (!map.has(number)) map.set(number, String(port.process || 'unknown'));
  }
  return map;
}

// First scan (previous === null) is only a baseline and reports no events.
function watchDiff(previousPorts, nextPorts, watch) {
  const wanted = normalizePortWatch(watch);
  const opened = [];
  const closed = [];
  if (previousPorts === null || previousPorts === undefined) return { opened, closed, first: true };
  const before = openPortNames(previousPorts);
  const after = openPortNames(nextPorts);
  for (const number of wanted) {
    const was = before.has(number);
    const now = after.has(number);
    if (now && !was) opened.push({ port: number, process: after.get(number) });
    if (was && !now) closed.push({ port: number });
  }
  return { opened, closed, first: false };
}

function savePortWatch() {
  if (!api || !api.savePrefs) return Promise.resolve();
  return Promise.resolve(api.savePrefs({ portWatch: normalizePortWatch(state.portWatch) })).catch(() => {});
}

function loadPortWatch() {
  if (!api || !api.getPrefs) return Promise.resolve();
  return Promise.resolve(api.getPrefs())
    .then((result) => {
      const prefs = result && typeof result === 'object' && result.ok !== false
        ? (Object.prototype.hasOwnProperty.call(result, 'data') ? result.data : result)
        : null;
      state.portWatch = normalizePortWatch(prefs && prefs.portWatch);
      if (state.portWatch.length) state.portWatchPrev = state.ports && Array.isArray(state.ports.ports) ? state.ports.ports : null;
      renderPorts();
    })
    .catch(() => {});
}

function togglePortWatch(number) {
  const port = Math.trunc(Number(number));
  if (!Number.isFinite(port) || port < 1) return;
  const list = normalizePortWatch(state.portWatch);
  if (list.includes(port)) {
    state.portWatch = list.filter((item) => item !== port);
    showToast(`Stopped watching port ${port}.`);
  } else {
    if (list.length >= MAX_WATCH_PORTS) {
      showToast(`${MAX_WATCH_PORTS} watched ports is the limit. Remove one first.`, 'warn');
      return;
    }
    state.portWatch = normalizePortWatch([...list, port]);
    showToast(`Watching port ${port}. You get a notice when it opens or closes.`);
  }
  // The next scan compares against this one, so pinning a port that is open
  // right now does not fire a false "opened" notice.
  state.portWatchPrev = state.ports && Array.isArray(state.ports.ports) ? state.ports.ports : null;
  savePortWatch();
  renderPorts();
}

function renderPortWatch(ports) {
  if (!els.portsWatch) return;
  const watched = normalizePortWatch(state.portWatch);
  els.portsWatch.replaceChildren();
  els.portsWatch.hidden = !watched.length;
  if (!watched.length) return;
  const open = openPortNames(ports);
  for (const number of watched) {
    const isOpen = open.has(number);
    const wrap = document.createElement('span');
    wrap.className = 'port-watch-chip';
    wrap.dataset.open = isOpen ? '1' : '0';
    wrap.dataset.watchPort = String(number);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'large-file-chip port-chip';
    chip.textContent = `watching :${number} · ${isOpen ? `open (${open.get(number)})` : 'closed'}`;
    chip.title = isOpen
      ? `Port ${number} is listening (${open.get(number)}). Click to filter the list.`
      : `Port ${number} is not listening right now. Click to filter the list.`;
    chip.addEventListener('click', () => {
      if (els.portsFilter) els.portsFilter.value = String(number);
      renderPorts();
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'port-watch-toggle port-profile-x';
    remove.dataset.watchOff = String(number);
    remove.textContent = '×';
    remove.title = `Stop watching port ${number}`;
    remove.setAttribute('aria-label', `Stop watching port ${number}`);
    remove.addEventListener('click', () => togglePortWatch(number));
    wrap.append(chip, remove);
    els.portsWatch.append(wrap);
  }
}

function saveCurrentPortProfile() {
  const filtered = visiblePorts();
  if (!filtered.length) {
    showToast('Scan ports first.', 'warn');
    return;
  }
  const profiles = normalizePortProfiles(state.portProfiles);
  if (profiles.length >= MAX_PORT_PROFILES) {
    showToast('Eight profiles is the limit. Delete one first.', 'warn');
    return;
  }
  const ports = [...new Set(filtered.map((port) => Math.trunc(Number(port.port))).filter((number) => number > 0))].sort((a, b) => a - b);
  let number = profiles.length + 1;
  while (profiles.some((profile) => profile.name === `Profile ${number}`)) number += 1;
  const name = `Profile ${number}`;
  profiles.push({ name, ports });
  state.portProfiles = profiles;
  state.portProfileActive = name;
  savePortProfiles();
  renderPorts();
  showToast(`Saved ${name}: ${ports.length} ${ports.length === 1 ? 'port' : 'ports'}.`);
}

function savePortReport() {
  const text = buildPortReport({
    version: state.info?.version || '',
    generatedAt: new Date().toISOString(),
    portsDetail: state.ports?.detail || '',
    ports: Array.isArray(state.ports?.ports) ? state.ports.ports : [],
    profiles: state.portProfiles,
    battery: state.battery || null,
    performance: state.performance || null,
  });
  const filename = `ezuryseth-report-${new Date().toISOString().slice(0, 10)}.txt`;
  if (typeof saveTextFile === 'function') saveTextFile(filename, text);
  else saveCsv(filename, text);
  state.lastReportName = filename;
  showToast(`Saved ${filename} to Downloads.`);
}

function renderPorts() {
  if (!els.portsList) return;
  els.portsList.replaceChildren();
  const data = state.ports;
  const ports = Array.isArray(data?.ports) ? data.ports : [];
  const error = typeof state.portsError === 'string' ? state.portsError : '';
  const query = els.portsFilter ? els.portsFilter.value : '';
  const scope = state.portsScope === 'exposed' || state.portsScope === 'loopback' ? state.portsScope : 'all';
  const sort = state.portsSort === 'risk' || state.portsSort === 'process' ? state.portsSort : 'port';
  const filtered = sortPorts(ports.filter((port) => portMatches(port, query, scope)), sort);
  const counts = {
    all: ports.length,
    exposed: ports.filter((port) => portScopeOf(port) === 'exposed').length,
    loopback: ports.filter((port) => portScopeOf(port) === 'loopback').length,
  };

  if (els.portsSummary) {
    els.portsSummary.hidden = filtered.length === 0;
    els.portsSummary.textContent = filtered.length ? portsSummary(filtered) : '';
  }

  if (els.portsTool) {
    els.portsTool.dataset.state = state.portsBusy ? 'loading' : error ? 'warn' : data && Number(data.count) > 0 ? 'ready' : 'empty';
  }
  if (els.portsBadge) {
    if (state.portsBusy) {
      els.portsBadge.textContent = 'reading…';
      els.portsBadge.dataset.state = 'loading';
    } else if (error) {
      els.portsBadge.textContent = 'error';
      els.portsBadge.dataset.state = 'warn';
    } else if (data && Number(data.count) > 0) {
      els.portsBadge.textContent = `${data.count} ${data.count === 1 ? 'port' : 'ports'}`;
      els.portsBadge.dataset.state = 'ready';
    } else {
      els.portsBadge.textContent = '—';
      els.portsBadge.dataset.state = 'empty';
    }
  }
  if (els.portsStatus) {
    const base = 'TCP listeners from Windows. The scan changes nothing. Repair all closes exposed listeners held by ordinary user processes, never Windows services. No admin rights are needed.';
    if (error) {
      els.portsStatus.textContent = `Scan failed: ${error}${data ? ' · showing the last read' : ''}. ${base}`;
    } else if (state.portsBusy) {
      els.portsStatus.textContent = 'Reading the listening TCP ports…';
    } else if (data && data.readable === false) {
      els.portsStatus.textContent = `${data.detail || 'Could not read the listening ports.'} ${base}`;
    } else if (data && Number(data.count) > 0) {
      const filteredView = scope !== 'all' || String(query || '').trim();
      const shown = filteredView ? `${filtered.length} of ${ports.length} shown` : `${ports.length} shown`;
      const cap = data.truncated ? ' Only the first listeners are listed.' : '';
      els.portsStatus.textContent = `${data.detail} ${shown}.${cap} ${base}`;
    } else if (data) {
      els.portsStatus.textContent = `${data.detail} ${base}`;
    } else {
      els.portsStatus.textContent = 'Press scan ports to read the listening TCP ports. Nothing is changed.';
    }
  }
  if (els.portsScopes) {
    for (const button of els.portsScopes.querySelectorAll('button[data-port-scope]')) {
      const key = button.dataset.portScope;
      button.textContent = `${key} ${counts[key] ?? 0}`;
      button.setAttribute('aria-pressed', key === scope ? 'true' : 'false');
    }
  }
  if (els.portsSort) {
    for (const button of els.portsSort.querySelectorAll('button[data-port-sort]')) {
      button.setAttribute('aria-pressed', button.dataset.portSort === sort ? 'true' : 'false');
    }
  }
  for (const button of [els.portsCopy, els.portsCsv, els.portsMarkdown, els.portsProfile]) {
    if (button) button.disabled = state.portsBusy || !filtered.length;
  }
  const repairTargets = portRepairTargets(ports);
  if (els.portsRepair) {
    els.portsRepair.disabled = state.portsBusy || state.portsRepairBusy || !repairTargets.length;
    els.portsRepair.textContent = state.portsRepairBusy
      ? 'repairing…'
      : `repair all${repairTargets.length ? ` (${repairTargets.length})` : ''}`;
    els.portsRepair.title = repairTargets.length
      ? `Close the exposed listeners held by: ${repairTargets.map((t) => `${t.process} :${t.ports.join(',')}`).join(' · ')}. Windows services are never touched.`
      : 'No exposed port is held by an ordinary user process.';
  }
  if (els.portsRepairCancel) els.portsRepairCancel.hidden = !state.portsRepairBusy;
  if (els.portsRepairResult) {
    const line = state.portsRepairBusy ? 'Closing exposed listeners…' : state.portsRepairResult;
    els.portsRepairResult.hidden = !line;
    els.portsRepairResult.textContent = line || '';
    els.portsRepairResult.dataset.state = state.portsRepairError || state.portsRepairResult.includes('failed') ? 'warn' : 'ok';
  }
  renderPortProfiles(ports);
  renderPortWatch(ports);
  renderPortDetails();
  const profiles = normalizePortProfiles(state.portProfiles);
  const activeProfile = state.portProfileActive
    ? profiles.find((profile) => profile.name === state.portProfileActive) : null;
  if (activeProfile && els.portsSummary) {
    const info = portProfileSummary(activeProfile, ports);
    els.portsSummary.hidden = false;
    els.portsSummary.textContent = info.text;
  }
  if (els.portsScan) {
    els.portsScan.textContent = data && !error ? 'scan again' : 'scan ports';
  }

  if (!filtered.length) {
    const empty = document.createElement('div');
    empty.className = 'startup-empty';
    empty.textContent = state.portsBusy
      ? 'Reading the listening TCP ports…'
      : data && Number(data.count) > 0
        ? 'No listening port matches the filter.'
        : 'No listening ports read yet. Press scan ports.';
    els.portsList.append(empty);
    return;
  }

  for (const port of filtered) {
    const item = document.createElement('div');
    item.className = 'installed-app-row port-row';
    if (activeProfile && activeProfile.ports.includes(Math.trunc(Number(port.port)))) {
      item.classList.add('profile-hit');
      item.dataset.profileHit = '1';
    }
    const copy = document.createElement('div');
    copy.className = 'installed-app-copy';
    const name = document.createElement('strong');
    name.textContent = `${port.process || 'unknown'} :${port.port}`;
    const detail = document.createElement('small');
    detail.textContent = portMeta(port);
    copy.append(name);
    const service = portService(port);
    if (service) {
      const tag = document.createElement('span');
      tag.className = 'port-service';
      tag.dataset.service = service;
      tag.textContent = service;
      copy.append(tag);
    }
    copy.append(detail);
    const flag = document.createElement('span');
    flag.className = 'installed-app-size port-flag';
    flag.dataset.scope = portScopeOf(port);
    flag.textContent = portScopeOf(port);
    item.append(copy, flag);
    const watchPort = Math.trunc(Number(port.port));
    const watchBtn = document.createElement('button');
    watchBtn.type = 'button';
    watchBtn.className = 'btn btn-ghost port-watch';
    watchBtn.dataset.watch = String(watchPort);
    const isWatched = normalizePortWatch(state.portWatch).includes(watchPort);
    watchBtn.setAttribute('aria-pressed', isWatched ? 'true' : 'false');
    watchBtn.textContent = isWatched ? 'watching' : 'watch';
    watchBtn.title = isWatched ? `Stop watching port ${watchPort}` : `Get a notice when port ${watchPort} opens or closes`;
    watchBtn.setAttribute('aria-label', watchBtn.title);
    watchBtn.addEventListener('click', () => togglePortWatch(watchPort));
    item.append(watchBtn);
    const rowPid = Math.trunc(Number(port.pid)) || 0;
    const infoBtn = document.createElement('button');
    infoBtn.type = 'button';
    infoBtn.className = 'btn btn-ghost port-info';
    infoBtn.dataset.pid = String(rowPid);
    const infoOpen = rowPid > 0 && state.portDetailPid === rowPid && !state.portDetailError && !state.portDetailBusy && state.portDetail;
    infoBtn.setAttribute('aria-pressed', infoOpen ? 'true' : 'false');
    infoBtn.textContent = 'info';
    infoBtn.title = `Show the process behind ${port.process || 'this port'} (pid ${rowPid})`;
    infoBtn.setAttribute('aria-label', infoBtn.title);
    infoBtn.disabled = !rowPid;
    infoBtn.addEventListener('click', () => loadPortDetails(port));
    item.append(infoBtn);
    const localUrl = portLocalUrl(port);
    if (localUrl) {
      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'btn btn-ghost port-open';
      openBtn.dataset.url = localUrl;
      openBtn.textContent = 'open';
      openBtn.title = `Open ${localUrl} in the default browser`;
      openBtn.setAttribute('aria-label', `Open ${localUrl} in the default browser`);
      openBtn.addEventListener('click', () => openPortUrl(localUrl));
      item.append(openBtn);
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-ghost port-copy';
      copyBtn.dataset.url = localUrl;
      copyBtn.textContent = 'copy';
      copyBtn.title = `Copy ${localUrl}`;
      copyBtn.setAttribute('aria-label', `Copy ${localUrl}`);
      copyBtn.addEventListener('click', () => copyPortUrl(localUrl, copyBtn));
      item.append(copyBtn);
    }
    els.portsList.append(item);
  }
}

async function repairExposedPorts() {
  if (!api?.repairListeners || state.portsBusy || state.portsRepairBusy) return;
  const ports = Array.isArray(state.ports?.ports) ? state.ports.ports : [];
  const targets = portRepairTargets(ports);
  if (!targets.length) {
    showToast('No exposed port is held by an ordinary user process.', 'warn');
    return;
  }
  state.portsRepairBusy = true;
  state.portsRepairError = '';
  state.portsRepairResult = '';
  renderPorts();
  try {
    const result = await invoke(api.repairListeners, { pids: targets.map((target) => target.pid) });
    state.portsRepairResult = portRepairLine(result);
    const closed = Array.isArray(result?.closed) ? result.closed.length : 0;
    showToast(
      closed
        ? `Repair all closed ${closed} exposed ${closed === 1 ? 'listener' : 'listeners'}.`
        : 'Repair all finished with nothing closed.',
      closed ? 'ok' : 'warn'
    );
  } catch (error) {
    state.portsRepairError = error?.message || 'Repair failed.';
    state.portsRepairResult = `repair all failed: ${state.portsRepairError}`;
    showToast(`Repair all failed: ${state.portsRepairError}`, 'error');
  } finally {
    state.portsRepairBusy = false;
    renderPorts();
  }
  await loadListeningPorts();
}

async function cancelPortRepair() {
  if (!api?.cancelRepair) return;
  try {
    await invoke(api.cancelRepair);
  } catch {
    // The run can end between the click and the cancel; the result line
    // already says how many processes were closed.
  }
}

async function loadListeningPorts() {
  if (!api?.getListeningPorts || state.portsBusy) return;
  state.portsBusy = true;
  state.portsError = '';
  if (els.portsScan) els.portsScan.disabled = true;
  renderPorts();
  try {
    const result = await invoke(api.getListeningPorts);
    if (!result || typeof result !== 'object' || !Array.isArray(result.ports)) {
      throw new Error('Windows returned an incomplete port list.');
    }
    const previous = state.portWatchPrev;
    const diff = watchDiff(previous, result.ports, state.portWatch);
    state.ports = result;
    state.portsAt = Date.now();
    state.portWatchPrev = result.ports;
    renderPorts();
    if (!diff.first) {
      for (const item of diff.opened) {
        showToast(`Watched port ${item.port} opened (${item.process}).`);
      }
      for (const item of diff.closed) {
        showToast(`Watched port ${item.port} closed.`, 'warn');
      }
    }
  } catch (error) {
    state.portsError = error.message;
    renderPorts();
    showToast(`Could not read ports: ${error.message}`, 'error');
  } finally {
    state.portsBusy = false;
    if (els.portsScan) els.portsScan.disabled = false;
    renderPorts();
  }
}

function savePortCsv() {
  const filtered = visiblePorts();
  if (!filtered.length) {
    showToast('Scan ports first.', 'warn');
    return;
  }
  const now = new Date();
  saveCsv(`ezuryseth-listening-ports-${now.toISOString().slice(0, 10)}.csv`, portsCsv(filtered));
  showToast(`Saved ${filtered.length} listening ${filtered.length === 1 ? 'port' : 'ports'} to Downloads.`);
}

function portListText() {
  const filtered = visiblePorts();
  const lines = [`ezuryseth listening ports · ${filtered.length} shown`];
  for (const port of filtered) {
    lines.push(`${port.process || 'unknown'} :${port.port} · ${port.address || '*'} · pid ${port.pid ?? 0} · ${portScopeOf(port)}`);
  }
  return lines.join('\n');
}

async function copyPortTable() {
  if (!api?.copyText) return;
  const filtered = visiblePorts();
  if (!filtered.length) {
    showToast('Scan ports first.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, portsMarkdown(filtered));
    showToast(`Copied ${filtered.length} listening ${filtered.length === 1 ? 'port' : 'ports'} as a Markdown table.`, 'ok');
  } catch (error) {
    showToast(`Could not copy the port table: ${error.message}`, 'error');
  }
}

async function copyPortList() {
  if (!api?.copyText) return;
  const text = portListText();
  if (text.split('\n').length < 2) {
    showToast('Scan ports first.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, text);
    showToast('Port list copied.', 'ok');
  } catch (error) {
    showToast(`Could not copy the port list: ${error.message}`, 'error');
  }
}

  function wire() {
    els.networkOptimizeBtn.addEventListener('click', optimizeNetwork);
    els.networkTweaksRestore?.addEventListener('click', restoreNetworkTuneUp);
    els.latencyTestBtn.addEventListener('click', measureLatency);
    els.networkAuditRefresh.addEventListener('click', loadNetworkAudit);
    els.tcpApply.addEventListener('click', applyTcpLatencyProfile);
    els.tcpRestore.addEventListener('click', restoreTcpLatencyProfile);
    els.dnsBenchmark?.addEventListener('click', benchmarkDnsResolvers);
    els.dnsApply?.addEventListener('click', applyFastestDns);
    els.dnsRestore?.addEventListener('click', restoreDnsSettings);
    els.storageRefresh?.addEventListener('click', loadStorageState);
    els.storageTrim?.addEventListener('click', trimSsdVolumes);
    els.powerApply.addEventListener('click', applyPowerProfile);
    els.powerRestore.addEventListener('click', restorePowerProfile);
    els.powerThrottlingApply?.addEventListener('click', applyPowerThrottlingProfile);
    els.powerThrottlingRestore?.addEventListener('click', restorePowerThrottlingProfile);
    els.ultimatePerformanceApply?.addEventListener('click', applyUltimatePerformanceProfile);
    els.ultimatePerformanceRestore?.addEventListener('click', restoreUltimatePerformanceProfile);
    els.openTweakAudit.addEventListener('click', openTweakAudit);
    els.tweakAuditClose.addEventListener('click', closeTweakAudit);
    els.tweakAuditDialog.addEventListener('click', (event) => {
      if (event.target === els.tweakAuditDialog) closeTweakAudit();
    });
    els.tweakAuditDialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeTweakAudit();
      }
    });
    els.tweakAuditPurposeFilters.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-purpose]');
      if (button) setTweakAuditPurpose(button.dataset.purpose);
    });
    els.tweakAuditEvidenceFilters.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-verdict]');
      if (button) setTweakAuditVerdict(button.dataset.verdict);
    });
    els.startupRefresh.addEventListener('click', loadStartupApps);
    els.startupFilter?.addEventListener('input', (event) => {
      state.startupFilter = event.target.value;
      renderStartupApps();
    });
    els.taskbarBackup?.addEventListener('click', backupTaskbarLayout);
    els.taskbarRestore?.addEventListener('click', restoreTaskbarLayout);
    els.serviceApply.addEventListener('click', applyServiceProfile);
    els.serviceRestore.addEventListener('click', restoreServiceProfile);
    els.processRefresh.addEventListener('click', loadProcesses);
    wireThemePanel();
    els.installedAppsScan?.addEventListener('click', loadInstalledApps);
    els.installedAppsCopy?.addEventListener('click', copyInstalledAppList);
    els.installedAppsFilter?.addEventListener('input', renderInstalledApps);
    els.portsScan?.addEventListener('click', loadListeningPorts);
    els.portsProfile?.addEventListener('click', saveCurrentPortProfile);
    els.portsReport?.addEventListener('click', savePortReport);
    els.portsRepair?.addEventListener('click', repairExposedPorts);
    els.portsRepairCancel?.addEventListener('click', cancelPortRepair);
    els.portsDetailClose?.addEventListener('click', closePortDetails);
    els.portsDetailCopyPath?.addEventListener('click', () => copyPortDetailField('path', 'path', els.portsDetailCopyPath));
    els.portsDetailCopyCmd?.addEventListener('click', () => copyPortDetailField('commandLine', 'command line', els.portsDetailCopyCmd));
    els.portsCopy?.addEventListener('click', copyPortList);
    els.portsFilter?.addEventListener('input', renderPorts);
    els.portsCsv?.addEventListener('click', savePortCsv);
    els.portsMarkdown?.addEventListener('click', copyPortTable);
    els.portsSort?.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-port-sort]');
      if (!button) return;
      state.portsSort = button.dataset.portSort;
      renderPorts();
    });
    els.portsScopes?.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-port-scope]');
      if (!button) return;
      state.portsScope = button.dataset.portScope;
      renderPorts();
    });
    els.restoreWindowsBtn.addEventListener('click', restoreWindowsSettings);
    els.clearShaderCaches.addEventListener('click', repairGraphicsCaches);
  }

  return { load: loadAdvancedData, wire, refresh, refreshRollback };
  };
})();
