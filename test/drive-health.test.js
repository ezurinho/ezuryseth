'use strict';

// The drive health row reads the reliability counters the storage scan already
// returns and turns them into one sentence. It never writes a value.
const assert = require('node:assert/strict');
const test = require('node:test');

const {
  WEAR_LIMIT,
  mediaLabel,
  systemVolume,
  driveHealthSummary,
  readDriveHealth,
} = require('../src/drive-health');

const SSD = {
  letter: 'C',
  label: 'Windows',
  media: 'SSD',
  health: 'Healthy',
  wearPercent: 4,
  temperatureC: 38,
};

test('a healthy SSD passes and names the wear', () => {
  const row = driveHealthSummary([SSD]);
  assert.equal(row.state, 'ok');
  assert.equal(row.letter, 'C');
  assert.equal(row.wear, 4);
  assert.equal(row.detail, 'Healthy: the C drive is an SSD, 4% wear.');
});

test('a drive without wear or media still reads healthy', () => {
  const row = driveHealthSummary([{ letter: 'C', media: 'HDD', health: 'Healthy', wearPercent: null }]);
  assert.equal(row.state, 'ok');
  assert.equal(row.wear, null);
  assert.equal(row.detail, 'Healthy: the C drive is an HDD.');
  const bare = driveHealthSummary([{ letter: 'C', health: 'Healthy' }]);
  assert.equal(bare.state, 'ok');
  assert.equal(bare.detail, 'Healthy: the C drive.');
});

test('a warning health status reads warn and names the status', () => {
  const row = driveHealthSummary([{ ...SSD, health: 'Warning' }]);
  assert.equal(row.state, 'warn');
  assert.equal(row.health, 'Warning');
  assert.equal(row.detail, 'The C drive reports Warning. Back up first and check the drive.');
  const unhealthy = driveHealthSummary([{ ...SSD, health: 'Unhealthy' }]);
  assert.equal(unhealthy.state, 'warn');
  assert.match(unhealthy.detail, /reports Unhealthy/);
});

test('wear at the limit reads warn and plans a replacement', () => {
  assert.equal(WEAR_LIMIT, 80);
  const row = driveHealthSummary([{ ...SSD, wearPercent: 80 }]);
  assert.equal(row.state, 'warn');
  assert.equal(row.detail, 'The C drive wear is 80%. Plan a replacement.');
  const easy = driveHealthSummary([{ ...SSD, wearPercent: 79 }]);
  assert.equal(easy.state, 'ok');
  const over = driveHealthSummary([{ ...SSD, wearPercent: 140 }]);
  assert.equal(over.wear, 100);
  assert.equal(over.state, 'warn');
});

test('a drive that reports nothing reads unknown, not healthy', () => {
  const row = driveHealthSummary([{ letter: 'C', health: '', wearPercent: null }]);
  assert.equal(row.state, 'unknown');
  assert.equal(row.detail, 'The C drive did not report health or wear.');
  const noVolumes = driveHealthSummary([]);
  assert.equal(noVolumes.readable, false);
  assert.equal(noVolumes.detail, 'Could not read the drive health.');
  assert.equal(driveHealthSummary(null).readable, false);
});

test('the system drive is C: when there are several volumes', () => {
  const volumes = [
    { letter: 'D', media: 'HDD', health: 'Healthy', wearPercent: 90 },
    { ...SSD },
  ];
  assert.equal(systemVolume(volumes).letter, 'C');
  const row = driveHealthSummary(volumes);
  assert.equal(row.letter, 'C');
  assert.equal(row.state, 'ok');
  assert.equal(systemVolume([{ letter: 'D', health: 'Healthy' }]).letter, 'D');
  assert.equal(systemVolume([]), null);
  assert.equal(mediaLabel('SSD'), 'SSD');
  assert.equal(mediaLabel('HDD'), 'HDD');
  assert.equal(mediaLabel('Unspecified'), '');
});

test('the reader takes the volumes from the storage scan and survives a failure', async () => {
  const ok = await readDriveHealth({ list: async () => ({ volumes: [SSD], checkedAt: '2026-12-16T10:00:00Z' }) });
  assert.equal(ok.state, 'ok');
  assert.equal(ok.letter, 'C');
  const failed = await readDriveHealth({ list: async () => { throw new Error('powershell missing'); } });
  assert.equal(failed.readable, false);
  assert.equal(failed.detail, 'Could not read the drive health.');
  const empty = await readDriveHealth({ list: async () => ({ volumes: [] }) });
  assert.equal(empty.readable, false);
});

console.log('drive health rows ok');
