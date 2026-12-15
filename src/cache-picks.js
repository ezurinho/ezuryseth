'use strict';

// Which browser caches the cleanup pass may clear. Every browser is on by
// default, like the pass before this setting existed; a browser switched off
// keeps its cache folders out of the target list for that pass.

const BROWSERS = Object.freeze(['Chrome', 'Edge', 'Brave', 'Firefox']);

function defaultCachePicks() {
  const picks = {};
  for (const name of BROWSERS) picks[name] = true;
  return picks;
}

// Unknown keys are dropped, missing browsers default to on, and any value
// other than a real `false` stays on: a hand-edited settings file cannot turn
// the pass into a no-op by accident.
function normalizeCachePicks(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const picks = {};
  for (const name of BROWSERS) picks[name] = source[name] !== false;
  return picks;
}

// The system temp group follows the same rule: on unless a real `false`
// switches it off, so a hand-edited settings file keeps temp cleanup on.
function normalizeTempPick(value) {
  return value !== false;
}

function targetBrowser(label) {
  const text = String(label || '');
  for (const name of BROWSERS) {
    if (text === name || text.startsWith(`${name} `)) return name;
  }
  return null;
}

// Targets that are not browser cache targets pass through untouched.
function applyCachePicks(targets, picks) {
  const safe = normalizeCachePicks(picks);
  return (Array.isArray(targets) ? targets : []).filter((target) => {
    const browser = targetBrowser(target && target.label);
    return !browser || safe[browser];
  });
}

module.exports = {
  BROWSERS,
  defaultCachePicks,
  normalizeCachePicks,
  targetBrowser,
  applyCachePicks,
  normalizeTempPick,
};
