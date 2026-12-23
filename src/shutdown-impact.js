'use strict';

// Read-only shutdown impact check. It reads the Diagnostics-Performance log
// events that Windows writes for each shutdown (event 200) and for the apps
// or services that added time to it (event 203), keeps the newest shutdown
// and lists the items that added the most extra time. Nothing is written, no
// admin rights are needed and no network call is made.

const { runWevtutil, parseEventBlocks } = require('./event-log');
const { formatSeconds, formatStart, formatStartDay } = require('./startup-impact');

const SHUTDOWN_CHANNEL = 'Microsoft-Windows-Diagnostics-Performance/Operational';
const SHUTDOWN_QUERY = '*[System[(EventID=200)]]';
const ITEM_QUERY = '*[System[(EventID=203)]]';
const SHUTDOWN_LIMIT = 10;
const ITEM_LIMIT = 60;
const RECORD_LIMIT = 5;
const ROW_LIMIT = 6;
const OVER_MS = 500;
const SLOW_TOTAL_MS = 5000;
const GROUP_WINDOW_MS = 60000;

function shutdownArgs() {
  return ['qe', SHUTDOWN_CHANNEL, `/q:${SHUTDOWN_QUERY}`, `/c:${SHUTDOWN_LIMIT}`, '/rd:true', '/f:xml'];
}

function itemArgs() {
  return ['qe', SHUTDOWN_CHANNEL, `/q:${ITEM_QUERY}`, `/c:${ITEM_LIMIT}`, '/rd:true', '/f:xml'];
}

function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function toMs(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number) : null;
}

function parseShutdownEvents(xml) {
  const records = [];
  for (const event of parseEventBlocks(xml)) {
    if (event.id !== 200) continue;
    if (!/diagnostics-performance/i.test(event.provider)) continue;
    const timeMs = toMs(event.data.ShutdownTime);
    if (timeMs === null || timeMs <= 0) continue;
    const startIso = cleanText(event.data.ShutdownStartTime) || String(event.at || '').trim();
    const startMs = Date.parse(startIso);
    records.push({
      startIso,
      startMs: Number.isFinite(startMs) ? startMs : 0,
      timeMs,
      degraded: /^true$/i.test(String(event.data.ShutdownIsDegradation || '').trim()),
      servicesMs: toMs(event.data.ShutdownServicesTime) ?? 0,
      kernelMs: toMs(event.data.ShutdownKernelTime) ?? 0,
    });
  }
  return records.sort((left, right) => right.startMs - left.startMs).slice(0, RECORD_LIMIT);
}

function parseShutdownItems(xml) {
  const items = [];
  for (const event of parseEventBlocks(xml)) {
    if (event.id !== 203) continue;
    if (!/diagnostics-performance/i.test(event.provider)) continue;
    const name = cleanText(event.data.Name);
    const totalMs = toMs(event.data.TotalTime);
    if (!name || totalMs === null || totalMs <= 0) continue;
    const startIso = cleanText(event.data.StartTime) || String(event.at || '').trim();
    const startMs = Date.parse(startIso);
    items.push({
      startIso,
      startMs: Number.isFinite(startMs) ? startMs : 0,
      name: name.slice(0, 80),
      friendly: cleanText(event.data.FriendlyName).slice(0, 80),
      totalMs,
      addedMs: toMs(event.data.DegradationTime) ?? 0,
    });
  }
  return items;
}

function groupItems(items) {
  const groups = new Map();
  for (const item of items) {
    const key = String(item.startMs);
    if (!groups.has(key)) groups.set(key, { startIso: item.startIso, startMs: item.startMs, items: [] });
    groups.get(key).items.push(item);
  }
  return [...groups.values()].sort((left, right) => right.startMs - left.startMs);
}

function pickItemGroup(groups, record) {
  if (!groups.length) return { startIso: '', startMs: 0, rows: [] };
  let chosen = groups[0];
  if (record) {
    let bestDiff = Infinity;
    for (const group of groups) {
      const diff = Math.abs(group.startMs - record.startMs);
      if (diff <= GROUP_WINDOW_MS && diff < bestDiff) {
        bestDiff = diff;
        chosen = group;
      }
    }
    if (bestDiff === Infinity) return { startIso: record.startIso, startMs: record.startMs, rows: [] };
  }
  const byName = new Map();
  for (const item of chosen.items) {
    const key = item.name.toLowerCase();
    const existing = byName.get(key);
    const better = !existing
      || item.addedMs > existing.addedMs
      || (item.addedMs === existing.addedMs && item.totalMs > existing.totalMs);
    if (better) byName.set(key, item);
  }
  const rows = [...byName.values()].sort((left, right) => (
    right.addedMs - left.addedMs
    || right.totalMs - left.totalMs
    || left.name.localeCompare(right.name)
  ));
  return { startIso: chosen.startIso, startMs: chosen.startMs, rows };
}

