'use strict';

const os = require('node:os');

const DEFAULTS = Object.freeze({
  intervalMs: 10000,
  trimCooldownMs: 10 * 60 * 1000,
  skipCooldownMs: 60 * 1000,
  pressureThreshold: 0.85,
  requiredSamples: 2,
});

function memoryUsage(total = os.totalmem(), free = os.freemem()) {
  const safeTotal = Math.max(0, Number(total) || 0);
  const safeFree = Math.max(0, Math.min(safeTotal, Number(free) || 0));
  const used = Math.max(0, safeTotal - safeFree);
  return {
    total: safeTotal,
    free: safeFree,
    used,
    percent: safeTotal ? (used / safeTotal) * 100 : 0,
  };
}

class AutoOptimizer {
  constructor({
    trimMemory,
    onStatus = () => {},
    getMemory = () => memoryUsage(),
    now = () => Date.now(),
    setIntervalFn = setInterval,
    clearIntervalFn = clearInterval,
    intervalMs = DEFAULTS.intervalMs,
    trimCooldownMs = DEFAULTS.trimCooldownMs,
    skipCooldownMs = DEFAULTS.skipCooldownMs,
    pressureThreshold = DEFAULTS.pressureThreshold,
    requiredSamples = DEFAULTS.requiredSamples,
  } = {}) {
    if (typeof trimMemory !== 'function') throw new Error('trimMemory must be a function.');

    this.trimMemory = trimMemory;
    this.onStatus = onStatus;
    this.getMemory = getMemory;
    this.now = now;
    this.setIntervalFn = setIntervalFn;
    this.clearIntervalFn = clearIntervalFn;
    this.intervalMs = Math.max(5000, Number(intervalMs) || DEFAULTS.intervalMs);
    this.trimCooldownMs = Math.max(60000, Number(trimCooldownMs) || DEFAULTS.trimCooldownMs);
    // A skipped trim (no admin rights, a busy helper) used to leave the sample
    // count at the threshold, so every tick tried again every 10 s. A short
    // cooldown keeps the monitor from repeating work it cannot finish.
    this.skipCooldownMs = Math.max(1000, Number(skipCooldownMs) || DEFAULTS.skipCooldownMs);
    this.pressureThreshold = Math.min(
      0.99,
      Math.max(0.5, Number(pressureThreshold) || DEFAULTS.pressureThreshold)
    );
    this.requiredSamples = Math.max(1, Math.floor(Number(requiredSamples) || DEFAULTS.requiredSamples));

    this.enabled = false;
    this.busy = false;
    this.timer = null;
    this.pressureSamples = 0;
    this.lastTrimAt = 0;
    // A skipped or failed trim both start a short backoff. Without it, a helper
    // that cannot run was retried every tick for as long as the pressure lasted.
    this.lastBackoffAt = 0;
    this.status = {
      enabled: false,
      phase: 'off',
      message: 'Auto optimize is off.',
      memoryPercent: 0,
      lastTrimAt: null,
      lastFreedBytes: 0,
      nextAttemptAt: null,
      lastError: null,
    };
  }

  memoryPercent() {
    try {
      const memory = this.getMemory();
      if (memory && Number.isFinite(Number(memory.percent))) {
        return Math.max(0, Math.min(100, Number(memory.percent)));
      }
      return memoryUsage(memory?.total, memory?.free).percent;
    } catch {
      return 0;
    }
  }

  snapshot() {
    return {
      ...this.status,
      enabled: this.enabled,
      memoryPercent: Math.round(this.memoryPercent() * 10) / 10,
    };
  }

  emit(patch = {}) {
    this.status = { ...this.status, ...patch };
    const status = this.snapshot();
    try {
      this.onStatus(status);
    } catch {
      // A renderer that is closing must not stop the monitor.
    }
    return status;
  }

  startTimer() {
    if (this.timer !== null || !this.enabled) return;
    this.timer = this.setIntervalFn(() => {
      this.tick().catch(() => {});
    }, this.intervalMs);
  }

  stopTimer() {
    if (this.timer === null) return;
    this.clearIntervalFn(this.timer);
    this.timer = null;
  }

