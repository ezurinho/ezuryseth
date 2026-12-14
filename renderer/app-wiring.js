'use strict';

/* ---------------- Wiring ---------------- */

function wireWindowControls() {
  if (!api) return;
  $('#winMin').addEventListener('click', () => api.window.minimize());
  $('#winMax').addEventListener('click', () => api.window.toggleMaximize());
  $('#winClose').addEventListener('click', () => api.window.close());
  els.titlebar.addEventListener('dblclick', (event) => {
    if (!event.target.closest('button')) api.window.toggleMaximize();
  });
  api.window.onState(({ maximized }) => {
    const button = $('#winMax');
    button.title = maximized ? 'Restore' : 'Maximize';
    button.setAttribute('aria-label', button.title);
  });
}

function wireStaticEvents() {
  els.optimizeBtn.addEventListener('click', () => runOptimization());
  els.copySignatureHash?.addEventListener('click', copyBuildHash);
  els.ramOptimizeBtn.addEventListener('click', freeMemory);
  els.autoOptimizeBtn.addEventListener('click', toggleAutoOptimize);
  els.networkOptimizeBtn.addEventListener('click', optimizeNetwork);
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
  els.tweakAuditPurposeFilters.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-purpose]');
    if (button) setTweakAuditPurpose(button.dataset.purpose);
  });
  els.tweakAuditEvidenceFilters.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-verdict]');
    if (button) setTweakAuditVerdict(button.dataset.verdict);
  });
  els.optimizePcBtn?.addEventListener('click', openFullOptimization);
  els.quickOptimizeBtn?.addEventListener('click', openStandardOptimization);
  els.standardOptimizeBtn?.addEventListener('click', openStandardOptimization);
  els.auditRefresh.addEventListener('click', () => loadAudit({ refresh: true }));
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
  els.restoreWindowsBtn.addEventListener('click', restoreWindowsSettings);
  els.clearShaderCaches.addEventListener('click', repairGraphicsCaches);
  els.advancedPanel?.addEventListener('toggle', () => {
    if (els.advancedPanel.open) void loadAdvancedData();
  });
  els.quickDialogClose.addEventListener('click', closeQuickDialog);
  els.quickDialogCancel.addEventListener('click', closeQuickDialog);
  els.quickDialogConfirm.addEventListener('click', confirmQuickOptimization);
  els.quickDialog.addEventListener('click', (event) => {
    if (event.target === els.quickDialog) closeQuickDialog();
  });
  if (els.scoreRefresh) {
    els.scoreRefresh.addEventListener('click', () => loadPerformanceScore({ measureNetwork: true }));
  }
  els.quickDialog.addEventListener('close', () => {
    state.quick = null;
    els.quickDialogConfirm.disabled = false;
    els.quickDialogConfirm.textContent = 'Apply & optimize';
    els.quickDialogCancel.textContent = 'Cancel';
    els.quickDialogWarning.hidden = true;
    els.quickDialogRamRow.hidden = false;
    renderQuickMode();
  });
  els.elevateBtn.addEventListener('click', relaunchAdmin);
  els.exportElevationHistory?.addEventListener('click', downloadElevationHistory);
  els.releaseRetry?.addEventListener('click', loadReleaseHistory);
  els.updateAction.addEventListener('click', runUpdateAction);
  els.updatePill?.addEventListener('click', runUpdateAction);
  els.copyReport.addEventListener('click', copyReport);
  els.clearHistory.addEventListener('click', clearHistory);
  els.exportHistory?.addEventListener('click', downloadHistory);
  els.historyFilter?.addEventListener('input', renderHistory);
  els.clearLog.addEventListener('click', () => {
    $$('.log-line', els.console).forEach((line) => line.remove());
    if (els.consoleEmpty) els.consoleEmpty.hidden = false;
    setLogState('Idle', '');
  });
}

