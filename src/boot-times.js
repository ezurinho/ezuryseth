'use strict';

// Read-only Windows boot times from the Diagnostics-Performance log. Windows
// writes one event 100 per start with the total boot time, the time to the
// desktop and the time until the PC is idle again. Nothing is written, no
// shell is opened and no network call is made.

const { runWevtutil, parseEventBlocks } = require('./event-log');

const BOOT_CHANNEL = 'Microsoft-Windows-Diagnostics-Performance/Operational';
const BOOT_QUERY = '*[System[(EventID=100)]]';
const BOOT_LIMIT = 5;
const SLOW_BOOT_MS = 60000;

function bootArgs() {
  return ['qe', BOOT_CHANNEL, `/q:${BOOT_QUERY}`, `/c:${BOOT_LIMIT}`, '/rd:true', '/f:xml'];
}

function toMs(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number) : null;
}

function parseBootEvents(xml) {
  const boots = [];
  for (const event of parseEventBlocks(xml)) {
    if (event.id !== 100) continue;
    if (!/diagnostics-performance/i.test(event.provider)) continue;
    const at = Date.parse(String(event.at || ''));
    const bootMs = toMs(event.data.BootTime);
    if (!Number.isFinite(at) || bootMs === null || bootMs <= 0) continue;
    const mainMs = toMs(event.data.MainPathBootTime);
    const postMs = toMs(event.data.BootPostBootTime);
    const startupApps = toMs(event.data.BootNumStartupApps);
    boots.push({
      at: new Date(at).toISOString(),
      bootMs,
      mainMs: mainMs === null ? 0 : mainMs,
      postMs: postMs === null ? 0 : postMs,
      startupApps: startupApps === null ? 0 : startupApps,
      degraded: /^true$/i.test(String(event.data.BootIsDegradation || '').trim()),
    });
  }
  return boots.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, BOOT_LIMIT);
}

function formatBootDuration(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value < 0) return '—';
  if (value < 1000) return 'under 1 s';
  const seconds = Math.round(value / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
}

function shortBootDuration(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value < 0) return '—';
  const seconds = Math.max(1, Math.round(value / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
}

function bootStats(boots) {
  const list = Array.isArray(boots) ? boots : [];
  if (!list.length) return { last: '—', average: '—', slowest: '—', flags: '—' };
  const values = list.map((item) => item.bootMs);
  const average = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  const flags = list.filter((item) => item.degraded).length;
  return {
    last: formatBootDuration(list[0].bootMs),
    average: formatBootDuration(average),
    slowest: formatBootDuration(Math.max(...values)),
    flags: `${flags} of ${list.length}`,
  };
}

function bootSummary(boots) {
  const list = Array.isArray(boots) ? boots : [];
  if (!list.length) {
    return {
      tone: 'empty',
      title: 'no boot history found',
      detail: 'Windows writes a boot record after the next start. Check again later.',
      hint: '',
    };
  }
  const values = list.map((item) => item.bootMs);
  const average = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  const latest = list[0];
  const flags = list.filter((item) => item.degraded).length;
  const day = new Date(latest.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const parts = [
    `last record ${day}`,
    `average ${formatBootDuration(average)} over ${list.length} ${list.length === 1 ? 'boot' : 'boots'}`,
    `slowest ${formatBootDuration(Math.max(...values))}`,
  ];
  if (flags) parts.push(`Windows flagged ${flags} of ${list.length} as slow`);
  const slow = average >= SLOW_BOOT_MS;
  const hint = slow
    ? 'slow starts: review startup apps in Advanced.'
    : latest.degraded ? 'Windows flagged the last start as slow.' : '';
  return {
    tone: slow || latest.degraded ? 'warn' : 'ok',
    title: `last boot: ${formatBootDuration(latest.bootMs)}`,
    detail: `${parts.join(' · ')}.`,
    hint,
  };
}

function buildBootReport(xml) {
  const boots = parseBootEvents(xml).map((boot) => ({
    ...boot,
    label: formatBootDuration(boot.bootMs),
    short: shortBootDuration(boot.bootMs),
  }));
  return { boots, summary: bootSummary(boots), stats: bootStats(boots) };
}

async function readBootTimes({ run = runWevtutil } = {}) {
  let xml = '';
  try {
    xml = await run(bootArgs());
  } catch {
    throw new Error('Windows did not return the boot history.');
  }
  return buildBootReport(xml);
}

module.exports = {
  BOOT_CHANNEL,
  BOOT_QUERY,
  BOOT_LIMIT,
  SLOW_BOOT_MS,
  bootArgs,
  parseBootEvents,
  formatBootDuration,
  shortBootDuration,
  bootStats,
  bootSummary,
  buildBootReport,
  readBootTimes,
};
