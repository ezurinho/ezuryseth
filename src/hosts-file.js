'use strict';

// Read-only hosts file check. It reads the Windows hosts file, keeps the
// custom lines that map a name to an address, puts the redirected lines
// first and lists them. Nothing is written and no admin rights are needed.

const fs = require('node:fs');

const HOSTS_PATH = 'C:\\Windows\\System32\\drivers\\etc\\hosts';
const ROW_LIMIT = 12;
const HOST_TEXT_LIMIT = 3;
const BLOCK_ADDRESSES = new Set([
  '0.0.0.0',
  '127.0.0.1',
  '::',
  '::1',
  '0:0:0:0:0:0:0:0',
  '0:0:0:0:0:0:0:1',
]);

function isIpv4(value) {
  const parts = String(value || '').split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

function isIp(value) {
  const text = String(value || '').trim();
  if (isIpv4(text)) return true;
  const withoutZone = text.split('%')[0];
  return withoutZone.includes(':') && /^[0-9a-fA-F:.]+$/.test(withoutZone);
}

function isBlocked(ip) {
  return BLOCK_ADDRESSES.has(String(ip || '').trim().toLowerCase());
}

function hostText(hosts) {
  const list = Array.isArray(hosts) ? hosts : [];
  const head = list.slice(0, HOST_TEXT_LIMIT).join(', ');
  const rest = list.length - HOST_TEXT_LIMIT;
  return rest > 0 ? `${head} +${rest} more` : head;
}

function parseHosts(text) {
  const seen = new Set();
  const entries = [];
  for (const rawLine of String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const hash = trimmed.indexOf('#');
    const active = (hash === -1 ? trimmed : trimmed.slice(0, hash)).trim();
    if (!active) continue;
    const tokens = active.split(/\s+/);
    if (tokens.length < 2) continue;
    const ip = tokens[0];
    if (!isIp(ip)) continue;
    const hosts = [];
    for (const token of tokens.slice(1)) {
      const host = token.toLowerCase();
      if (!host || host === 'localhost') continue;
      if (!hosts.includes(host)) hosts.push(host);
    }
    if (!hosts.length) continue;
    const kind = isBlocked(ip) ? 'blocked' : 'redirected';
    const key = `${ip}|${hosts.join(',')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ ip, hosts, kind });
  }
  return entries;
}

function sortEntries(entries) {
  const rank = (entry) => (entry.kind === 'redirected' ? 0 : 1);
  return [...entries].sort((left, right) => rank(left) - rank(right));
}

function hostsStateInfo(state) {
  if (state === 'missing') {
    return {
      state: 'missing',
      tone: 'warn',
      summary: 'the hosts file was not found on this PC.',
      detail: 'the hosts file was not found · read-only. nothing is changed.',
    };
  }
  if (state === 'unknown') {
    return {
      state: 'unknown',
      tone: 'ok',
      summary: 'the hosts file could not be read.',
      detail: 'the hosts file could not be read · read-only. nothing is changed.',
    };
  }
  return { state: 'ok', tone: 'ok', summary: '', detail: '' };
}

function hostsSummary(report) {
  if (report.state !== 'ok') return hostsStateInfo(report.state).summary;
  if (!report.total) return 'no custom entries in the hosts file.';
  const parts = [`${report.total} custom ${report.total === 1 ? 'entry' : 'entries'}`];
  if (report.blocked) parts.push(`${report.blocked} blocked`);
  if (report.redirected) parts.push(`${report.redirected} redirected`);
  return `${parts.join(' · ')}.`;
}

function hostsDetail(report) {
  if (report.state !== 'ok') return hostsStateInfo(report.state).detail;
  const changed = report.fileDate ? ` · file changed ${report.fileDate}` : '';
  if (!report.total) return `read the hosts file${changed} · read-only. nothing is changed.`;
  const count = `${report.total} custom ${report.total === 1 ? 'entry' : 'entries'}`;
  const shown = report.total > report.rows.length ? ` · ${report.rows.length} shown` : '';
  return `read ${count}${shown}${changed} · read-only. nothing is changed.`;
}

function hostsText(report) {
  const lines = ['Ezuryseth hosts file', report.summary, report.detail];
  for (const row of report.rows) {
    lines.push(`${row.hostText} · ${row.ip} · ${row.kind}`);
  }
  return lines.join('\n');
}

function buildHostsReport(entries = [], { state = 'ok', fileDate = '', limit = ROW_LIMIT } = {}) {
  const info = hostsStateInfo(state);
  const list = info.state === 'ok' && Array.isArray(entries) ? sortEntries(entries) : [];
  const rowLimit = Math.max(1, Number(limit) || ROW_LIMIT);
  const rows = list.slice(0, rowLimit).map((entry) => ({
    ip: entry.ip,
    hosts: entry.hosts,
    hostText: hostText(entry.hosts),
    kind: entry.kind,
  }));
  const blocked = list.filter((entry) => entry.kind === 'blocked').length;
  const redirected = list.filter((entry) => entry.kind === 'redirected').length;
  const report = {
    state: info.state,
    tone: redirected > 0 || info.state === 'missing' ? 'warn' : 'ok',
    rows,
    total: list.length,
    blocked,
    redirected,
    fileDate: info.state === 'ok' ? String(fileDate || '') : '',
  };
  report.summary = hostsSummary(report);
  report.detail = hostsDetail(report);
  report.text = hostsText(report);
  return report;
}

async function readHostsFile({
  platform = process.platform,
  readFile = (file) => fs.promises.readFile(file, 'utf8'),
  statFile = (file) => fs.promises.stat(file),
} = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      state: 'unknown',
      tone: 'ok',
      rows: [],
      total: 0,
      blocked: 0,
      redirected: 0,
      fileDate: '',
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
    };
  }
  let text;
  let fileDate = '';
  try {
    const stats = await statFile(HOSTS_PATH).catch(() => null);
    text = await readFile(HOSTS_PATH);
    const mtime = stats && Number(stats.mtimeMs);
    if (Number.isFinite(mtime) && mtime > 0) fileDate = new Date(mtime).toISOString().slice(0, 10);
  } catch (error) {
    const code = error && error.code;
    const state = code === 'ENOENT' || code === 'ENOTDIR' ? 'missing' : 'unknown';
    return { available: true, readable: true, ...buildHostsReport([], { state }) };
  }
  return { available: true, readable: true, ...buildHostsReport(parseHosts(text), { fileDate }) };
}

module.exports = {
  HOSTS_PATH,
  ROW_LIMIT,
  HOST_TEXT_LIMIT,
  BLOCK_ADDRESSES,
  isIp,
  isBlocked,
  hostText,
  parseHosts,
  buildHostsReport,
  hostsText,
  readHostsFile,
};
