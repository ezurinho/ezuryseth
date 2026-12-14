'use strict';

/* ---------------- Actions ---------------- */

function setBusy(busy) {
  state.busy = busy;
  els.optimizeBtn.disabled = busy;
  els.optimizeBtn.classList.toggle('is-busy', busy);
  els.ctaIcon.innerHTML = busy ? '<span class="spinner"></span>' : MARK_SVG;
  els.ctaTitle.textContent = busy ? 'Optimizing…' : 'Optimize PC';
  els.ctaSub.textContent = busy ? 'Do not close the app' : '';
  if (els.quickOptimizeBtn) els.quickOptimizeBtn.disabled = busy;
  if (els.optimizePcBtn) {
    els.optimizePcBtn.disabled = busy;
    els.optimizePcBtn.classList.toggle('is-busy', busy);
  }
  if (els.restoreWindowsBtn) {
    if (busy) {
      els.restoreWindowsBtn.disabled = true;
      els.restoreWindowsBtn.title = 'Wait for the optimization to finish.';
    } else {
      void loadRollbackState();
    }
  }
  if (busy) renderQuickMode();
  if (!busy) renderQuickMode();
}

async function runOptimization({ quick = false } = {}) {
  if (state.busy) return;
  if (state.rollbackBusy) {
    showToast('Wait for Windows rollback to finish.', 'warn');
    return;
  }

  setBusy(true);
  setLogState('Running', 'busy');
  addLog({
    status: 'info',
    title: quick ? 'Standard optimization started' : 'Optimization started',
    detail: 'Windows, privacy, cleanup and network.',
  });

  try {
    const report = await invoke(api.optimize, {});
    addLog({
      status: 'info',
      title: 'Optimization finished',
      detail: `${report.profile.name} · ${Math.round(report.durationMs / 1000)} s.`,
    });
    for (const step of report.steps) {
      addLog({ status: step.status, title: step.title, detail: step.detail, meta: step.meta });
    }

    const summary = report.summary || {};
    const parts = [];
    if (summary.deletedFiles) parts.push(`${summary.deletedFiles.toLocaleString('en-US')} files deleted`);
    parts.push(`${formatBytes(summary.freedBytes)} freed`);
    if (summary.systemTweaks && summary.systemTweaks.count) {
      parts.push(`${summary.systemTweaks.count} Windows values`);
    }
    if (summary.failedFiles) parts.push(`${summary.failedFiles} files in use`);
    addLog({ status: 'ok', title: 'Summary', detail: `${parts.join(' · ')}.` });

    state.lastReportText = buildReportText(report);
    els.copyReport.disabled = false;

    const statuses = report.steps.map((step) => step.status);
    const hasError = statuses.includes('error');
    const hasWarn = statuses.includes('warn');
    setLogState(hasError ? 'With errors' : hasWarn ? 'With warnings' : 'Completed', hasError ? 'error' : hasWarn ? 'warn' : 'ok');
    showToast(
      hasError
        ? 'Optimization finished with errors.'
        : quick
          ? 'Standard optimization complete.'
          : 'Optimization completed successfully.',
      hasError ? 'error' : hasWarn ? 'warn' : 'ok'
    );

    await Promise.all([loadHistory(), loadAudit(), loadRollbackState()]);
  } catch (error) {
    addLog({ status: 'error', title: 'Optimization not completed', detail: error.message });
    setLogState('Error', 'error');
    showToast(error.message, 'error');
  } finally {
    setBusy(false);
  }
}