  setEnabled(enabled) {
    const next = Boolean(enabled);
    if (next === this.enabled) return this.snapshot();

    this.enabled = next;
    this.pressureSamples = 0;
    this.lastBackoffAt = 0;

    if (!next) {
      this.stopTimer();
      return this.emit({ phase: 'off', message: 'Auto optimize is off.' });
    }

    this.startTimer();
    return this.emit({
      phase: 'watching',
      message: 'Watching RAM pressure.',
      lastError: null,
      nextAttemptAt: null,
    });
  }

  stop() {
    this.enabled = false;
    this.stopTimer();
    this.pressureSamples = 0;
    this.lastBackoffAt = 0;
    return this.snapshot();
  }

  noteManualTrim(freedBytes = 0) {
    if (!this.enabled) return this.snapshot();
    this.lastTrimAt = this.now();
    this.pressureSamples = 0;
    return this.emit({
      phase: 'watching',
      message: 'Background RAM was trimmed manually.',
      lastTrimAt: new Date(this.lastTrimAt).toISOString(),
      lastFreedBytes: Math.max(0, Number(freedBytes) || 0),
    });
  }

  async tick() {
    if (!this.enabled || this.busy) return this.snapshot();

    this.busy = true;
    try {
      const percent = this.memoryPercent();
      const rounded = Math.round(percent);

      if (percent < this.pressureThreshold * 100) {
        this.pressureSamples = 0;
        this.emit({
          phase: 'watching',
          message: `Watching RAM at ${rounded}% used.`,
        });
        return this.snapshot();
      }

      this.pressureSamples += 1;
      if (this.pressureSamples < this.requiredSamples) {
        this.emit({
          phase: 'watching',
          message: `RAM pressure at ${rounded}%. Confirming before trimming.`,
        });
        return this.snapshot();
      }

      const nextTrimAt = Math.max(
        this.lastTrimAt + this.trimCooldownMs,
        this.lastBackoffAt + this.skipCooldownMs
      );
      const waitMs = nextTrimAt - this.now();
      if (waitMs > 0) {
        this.emit({
          phase: 'watching',
          message: `RAM pressure at ${rounded}%. Trim cooldown is still active.`,
        });
        return this.snapshot();
      }

      this.emit({
        phase: 'optimizing',
        message: `RAM pressure at ${rounded}%. Trimming background working sets…`,
      });

      const result = await this.trimMemory();
      if (result?.skipped) {
        this.lastBackoffAt = this.now();
        this.pressureSamples = 0;
        const retryIn = Math.round(this.skipCooldownMs / 1000);
        this.emit({
          phase: 'watching',
          message: `RAM trim skipped${result.reason ? `: ${result.reason}` : '.'} Next attempt in ${retryIn} s.`,
          nextAttemptAt: new Date(this.lastBackoffAt + this.skipCooldownMs).toISOString(),
          lastError: null,
        });
        return this.snapshot();
      }

      this.lastTrimAt = this.now();
      this.lastBackoffAt = 0;
      this.pressureSamples = 0;
      const freed = Math.max(0, Number(result?.workingSetFreedBytes) || 0);
      const message = result?.simulated
        ? 'RAM trim simulated. No processes were touched.'
        : freed > 0
          ? 'Background RAM trimmed.'
          : 'RAM pressure checked; no background memory needed trimming.';

      this.emit({
        phase: 'watching',
        message,
        lastTrimAt: new Date(this.lastTrimAt).toISOString(),
        lastFreedBytes: freed,
        lastError: null,
        nextAttemptAt: null,
      });
    } catch (error) {
      this.pressureSamples = 0;
      this.lastBackoffAt = this.now();
      const reason = error && error.message ? error.message : 'unknown error';
      const retryIn = Math.round(this.skipCooldownMs / 1000);
      this.emit({
        phase: 'warning',
        message: `Auto optimize paused: ${reason}. Next attempt in ${retryIn} s.`,
        nextAttemptAt: new Date(this.lastBackoffAt + this.skipCooldownMs).toISOString(),
        lastError: reason,
      });
    } finally {
      this.busy = false;
    }

    return this.snapshot();
  }
}

module.exports = {
  AutoOptimizer,
  DEFAULTS,
  memoryUsage,
};