function shutdownSummary(report) {
  if (!report.records && !report.total) return 'no shutdown records were found.';
  const parts = [];
  if (report.timeMs > 0) parts.push(`last shutdown ${formatSeconds(report.timeMs)}`);
  if (report.degraded) parts.push('windows flagged it as slow');
  if (report.total === 0) {
    parts.push('no slow shutdown item was logged');
  } else if (report.total === 1) {
    parts.push(`1 item logged: ${report.slowest.name} (${report.slowest.addedText} added)`);
  } else {
    parts.push(`${report.total} items logged · slowest ${report.slowest.name} (${report.slowest.addedText} added)`);
  }
  return `${parts.join(' · ')}.`;
}

function shutdownDetail(report) {
  const start = report.startLabel ? ` · last shutdown ${report.startLabel}` : '';
  return `read from the Windows shutdown log${start} · read-only. nothing is changed.`;
}

function shutdownText(report) {
  const lines = ['Ezuryseth shutdown impact', report.summary, report.detail];
  for (const row of report.rows) {
    const friendly = row.friendly ? ` · ${row.friendly}` : '';
    lines.push(`${row.name} · ${row.addedText} added · ${row.totalText} to stop${friendly}`);
  }
  return lines.join('\n');
}

function shutdownStats(records, report) {
  const list = Array.isArray(records) ? records : [];
  if (!list.length) {
    return { last: '—', average: '—', slowest: '—', items: report.total ? String(report.total) : '—' };
  }
  const values = list.map((item) => item.timeMs);
  const average = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  return {
    last: formatSeconds(list[0].timeMs),
    average: formatSeconds(average),
    slowest: formatSeconds(Math.max(...values)),
    items: report.total ? String(report.total) : '0',
  };
}

function buildShutdownReport(shutdownXml, itemXml, { timeZone = '', limit = ROW_LIMIT } = {}) {
  const records = parseShutdownEvents(shutdownXml);
  const items = parseShutdownItems(itemXml);
  const latest = records[0] || null;
  const group = pickItemGroup(groupItems(items), latest);
  const rowLimit = Math.max(1, Number(limit) || ROW_LIMIT);
  const rows = group.rows.slice(0, rowLimit).map((row) => ({
    name: row.name,
    friendly: row.friendly,
    totalMs: row.totalMs,
    addedMs: row.addedMs,
    totalText: formatSeconds(row.totalMs),
    addedText: formatSeconds(row.addedMs),
    slow: row.addedMs >= OVER_MS,
  }));
  const slowestRow = group.rows[0] || null;
  const startMs = latest ? latest.startMs : group.startMs;
  const totalAdded = group.rows.reduce((sum, row) => sum + row.addedMs, 0);
  const report = {
    rows,
    total: group.rows.length,
    addedMs: totalAdded,
    records: records.length,
    timeMs: latest ? latest.timeMs : 0,
    degraded: Boolean(latest && latest.degraded),
    slowest: slowestRow ? {
      name: slowestRow.name,
      addedMs: slowestRow.addedMs,
      totalMs: slowestRow.totalMs,
      addedText: formatSeconds(slowestRow.addedMs),
    } : null,
    startIso: latest ? latest.startIso : group.startIso,
    startLabel: formatStart(startMs, timeZone),
    startDay: formatStartDay(startMs, timeZone),
    tone: (latest && latest.degraded) || totalAdded >= SLOW_TOTAL_MS ? 'warn' : 'ok',
  };
  report.summary = shutdownSummary(report);
  report.detail = shutdownDetail(report);
  report.text = shutdownText(report);
  report.stats = shutdownStats(records, report);
  return report;
}

async function readShutdownImpact({ run = runWevtutil, timeZone = '' } = {}) {
  let shutdownXml = '';
  let itemXml = '';
  try {
    [shutdownXml, itemXml] = await Promise.all([run(shutdownArgs()), run(itemArgs())]);
  } catch {
    throw new Error('Windows did not return the shutdown log.');
  }
  return buildShutdownReport(shutdownXml, itemXml, { timeZone });
}

module.exports = {
  SHUTDOWN_CHANNEL,
  SHUTDOWN_QUERY,
  ITEM_QUERY,
  SHUTDOWN_LIMIT,
  ITEM_LIMIT,
  RECORD_LIMIT,
  ROW_LIMIT,
  OVER_MS,
  SLOW_TOTAL_MS,
  GROUP_WINDOW_MS,
  shutdownArgs,
  itemArgs,
  parseShutdownEvents,
  parseShutdownItems,
  groupItems,
  pickItemGroup,
  buildShutdownReport,
  shutdownText,
  readShutdownImpact,
};