async function runFullOptimization() {
  if (state.busy) return;

  setBusy(true);
  setLogState('Running', 'busy');
  addLog({
    status: 'info',
    title: 'Full PC optimization started',
    detail: 'Windows, privacy, memory, network, optional services and TCP.',
  });

  let beforeScore = null;
  try {
    beforeScore = await capturePerformanceScore({ measureNetwork: true });
    if (beforeScore) {
      state.performance = beforeScore;
      state.scoreBaseline = beforeScore;
      renderPerformanceScore(beforeScore);
      addLog({
        status: 'info',
        title: 'PC score before optimization',
        detail: `${beforeScore.score}/100 · ${beforeScore.grade} · ${beforeScore.summary}`,
      });
    }

    const report = await invoke(api.optimizeFull);
    addLog({
      status: 'info',
      title: 'Full PC optimization finished',
      detail: `${report.steps.length} steps · ${Math.round(report.durationMs / 1000)} s.`,
    });
    for (const step of report.steps) {
      addLog({ status: step.status, title: step.title, detail: step.detail, meta: step.meta });
    }

    const summary = report.summary || {};
    const parts = [];
    if (summary.windows) parts.push(`${summary.windows} Windows tweaks`);
    if (summary.network) parts.push(`${summary.network} network steps`);
    if (summary.services) parts.push(`${summary.services} services`);
    if (summary.tcp) parts.push(`${summary.tcp} TCP values`);
    if (summary.ram?.workingSetFreedBytes) parts.push(`${formatBytes(summary.ram.workingSetFreedBytes)} RAM`);
    if (summary.latency?.quality) parts.push(`latency ${summary.latency.quality}`);
    addLog({
      status: 'ok',
      title: 'Optimization summary',
      detail: `${parts.join(' · ') || 'No changes were needed'}.`,
    });

    const afterScore = await capturePerformanceScore({
      latency: summary.latency || null,
      measureNetwork: !summary.latency,
    });
    if (afterScore) {
      state.performance = afterScore;
      renderPerformanceScore(afterScore, { before: beforeScore });
      if (beforeScore) {
        const delta = afterScore.score - beforeScore.score;
        addLog({
          status: delta > 0 ? 'ok' : delta < 0 ? 'warn' : 'info',
          title: 'PC score after optimization',
          detail: `${beforeScore.score} → ${afterScore.score} (${delta >= 0 ? '+' : ''}${delta}) · ${afterScore.grade}`,
          meta: afterScore.summary,
        });
      }
    } else if (beforeScore) {
      addLog({
        status: 'warn',
        title: 'PC score after optimization unavailable',
        detail: 'The optimization finished, but the score could not be recalculated.',
      });
    }

    state.lastReportText = buildReportText(report);
    if (beforeScore && afterScore) {
      const delta = afterScore.score - beforeScore.score;
      state.lastReportText += `\nPC health score: ${beforeScore.score} → ${afterScore.score} (${delta >= 0 ? '+' : ''}${delta})`;
    }
    els.copyReport.disabled = false;

    const statuses = report.steps.map((step) => step.status);
    const hasError = statuses.includes('error');
    const hasWarn = statuses.includes('warn');
    setLogState(hasError ? 'With errors' : hasWarn ? 'With warnings' : 'Completed', hasError ? 'error' : hasWarn ? 'warn' : 'ok');
    showToast(
      hasError
        ? 'Full PC optimization finished with errors.'
        : hasWarn
          ? 'Full PC optimization applied with warnings.'
          : 'PC optimized.',
      hasError ? 'error' : hasWarn ? 'warn' : 'ok'
    );

    await Promise.all([
      loadHistory(),
      loadNetworkAudit(),
      loadPowerState(),
      loadUltimatePerformanceState(),
      loadAudit(),
      loadRollbackState(),
    ]);
    if (typeof loadServiceState === 'function') await loadServiceState();
  } catch (error) {
    addLog({ status: 'error', title: 'Full PC optimization not completed', detail: error.message });
    setLogState('Error', 'error');
    showToast(error.message, 'error');
  } finally {
    setBusy(false);
  }
}

function closeQuickDialog() {
  if (els.quickDialog && els.quickDialog.open) els.quickDialog.close();
}

async function openModeDialog(mode = 'full') {
  if (state.busy) return;

  const full = mode === 'full';
  state.quick = { mode: full ? 'full' : 'standard' };
  if (els.optimizePcBtn) els.optimizePcBtn.disabled = true;

  try {
    if (els.quickDialogTitle) {
      els.quickDialogTitle.textContent = full ? 'Full PC optimization' : 'Standard PC optimization';
    }
    if (els.quickDialogLeadText) {
      els.quickDialogLeadText.textContent = full
        ? 'A reversible Windows and privacy pass with memory care, network tuning and optional services. A rollback snapshot is saved first.'
        : 'A reversible Windows, privacy and cleanup pass with network tuning. It does not include RAM, services or the TCP profile.';
    }
    if (els.quickDialogProfileValue) {
      els.quickDialogProfileValue.textContent = full ? 'PC care · full' : 'PC care · standard';
    }
    if (els.quickDialogSystem) {
      els.quickDialogSystem.textContent = full
        ? 'Windows + privacy + RAM + network + optional services + TCP'
        : 'Windows + privacy + cleanup + network';
    }
    if (els.quickDialogDevice) {
      els.quickDialogDevice.textContent = 'Detecting…';
      void loadDeviceInfo();
    }
    if (els.quickDialogRamRow) els.quickDialogRamRow.hidden = !full;
    if (els.quickDialogRam) els.quickDialogRam.textContent = 'Smart trim above 80%';
    if (els.quickDialogScore) {
      els.quickDialogScore.textContent = state.performance
        ? `${Math.round(state.performance.score)}/100 · ${state.performance.grade}`
        : 'Checking…';
      if (!state.performance) loadPerformanceScore();
    }

    const warnings = [];
    if (!state.info?.isAdmin) {
      warnings.push(
        full
          ? 'Without administrator rights, the High performance plan, optional services and TCP profile are skipped. The rest still applies.'
          : 'Some system-wide values need administrator rights; the rest still applies.'
      );
    }
    if (els.quickDialogWarning) {
      els.quickDialogWarning.hidden = warnings.length === 0;
      els.quickDialogWarning.textContent = warnings.join(' ');
    }
    els.quickDialogConfirm.disabled = false;
    els.quickDialogConfirm.textContent = full ? 'Apply full optimization' : 'Apply & optimize';
    els.quickDialogCancel.textContent = 'Cancel';

    if (!els.quickDialog.open) els.quickDialog.showModal();
    els.quickDialogConfirm.focus();
    window.requestAnimationFrame(() => {
      if (els.quickDialog.open) els.quickDialogConfirm.focus();
    });
  } catch (error) {
    state.quick = null;
    showToast(error.message, 'error');
  } finally {
    renderQuickMode();
  }
}

