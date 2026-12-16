'use strict';

// Read-only digest of the storage scan for the setup check. The scan already
// reads HealthStatus and the reliability counters (wear, temperature); this
// module turns them into one sentence and never changes a value.
const { listStorageVolumes } = require('./storage-optimize');

// An SSD that reports 80% wear keeps its data but is near the end of its
// rated life, which is the point where a replacement is worth planning.
const WEAR_LIMIT = 80;

const UNREADABLE = {
  available: true,
  readable: false,
  letter: '',
  health: '',
  media: '',
  wear: null,
  state: 'unknown',
  detail: 'Could not read the drive health.',
};

function mediaLabel(media) {
  const value = String(media || '').trim();
  if (/^ssd$/i.test(value)) return 'SSD';
  if (/^hdd$/i.test(value) || /hard/i.test(value)) return 'HDD';
  return '';
}

function wearValue(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  return Math.min(100, Math.round(number));
}

// The system drive is C:, and it is the first volume when Windows is on
// another letter. One drive is enough for the setup row.
function systemVolume(volumes) {
  const list = (Array.isArray(volumes) ? volumes : []).filter((item) => item && typeof item === 'object');
  return list.find((item) => String(item.letter || '').toUpperCase() === 'C') || list[0] || null;
}

function driveHealthSummary(volumes) {
  const volume = systemVolume(volumes);
  if (!volume) return { ...UNREADABLE };
  const letter = String(volume.letter || 'C').replace(':', '').toUpperCase();
  const health = String(volume.health || '').trim();
  const media = mediaLabel(volume.media);
  const wear = wearValue(volume.wearPercent);
  const base = { available: true, readable: true, letter, health, media, wear };
  if (health && !/^healthy$/i.test(health)) {
    return { ...base, state: 'warn', detail: `The ${letter} drive reports ${health}. Back up first and check the drive.` };
  }
  if (wear !== null && wear >= WEAR_LIMIT) {
    return { ...base, state: 'warn', detail: `The ${letter} drive wear is ${wear}%. Plan a replacement.` };
  }
  if (!health && wear === null) {
    return { ...base, state: 'unknown', detail: `The ${letter} drive did not report health or wear.` };
  }
  const subject = media ? `the ${letter} drive is an ${media}` : `the ${letter} drive`;
  const wearText = wear !== null ? `, ${wear}% wear` : '';
  return {
    ...base,
    state: 'ok',
    detail: `Healthy: ${subject}${wearText}.`,
  };
}

async function readDriveHealth({ list = listStorageVolumes } = {}) {
  let result;
  try {
    result = await list();
  } catch {
    return { ...UNREADABLE };
  }
  const volumes = Array.isArray(result) ? result : result && Array.isArray(result.volumes) ? result.volumes : [];
  return driveHealthSummary(volumes);
}

module.exports = {
  WEAR_LIMIT,
  mediaLabel,
  systemVolume,
  driveHealthSummary,
  readDriveHealth,
};
