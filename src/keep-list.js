'use strict';

// Keep list patterns match the entry name when they have no slash and the
// relative path inside the cleaned folder when they do. `*` and `?` are the
// only wildcards; everything else is literal.
const MAX_RULES = 40;
const MAX_RULE_LENGTH = 64;

function normalizeKeepPattern(value) {
  if (typeof value !== 'string') return '';
  let pattern = value.trim().replace(/\\/g, '/').toLowerCase();
  pattern = pattern.replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
  if (!pattern || pattern.length > MAX_RULE_LENGTH) return '';
  if (pattern.includes('..')) return '';
  if (!/[a-z0-9*?_ .-]/.test(pattern)) return '';
  return pattern;
}

function normalizeKeepList(list) {
  const clean = [];
  for (const item of Array.isArray(list) ? list : []) {
    const pattern = normalizeKeepPattern(item);
    if (!pattern || clean.includes(pattern)) continue;
    clean.push(pattern);
    if (clean.length >= MAX_RULES) break;
  }
  return clean;
}

function globToRegExp(pattern) {
  let source = '^';
  for (const char of pattern) {
    if (char === '*') source += '.*';
    else if (char === '?') source += '.';
    else source += char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`${source}$`, 'i');
}

function isKept(relativePath, name, rules) {
  const list = Array.isArray(rules) ? rules : [];
  if (!list.length) return false;
  const rel = String(relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  const base = String(name || rel.split('/').pop() || '').replace(/\\/g, '/').split('/').pop().toLowerCase();
  if (!base) return false;
  for (const raw of list) {
    const rule = normalizeKeepPattern(raw);
    if (!rule) continue;
    if (rule.includes('/')) {
      if (rel && globToRegExp(rule).test(rel)) return true;
    } else if (globToRegExp(rule).test(base)) {
      return true;
    }
  }
  return false;
}

module.exports = {
  isKept,
  normalizeKeepList,
  normalizeKeepPattern,
  MAX_RULES,
};