function openStandardOptimization() {
  return openModeDialog('standard');
}

function openFullOptimization() {
  return openModeDialog('full');
}

function confirmQuickOptimization() {
  const pending = state.quick;
  if (!pending || els.quickDialogConfirm.disabled) return;
  els.quickDialog.close();
  if (pending.mode === 'full') runFullOptimization();
  else runOptimization({ quick: true });
}

function formatBackupDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

// The list keeps every saved run. Without the year, a run from last December
// reads as this month, so the year appears only when it is not the current one.
function formatHistoryDate(iso, now = Date.now()) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

// A size the store does not hold is unknown, not zero: Number(null) and
// Number('') are 0, and a row that freed nothing is not a row whose size was
// never saved. A negative size is damage, not a measurement.
function savedFreedBytes(entry) {
  const raw = entry && entry.freedBytes;
  if (raw === null || raw === undefined || raw === '') return NaN;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : NaN;
}

// A run count without the bytes saved says nothing about the effect. Sum only
// rows that hold a real size, and name the rows that do not.
function historyTotalText(history) {
  const runs = Array.isArray(history) ? history.length : 0;
  if (!runs) return '';
  let unknown = 0;
  const freed = history.reduce((sum, entry) => {
    const value = savedFreedBytes(entry);
    if (!Number.isFinite(value)) {
      unknown += 1;
      return sum;
    }
    return value > 0 ? sum + value : sum;
  }, 0);
  const missing = unknown ? ` · ${unknown} unknown` : '';
  return `${runs} ${runs === 1 ? 'run' : 'runs'} · ${formatBytes(freed)} freed${missing}`;
}

function historyMetricsText(entry) {
  const freed = savedFreedBytes(entry);
  const size = Number.isFinite(freed) ? `${formatBytes(freed)} freed` : 'freed unknown';
  const files = Number(entry && entry.deletedFiles);
  const count = Number.isFinite(files) ? `${files.toLocaleString('en-US')} files` : 'files unknown';
  const duration = formatDuration(entry && entry.durationMs);
  return `${size} · ${count}${duration ? ` · ${duration}` : ''}`;
}

function historyFilterText() {
  return String((els.historyFilter && els.historyFilter.value) || '')
    .trim()
    .toLowerCase();
}

function historyMatches(entry, query) {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return true;
  const status = entry.status === 'warn' ? 'warning'
    : entry.status === 'error' ? 'error' : 'ok';
  const text = [
    entry.profileName || 'Optimization',
    status,
    entry.date || '',
    formatHistoryDate(entry.date),
    historyMetricsText(entry),
  ].join(' ').toLowerCase();
  return text.includes(needle);
}

function visibleHistory() {
  const query = historyFilterText();
  return (Array.isArray(state.history) ? state.history : [])
    .filter((entry) => historyMatches(entry, query));
}

