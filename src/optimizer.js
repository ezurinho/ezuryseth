'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { applySystemTweaks } = require('./system-tweaks');
const { applyNetworkTweaks } = require('./network-tweaks');
const { applyCachePicks } = require('./cache-picks');
const { isKept, normalizeKeepList } = require('./keep-list');
const { formatBytesWhole: formatBytes } = require('./format-bytes');

const CLEAN_TIME_BUDGET_MS = 120000;
const TEMP_MIN_AGE_MS = 24 * 60 * 60 * 1000;
const PC_CARE_PROFILE = Object.freeze({ id: 'pc-care', name: 'PC care', accent: '#22d3ee' });
const numberFormat = new Intl.NumberFormat('en-US');

function browserCacheTargets(local) {
  const targets = [];
  const chromium = [
    ['Chrome', path.join(local, 'Google', 'Chrome', 'User Data')],
    ['Edge', path.join(local, 'Microsoft', 'Edge', 'User Data')],
    ['Brave', path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data')],
  ];

  for (const [label, root] of chromium) {
    let profiles = [];
    try {
      profiles = fs
        .readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && /^(Default|Profile \d+)$/i.test(entry.name))
        .map((entry) => entry.name)
        .slice(0, 8);
    } catch {
      continue;
    }

    for (const profile of profiles) {
      for (const cache of ['Cache', 'Code Cache', 'GPUCache']) {
        targets.push({
          label: `${label} ${profile} ${cache}`,
          dir: path.join(root, profile, cache),
          requiresAdmin: false,
        });
      }
    }
  }

  const firefoxRoot = path.join(local, 'Mozilla', 'Firefox', 'Profiles');
  try {
    const profiles = fs
      .readdirSync(firefoxRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .slice(0, 8);
    for (const profile of profiles) {
      targets.push({
        label: `Firefox ${profile} cache`,
        dir: path.join(firefoxRoot, profile, 'cache2'),
        requiresAdmin: false,
      });
    }
  } catch {
    // Firefox is not installed or has no profile yet.
  }

  return targets;
}

function getCleanTargetGroups({ includeShaderCaches = false, cachePicks = null, tempPick = true } = {}) {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const windowsTemp = path.join(process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows', 'Temp');

  const groups = [
    {
      id: 'temp',
      title: 'System temp files',
      targets: [
        { label: 'User temp files', dir: os.tmpdir(), requiresAdmin: false, minAgeMs: TEMP_MIN_AGE_MS },
        { label: 'Windows temp files', dir: windowsTemp, requiresAdmin: true, minAgeMs: TEMP_MIN_AGE_MS },
      ],
    },
    {
      id: 'browsers',
      title: 'Browser caches',
      targets: applyCachePicks(browserCacheTargets(local), cachePicks),
    },
  ];

  if (tempPick === false) {
    const tempIndex = groups.findIndex((group) => group.id === 'temp');
    if (tempIndex >= 0) groups.splice(tempIndex, 1);
  }

  if (includeShaderCaches) {
    groups.splice(1, 0, {
      id: 'shader',
      title: 'Shader and GPU caches',
      targets: [
        { label: 'DirectX cache', dir: path.join(local, 'D3DSCache'), requiresAdmin: false },
        { label: 'NVIDIA DirectX cache', dir: path.join(local, 'NVIDIA', 'DXCache'), requiresAdmin: false },
        { label: 'NVIDIA OpenGL cache', dir: path.join(local, 'NVIDIA', 'GLCache'), requiresAdmin: false },
        { label: 'AMD DirectX cache', dir: path.join(local, 'AMD', 'DxCache'), requiresAdmin: false },
        { label: 'AMD DXC cache', dir: path.join(local, 'AMD', 'DxcCache'), requiresAdmin: false },
      ],
    });
  }

  return groups;
}

async function clearShaderCaches({ timeoutMs = 45000, groups = null } = {}) {
  const startedAt = Date.now();
  const deadline = startedAt + Math.max(1000, Number(timeoutMs) || 45000);
  const group = (groups || getCleanTargetGroups({ includeShaderCaches: true })).find(
    (item) => item.id === 'shader'
  );
  if (!group) throw new Error('Graphics cache targets are not available.');

  const totals = { deleted: 0, bytes: 0, failed: 0, folders: 0, timedOut: false };
  let scanned = 0;

  for (const target of group.targets) {
    let isDirectory = false;
    try {
      isDirectory = (await fs.promises.lstat(target.dir)).isDirectory();
    } catch {
      isDirectory = false;
    }
    if (!isDirectory) continue;
    scanned += 1;

    const stats = { deleted: 0, bytes: 0, failed: 0, folders: 0, timedOut: false };
    try {
      await purgeDirectory(target.dir, stats, deadline);
    } catch {
      stats.failed += 1;
    }

    totals.deleted += stats.deleted;
    totals.bytes += stats.bytes;
    totals.failed += stats.failed;
    totals.folders += stats.folders;
    totals.timedOut = totals.timedOut || stats.timedOut;
  }

  return {
    deletedFiles: totals.deleted,
    freedBytes: totals.bytes,
    failedFiles: totals.failed,
    foldersRemoved: totals.folders,
    timedOut: totals.timedOut,
    scannedTargets: scanned,
    durationMs: Date.now() - startedAt,
  };
}

async function measureTree(dirPath) {
  const total = { files: 0, bytes: 0, folders: 0 };
  const stack = [dirPath];
  while (stack.length) {
    const current = stack.pop();
    total.folders += 1;
    let entries;
    try {
      entries = await fs.promises.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) {
        total.files += 1;
      } else if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        total.files += 1;
        try {
          total.bytes += (await fs.promises.stat(full)).size;
        } catch {
          // The file vanished while the tree was measured.
        }
      }
    }
  }
  return total;
}

