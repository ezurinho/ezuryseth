'use strict';

// The renderer is a browser script with no exports. Run the real function
// bodies in a small VM, the same way build-age.test.js checks buildAgeDays,
// so the test never keeps a second copy of the formatting rules.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { rendererSource } = require('../tools/renderer-source');

const source = rendererSource();

function functionSource(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} exists`);
  const bodyStart = source.indexOf('{', start);
  let depth = 0;
  for (let end = bodyStart; end < source.length; end += 1) {
    if (source[end] === '{') depth += 1;
    if (source[end] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, end + 1);
    }
  }
  throw new Error(`could not read ${name}`);
}

const names = ['formatBytes', 'formatDuration', 'formatBatteryMinutes', 'sizeText', 'relativeAge', 'liveStampText', 'historyTime', 'elevationHistorySummary', 'storageFill', 'storageFreeText', 'checkedNote', 'formatHistoryDate', 'savedFreedBytes', 'historyTotalText', 'historyMetricsText', 'historyMatches', 'startupMatches'];
const sandbox = {};
vm.runInNewContext(
  `${names.map(functionSource).join('\n')}\nthis.api = { ${names.join(', ')} };`,
  sandbox
);
const { formatBytes, formatDuration, formatBatteryMinutes, sizeText, relativeAge, liveStampText, elevationHistorySummary, storageFill, storageFreeText, checkedNote, formatHistoryDate, historyTotalText, historyMetricsText, historyMatches, startupMatches } = sandbox.api;

// A size that rounds to 1024 at one unit has to step up: 1,048,575 bytes is
// 1 MB. The old formatter printed "1,024 KB", and the build card printed
// "1024 KB" for the same number.
assert.equal(formatBytes(1048575), '1 MB', 'just under 1 MB reads 1 MB');
assert.equal(formatBytes(1024 * 1024 * 1024 - 1), '1 GB', 'just under 1 GB reads 1 GB');
assert.equal(formatBytes(1024), '1 KB');
assert.equal(formatBytes(1023), '1023 B');
assert.equal(formatBytes(1024 * 1024), '1 MB');

assert.equal(sizeText(0), '', 'no size for zero bytes');
assert.equal(sizeText(null), '', 'no size for a missing value');
assert.equal(sizeText(1048575), '1 MB', 'the build card follows the same rule');
assert.equal(sizeText(2 * 1024 * 1024), '2 MB');

assert.equal(formatDuration(0), '');
assert.equal(formatDuration(null), '');
assert.equal(formatDuration(1200), '1 s');
assert.equal(formatDuration(65000), '1 min 5 s');
assert.equal(formatDuration(120000), '2 min 0 s');

// 0x7fffffff minutes is a Windows "no estimate" sentinel. A laptop cannot
// last three days on one charge, so the tile shows no time instead.
assert.equal(formatBatteryMinutes(130), '2 h 10 min');
assert.equal(formatBatteryMinutes(43), '43 min');
assert.equal(formatBatteryMinutes(0), '—');
assert.equal(formatBatteryMinutes(-1), '—');
assert.equal(formatBatteryMinutes(71582788), '—', 'a driver sentinel is not a time left');
assert.equal(formatBatteryMinutes(4321), '—', 'above three days is not believable');
assert.equal(formatBatteryMinutes(2880), '48 h 0 min');

assert.equal(elevationHistorySummary([]), 'No attempts');
assert.equal(elevationHistorySummary(null), 'No attempts');
assert.equal(
  elevationHistorySummary([{ result: 'requested' }, { result: 'failed' }]),
  '2 recorded · 1 failed',
  'a failed elevation attempt is named in the count'
);
assert.equal(
  elevationHistorySummary([{ result: 'already' }, { result: 'requested' }]),
  '2 recorded'
);

// The summary names the age of the newest attempt, so the card does not need
// the list open to answer "when did I last try?". A hand-edited store can be
// out of order: the newest timestamp wins, not the first row.
const now = Date.parse('2026-12-13T12:00:00Z');
assert.equal(relativeAge(now - 30 * 1000, now), 'just now');
assert.equal(relativeAge(now - 5 * 60000, now), '5 min ago');
assert.equal(relativeAge(now - 3 * 3600000, now), '3 h ago');
assert.equal(relativeAge(now - 2 * 86400000, now), '2 days ago');
assert.equal(relativeAge('nope', now), '');
assert.equal(
  elevationHistorySummary([{ result: 'failed', at: now - 5 * 60000 }], now),
  '1 recorded · 1 failed · last 5 min ago'
);
assert.equal(
  elevationHistorySummary([
    { result: 'failed', at: now - 3600000 },
    { result: 'requested', at: now - 60000 },
  ], now),
  '2 recorded · 1 failed · last 1 min ago',
  'the newest timestamp wins'
);
assert.equal(
  elevationHistorySummary([{ result: 'requested' }], now),
  '1 recorded',
  'a record with no date adds no age'
);
assert.equal(
  elevationHistorySummary([{ result: 'failed', at: null }], now),
  '1 recorded · 1 failed',
  'a null date is missing, not 1970'
);
assert.equal(
  elevationHistorySummary([{ result: 'requested', at: ' ' }], now),
  '1 recorded',
  'a whitespace date is missing'
);

// A dead live poll must not keep saying "Live": after one failed read the
// stamp warns, and after more it names the last good sample.
assert.equal(liveStampText(0, null, now), 'Live');
assert.equal(liveStampText(1, now - 5000, now), 'Reconnecting…');
assert.equal(liveStampText(3, now - 5 * 60000, now), 'Stale · 5 min ago');
assert.equal(liveStampText(3, null, now), 'Stale');
assert.equal(liveStampText('2', now - 60000, now), 'Stale · 1 min ago');
const tickSource = functionSource('liveTick');
assert.ok(tickSource.includes('updateLiveStamp'), 'a failed poll marks the stamp');

// The drive tile adds the used share. Free and size are separate counters,
// so a bad read must not print more free space than the volume has or a
// negative used share.
const fill = storageFill(1000, 250);
assert.equal(fill.free, 250);
assert.equal(fill.used, 750);
assert.equal(fill.percent, 75);
assert.equal(storageFill(1000, 5000).percent, 0, 'free above the size clamps to empty');
assert.equal(storageFill(1000, -5).percent, 100, 'a negative free value clamps to full');
assert.equal(storageFill(0, 0), null, 'a volume with no size has no fill');
assert.equal(storageFill('unknown', 10), null, 'a text size has no fill');
// A failed free-space read used to become Number(null) === 0 and the tile said
// "0 B free · 100% used", a full disk that was never measured.
assert.equal(storageFill(1000, null).free, null, 'a missing free counter is unknown');
assert.equal(storageFill(1000, null).percent, null);
assert.equal(storageFill(1000, undefined).percent, null);
assert.equal(storageFill(1000, '').percent, null);
assert.equal(storageFill(1000, 'lots').percent, null);
assert.equal(storageFreeText([
  { size: 2048, free: 1024 },
  { size: 2048, free: 1024 },
  { size: 2048, free: null },
]), '2 KB free across 2 drives');
assert.equal(storageFreeText([{ size: 2048, free: 1024 }]), '1 KB free across 1 drive');
assert.equal(storageFreeText([{ size: 2048, free: null }]), '', 'no total without a counter');
assert.ok(source.includes('const freeText = storageFreeText(volumes);'),
  'the storage status uses the total');
assert.ok(source.includes('free space unknown'),
  'a drive without a free counter says so');

// The score note names the date when the check is not from today: "Checked
// 14:03" on a card checked yesterday reads as fresh.
const noon = new Date(2026, 0, 3, 12, 0, 0);
const todayNote = checkedNote(new Date(2026, 0, 3, 9, 5).toISOString(), noon);
const oldNote = checkedNote(new Date(2026, 0, 2, 9, 5).toISOString(), noon);
const oldDate = new Date(2026, 0, 2, 9, 5).toLocaleDateString([], { month: 'short', day: 'numeric' });
assert.match(todayNote, /^ · Checked /);
assert.ok(!todayNote.includes(oldDate), 'today needs no date');
assert.ok(oldNote.includes(oldDate), 'an older check names its date');
assert.equal(checkedNote('not a date', noon), '');
assert.match(checkedNote(null, noon), /^ · Checked /, 'a missing date means now, not text');

// The history keeps every run forever. A date with no year made last year's
// run read as this month, so the year appears only when it differs from now.
const historyNow = Date.parse('2026-06-15T18:30:00Z');
assert.ok(
  formatHistoryDate('2024-06-15T18:30:00Z', historyNow).includes('2024'),
  'a run from another year names it'
);
assert.ok(
  !formatHistoryDate('2026-06-15T18:30:00Z', historyNow).includes('2026'),
  'the current year stays short'
);
assert.equal(formatHistoryDate('not a date', historyNow), '—');

// The header total says the effect of the saved runs, not only their count.
// A corrupt size is skipped, not added as NaN or subtracted.
assert.equal(historyTotalText([]), '');
assert.equal(historyTotalText(null), '');
assert.equal(historyTotalText([{ freedBytes: 1024 }]), '1 run · 1 KB freed');
assert.equal(
  historyTotalText([{ freedBytes: 1024 }, { freedBytes: 2048 }]),
  '2 runs · 3 KB freed'
);
assert.equal(
  historyTotalText([{ freedBytes: 'oops' }, { freedBytes: -5 }, { freedBytes: 1024 }]),
  '3 runs · 1 KB freed · 2 unknown',
  'only real sizes enter the total, and damaged rows are named'
);
assert.equal(
  historyTotalText([{ freedBytes: 1024 }, { deletedFiles: 2 }]),
  '2 runs · 1 KB freed · 1 unknown',
  'a row with no saved size is not a zero'
);
// A missing size is unknown in the row too; a measured zero is still zero.
assert.equal(
  historyMetricsText({ deletedFiles: 2 }),
  'freed unknown · 2 files',
  'no saved size is not "0 B freed"'
);
assert.equal(historyMetricsText({ freedBytes: null }), 'freed unknown · files unknown');
assert.equal(
  historyMetricsText({ freedBytes: 0, deletedFiles: 0, durationMs: 1200 }),
  '0 B freed · 0 files · 1 s'
);

// The filter reads the same rows the card paints. An empty query leaves the
// list alone; a query matches the profile, status, date or metrics text.
assert.equal(historyMatches({ profileName: 'Weekly pass' }, ''), true);
assert.equal(historyMatches({ profileName: 'Weekly pass' }, 'weekly'), true);
assert.equal(historyMatches({ profileName: 'Weekly pass' }, 'WEEKLY'), true);
assert.equal(historyMatches({ profileName: 'Weekly pass' }, 'nightly'), false);
assert.equal(historyMatches({ profileName: 'Weekly pass', status: 'warn' }, 'warning'), true);
assert.equal(historyMatches({ profileName: 'Weekly pass', status: 'warn' }, 'warn'), true);
assert.equal(
  historyMatches({ profileName: 'Weekly pass', freedBytes: 2048 }, '2 kb'),
  true,
  'the metrics line is searchable'
);

// The startup filter reads the name, the command and the scope. Blank input
// keeps every row, and a miss is an empty list, not the whole list.
const startup = [
  { name: 'Steam', command: 'C:\\Steam\\steam.exe', scopeLabel: 'current user' },
  { name: 'OneDrive', command: 'C:\\OneDrive\\OneDrive.exe', scopeLabel: 'all users' },
];
assert.deepEqual(startupMatches(startup, 'steam').map((entry) => entry.name), ['Steam']);
assert.deepEqual(startupMatches(startup, 'ALL USERS').map((entry) => entry.name), ['OneDrive']);
assert.deepEqual(startupMatches(startup, 'onedrive.exe').map((entry) => entry.name), ['OneDrive']);
assert.equal(startupMatches(startup, '   ').length, 2);
assert.equal(startupMatches(startup, 'missing').length, 0);
assert.equal(startupMatches(null, 'steam').length, 0, 'no list is an empty result');
const page = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8');
assert.ok(page.includes('id="startupFilter"'), 'the startup filter is in the page');
assert.ok(source.includes("els.startupFilter?.addEventListener('input'"), 'the filter repaints on input');

console.log('renderer-format ok');
