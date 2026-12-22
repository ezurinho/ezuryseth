'use strict';

// Read-only stability history from the Windows System event log:
// - unexpected restarts: Kernel-Power 41 and EventLog 6008 (last 30 days)
// - blue screens: BugCheck 1001 and the stop code inside Kernel-Power 41
// - recent errors: System events with level 1 or 2 (last 7 days), by source
// Nothing is written, no shell is opened and no network call is made.

const { runWevtutil, parseEventBlocks } = require('./event-log');

const RESTART_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const ERROR_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const MERGE_WINDOW_MS = 120 * 1000;
const CRASH_FETCH_LIMIT = 50;
const ERROR_FETCH_LIMIT = 200;
const MAX_ROWS = 10;
const MAX_EVENTS = 5;
const MAX_SOURCES = 5;

const CRASH_QUERY = `*[System[(EventID=41 or EventID=6008 or EventID=1001) and TimeCreated[timediff(@SystemTime) <= ${RESTART_WINDOW_MS}]]]`;
const ERROR_QUERY = `*[System[(Level=1 or Level=2) and TimeCreated[timediff(@SystemTime) <= ${ERROR_WINDOW_MS}]]]`;

function crashArgs() {
  return ['qe', 'System', `/q:${CRASH_QUERY}`, `/c:${CRASH_FETCH_LIMIT}`, '/rd:true', '/f:xml'];
}

function errorArgs() {
  return ['qe', 'System', `/q:${ERROR_QUERY}`, `/c:${ERROR_FETCH_LIMIT}`, '/rd:true', '/f:xml'];
}

function toTime(value) {
  const ms = Date.parse(String(value || ''));
  return Number.isFinite(ms) ? ms : null;
}

// Kernel-Power 41 stores the stop code as a decimal number; BugCheck 1001
// stores it as hex text with the four parameters after it.
function formatStopCode(value) {
  const text = String(value == null ? '' : value).trim();
  if (!text) return '';
  const hex = text.match(/^0x([0-9a-f]{1,8})$/i);
  if (hex) return `0x${hex[1].toLowerCase().padStart(8, '0')}`;
  const decimal = Number(text);
  if (Number.isInteger(decimal) && decimal > 0 && decimal <= 0xffffffff) {
    return `0x${decimal.toString(16).padStart(8, '0')}`;
  }
  return '';
}

function stopCodeFromParam(value) {
  const match = String(value || '').match(/0x[0-9a-f]{1,8}/i);
  return match ? formatStopCode(match[0]) : '';
}

function isZeroCode(code) {
  return !code || code === '0x00000000';
}

