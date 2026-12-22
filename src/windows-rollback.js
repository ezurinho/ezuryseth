'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { DEFAULT_TWEAKS, REGISTRY_TWEAKS, runProcess } = require('./system-tweaks');
const { isMissingRegistryValue } = require('./registry-result');

const SNAPSHOT_VERSION = 1;
const SNAPSHOT_FILE_NAME = 'windows-rollback.json';
const POWER_PLAN_PATTERN =
  /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseRegistryValue(stdout, name) {
  const pattern = new RegExp(
    `^\\s*${escapeRegExp(name)}\\s+(REG_[A-Z0-9_]+)\\s+(.*)$`,
    'mi'
  );
  const match = String(stdout || '').match(pattern);
  if (!match) return null;
  return { type: match[1].toUpperCase(), data: match[2].trim() };
}

function isValidSnapshot(value) {
  return Boolean(
    value &&
      value.version === SNAPSHOT_VERSION &&
      typeof value.createdAt === 'string' &&
      Array.isArray(value.registry) &&
      value.registry.every(
        (entry) =>
          entry &&
          typeof entry.id === 'string' &&
          typeof entry.key === 'string' &&
          typeof entry.name === 'string' &&
          typeof entry.type === 'string' &&
          typeof entry.exists === 'boolean'
      )
  );
}

/**
 * A snapshot can hold values under HKLM, which Windows refuses to write back to
 * a process that is not elevated. The check runs before the first change so a
 * restore does not apply half the snapshot and then stop.
 */
function snapshotNeedsAdmin(snapshot, tweaks = REGISTRY_TWEAKS) {
  if (!isValidSnapshot(snapshot) || !Array.isArray(tweaks)) return false;
  const known = new Map(tweaks.map((tweak) => [tweak.id, tweak]));
  return snapshot.registry.some((entry) => {
    const tweak = known.get(entry.id);
    return Boolean(tweak && /^HKLM\\/i.test(tweak.key));
  });
}

function snapshotSummary(snapshot) {
  if (!isValidSnapshot(snapshot)) return { available: false };
  return {
    available: true,
    createdAt: snapshot.createdAt,
    registryCount: snapshot.registry.length,
    powerPlan: snapshot.powerPlan || null,
  };
}

function snapshotFilePath(userDataDirectory) {
  return path.join(userDataDirectory, SNAPSHOT_FILE_NAME);
}

function inspectSnapshot(filePath) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return { status: 'missing' };
    return {
      status: 'corrupt',
      reason: 'The Windows rollback snapshot could not be read.',
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      status: 'corrupt',
      reason: 'The Windows rollback snapshot is not valid JSON.',
    };
  }

  if (!isValidSnapshot(parsed)) {
    return {
      status: 'corrupt',
      reason: 'The Windows rollback snapshot does not match the expected format.',
    };
  }

  return { status: 'ready', snapshot: parsed };
}

function readSnapshot(filePath) {
  const inspection = inspectSnapshot(filePath);
  return inspection.status === 'ready' ? inspection.snapshot : null;
}

function snapshotStateSummary(filePath) {
  const inspection = inspectSnapshot(filePath);
  if (inspection.status === 'ready') return snapshotSummary(inspection.snapshot);
  if (inspection.status === 'corrupt') {
    return { available: false, corrupt: true, reason: inspection.reason };
  }
  return { available: false };
}

