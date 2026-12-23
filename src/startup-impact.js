'use strict';

// Read-only startup impact check. It reads the Diagnostics-Performance log
// events that Windows writes when an app or a service starts slower than
// usual, keeps the newest start, and lists the items that added the most
// extra time. Nothing is written, no admin rights are needed and no network
// call is made.

const { runWevtutil, parseEventBlocks } = require('./event-log');

const IMPACT_CHANNEL = 'Microsoft-Windows-Diagnostics-Performance/Operational';
const IMPACT_QUERY = '*[System[(EventID=101)]]';
const IMPACT_LIMIT = 60;
const ROW_LIMIT = 8;
const OVER_MS = 5000;

function impactArgs() {
  return ['qe', IMPACT_CHANNEL, `/q:${IMPACT_QUERY}`, `/c:${IMPACT_LIMIT}`, '/rd:true', '/f:xml'];
}

function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function toMs(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number) : null;
}

function formatSeconds(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value < 0) return '—';
  if (value === 0) return '0 s';
  const seconds = value / 1000;
  if (seconds >= 100) return `${Math.round(seconds)} s`;
  return `${seconds.toFixed(1)} s`;
}

function formatStart(ms, timeZone) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value <= 0) return '';
  const options = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  if (timeZone) options.timeZone = timeZone;
  try {
    return new Date(value).toLocaleString('en-US', options).toLowerCase();
  } catch {
    return '';
  }
}

function formatStartDay(ms, timeZone) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value <= 0) return '';
  const options = { month: 'short', day: 'numeric' };
  if (timeZone) options.timeZone = timeZone;
  try {
    return new Date(value).toLocaleDateString('en-US', options).toLowerCase();
  } catch {
    return '';
  }
}

function parseImpactEvents(xml) {
  const events = [];
  for (const event of parseEventBlocks(xml)) {
    if (event.id !== 101) continue;
    if (!/diagnostics-performance/i.test(event.provider)) continue;
    const name = cleanText(event.data.Name);
    const totalMs = toMs(event.data.TotalTime);
    if (!name || totalMs === null || totalMs <= 0) continue;
    const startIso = cleanText(event.data.StartTime) || String(event.at || '').trim();
    const startMs = Date.parse(startIso);
    events.push({
      startIso,
      startMs: Number.isFinite(startMs) ? startMs : 0,
      name: name.slice(0, 80),
      friendly: cleanText(event.data.FriendlyName).slice(0, 80),
      totalMs,
      addedMs: toMs(event.data.DegradationTime) ?? 0,
    });
  }
  return events;
}

function latestStartGroup(events) {
  if (!events.length) return { startIso: '', startMs: 0, rows: [] };
  let best = events[0];
  for (const event of events) {
    if (event.startMs > best.startMs) best = event;
  }
  const byName = new Map();
  for (const event of events) {
    if (event.startIso !== best.startIso) continue;
    const key = event.name.toLowerCase();
    const existing = byName.get(key);
    const better = !existing
      || event.addedMs > existing.addedMs
      || (event.addedMs === existing.addedMs && event.totalMs > existing.totalMs);
    if (better) byName.set(key, event);
  }
  const rows = [...byName.values()].sort((left, right) => (
    right.addedMs - left.addedMs
    || right.totalMs - left.totalMs
    || left.name.localeCompare(right.name)
  ));
  return { startIso: best.startIso, startMs: best.startMs, rows };
}

function impactSummary(report) {
  if (!report.total) return 'no slow startup items were logged.';
  const parts = [`${report.total} ${report.total === 1 ? 'item' : 'items'} logged at the last start`];
  if (report.over) parts.push(`${report.over} took over ${OVER_MS / 1000} s longer than usual`);
  parts.push(`slowest ${report.slowest.name} (${report.slowest.addedText} longer)`);
  return `${parts.join(' · ')}.`;
}

function impactDetail(report) {
  const start = report.startLabel ? ` · start ${report.startLabel}` : '';
  return `read from the Windows startup log${start} · read-only. nothing is changed.`;
}

function impactText(report) {
  const lines = ['Ezuryseth startup impact', report.summary, report.detail];
  for (const row of report.rows) {
    const friendly = row.friendly ? ` · ${row.friendly}` : '';
    lines.push(`${row.name} · ${row.addedText} longer than usual · ${row.totalText} to start${friendly}`);
  }
  return lines.join('\n');
}

function buildImpactReport(xml, { timeZone = '', limit = ROW_LIMIT } = {}) {
  const events = parseImpactEvents(xml);
  const latest = latestStartGroup(events);
  const rowLimit = Math.max(1, Number(limit) || ROW_LIMIT);
  const rows = latest.rows.slice(0, rowLimit).map((row) => ({
    name: row.name,
    friendly: row.friendly,
    totalMs: row.totalMs,
    addedMs: row.addedMs,
    totalText: formatSeconds(row.totalMs),
    addedText: formatSeconds(row.addedMs),
    slow: row.addedMs >= OVER_MS,
  }));
  const slowestRow = latest.rows[0] || null;
  const over = latest.rows.filter((row) => row.addedMs >= OVER_MS).length;
  const startLabel = formatStart(latest.startMs, timeZone);
  const startDay = formatStartDay(latest.startMs, timeZone);
  const report = {
    rows,
    total: latest.rows.length,
    over,
    slowest: slowestRow ? {
      name: slowestRow.name,
      addedMs: slowestRow.addedMs,
      totalMs: slowestRow.totalMs,
      addedText: formatSeconds(slowestRow.addedMs),
    } : null,
    startIso: latest.startIso,
    startLabel,
    startDay,
    tone: 'ok',
  };
  report.summary = impactSummary(report);
  report.detail = impactDetail(report);
  report.text = impactText(report);
  report.stats = {
    items: String(report.total),
    over: String(report.over),
    slowest: report.slowest ? report.slowest.addedText : '—',
    start: startDay || '—',
  };
  return report;
}

async function readStartupImpact({ run = runWevtutil, timeZone = '' } = {}) {
  let xml = '';
  try {
    xml = await run(impactArgs());
  } catch {
    throw new Error('Windows did not return the startup log.');
  }
  return buildImpactReport(xml, { timeZone });
}

module.exports = {
  IMPACT_CHANNEL,
  IMPACT_QUERY,
  IMPACT_LIMIT,
  ROW_LIMIT,
  OVER_MS,
  impactArgs,
  formatSeconds,
  formatStart,
  formatStartDay,
  parseImpactEvents,
  latestStartGroup,
  buildImpactReport,
  impactText,
  readStartupImpact,
};
