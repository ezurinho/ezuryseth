'use strict';

const os = require('node:os');

const { applySystemTweaks } = require('./system-tweaks');
const { applyNetworkTweaks } = require('./network-tweaks');
const { applyServiceTweaks } = require('./service-tweaks');
const { applyTcpProfile, readNetworkBackup } = require('./network-audit');

const FULL_PROFILE = Object.freeze({
  id: 'pc-care',
  name: 'PC care',
  accent: '#22d3ee',
});

function finite(value) {
  return value !== null && value !== undefined && Number.isFinite(Number(value));
}

function latencySummary(latency) {
  const internet = Array.isArray(latency?.targets)
    ? latency.targets.find((target) => target.id === 'internet')
    : null;

  if (!internet || !internet.received) {
    return 'No ICMP replies; the network sample is inconclusive.';
  }

  const parts = [];
  if (finite(internet.avg)) parts.push(`internet ${Math.round(Number(internet.avg))} ms`);
  if (finite(internet.jitter)) parts.push(`jitter ${Math.round(Number(internet.jitter))} ms`);
  if (finite(internet.lossPercent)) parts.push(`loss ${Math.round(Number(internet.lossPercent))}%`);
  return `${parts.join(' · ') || 'ICMP replies received'}. A sample is not proof of a ping or FPS gain.`;
}

function latencyStatus(latency) {
  if (latency?.quality === 'good') return 'ok';
  if (latency?.quality === 'poor') return 'warn';
  return 'info';
}

function memoryUsage(readMemory) {
  try {
    const sample =
      typeof readMemory === 'function'
        ? readMemory()
        : { total: os.totalmem(), free: os.freemem() };
    const total = Number(sample?.total);
    const free = Number(sample?.free);
    if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(free) || free < 0) return null;
    const used = Math.max(0, total - free);
    return {
      total,
      free,
      used,
      usedPercent: Math.round((used / total) * 100),
    };
  } catch {
    return null;
  }
}

function formatMegabytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '0 MB';
  return `${Math.round(value / (1024 * 1024))} MB`;
}

/**
 * Run the stronger, confirmed pass. Every mutation here has a local restore
 * path: Windows uses windows-rollback.json, services, TCP and the network
 * tune-up save their own backups.
 */