function renderHistory() {
  if (!els.historyList) return;
  const query = historyFilterText();
  const entries = visibleHistory();
  $$('.history-item', els.historyList).forEach((item) => item.remove());
  els.historyEmpty.hidden = entries.length > 0;
  els.historyEmpty.textContent = !entries.length && state.history.length
    ? 'No runs match this filter.'
    : 'No saved runs yet. Every optimization will show up here.';
  if (els.historyTotal) {
    els.historyTotal.textContent = historyTotalText(state.history);
    els.historyTotal.hidden = !state.history.length;
  }
  if (els.historyFilterCount) {
    els.historyFilterCount.textContent = query
      ? `${entries.length}/${state.history.length}`
      : '';
    els.historyFilterCount.hidden = !query;
  }
  els.clearHistory.disabled = !state.history.length;
  if (els.exportHistory) els.exportHistory.disabled = !entries.length;

  for (const entry of entries) {
    const item = document.createElement('article');
    item.className = 'history-item';
    item.style.setProperty('--accent', entry.accent || '#22d3ee');

    const bullet = document.createElement('span');
    bullet.className = 'history-bullet';

    const body = document.createElement('div');
    body.className = 'history-body';

    const line = document.createElement('div');
    line.className = 'history-line';
    const name = document.createElement('strong');
    name.textContent = entry.profileName || 'Optimization';
    line.append(name);

    if (entry.status === 'warn' || entry.status === 'error') {
      const badge = document.createElement('span');
      badge.className = 'history-status';
      badge.dataset.status = entry.status;
      badge.textContent = entry.status === 'error' ? 'error' : 'warning';
      line.append(badge);
    }

    const time = document.createElement('time');
    time.dateTime = entry.date || '';
    time.textContent = formatHistoryDate(entry.date);
    line.append(time);

    const metrics = document.createElement('div');
    metrics.className = 'history-metrics';
    metrics.textContent = historyMetricsText(entry);

    const tags = document.createElement('div');
    tags.className = 'history-tags';
    const tagList = [];
    if (entry.failedFiles) tagList.push(`${entry.failedFiles} in use`);
    tags.textContent = tagList.length ? tagList.join(' · ') : 'No changes recorded';

    body.append(line, metrics, tags);
    item.append(bullet, body);
    els.historyList.append(item);
  }
}

async function loadHistory() {
  try {
    state.history = await invoke(api.getHistory);
    renderHistory();
  } catch (error) {
    console.warn('Could not read history:', error);
  }
}