async function purgeDirectory(dirPath, stats, deadline, depth = 0, rootDir = dirPath, keepList = [], minAgeMs = 0) {
  const rules = Array.isArray(keepList) ? keepList : [];
  const cutoff = Number(minAgeMs) > 0 ? Date.now() - Number(minAgeMs) : 0;
  if (Date.now() > deadline) {
    stats.timedOut = true;
    return;
  }

  let entries;
  try {
    entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
  } catch {
    stats.failed += 1;
    return;
  }

  for (const entry of entries) {
    if (Date.now() > deadline) {
      stats.timedOut = true;
      return;
    }

    const fullPath = path.join(dirPath, entry.name);
    const relative = path.relative(rootDir, fullPath);
    if (rules.length && isKept(relative, entry.name, rules)) {
      stats.kept = (stats.kept || 0) + 1;
      continue;
    }

    try {
      if (entry.isSymbolicLink()) {
        if (cutoff) {
          const info = await fs.promises.lstat(fullPath).catch(() => null);
          if (!info) continue;
          if (info.mtimeMs > cutoff) {
            stats.recent = (stats.recent || 0) + 1;
            continue;
          }
        }
        await fs.promises.unlink(fullPath);
        stats.deleted += 1;
        continue;
      }

      if (entry.isDirectory()) {
        if (cutoff) {
          const info = await fs.promises.lstat(fullPath).catch(() => null);
          if (!info) continue;
          if (info.mtimeMs > cutoff) {
            stats.recent = (stats.recent || 0) + 1;
            continue;
          }
        }
        if (depth >= 18) {
          if (rules.length || cutoff) {
            // With keep rules or an age rule the subtree cannot be removed in
            // one call: a kept or recent file may sit anywhere below. Walk it
            // until a hard cap and leave anything deeper alone.
            if (depth >= 64) continue;
            await purgeDirectory(fullPath, stats, deadline, depth + 1, rootDir, rules, minAgeMs);
            try {
              await fs.promises.rmdir(fullPath);
              stats.folders = (stats.folders || 0) + 1;
            } catch {
              // A kept, recent or locked file holds the folder; the counters report it.
            }
            continue;
          }
          // The cap stops the walk, not the count: the removed subtree is
          // measured first, or the summary says "1 file" and "0 B" for a tree
          // that may hold thousands of files.
          const nested = await measureTree(fullPath);
          await fs.promises.rm(fullPath, { recursive: true, force: true });
          stats.deleted += nested.files;
          stats.bytes += nested.bytes;
          stats.folders = (stats.folders || 0) + nested.folders;
          continue;
        }
        await purgeDirectory(fullPath, stats, deadline, depth + 1, rootDir, rules, minAgeMs);
        try {
          await fs.promises.rmdir(fullPath);
          stats.folders = (stats.folders || 0) + 1;
        } catch {
          // Not empty because of a locked file; the file counter already reports it.
        }
        continue;
      }

      if (entry.isFile()) {
        let size = 0;
        let mtimeMs = 0;
        try {
          const info = await fs.promises.lstat(fullPath);
          size = info.size;
          mtimeMs = info.mtimeMs;
        } catch {
          size = 0;
        }
        if (cutoff && mtimeMs > cutoff) {
          stats.recent = (stats.recent || 0) + 1;
          continue;
        }
        try {
          await fs.promises.unlink(fullPath);
          stats.deleted += 1;
          stats.bytes += size;
        } catch {
          stats.failed += 1;
        }
      }
    } catch {
      stats.failed += 1;
    }
  }
}