function writeSnapshot(filePath, snapshot) {
  if (!isValidSnapshot(snapshot)) throw new Error('Invalid Windows rollback snapshot.');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(snapshot, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  try {
    fs.renameSync(temporary, filePath);
  } catch (error) {
    try {
      fs.unlinkSync(temporary);
    } catch {
      // Best effort cleanup of the temporary snapshot.
    }
    throw error;
  }
}

function clearSnapshot(filePath) {
  try {
    fs.unlinkSync(filePath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function archiveSnapshotFile(filePath, { now = new Date() } = {}) {
  const inspection = inspectSnapshot(filePath);
  if (inspection.status !== 'corrupt') {
    throw new Error('Only an unreadable Windows rollback snapshot can be archived.');
  }

  const parsed = path.parse(filePath);
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  let target = path.join(parsed.dir, `${parsed.name}.corrupt-${stamp}${parsed.ext}`);
  let suffix = 1;
  while (fs.existsSync(target)) {
    target = path.join(
      parsed.dir,
      `${parsed.name}.corrupt-${stamp}-${suffix}${parsed.ext}`
    );
    suffix += 1;
  }

  fs.renameSync(filePath, target);
  return { archived: true, fileName: path.basename(target) };
}

/**
 * Capture only the values Ezuryseth can change. A missing value is
 * recorded explicitly so rollback can remove it instead of inventing one.
 */
async function captureSystemSnapshot({ runner = runProcess, now = new Date() } = {}) {
  const registry = [];

  for (const tweak of DEFAULT_TWEAKS) {
    const result = await runner('reg', ['query', tweak.key, '/v', tweak.name]);
    const parsed = result.ok ? parseRegistryValue(result.stdout, tweak.name) : null;
    registry.push({
      id: tweak.id,
      key: tweak.key,
      name: tweak.name,
      exists: Boolean(parsed),
      type: parsed ? parsed.type : tweak.type,
      data: parsed ? parsed.data : null,
    });
  }

  let powerPlan = null;
  const active = await runner('powercfg', ['/getactivescheme']);
  if (active.ok) {
    const match = String(active.stdout || '').match(POWER_PLAN_PATTERN);
    if (match) powerPlan = match[1];
  }

  return {
    version: SNAPSHOT_VERSION,
    createdAt: now.toISOString(),
    registry,
    powerPlan,
  };
}

/**
 * Older snapshots predate tweaks added by an update. Before applying, append
 * the current value of every known tweak that the snapshot does not cover,
 * so Restore keeps working for the new values too.
 */
async function completeSnapshot(snapshot, { runner = runProcess } = {}) {
  if (!isValidSnapshot(snapshot)) throw new Error('Invalid Windows rollback snapshot.');

  const seen = new Set(snapshot.registry.map((entry) => entry.id));
  const missing = DEFAULT_TWEAKS.filter((tweak) => !seen.has(tweak.id));
  if (!missing.length) return snapshot;

  const registry = [...snapshot.registry];
  for (const tweak of missing) {
    const result = await runner('reg', ['query', tweak.key, '/v', tweak.name]);
    const parsed = result.ok ? parseRegistryValue(result.stdout, tweak.name) : null;
    registry.push({
      id: tweak.id,
      key: tweak.key,
      name: tweak.name,
      exists: Boolean(parsed),
      type: parsed ? parsed.type : tweak.type,
      data: parsed ? parsed.data : null,
    });
  }

  return { ...snapshot, registry };
}

async function ensureSnapshotFile(
  filePath,
  { capture = captureSystemSnapshot, complete = completeSnapshot, write = writeSnapshot } = {}
) {
  const inspection = inspectSnapshot(filePath);

  if (inspection.status === 'corrupt') {
    throw new Error(
      `${inspection.reason} It was left untouched, so optimization stopped before changing Windows.`
    );
  }

  if (inspection.status === 'ready') {
    const completed = await complete(inspection.snapshot);
    if (completed.registry.length !== inspection.snapshot.registry.length) {
      write(filePath, completed);
    }
    return completed;
  }

  const snapshot = await capture();
  write(filePath, snapshot);
  return snapshot;
}

function validRegistryData(tweak, entry) {
  if (entry.exists !== true) return null;
  if (typeof entry.data !== 'string') return null;
  if (tweak.type === 'REG_DWORD') {
    return /^(0x[0-9a-f]+|\d+)$/i.test(entry.data.trim()) ? entry.data.trim() : null;
  }
  if (tweak.type === 'REG_SZ') return entry.data;
  return null;
}

async function runWithSnapshotGate({ ensureSnapshot, run } = {}) {
  if (typeof ensureSnapshot !== 'function') {
    throw new TypeError('A snapshot function is required.');
  }
  if (typeof run !== 'function') {
    throw new TypeError('An optimization function is required.');
  }

  try {
    await ensureSnapshot();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Ezuryseth stopped before changing anything because the Windows rollback snapshot could not be saved: ${message}`,
      { cause: error }
    );
  }

  return run();
}

async function restoreSystemSnapshot(
  snapshot,
  { runner = runProcess, isAdmin = false, tweaks = REGISTRY_TWEAKS } = {}
) {
  if (!isValidSnapshot(snapshot)) throw new Error('Invalid Windows rollback snapshot.');
  // The list is injectable so a live check can restore a temporary HKCU value
  // without touching the real tweaks. Production always uses the full list.
  if (!Array.isArray(tweaks)) throw new Error('A tweak list is required.');
  if (!isAdmin && snapshotNeedsAdmin(snapshot, tweaks)) {
    throw new Error(
      'Administrator rights are required to restore this snapshot: it contains system-wide values. Click Elevate and try again.'
    );
  }

  const known = new Map(tweaks.map((tweak) => [tweak.id, tweak]));
  const seen = new Set();
  const errors = [];
  let registryRestored = 0;
  let registryRemoved = 0;
  let registrySkipped = 0;
  let powerPlanRestored = false;

  for (const entry of snapshot.registry) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    const tweak = known.get(entry.id);
    if (!tweak) {
      registrySkipped += 1;
      continue;
    }

    if (entry.exists) {
      const data = validRegistryData(tweak, entry);
      if (data === null) {
        registrySkipped += 1;
        errors.push(`The saved value for ${tweak.label} is invalid.`);
        continue;
      }

      const result = await runner('reg', [
        'add',
        tweak.key,
        '/v',
        tweak.name,
        '/t',
        tweak.type,
        '/d',
        data,
        '/f',
      ]);
      if (result.ok) registryRestored += 1;
      else {
        registrySkipped += 1;
        errors.push(`Could not restore ${tweak.label}.`);
      }
      continue;
    }

    const result = await runner('reg', ['delete', tweak.key, '/v', tweak.name, '/f']);
    if (result.ok) {
      registryRemoved += 1;
    } else if (isMissingRegistryValue(result)) {
      // The value is already absent (the tweak never landed or it was removed
      // by hand): the registry already matches the snapshot, so this is not a
      // failure and the snapshot can be cleared.
      registrySkipped += 1;
    } else {
      // A delete Windows refused (access denied, policy) used to count as a
      // quiet skip. The restore then returned ok and the caller deleted the
      // snapshot, leaving the value in place with no way back.
      registrySkipped += 1;
      const reason = String(result.stderr || '').split(/\r?\n/)[0].trim();
      errors.push(`Could not remove ${tweak.label}.${reason ? ` ${reason}` : ''}`);
    }
  }

  if (snapshot.powerPlan) {
    const plan = String(snapshot.powerPlan).match(POWER_PLAN_PATTERN);
    if (!plan) {
      errors.push('The saved power plan is invalid.');
    } else {
      const result = await runner('powercfg', ['/setactive', plan[1]]);
      if (result.ok) powerPlanRestored = true;
      else errors.push('Could not restore the previous power plan.');
    }
  }

  return {
    ok: errors.length === 0,
    registryTotal: seen.size,
    registryRestored,
    registryRemoved,
    registrySkipped,
    powerPlanRestored,
    errors,
  };
}

module.exports = {
  SNAPSHOT_VERSION,
  SNAPSHOT_FILE_NAME,
  archiveSnapshotFile,
  captureSystemSnapshot,
  clearSnapshot,
  completeSnapshot,
  ensureSnapshotFile,
  inspectSnapshot,
  isValidSnapshot,
  parseRegistryValue,
  readSnapshot,
  restoreSystemSnapshot,
  runWithSnapshotGate,
  snapshotNeedsAdmin,
  snapshotFilePath,
  snapshotStateSummary,
  snapshotSummary,
  writeSnapshot,
};
