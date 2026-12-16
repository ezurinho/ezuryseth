'use strict';

// The read-only memory and uptime facts behind the setup check rows.
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  LOW_MEMORY_PERCENT,
  LONG_UPTIME_DAYS,
  formatGb,
  memoryHeadroom,
  uptimeText,
  readSystemFacts,
} = require('../src/system-facts');

const GB = 1024 * 1024 * 1024;

test('memory headroom reports the free share and warns under ten percent', () => {
  assert.equal(LOW_MEMORY_PERCENT, 10);
  assert.equal(formatGb(16 * GB), '16 GB');
  assert.equal(formatGb(1.5 * GB), '1.5 GB');

  const healthy = memoryHeadroom({ totalBytes: 16 * GB, freeBytes: 8 * GB });
  assert.equal(healthy.available, true);
  assert.equal(healthy.low, false);
  assert.equal(healthy.freePercent, 50);
  assert.equal(healthy.detail, '8.0 GB free of 16 GB (50%).');

  const tight = memoryHeadroom({ totalBytes: 16 * GB, freeBytes: GB });
  assert.equal(tight.low, true);
  assert.equal(tight.freePercent, 6);
  assert.equal(tight.detail, 'Low memory: 6% free, 1.0 GB of 16 GB.');

  // Free memory above the total is clamped, never shown as over 100 percent.
  const clamped = memoryHeadroom({ totalBytes: 8 * GB, freeBytes: 9 * GB });
  assert.equal(clamped.freePercent, 100);
  assert.equal(clamped.low, false);

  const missing = memoryHeadroom({});
  assert.equal(missing.available, false);
  assert.equal(missing.low, false);
  assert.equal(missing.detail, 'Could not read the memory headroom.');
  assert.equal(memoryHeadroom().available, false);
});

test('uptime reads minutes, hours and days, and warns after fourteen days', () => {
  assert.equal(LONG_UPTIME_DAYS, 14);
  assert.equal(uptimeText({ uptimeSeconds: 59 }).detail, 'Up for 0 minutes.');
  assert.equal(uptimeText({ uptimeSeconds: 60 }).detail, 'Up for 1 minute.');
  assert.equal(uptimeText({ uptimeSeconds: 3600 }).detail, 'Up for 1 hour.');
  assert.equal(uptimeText({ uptimeSeconds: 5 * 3600 }).detail, 'Up for 5 hours.');
  assert.equal(uptimeText({ uptimeSeconds: 86400 }).detail, 'Up for 1 day, 0 hours.');
  assert.equal(uptimeText({ uptimeSeconds: 3 * 86400 + 4 * 3600 }).detail, 'Up for 3 days, 4 hours.');

  const long = uptimeText({ uptimeSeconds: 21 * 86400 });
  assert.equal(long.long, true);
  assert.equal(long.days, 21);
  assert.equal(long.detail, 'Windows has been up for 21 days. A restart clears memory and finishes updates.');
  assert.equal(uptimeText({ uptimeSeconds: 14 * 86400 }).long, true);
  assert.equal(uptimeText({ uptimeSeconds: 14 * 86400 - 1 }).long, false);

  const bad = uptimeText({ uptimeSeconds: -5 });
  assert.equal(bad.available, false);
  assert.equal(bad.detail, 'Could not read the uptime.');
  assert.equal(uptimeText().available, false);
});

test('readSystemFacts reads the os values without writing anything', () => {
  const facts = readSystemFacts({
    totalmem: () => 32 * GB,
    freemem: () => 20 * GB,
    uptime: () => 2 * 86400,
    now: Date.parse('2026-12-16T09:00:00Z'),
  });
  assert.equal(facts.memory.detail, '20 GB free of 32 GB (63%).');
  assert.equal(facts.uptime.detail, 'Up for 2 days, 0 hours.');
  assert.equal(facts.checkedAt, '2026-12-16T09:00:00.000Z');
  const empty = readSystemFacts({ totalmem: null, freemem: null, uptime: null });
  assert.equal(empty.memory.available, false);
  assert.equal(empty.uptime.available, false);
});