async function runOptimization({
  isAdmin,
  deviceProfile = null,
  systemRunner,
  networkRunner,
  cleanGroups = null,
  cachePicks = null,
  tempPick = true,
  keepList = null,
  networkTweaksStatePath = null,
}) {
  const startedAt = Date.now();
  const rules = normalizeKeepList(keepList);
  const steps = [];

  let systemTweaks = { applied: [], requiresRestart: false };
  try {
    systemTweaks = await applySystemTweaks({
      isAdmin,
      deviceProfile,
      runner: systemRunner,
    });
    steps.push(...systemTweaks.steps);
  } catch (error) {
    steps.push({
      id: 'system',
      status: 'error',
      title: 'Windows tweaks',
      detail: `Could not apply the tweaks: ${error.message}`,
    });
  }

  try {
    const networkTweaks = await applyNetworkTweaks({
      isAdmin,
      runner: networkRunner,
      statePath: networkTweaksStatePath,
    });
    if (networkTweaks.skipped) {
      steps.push({
        id: 'network',
        status: 'info',
        title: 'Network tuning',
        detail:
          'The network tune-up was skipped. Nothing was changed.',
      });
    } else {
      steps.push(...networkTweaks.steps);
    }
  } catch (error) {
    steps.push({
      id: 'network',
      status: 'error',
      title: 'Network tuning',
      detail: `Could not tune the network: ${error.message}`,
    });
  }

  const deadline = Date.now() + CLEAN_TIME_BUDGET_MS;
  const totals = { deleted: 0, bytes: 0, failed: 0, folders: 0, kept: 0, recent: 0, timedOut: false };
  const groups = Array.isArray(cleanGroups) ? cleanGroups : getCleanTargetGroups({ cachePicks, tempPick });

  for (const group of groups) {
    let groupDeleted = 0;
    let groupBytes = 0;
    let groupFailed = 0;
    let groupFolders = 0;
    let groupKept = 0;
    let groupRecent = 0;
    let groupTimedOut = false;
    let adminNeeded = false;
    let scanned = 0;

    for (const target of group.targets) {
      let isDirectory = false;
      try {
        isDirectory = (await fs.promises.lstat(target.dir)).isDirectory();
      } catch {
        isDirectory = false;
      }
      if (!isDirectory) continue;
      scanned += 1;

      const stats = { deleted: 0, bytes: 0, failed: 0, folders: 0, kept: 0, recent: 0, timedOut: false };
      try {
        await purgeDirectory(target.dir, stats, deadline, 0, target.dir, rules, target.minAgeMs || 0);
      } catch {
        stats.failed += 1;
      }

      groupDeleted += stats.deleted;
      groupBytes += stats.bytes;
      groupFailed += stats.failed;
      groupFolders += stats.folders;
      groupKept += stats.kept || 0;
      groupRecent += stats.recent || 0;
      groupTimedOut = groupTimedOut || stats.timedOut;
      if (target.requiresAdmin && !isAdmin && stats.failed > 0) adminNeeded = true;
    }

    totals.deleted += groupDeleted;
    totals.bytes += groupBytes;
    totals.failed += groupFailed;
    totals.folders += groupFolders;
    totals.kept += groupKept;
    totals.recent += groupRecent;
    totals.timedOut = totals.timedOut || groupTimedOut;

    if (!scanned) {
      steps.push({
        id: `clean-${group.id}`,
        status: 'info',
        title: group.title,
        detail: 'No cache folders were found on this PC.',
      });
      continue;
    }

    const detailParts = [
      `${numberFormat.format(groupDeleted)} file${groupDeleted === 1 ? '' : 's'} deleted`,
      `${formatBytes(groupBytes)} freed`,
    ];
    if (groupFolders) detailParts.push(`${numberFormat.format(groupFolders)} folder${groupFolders === 1 ? '' : 's'} removed`);
    if (groupFailed) detailParts.push(`${numberFormat.format(groupFailed)} in use`);
    if (groupKept) detailParts.push(`${numberFormat.format(groupKept)} kept by keep list`);
    if (groupRecent) detailParts.push(`${numberFormat.format(groupRecent)} recent item${groupRecent === 1 ? '' : 's'} kept`);
    if (adminNeeded) detailParts.push('C:\\Windows\\Temp requires administrator');
    if (groupTimedOut) detailParts.push('time limit reached');

    steps.push({
      id: `clean-${group.id}`,
      status: groupFailed || groupTimedOut ? 'warn' : 'ok',
      title: group.title,
      detail: `${detailParts.join(' · ')}.`,
    });
  }

  steps.push({
    id: 'cleanup-shaders',
    status: 'info',
    title: 'Graphics caches',
    detail:
      'Shader caches were preserved. Rebuilding them causes temporary stutter; clear them only for a graphics or shader problem.',
  });

  return {
    startedAt: new Date(startedAt).toISOString(),
    durationMs: Date.now() - startedAt,
    profile: { ...PC_CARE_PROFILE },
    steps,
    summary: {
      freedBytes: totals.bytes,
      deletedFiles: totals.deleted,
      failedFiles: totals.failed,
      foldersRemoved: totals.folders,
      keptFiles: totals.kept,
      recentItems: totals.recent,
      timedOut: totals.timedOut,
      admin: Boolean(isAdmin),
      systemTweaks: {
        count: systemTweaks.applied.length,
        items: systemTweaks.applied,
        requiresRestart: Boolean(systemTweaks.requiresRestart),
      },
    },
  };
}

module.exports = {
  runOptimization,
  clearShaderCaches,
  getCleanTargetGroups,
  purgeDirectory,
  formatBytes,
  TEMP_MIN_AGE_MS,
};