async function clearHistory() {
  if (!state.history.length) return;
  const confirmed = window.confirm(
    'Clear the entire optimization history? Backups will not be deleted.'
  );
  if (!confirmed) return;

  try {
    await invoke(api.clearHistory);
    state.history = [];
    renderHistory();
    showToast('History cleared.');
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function relaunchAdmin() {
  if (adminRelaunchPending) return;
  adminRelaunchPending = true;
  renderAdmin(lastAdminInfo);
  try {
    const result = await invoke(api.relaunchAsAdmin);
    if (result.alreadyAdmin) {
      lastAdminInfo = { isAdmin: true };
      renderAdmin(lastAdminInfo);
      storeElevationEntry('already', 'Already running as administrator');
      showToast('The app is already running as administrator.');
      return;
    }
    storeElevationEntry('requested', 'Restart requested');
    showToast('Accept the UAC prompt to restart with administrator rights.', 'warn');
  } catch (error) {
    storeElevationEntry('failed', error.message);
    showToast(error.message, 'error');
  } finally {
    adminRelaunchPending = false;
    renderAdmin(lastAdminInfo);
  }
}

function updateActionLabel(status) {
  if (!status) return 'check now';
  switch (status.state) {
    case 'available':
      return 'download';
    case 'downloaded':
      return 'restart & install';
    case 'checking':
      return 'checking…';
    case 'downloading':
      return 'downloading…';
    case 'error':
      return 'retry';
    case 'up-to-date':
      return 'check again';
    default:
      return 'check now';
  }
}

function updatePillText(status) {
  switch (status?.state) {
    case 'checking':
      return 'checking';
    case 'available':
      return `v${status.version || status.availableVersion || 'new'} ready`;
    case 'downloading':
      return `${Math.max(0, Math.min(100, Number(status.percent) || 0))}%`;
    case 'downloaded':
      return 'restart to update';
    case 'up-to-date':
      return 'up to date';
    case 'error':
      return 'retry update';
    default:
      return 'updates';
  }
}

function renderUpdate(status) {
  if (!status || !els.updateCard) return;
  state.update = status;
  els.updateCard.dataset.state = status.state || 'idle';
  els.updateVersion.textContent = `v${status.currentVersion || state.info?.version || '—'}`;
  els.updateStatus.textContent = status.message || 'Check for a new version.';

  const percent = Math.max(0, Math.min(100, Number(status.percent) || 0));
  const showProgress = status.state === 'downloading' || status.state === 'downloaded';
  els.updateProgress.hidden = !showProgress;
  els.updateProgressBar.style.width = `${percent}%`;

  let disabled = !status.canCheck;
  if (status.state === 'available') disabled = !status.canDownload;
  else if (status.state === 'downloaded') disabled = !status.canInstall;
  else if (status.state === 'checking' || status.state === 'downloading') disabled = true;
  else if (['dev', 'portable', 'unconfigured', 'disabled', 'unsupported'].includes(status.state)) {
    disabled = true;
  }

  els.updateAction.textContent = updateActionLabel(status);
  els.updateAction.disabled = disabled;

  // The pill is the visible path from any page: it names the state, carries
  // the short changelog in its tooltip and runs the same action as the card.
  if (els.updatePill) {
    els.updatePill.dataset.state = status.state || 'idle';
    els.updatePill.disabled = status.state === 'checking' || status.state === 'downloading';
    els.updatePill.title = status.notes || status.message || 'check for updates';
    if (els.updatePillLabel) els.updatePillLabel.textContent = updatePillText(status);
  }
  if (els.updateNotes) {
    els.updateNotes.textContent = status.notes || '';
    els.updateNotes.hidden = !status.notes;
  }
}

function handleUpdateStatus(status) {
  const previous = state.update?.state;
  renderUpdate(status);
  if (status.state === 'available' && previous !== 'available') {
    showToast(`New version ${status.version || ''} available.`, 'warn');
  }
  if (status.state === 'downloaded' && previous !== 'downloaded') {
    showToast('Update downloaded. Restart to install it.');
  }
  if (status.state === 'error' && previous === 'checking') {
    showToast(status.message, 'error');
  }
}

let updateListenerBound = false;

async function loadUpdateState() {
  if (!api.getUpdateState) return;
  if (typeof api.onUpdateStatus === 'function' && !updateListenerBound) {
    updateListenerBound = true;
    state.unsubscribeUpdates = api.onUpdateStatus(handleUpdateStatus);
  }
  try {
    renderUpdate(await invoke(api.getUpdateState));
  } catch (error) {
    console.warn('Could not read the update state:', error);
  }
}

async function runUpdateAction() {
  const status = state.update;
  if (!status) return;

  if (status.state === 'downloaded') {
    const confirmed = window.confirm(
      `Ezuryseth will restart to install version ${status.version || 'new'}. Continue?`
    );
    if (!confirmed) return;
    els.updateAction.disabled = true;
    els.updateAction.textContent = 'Restarting…';
    try {
      await invoke(api.installUpdate);
    } catch (error) {
      showToast(error.message, 'error');
      renderUpdate(state.update);
    }
    return;
  }

  if (status.state === 'available') {
    els.updateAction.disabled = true;
    try {
      await invoke(api.downloadUpdate);
    } catch (error) {
      showToast(error.message, 'error');
      // The button stayed disabled when the download never started, so the
      // only way out was restarting the app. Put the card back in its state.
      renderUpdate(state.update);
    }
    return;
  }

  try {
    await invoke(api.checkForUpdates);
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function buildReportText(report) {
  const summary = report.summary || {};
  const lines = [
    'Ezuryseth — Optimization report',
    `Date: ${new Date(report.startedAt).toLocaleString('en-US')}`,
    `Plan: ${report.profile.name}`,
    `Duration: ${Math.round(report.durationMs / 1000)} s`,
    '',
    ...report.steps.map((step) => `[${String(step.status).toUpperCase()}] ${step.title}: ${step.detail}`),
    '',
    `Space freed: ${formatBytes(summary.freedBytes)}`,
    `Files deleted: ${summary.deletedFiles || 0}`,
  ];
  if (summary.systemTweaks && summary.systemTweaks.count) {
    lines.push(`Windows tweaks: ${summary.systemTweaks.count}`);
  }
  if (summary.services !== undefined) lines.push(`Optional services changed: ${summary.services}`);
  if (summary.tcp !== undefined) lines.push(`TCP values changed: ${summary.tcp}`);
  if (summary.latency?.quality) lines.push(`Network sample: ${summary.latency.quality}`);
  return lines.join('\n');
}

async function copyReport() {
  if (!state.lastReportText) {
    showToast('There is no report to copy yet.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, state.lastReportText);
    els.copyReport.textContent = 'Copied';
    setTimeout(() => {
      els.copyReport.textContent = 'Copy report';
    }, 1500);
  } catch {
    showToast('Could not copy the report.', 'error');
  }
}

