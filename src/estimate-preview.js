'use strict';

// Plain-text preview of the cleanup estimate: the same summary and per-folder
// breakdown the cleanup estimate button paints, ready for the clipboard. Like
// BleachBit's preview, it names what would be removed and the space it would
// recover, without deleting anything. Junk rows are ignored and a missing
// number never turns into zero.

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

function estimateSummary(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return '';
  const files = Math.max(0, Math.round(Number(result.files) || 0));
  const bytes = Math.max(0, Number(result.bytes) || 0);
  if (!files) return 'Nothing to clear in the chosen folders right now.';
  const kept = Math.max(0, Math.round(Number(result.kept) || 0));
  const keptPart = kept
    ? ` ${kept.toLocaleString('en-US')} ${kept === 1 ? 'entry' : 'entries'} kept by the keep list.`
    : '';
  const partial = result.truncated || result.timedOut ? ' Partial scan; the real total may be higher.' : '';
  return `${formatBytes(bytes)} in ${files.toLocaleString('en-US')} ${files === 1 ? 'file' : 'files'} can be freed by the pass.${keptPart}${partial}`;
}

function estimateGroups(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return [];
  const groups = Array.isArray(result.groups) ? result.groups : [];
  return groups
    .map((group) => (group && typeof group === 'object' ? {
      title: String(group.title || 'Folder').trim() || 'Folder',
      files: Math.max(0, Math.round(Number(group.files) || 0)),
      bytes: Math.max(0, Number(group.bytes) || 0),
    } : null))
    .filter((group) => group && group.files > 0)
    .sort((a, b) => b.bytes - a.bytes || a.title.localeCompare(b.title))
    .map((group) => `${group.title}: ${formatBytes(group.bytes)} in ${group.files.toLocaleString('en-US')} ${group.files === 1 ? 'file' : 'files'}`);
}

function estimatePreviewText(result) {
  const summary = estimateSummary(result);
  if (!summary) return '';
  const lines = estimateGroups(result);
  return [summary, ...lines].join('\n');
}

module.exports = { formatBytes, estimateSummary, estimateGroups, estimatePreviewText };
