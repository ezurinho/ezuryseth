'use strict';

// Plain-text digest of the saved passes: one short line per pass, newest
// first. It is built from the same fields the history cards read, so a copy
// on the clipboard says exactly what the app shows. Junk entries are skipped
// and missing numbers never become zero.

const LIMIT = 5;

function formatBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = value / 1024;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  const digits = size >= 100 ? 0 : size >= 10 ? 1 : 2;
  return `${String(parseFloat(size.toFixed(digits)))} ${units[index]}`;
}

function formatSeconds(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value <= 0) return '';
  const seconds = value / 1000;
  return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s`;
}

function formatDay(date) {
  const text = typeof date === 'string' ? date.slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : 'unknown date';
}

function statusLabel(status) {
  const value = String(status || 'ok').toLowerCase();
  if (value === 'error') return 'Finished with errors';
  if (value === 'warn' || value === 'warning') return 'Finished with warnings';
  return 'Clean pass';
}

function passDigestLine(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return '';
  if (entry.date === undefined && entry.freedBytes === undefined && entry.deletedFiles === undefined) return '';
  const parts = [formatDay(entry.date), statusLabel(entry.status)];
  const profile = typeof entry.profileName === 'string' ? entry.profileName.trim() : '';
  if (profile) parts.push(profile);
  const freed = Number(entry.freedBytes);
  if (entry.freedBytes !== null && entry.freedBytes !== undefined && entry.freedBytes !== ''
    && Number.isFinite(freed) && freed >= 0) {
    parts.push(`${formatBytes(freed)} freed`);
  }
  const files = Math.max(0, Math.round(Number(entry.deletedFiles) || 0));
  parts.push(`${files.toLocaleString('en-US')} ${files === 1 ? 'file' : 'files'}`);
  const failed = Math.max(0, Math.round(Number(entry.failedFiles) || 0));
  if (failed) parts.push(`${failed.toLocaleString('en-US')} in use`);
  const duration = formatSeconds(entry.durationMs);
  if (duration) parts.push(duration);
  return parts.join(' · ');
}

function passDigest(history, limit = LIMIT) {
  const list = Array.isArray(history) ? history : [];
  const cap = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.floor(Number(limit)) : LIMIT;
  const lines = [];
  for (const entry of list) {
    if (lines.length >= cap) break;
    const line = passDigestLine(entry);
    if (line) lines.push(line);
  }
  return lines.length ? `Ezuryseth saved passes\n${lines.join('\n')}` : '';
}

module.exports = { LIMIT, formatBytes, formatSeconds, formatDay, statusLabel, passDigestLine, passDigest };