async function loadCore() {
  try {
    const info = await invoke(api.getInfo);
    state.info = info;
    renderAdmin(info);
    renderQuickMode();
    els.appVersion.textContent = `v${info.version}`;
    if (info.settingsWarning) {
      addLog({ status: 'warn', title: 'Settings reset', detail: info.settingsWarning });
      showToast(info.settingsWarning, 'warn');
    }
    markBoot('coreReady');
  } catch (error) {
    addLog({ status: 'error', title: 'Startup error', detail: error.message });
    setLogState('Error', 'error');
    showToast('Could not start the app engine.', 'error');
  }
}

function stopLivePolling() {
  livePollingActive = false;
  clearTimeout(liveTimer);
  liveTimer = null;
}

async function liveTick() {
  if (!livePollingActive || livePollingBusy || document.visibilityState === 'hidden') return;
  livePollingBusy = true;
  try {
    if (api.getBottleneck) {
      const sample = await invoke(api.getBottleneck);
      if (sample?.live && livePollingActive && document.visibilityState !== 'hidden') {
        state.bottleneck = sample;
        renderLive(sample.live);
      }
    } else {
      const live = await invoke(api.getLiveInfo);
      if (livePollingActive && document.visibilityState !== 'hidden') renderLive(live);
    }
    markBoot('liveReady');
  } catch {
    // Keep the last known values, but say that they are old.
    liveFailures += 1;
    updateLiveStamp();
  } finally {
    livePollingBusy = false;
    if (livePollingActive && document.visibilityState !== 'hidden') {
      liveTimer = window.setTimeout(liveTick, LIVE_POLL_MS);
    } else {
      liveTimer = null;
    }
  }
}

function startLivePolling() {
  if (document.visibilityState === 'hidden' || livePollingActive) return;
  livePollingActive = true;
  void liveTick();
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
  ]).then(() => undefined);
  return advancedDataPromise;
}

function syncLivePolling() {
  if (document.visibilityState === 'hidden') stopLivePolling();
  else startLivePolling();
}

document.addEventListener('visibilitychange', syncLivePolling);

function start() {
  cacheElements();
  wireWindowControls();
  wireStaticEvents();

  if (!api) {
    addLog({ status: 'error', title: 'Critical error', detail: 'The secure Electron bridge is not available.' });
    setLogState('Error', 'error');
    return;
  }

  window.addEventListener('focus', () => {
    startLivePolling();
  });

  if (api.getSmokeTweak) {
    void api
      .getSmokeTweak()
      .then((result) => {
        const tweak = unwrap(result);
        const banner = $('#smokeTweak');
        const text = $('#smokeTweakText');
        if (tweak && tweak.active && banner && text) {
          text.textContent = `${tweak.label}: off. ${tweak.name} = ${tweak.value}. Restores after ${tweak.restoreSeconds} seconds.`;
          banner.hidden = false;
        }
      })
      .catch(() => {
        // The banner is only for the Windows smoke run.
      });
  }

  markBoot('rendererReady');
  // The read-only audit only needs the bridge. Start it alongside the core
  // data load instead of waiting for preferences; the score still waits for
  // the audit before it samples CPU.
  const auditLoad = loadAudit();
  // The header pill shows the update state without opening Advanced.
  void loadUpdateState();
  loadCore().then(async () => {
    if (api.onAutoStatus) state.unsubscribeAuto = api.onAutoStatus(applyAutoStatus);
    loadAutoState();

    const staticLoad = loadStaticInfo();
    void loadBatteryHealth();
    void loadBuildSignature();
    void loadReleaseHistory();
    void loadGpuInfo();

    startLivePolling();
    if (els.advancedPanel?.open) void loadAdvancedData();

    void Promise.allSettled([staticLoad]);
    await auditLoad;
    await loadPerformanceScore({ audit: state.audit });
  });
}

window.addEventListener('beforeunload', () => {
  stopLivePolling();
  clearTimeout(toastTimer);
  if (state.unsubscribeUpdates) state.unsubscribeUpdates();
  if (state.unsubscribeAuto) state.unsubscribeAuto();
});

document.addEventListener('DOMContentLoaded', start);
