'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { defaultCachePicks, normalizeCachePicks, normalizeTempPick } = require('./cache-picks');
const { DEFAULT_REMIND_DAYS, normalizeRemindDays } = require('./reminder');
const { normalizePortWatch } = require('./port-watch');
const { normalizeKeepList } = require('./keep-list');
const { normalizeScanSkip } = require('./scan-skip');

const MAX_HISTORY = 12;

function count(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

/**
 * One row per run, with the fields the window reads. A hand-edited or half
 * merged settings file used to carry nulls into the History list, and reading
 * a date off one of them stopped the render of the whole card.
 */
function sanitizeHistory(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const clean = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    // An old row may have no date at all; a number where the date belongs is
    // corruption, not a row the window can render.
    const date = entry.date === undefined || entry.date === null ? '' : entry.date;
    if (typeof date !== 'string') continue;
    clean.push({
      id: typeof entry.id === 'string' ? entry.id : '',
      date,
      profileId: typeof entry.profileId === 'string' ? entry.profileId : '',
      profileName:
        typeof entry.profileName === 'string' && entry.profileName
          ? entry.profileName
          : 'Optimization',
      accent: typeof entry.accent === 'string' ? entry.accent : '',
      freedBytes: count(entry.freedBytes),
      deletedFiles: count(entry.deletedFiles),
      failedFiles: count(entry.failedFiles),
      durationMs: count(entry.durationMs),
      status: entry.status === 'warn' || entry.status === 'error' ? entry.status : 'ok',
    });
    if (clean.length >= MAX_HISTORY) break;
  }
  return clean;
}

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
      cachePicks: defaultCachePicks(),
      tempPick: true,
      remindDays: DEFAULT_REMIND_DAYS,
      keepList: [],
      scanSkip: [],
      restorePointPick: false,
      portProfiles: [],
      portWatch: [],
    };
  }

  // A settings file that cannot be parsed is renamed evidence: the next save
  // replaces it, so a copy under .bad is the only way back to the old rows.
  keepBrokenFile() {
    try {
      fs.copyFileSync(this.filePath, `${this.filePath}.bad`);
    } catch {
      // The warning already says the file could not be read.
    }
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
        merged.cachePicks = normalizeCachePicks(merged.cachePicks);
        merged.tempPick = normalizeTempPick(merged.tempPick);
        merged.remindDays = normalizeRemindDays(merged.remindDays);
        merged.keepList = normalizeKeepList(merged.keepList);
        merged.scanSkip = normalizeScanSkip(merged.scanSkip);
        merged.restorePointPick = merged.restorePointPick === true;
        merged.portWatch = normalizePortWatch(merged.portWatch);
        merged.history = sanitizeHistory(merged.history);
        return merged;
      }
    } catch {
      // A corrupt file is reported once, then the app starts clean.
    }
    this.keepBrokenFile();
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
      this.warning = null;
      return true;
    } catch {
      try {
        fs.rmSync(temporary, { force: true });
      } catch {
        // The old file is still the one on disk; there is nothing else to do.
      }
      // Preferences are nice to have; never block the optimizer because of
      // them, but do not report a save that did not reach the disk.
      this.warning = 'Settings could not be saved; the change is lost when the app stops.';
      return false;
    }
  }

  set(patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return this.get();
    this.data = { ...this.data, ...patch };
    this.persist();
    return this.get();
  }

  history() {
    return sanitizeHistory(this.data.history).slice(0, MAX_HISTORY);
  }

  appendHistory(entry) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return this.history();
    this.data.history = sanitizeHistory([entry, ...this.history()]);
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
