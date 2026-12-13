'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * A small stale-aware JSON cache for read-only scans. Writes are serialized and
 * atomic so a crash can never leave a half-written cache behind. Cache failures
 * are intentionally non-fatal: the caller can always fall back to a fresh scan.
 */
function createScanCache({
  filePath,
  ttlMs = 0,
  version = 1,
  now = Date.now,
} = {}) {
  if (typeof filePath !== 'string' || !filePath) {
    throw new Error('A cache file path is required.');
  }

  let memory;
  let loading = null;
  let writeChain = Promise.resolve();
  // A disk read can finish after a newer set() or clear(). This number lets
  // the late read notice that its answer is no longer wanted.
  let generation = 0;

  async function readFromDisk() {
    try {
      const parsed = JSON.parse(await fs.promises.readFile(filePath, 'utf8'));
      if (
        !parsed ||
        parsed.version !== version ||
        !Number.isFinite(parsed.savedAt) ||
        parsed.value === undefined
      ) {
        return null;
      }
      return { version: parsed.version, savedAt: parsed.savedAt, value: parsed.value };
    } catch {
      return null;
    }
  }

  async function load() {
    if (memory !== undefined) return memory;
    if (!loading) {
      const startedAt = generation;
      loading = readFromDisk()
        .then((entry) => {
          if (startedAt === generation) memory = entry;
          return memory;
        })
        .finally(() => {
          loading = null;
        });
    }
    return loading;
  }

  async function read({ allowStale = true, maxAgeMs = ttlMs } = {}) {
    const entry = await load();
    if (!entry || entry.value === undefined) return null;
    const ageMs = Math.max(0, now() - entry.savedAt);
    const stale = maxAgeMs > 0 && ageMs > maxAgeMs;
    if (stale && !allowStale) return null;
    return { value: entry.value, savedAt: entry.savedAt, ageMs, stale };
  }

  async function set(value, { savedAt = now() } = {}) {
    generation += 1;
    memory = { version, savedAt, value };
    const entry = memory;
    const temporary = `${filePath}.${process.pid}.${Date.now()}.tmp`;

    writeChain = writeChain
      .catch(() => {})
      .then(async () => {
        await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
        await fs.promises.writeFile(temporary, JSON.stringify(entry, null, 2), {
          encoding: 'utf8',
          mode: 0o600,
        });
        await fs.promises.rename(temporary, filePath);
      })
      .catch(async (error) => {
        try {
          await fs.promises.unlink(temporary);
        } catch {
          // The temporary file may already be gone.
        }
        console.warn('Scan cache:', error.message);
      });

    await writeChain;
    return { value, savedAt, ageMs: 0, stale: false };
  }

  async function clear() {
    generation += 1;
    memory = null;
    // A `set` already in the chain writes after the clear and leaves the file
    // resurrected with data the memory no longer has. Wait for the chain so the
    // disk ends in the same state as the memory.
    await writeChain.catch(() => {});
    try {
      await fs.promises.unlink(filePath);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  return { filePath, read, set, clear };
}

module.exports = { createScanCache };
