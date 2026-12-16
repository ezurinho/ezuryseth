'use strict';

// Read-only system facts for the setup check: memory headroom and how long
// Windows has been up. Both come from Node's own os module, so nothing is
// written and no shell command is launched. Every reader takes its input as an
// argument so the tests can feed exact numbers.
const os = require('node:os');

const GB = 1024 * 1024 * 1024;
const LOW_MEMORY_PERCENT = 10;
const LONG_UPTIME_DAYS = 14;

function formatGb(bytes) {
  const gb = bytes / GB;
  if (gb >= 10) return `${Math.round(gb)} GB`;
  return `${gb.toFixed(1)} GB`;
}

function memoryHeadroom({ totalBytes, freeBytes } = {}) {
  const total = Number(totalBytes);
  const free = Number(freeBytes);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(free) || free < 0) {
    return {
      available: false,
      read: false,
      totalBytes: 0,
      freeBytes: 0,
      freePercent: 0,
      low: false,
      detail: 'Could not read the memory headroom.',
    };
  }
  const clampedFree = Math.min(free, total);
  const freePercent = Math.round((clampedFree / total) * 100);
  const base = {
    available: true,
    read: true,
    totalBytes: total,
    freeBytes: clampedFree,
    freePercent,
  };
  if (freePercent < LOW_MEMORY_PERCENT) {
    return {
      ...base,
      low: true,
      detail: `Low memory: ${freePercent}% free, ${formatGb(clampedFree)} of ${formatGb(total)}.`,
    };
  }
  return {
    ...base,
    low: false,
    detail: `${formatGb(clampedFree)} free of ${formatGb(total)} (${freePercent}%).`,
  };
}

function uptimeText({ uptimeSeconds } = {}) {
  const seconds = Number(uptimeSeconds);
  if (!Number.isFinite(seconds) || seconds < 0) {
    return {
      available: false,
      read: false,
      days: 0,
      long: false,
      detail: 'Could not read the uptime.',
    };
  }
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const base = { available: true, read: true, days, long: days >= LONG_UPTIME_DAYS };
  if (days >= LONG_UPTIME_DAYS) {
    return {
      ...base,
      detail: `Windows has been up for ${days} days. A restart clears memory and finishes updates.`,
    };
  }
  if (days >= 1) {
    const dayText = `${days} ${days === 1 ? 'day' : 'days'}`;
    const hourText = `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
    return { ...base, detail: `Up for ${dayText}, ${hourText}.` };
  }
  if (hours >= 1) {
    return { ...base, detail: `Up for ${hours} ${hours === 1 ? 'hour' : 'hours'}.` };
  }
  return { ...base, detail: `Up for ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.` };
}

function readSystemFacts({
  totalmem = os.totalmem,
  freemem = os.freemem,
  uptime = os.uptime,
  now = Date.now(),
} = {}) {
  const totalBytes = typeof totalmem === 'function' ? totalmem() : 0;
  const freeBytes = typeof freemem === 'function' ? freemem() : 0;
  const uptimeSeconds = typeof uptime === 'function' ? uptime() : -1;
  return {
    memory: memoryHeadroom({ totalBytes, freeBytes }),
    uptime: uptimeText({ uptimeSeconds }),
    checkedAt: new Date(now).toISOString(),
  };
}

module.exports = {
  LOW_MEMORY_PERCENT,
  LONG_UPTIME_DAYS,
  formatGb,
  memoryHeadroom,
  uptimeText,
  readSystemFacts,
};
