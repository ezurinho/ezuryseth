'use strict';

// Folder names or relative folder paths the storage scans leave out. A rule
// matches whole path segments in any of the scan roots, never a partial name:
// "steam" skips "Steam" but not "steam-backup". Rules are local preferences.
const SCAN_SKIP_LIMIT = 12;
const SCAN_SKIP_MAX = 64;

function normalizeScanTerm(value) {
  if (typeof value !== 'string') return '';
  let term = value.trim().replace(/\\/g, '/').toLowerCase();
  term = term.replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
  if (!term || term.length > SCAN_SKIP_MAX) return '';
  if (term.includes('..') || term.includes(':') || /[*?<>|"]/.test(term)) return '';
  return term;
}

function normalizeScanSkip(list) {
  const clean = [];
  for (const item of Array.isArray(list) ? list : []) {
    const term = normalizeScanTerm(item);
    if (!term || clean.includes(term)) continue;
    clean.push(term);
    if (clean.length >= SCAN_SKIP_LIMIT) break;
  }
  return clean;
}

// True when any rule matches one or more complete path segments. Callers pass
// the normalized list so a bounded walk does not clean every rule per entry.
function pathSkipped(filePath, rules) {
  const segments = String(filePath || '')
    .replace(/\\/g, '/')
    .toLowerCase()
    .split('/')
    .filter(Boolean);
  for (const rule of Array.isArray(rules) ? rules : []) {
    const parts = String(rule).split('/').filter(Boolean);
    if (!parts.length || parts.length > segments.length) continue;
    for (let start = 0; start + parts.length <= segments.length; start += 1) {
      let match = true;
      for (let offset = 0; offset < parts.length; offset += 1) {
        if (segments[start + offset] !== parts[offset]) {
          match = false;
          break;
        }
      }
      if (match) return true;
    }
  }
  return false;
}

module.exports = { SCAN_SKIP_LIMIT, SCAN_SKIP_MAX, normalizeScanTerm, normalizeScanSkip, pathSkipped };
