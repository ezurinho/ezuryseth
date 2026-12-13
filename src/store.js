'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MAX_HISTORY = 12;

class Store {
  constructor(filePath) {
    this.filePath = filePath;
    this.warning = null;
    this.data = this.load();
  }

  defaults() {
    return {
      autoOptimize: false,
      lastRunAt: null,
      history: [],
    };
  }

  load() {
    let raw;
    try {
      raw = fs.readFileSync(this.filePath, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') {
        this.warning = 'Settings could not be read; defaults restored.';
      }
      return this.defaults();
    }

    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const merged = { ...this.defaults(), ...parsed };
        // 1.9.0 always opens the window; drop the old tray-start preference.
        delete merged.startInBackground;
        // Game launch settings and profiles were removed; drop stale keys.
        delete merged.profileId;
        delete merged.launchFlags;
        delete merged.customArgs;
        delete merged.pauseBackgroundApps;
        if (typeof merged.autoOptimize !== 'boolean') merged.autoOptimize = false;
        if (!Array.isArray(merged.history)) merged.history = [];
        return merged;
      }
    } catch {
      // A corrupt file is reported once, then the app starts clean.
    }
    this.warning = 'Settings could not be read; defaults restored.';
    return this.defaults();
  }

  get() {
    return { ...this.data, history: this.history() };
  }

  persist() {
    const temporary = `${this.filePath}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      // Write beside the real file and swap it in. A crash or a full disk in
      // the middle of the write used to leave a half-written JSON, and the
      // next start read that as corrupt and restored the defaults.
      fs.writeFileSync(temporary, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(temporary, this.filePath);
    } catch {
      try {
        fs.rmSync(temporary, { force: true });
      } catch {
        // The old file is still the one on disk; there is nothing else to do.
      }
      // Preferences are nice to have; never block the optimizer because of them.
    }
  }

  set(patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return this.get();
    this.data = { ...this.data, ...patch };
    this.persist();
    return this.get();
  }

  history() {
    return Array.isArray(this.data.history) ? this.data.history.slice(0, MAX_HISTORY) : [];
  }

  appendHistory(entry) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return this.history();
    this.data.history = [entry, ...this.history()].slice(0, MAX_HISTORY);
    this.persist();
    return this.history();
  }

  clearHistory() {
    this.data.history = [];
    this.persist();
    return [];
  }
}

module.exports = Store;