function mergeRestarts(list) {
  const sorted = [...list].sort((a, b) => a.at - b.at);
  const groups = [];
  for (const item of sorted) {
    const last = groups[groups.length - 1];
    if (last && item.at - last.end <= MERGE_WINDOW_MS) {
      last.items.push(item);
      last.end = item.at;
    } else {
      groups.push({ start: item.at, end: item.at, items: [item] });
    }
  }
  return groups
    .map((group) => {
      const bugcheck = group.items.find((item) => item.code);
      return {
        at: new Date(group.start).toISOString(),
        code: bugcheck ? bugcheck.code : '',
        powerButton: group.items.some((item) => item.powerButton),
      };
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, MAX_ROWS);
}

function mergeBugchecks(list) {
  const sorted = [...list].sort((a, b) => a.at - b.at);
  const kept = [];
  for (const item of sorted) {
    const last = kept[kept.length - 1];
    if (last && item.at - last.at <= MERGE_WINDOW_MS) {
      if (!last.code && item.code) last.code = item.code;
      continue;
    }
    kept.push({ at: item.at, code: item.code || '' });
  }
  return kept
    .map((item) => ({ at: new Date(item.at).toISOString(), code: item.code }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, MAX_ROWS);
}

function parseCrashEvents(xml) {
  const rawRestarts = [];
  const rawBugchecks = [];
  for (const event of parseEventBlocks(xml)) {
    const at = toTime(event.at);
    if (at === null) continue;
    const names = `${event.provider} ${event.source}`;
    if (event.id === 41 && /kernel-power/i.test(names)) {
      const code = formatStopCode(event.data.BugcheckCode);
      const hasCode = !isZeroCode(code);
      rawRestarts.push({
        at,
        kind: 'restart',
        code: hasCode ? code : '',
        powerButton: Number(event.data.PowerButtonTimestamp) > 0,
      });
      if (hasCode) rawBugchecks.push({ at, code });
      continue;
    }
    if (event.id === 6008 && /eventlog/i.test(names)) {
      rawRestarts.push({ at, kind: 'shutdown', code: '', powerButton: false });
      continue;
    }
    if (event.id === 1001 && (/bugcheck/i.test(names) || /^0x/i.test(String(event.data.param1 || '').trim()))) {
      rawBugchecks.push({ at, code: stopCodeFromParam(event.data.param1) });
    }
  }
  return { restarts: mergeRestarts(rawRestarts), bugchecks: mergeBugchecks(rawBugchecks) };
}

function cleanSource(name) {
  const text = String(name || '')
    .replace(/^Microsoft-Windows-/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return (text || 'Unknown').slice(0, 40);
}

function parseErrorEvents(xml) {
  const raw = parseEventBlocks(xml);
  const events = raw.filter((event) => event.level === 1 || event.level === 2);
  const counts = new Map();
  for (const event of events) {
    const source = cleanSource(event.provider || event.source);
    counts.set(source, (counts.get(source) || 0) + 1);
  }
  const sources = [...counts.entries()]
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count || a.source.localeCompare(b.source))
    .slice(0, MAX_SOURCES);
  return {
    total: events.length,
    capped: raw.length >= ERROR_FETCH_LIMIT,
    sources,
  };
}

function formatWhen(iso, options = {}) {
  const ms = typeof iso === 'number' ? iso : Date.parse(String(iso || ''));
  if (!Number.isFinite(ms)) return 'unknown time';
  const settings = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
  if (options.timeZone) settings.timeZone = options.timeZone;
  return new Date(ms).toLocaleString('en-US', settings);
}

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

function stabilitySummary(model, options = {}) {
  const restarts = Array.isArray(model && model.restarts) ? model.restarts : [];
  const bugchecks = Array.isArray(model && model.bugchecks) ? model.bugchecks : [];
  if (!restarts.length && !bugchecks.length) return 'no unexpected restarts in the last 30 days.';
  if (restarts.length) {
    const parts = [
      `${plural(restarts.length, 'unexpected restart', 'unexpected restarts')} in the last 30 days`,
      `last: ${formatWhen(restarts[0].at, options)}`,
    ];
    if (bugchecks.length) {
      const code = bugchecks[0].code;
      parts.push(`${plural(bugchecks.length, 'blue screen', 'blue screens')}${code ? ` (${code})` : ''}`);
    }
    return `${parts.join(' · ')}.`;
  }
  const code = bugchecks[0].code;
  return `${plural(bugchecks.length, 'blue screen', 'blue screens')} in the last 30 days · last: ${formatWhen(bugchecks[0].at, options)}${code ? ` (${code})` : ''}.`;
}

function stabilityDetail(model) {
  const errors = (model && model.errors) || {};
  const total = Math.max(0, Math.round(Number(errors.total) || 0));
  if (!total) return 'no system errors in the last 7 days.';
  const sources = Array.isArray(errors.sources) ? errors.sources.slice(0, 3) : [];
  const top = sources.map((item) => `${item.source} (${item.count})`).join(', ');
  const capped = Boolean(errors.capped);
  const count = `${total}${capped ? '+' : ''} system ${total === 1 && !capped ? 'error' : 'errors'} in the last 7 days`;
  return top ? `${count} · top: ${top}.` : `${count}.`;
}

function stabilityEvents(model, options = {}) {
  const restarts = Array.isArray(model && model.restarts) ? model.restarts : [];
  const bugchecks = Array.isArray(model && model.bugchecks) ? model.bugchecks : [];
  const rows = [];
  for (const item of restarts) {
    const bits = ['unexpected restart'];
    if (item.code) bits.push(`blue screen ${item.code}`);
    else if (item.powerButton) bits.push('power button held');
    rows.push({ at: item.at, label: bits.join(' · ') });
  }
  for (const item of bugchecks) {
    const named = restarts.some((restart) => restart.code
      && Math.abs(Date.parse(restart.at) - Date.parse(item.at)) <= MERGE_WINDOW_MS);
    if (named) continue;
    rows.push({ at: item.at, label: `blue screen${item.code ? ` ${item.code}` : ''}` });
  }
  return rows
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, MAX_EVENTS)
    .map((row) => ({ at: row.at, when: formatWhen(row.at, options), label: row.label }));
}

function stabilityText(model, options = {}) {
  const lines = ['Ezuryseth stability check', stabilitySummary(model, options), stabilityDetail(model)];
  for (const row of stabilityEvents(model, options)) {
    lines.push(`${row.when} · ${row.label}`);
  }
  return lines.join('\n');
}

function buildStabilityReport({ crashXml = '', errorXml = '' } = {}, options = {}) {
  const { restarts, bugchecks } = parseCrashEvents(crashXml);
  const errors = parseErrorEvents(errorXml);
  const model = { restarts, bugchecks, errors };
  return {
    restarts,
    bugchecks,
    errors,
    summary: stabilitySummary(model, options),
    detail: stabilityDetail(model),
    events: stabilityEvents(model, options),
    text: stabilityText(model, options),
    tone: restarts.length || bugchecks.length ? 'warn' : 'ok',
  };
}

async function readStability({ run = runWevtutil, options = {} } = {}) {
  let crashXml = '';
  let errorXml = '';
  try {
    [crashXml, errorXml] = await Promise.all([run(crashArgs()), run(errorArgs())]);
  } catch {
    throw new Error('Windows did not return the stability history.');
  }
  return buildStabilityReport({ crashXml, errorXml }, options);
}

module.exports = {
  CRASH_QUERY,
  ERROR_QUERY,
  RESTART_WINDOW_MS,
  ERROR_WINDOW_MS,
  MERGE_WINDOW_MS,
  crashArgs,
  errorArgs,
  formatStopCode,
  stopCodeFromParam,
  parseCrashEvents,
  parseErrorEvents,
  formatWhen,
  stabilitySummary,
  stabilityDetail,
  stabilityEvents,
  stabilityText,
  buildStabilityReport,
  readStability,
};
