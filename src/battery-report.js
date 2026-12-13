'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const REPORT_DAYS = 14;
const REPORT_TIMEOUT_MS = 20000;

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function xmlAttribute(attributes, name) {
  const match = String(attributes || '').match(
    new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']([^"']*)["']`, 'i')
  );
  return match ? decodeXml(match[1]) : '';
}

function decodeXml(value) {
  return String(value)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function xmlNumber(block, tag) {
  const match = String(block || '').match(
    new RegExp(`<${tag}(?:\\s[^>]*)?>\\s*([^<]*?)\\s*</${tag}>`, 'i')
  );
  return match ? number(decodeXml(match[1])) : null;
}

function healthPercent(full, design) {
  if (!(full > 0) || !(design > 0)) return null;
  return Math.round(Math.min(100, (full / design) * 100) * 10) / 10;
}

function emptyReport(state, detail, error = false) {
  return Object.freeze({
    available: false,
    error,
    state,
    detail,
    designCapacity: null,
    fullChargeCapacity: null,
    cycles: null,
    health: null,
    history: Object.freeze([]),
    capturedAt: new Date().toISOString(),
  });
}

/**
 * Reads the XML from `powercfg /batteryreport /xml`. Only the installed
 * battery and the daily HistoryEntry values are used. The report can contain
 * several batteries; the first one is the one systeminformation also reports
 * for the small battery card.
 */
function parseBatteryReportXml(xml) {
  const source = String(xml || '');
  if (!/<BatteryReport(?:\s|>)/i.test(source)) {
    throw new Error('Windows did not return a battery report.');
  }

  const batteryMatch = source.match(/<Battery(?:\s[^>]*)?>([\s\S]*?)<\/Battery>/i);
  if (!batteryMatch) {
    throw new Error('The battery report has no installed battery.');
  }

  const design = xmlNumber(batteryMatch[1], 'DesignCapacity');
  const full = xmlNumber(batteryMatch[1], 'FullChargeCapacity');
  const cycles = xmlNumber(batteryMatch[1], 'CycleCount');
  if (!(design > 0) || !(full > 0)) {
    throw new Error('The battery report has no usable capacity values.');
  }

  const historyBlock = (source.match(/<History(?:\s[^>]*)?>([\s\S]*?)<\/History>/i) || [])[1] || '';
  const history = [];
  const seen = new Set();
  for (const match of historyBlock.matchAll(/<HistoryEntry\b([^>]*?)\/?>/gi)) {
    const attributes = match[1];
    const entryDesign = number(xmlAttribute(attributes, 'DesignCapacity'));
    const entryFull = number(xmlAttribute(attributes, 'FullChargeCapacity'));
    const date = xmlAttribute(attributes, 'LocalStartDate')
      || xmlAttribute(attributes, 'StartDate');
    const entryHealth = healthPercent(entryFull, entryDesign);
    if (!date || entryHealth === null || seen.has(date)) continue;
    seen.add(date);
    history.push(Object.freeze({
      date: date.slice(0, 10),
      fullChargeCapacity: entryFull,
      designCapacity: entryDesign,
      health: entryHealth,
    }));
  }
  history.sort((left, right) => left.date.localeCompare(right.date));

  return Object.freeze({
    available: true,
    error: false,
    state: 'Battery report ready',
    detail: `${history.length} daily capacity ${history.length === 1 ? 'reading' : 'readings'}.`,
    designCapacity: Math.round(design),
    fullChargeCapacity: Math.round(full),
    cycles: cycles !== null && cycles >= 0 ? Math.round(cycles) : null,
    health: healthPercent(full, design),
    history: Object.freeze(history),
    capturedAt: new Date().toISOString(),
  });
}

function runPowercfg(execFileImpl, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    execFileImpl(
      'powercfg',
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 1024 * 1024 },
      (error, _stdout, stderr) => {
        if (!error) {
          resolve();
          return;
        }
        const text = String(stderr || '').trim();
        if (error.killed || error.signal) {
          reject(new Error('The Windows battery report timed out.'));
          return;
        }
        reject(new Error(text || error.message || 'Windows could not write the battery report.'));
      }
    );
  });
}

async function readBatteryReport({
  platform = process.platform,
  execFileImpl = execFile,
  fsImpl = fs,
  tmpdir = os.tmpdir(),
  timeoutMs = REPORT_TIMEOUT_MS,
} = {}) {
  if (platform !== 'win32') {
    return emptyReport('Windows only', 'Battery capacity history is read on Windows.');
  }

  const file = path.join(tmpdir, `ezuryseth-battery-${process.pid}-${Date.now()}.xml`);
  try {
    await runPowercfg(execFileImpl, [
      '/batteryreport',
      '/output', file,
      '/xml',
      '/duration', String(REPORT_DAYS),
    ], timeoutMs);
    const xml = await fsImpl.readFile(file, 'utf8');
    return parseBatteryReportXml(xml);
  } catch (error) {
    const detail = error && error.message
      ? error.message
      : 'Windows did not return a battery report.';
    return emptyReport('Battery report unavailable', detail, true);
  } finally {
    await fsImpl.unlink(file).catch(() => {});
  }
}

module.exports = {
  parseBatteryReportXml,
  readBatteryReport,
};
