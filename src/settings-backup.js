'use strict';

// Portable settings backup: plain JSON in a small envelope, copied to the
// clipboard or pasted back from it. Only the choices a person makes are in
// the backup; run history, timestamps and unknown keys never travel.

const BACKUP_KIND = 'ezuryseth-settings';
const BACKUP_FORMAT = 1;
const BACKUP_KEYS = [
  'autoOptimize',
  'cachePicks',
  'tempPick',
  'remindDays',
  'keepList',
  'scanSkip',
  'restorePointPick',
  'portProfiles',
  'portWatch',
];

const NOT_A_BACKUP = 'That text is not an Ezuryseth settings backup.';

function pickSettings(settings) {
  const safe = {};
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return safe;
  for (const key of BACKUP_KEYS) {
    if (Object.prototype.hasOwnProperty.call(settings, key)) safe[key] = settings[key];
  }
  return safe;
}

function backupText(settings, now) {
  const stamp = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
  const exportedAt = Number.isNaN(stamp.getTime()) ? new Date().toISOString() : stamp.toISOString();
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      kind: BACKUP_KIND,
      exportedAt,
      settings: pickSettings(settings),
    },
    null,
    2
  );
}

// Returns { ok: true, settings } or { ok: false, error } with a short line the
// window can show as-is. Bad input never throws and never half-restores.
function parseBackup(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, error: 'The clipboard is empty. Copy an Ezuryseth settings backup first.' };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: NOT_A_BACKUP };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || parsed.kind !== BACKUP_KIND) {
    return { ok: false, error: NOT_A_BACKUP };
  }
  if (parsed.format !== BACKUP_FORMAT) {
    return { ok: false, error: 'This backup comes from a different Ezuryseth version.' };
  }
  const settings = pickSettings(parsed.settings);
  if (!Object.keys(settings).length) {
    return { ok: false, error: 'The backup has no settings to restore.' };
  }
  return { ok: true, settings };
}

module.exports = { BACKUP_KIND, BACKUP_FORMAT, BACKUP_KEYS, backupText, parseBackup, pickSettings };