async function runFullOptimization({
  isAdmin = false,
  ensureSnapshot,
  // Optional: puts the snapshot back when the Windows pass fails halfway.
  restoreSnapshot = null,
  networkStatePath = null,
  networkTweaksStatePath = null,
  serviceStatePath = null,
  systemRunner,
  networkRunner,
  serviceRunner,
  tcpRunner,
  deviceProfile = null,
  tcpAudit = null,
  optimizeMemory = null,
  readMemory = null,
  ramThresholdPercent = 80,
  measureLatency = null,
  now = new Date(),
} = {}) {
  if (typeof ensureSnapshot !== 'function') {
    throw new Error('The full optimization needs a Windows rollback snapshot.');
  }

  const startedAt = Date.now();
  const steps = [];

  try {
    await ensureSnapshot();
  } catch (error) {
    throw new Error(
      `The full optimization was not applied because the Windows rollback snapshot could not be saved: ${error.message}`
    );
  }
  steps.push({
    id: 'full-snapshot',
    status: 'ok',
    title: 'Rollback snapshot',
    detail: 'Windows registry values and the active power plan are saved before any change.',
  });

  let systemResult = null;
  try {
    systemResult = await applySystemTweaks({ isAdmin, runner: systemRunner, deviceProfile });
    steps.push(...systemResult.steps);
  } catch (error) {
    steps.push({
      id: 'full-windows',
      status: 'error',
      title: 'Windows tweaks',
      detail: `The full optimization could not apply the Windows tweaks: ${error.message}`,
    });
    // A failed pass can leave half the registry changed. When the caller can
    // restore, put the snapshot back before the report returns, so the user
    // does not have to press Restore after a red step.
    if (typeof restoreSnapshot === 'function') {
      try {
        const restored = await restoreSnapshot();
        const values = Number(restored && restored.registryRestored);
        steps.push({
          id: 'full-auto-rollback',
          status: 'ok',
          title: 'Automatic rollback',
          detail: 'The Windows tweaks failed, so the saved snapshot was restored before the report.',
          meta: Number.isFinite(values) && values > 0 ? `${values} values restored` : '',
        });
      } catch (restoreError) {
        steps.push({
          id: 'full-auto-rollback',
          status: 'error',
          title: 'Automatic rollback',
          detail: `The Windows tweaks failed and the automatic rollback also failed: ${restoreError.message}. Use Restore in the app.`,
        });
      }
    }
  }

  let networkResult = null;
  try {
    networkResult = await applyNetworkTweaks({
      isAdmin,
      runner: networkRunner,
      statePath: networkTweaksStatePath,
    });
    if (networkResult.skipped) {
      steps.push({
        id: 'full-network',
        status: 'info',
        title: 'Network tuning',
        detail: 'The network tune-up was skipped. Nothing was changed.',
      });
    } else {
      steps.push(...networkResult.steps);
    }
  } catch (error) {
    steps.push({
      id: 'full-network',
      status: 'error',
      title: 'Network tuning',
      detail: `The full optimization could not tune the network: ${error.message}`,
    });
  }

  let serviceResult = null;
  if (!serviceStatePath) {
    steps.push({
      id: 'full-services',
      status: 'info',
      title: 'Optional services',
      detail: 'No service backup path was provided; the optional service profile was skipped.',
    });
  } else if (!isAdmin) {
    steps.push({
      id: 'full-services',
      status: 'warn',
      title: 'Optional services',
      detail:
        'Administrator rights are required for the optional service profile. It was skipped; nothing was changed.',
    });
  } else {
    try {
      serviceResult = await applyServiceTweaks({
        statePath: serviceStatePath,
        isAdmin,
        runner: serviceRunner,
      });
      const changed = Array.isArray(serviceResult.changed) ? serviceResult.changed.length : 0;
      const failed = Array.isArray(serviceResult.failed) ? serviceResult.failed.length : 0;
      steps.push({
        id: 'full-services',
        status: failed ? 'warn' : 'ok',
        title: 'Optional services',
        detail: failed
          ? `${changed} optional service${changed === 1 ? '' : 's'} changed; ${failed} failed. The original start types are saved for Restore.`
          : changed
            ? `${changed} optional service${changed === 1 ? '' : 's'} tuned. The original start types are saved for Restore.`
            : 'Optional services already matched the profile.',
        meta: serviceResult.backup?.available ? 'Service backup ready' : '',
      });
    } catch (error) {
      steps.push({
        id: 'full-services',
        status: 'warn',
        title: 'Optional services',
        detail: `The optional service profile was skipped: ${error.message}`,
      });
    }
  }

  let memoryResult = null;
  const memory = memoryUsage(readMemory);
  const ramStep = {
    id: 'full-ram',
    status: 'info',
    title: 'Memory pressure',
    detail: '',
  };

  if (!memory) {
    ramStep.detail = 'RAM usage could not be read; no memory trim was attempted.';
  } else if (memory.usedPercent < ramThresholdPercent) {
    ramStep.detail = `RAM is at ${memory.usedPercent}% used. No trim was needed; Windows keeps cached pages for faster access.`;
  } else if (typeof optimizeMemory !== 'function') {
    ramStep.detail = `RAM is at ${memory.usedPercent}% used, but the memory trim is unavailable. Nothing was changed.`;
  } else {
    try {
      memoryResult = await optimizeMemory({ isAdmin });
      if (memoryResult?.skipped) {
        ramStep.status = 'info';
        ramStep.detail = `RAM is at ${memory.usedPercent}% used, but the trim was skipped (${memoryResult.reason || 'not available'}). Nothing was changed.`;
      } else if (memoryResult?.simulated) {
        ramStep.detail = `RAM is at ${memory.usedPercent}% used. The trim was simulated in test mode; no processes were touched.`;
      } else if (Number(memoryResult?.trimmed) > 0) {
        ramStep.status = 'ok';
        ramStep.detail = `Released ${formatMegabytes(
          memoryResult.workingSetFreedBytes
        )} of working set from ${Number(memoryResult.trimmed)} background app${
          Number(memoryResult.trimmed) === 1 ? '' : 's'
        }. Windows may reload these pages; this is not extra physical RAM.`;
        ramStep.meta = `${memory.usedPercent}% used · trim above ${ramThresholdPercent}%`;
      } else {
        ramStep.detail = `RAM is at ${memory.usedPercent}% used. No background working set needed trimming.`;
        ramStep.meta = `${memory.usedPercent}% used · trim above ${ramThresholdPercent}%`;
      }
    } catch (error) {
      ramStep.status = 'warn';
      ramStep.detail = `The memory trim could not run: ${error.message}`;
    }
  }
  steps.push(ramStep);

  let tcpResult = null;
  if (!networkStatePath) {
    steps.push({
      id: 'full-tcp',
      status: 'info',
      title: 'TCP low-latency profile',
      detail: 'No TCP backup path was provided; the TCP profile was skipped.',
    });
  } else if (!isAdmin) {
    steps.push({
      id: 'full-tcp',
      status: 'warn',
      title: 'TCP low-latency profile',
      detail:
        'Administrator rights are required for the TCP profile. It was skipped; nothing was changed.',
    });
  } else {
    const backup = readNetworkBackup(networkStatePath);
    if (backup.available) {
      steps.push({
        id: 'full-tcp',
        status: 'info',
        title: 'TCP low-latency profile',
        detail:
          'A TCP backup already exists. Restore those values before applying the profile again.',
        meta: `Backup from ${backup.createdAt}`,
      });
    } else {
      try {
        tcpResult = await applyTcpProfile({
          statePath: networkStatePath,
          isAdmin,
          runner: tcpRunner,
          audit: tcpAudit || undefined,
        });
        const changed = Array.isArray(tcpResult.changed) ? tcpResult.changed.length : 0;
        const failed = Array.isArray(tcpResult.failed) ? tcpResult.failed.length : 0;
        steps.push({
          id: 'full-tcp',
          status: failed ? 'warn' : 'ok',
          title: 'TCP low-latency profile',
          detail: failed
            ? `${changed} TCP value${changed === 1 ? '' : 's'} applied; ${failed} failed. Restore is available.`
            : changed
              ? `${changed} TCP value${changed === 1 ? '' : 's'} applied. The previous values are saved for Restore.`
              : 'No TCP values were changed.',
          meta: 'TCP only · latency-sensitive traffic often uses UDP',
        });
      } catch (error) {
        steps.push({
          id: 'full-tcp',
          status: 'warn',
          title: 'TCP low-latency profile',
          detail: `The TCP profile was skipped: ${error.message}`,
        });
      }
    }
  }

  let latency = null;
  if (typeof measureLatency === 'function') {
    try {
      latency = await measureLatency();
      steps.push({
        id: 'full-network-sample',
        status: latencyStatus(latency),
        title: 'Network sample',
        detail: latencySummary(latency),
        meta: 'ICMP sample · not a guaranteed application latency gain',
      });
    } catch (error) {
      steps.push({
        id: 'full-network-sample',
        status: 'warn',
        title: 'Network sample',
        detail: `The latency sample could not be measured: ${error.message}`,
      });
    }
  }

  const windows = Array.isArray(systemResult?.applied) ? systemResult.applied.length : 0;
  const network = Array.isArray(networkResult?.applied) ? networkResult.applied.length : 0;
  const services = Array.isArray(serviceResult?.changed) ? serviceResult.changed.length : 0;
  const tcp = Array.isArray(tcpResult?.changed) ? tcpResult.changed.length : 0;

  return {
    startedAt: new Date(now).toISOString(),
    durationMs: Date.now() - startedAt,
    profile: { ...FULL_PROFILE },
    steps,
    summary: {
      windows,
      network,
      services,
      tcp,
      admin: Boolean(isAdmin),
      latency,
      failed: {
        windows: Array.isArray(systemResult?.steps)
          ? systemResult.steps.filter((step) => step.status === 'warn' || step.status === 'error').length
          : 0,
        network: Array.isArray(networkResult?.steps)
          ? networkResult.steps.filter((step) => step.status === 'warn' || step.status === 'error').length
          : 0,
        services: Array.isArray(serviceResult?.failed) ? serviceResult.failed.length : 0,
        tcp: Array.isArray(tcpResult?.failed) ? tcpResult.failed.length : 0,
      },
      systemTweaks: {
        count: windows,
        items: Array.isArray(systemResult?.applied) ? systemResult.applied : [],
        requiresRestart: false,
      },
      freedBytes: Number(memoryResult?.workingSetFreedBytes) || 0,
      deletedFiles: 0,
      failedFiles: 0,
      ram: {
        usedPercent: memory?.usedPercent ?? null,
        freeBytes: memory?.free ?? null,
        totalBytes: memory?.total ?? null,
        thresholdPercent: ramThresholdPercent,
        trimmed: Number(memoryResult?.trimmed) || 0,
        workingSetFreedBytes: Number(memoryResult?.workingSetFreedBytes) || 0,
        attempted: Number(memoryResult?.attempted) || 0,
        skipped: Boolean(memoryResult?.skipped) || !memoryResult,
        simulated: Boolean(memoryResult?.simulated),
        reason: memoryResult?.reason || null,
      },
    },
  };
}

module.exports = {
  FULL_PROFILE,
  latencySummary,
  latencyStatus,
  runFullOptimization,
};
