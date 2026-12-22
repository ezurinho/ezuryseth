'use strict';

// The boot card reads the Windows boot performance record through wevtutil
// and turns it into plain lines. Every runner is injected, so the test never
// reads the real event log.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  BOOT_CHANNEL,
  BOOT_QUERY,
  bootArgs,
  parseBootEvents,
  formatBootDuration,
  shortBootDuration,
  bootStats,
  bootSummary,
  buildBootReport,
  readBootTimes,
} = require('../src/boot-times');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');

function bootXml({ at, boot, main, post, apps, degraded, id = 100, provider = 'Microsoft-Windows-Diagnostics-Performance' }) {
  return `<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><Provider Name='${provider}'/><EventID>${id}</EventID><Level>2</Level><TimeCreated SystemTime='${at}'/><Channel>${BOOT_CHANNEL}</Channel></System><EventData><Data Name='BootTime'>${boot}</Data><Data Name='MainPathBootTime'>${main}</Data><Data Name='BootPostBootTime'>${post}</Data><Data Name='BootNumStartupApps'>${apps}</Data><Data Name='BootIsDegradation'>${degraded}</Data></EventData></Event>`;
}

const BOOT_XML = [
  bootXml({ at: '2026-10-20T20:00:36.4736792Z', boot: 64747, main: 9747, post: 55000, apps: 9, degraded: 'true' }),
  bootXml({ at: '2026-10-19T20:03:33.8550000Z', boot: 44470, main: 8970, post: 35500, apps: 9, degraded: 'true' }),
  bootXml({ at: '2026-10-19T03:20:39.6480000Z', boot: 142709, main: 108109, post: 34600, apps: 16, degraded: 'false' }),
  bootXml({ at: '2026-10-18T03:20:39.6480000Z', boot: 0, main: 0, post: 0, apps: 0, degraded: 'false' }),
  bootXml({ at: '2026-10-17T03:20:39.6480000Z', boot: 30000, main: 8000, post: 22000, apps: 4, degraded: 'false', id: 101 }),
  bootXml({ at: '2026-10-16T03:20:39.6480000Z', boot: 30000, main: 8000, post: 22000, apps: 4, degraded: 'false', provider: 'Other-Provider' }),
].join('');

test('boot events are parsed, sorted newest first and capped at five', () => {
  const boots = parseBootEvents(BOOT_XML);
  assert.equal(boots.length, 3);
  assert.deepEqual(boots[0], {
    at: '2026-10-20T20:00:36.473Z',
    bootMs: 64747,
    mainMs: 9747,
    postMs: 55000,
    startupApps: 9,
    degraded: true,
  });
  assert.equal(boots[1].bootMs, 44470);
  assert.equal(boots[2].degraded, false);
  assert.equal(boots[2].startupApps, 16);
  const six = Array.from({ length: 6 }, (_, index) => (
    bootXml({
      at: `2026-10-1${index}T03:20:39.6480000Z`, boot: 30000 + index * 1000, main: 8000, post: 22000, apps: 4, degraded: 'false',
    })
  )).join('');
  const capped = parseBootEvents(six);
  assert.equal(capped.length, 5);
  assert.equal(capped[0].at, '2026-10-15T03:20:39.648Z');
  assert.deepEqual(parseBootEvents('not xml'), []);
});

test('durations read in plain seconds and minutes', () => {
  assert.equal(formatBootDuration(900), 'under 1 s');
  assert.equal(formatBootDuration(44470), '44 s');
  assert.equal(formatBootDuration(64747), '1 min 5 s');
  assert.equal(formatBootDuration(120000), '2 min');
  assert.equal(formatBootDuration(142709), '2 min 23 s');
  assert.equal(formatBootDuration(-1), '—');
  assert.equal(formatBootDuration('junk'), '—');
  assert.equal(shortBootDuration(44470), '44s');
  assert.equal(shortBootDuration(64747), '1m 5s');
  assert.equal(shortBootDuration(120000), '2m');
  assert.equal(shortBootDuration(0), '1s');
  assert.equal(shortBootDuration('junk'), '—');
});

test('the stats and the summary describe the saved boots', () => {
  const boots = parseBootEvents(BOOT_XML);
  assert.deepEqual(bootStats(boots), {
    last: '1 min 5 s',
    average: '1 min 24 s',
    slowest: '2 min 23 s',
    flags: '2 of 3',
  });
  assert.deepEqual(bootStats([]), { last: '—', average: '—', slowest: '—', flags: '—' });
  const summary = bootSummary(boots);
  assert.equal(summary.tone, 'warn');
  assert.equal(summary.title, 'last boot: 1 min 5 s');
  assert.match(summary.detail, /^last record Oct 20 · average 1 min 24 s over 3 boots · slowest 2 min 23 s · Windows flagged 2 of 3 as slow\.$/);
  assert.equal(summary.hint, 'slow starts: review startup apps in Advanced.');
});

test('a fast boot is calm and an empty log says so', () => {
  const fast = parseBootEvents(bootXml({
    at: '2026-10-20T20:00:36.4736792Z', boot: 18000, main: 6000, post: 12000, apps: 3, degraded: 'false',
  }));
  const summary = bootSummary(fast);
  assert.equal(summary.tone, 'ok');
  assert.equal(summary.title, 'last boot: 18 s');
  assert.equal(summary.detail, 'last record Oct 20 · average 18 s over 1 boot · slowest 18 s.');
  assert.equal(summary.hint, '');
  const flagged = bootSummary(parseBootEvents(bootXml({
    at: '2026-10-20T20:00:36.4736792Z', boot: 18000, main: 6000, post: 12000, apps: 3, degraded: 'true',
  })));
  assert.equal(flagged.tone, 'warn');
  assert.equal(flagged.hint, 'Windows flagged the last start as slow.');
  const empty = bootSummary([]);
  assert.equal(empty.tone, 'empty');
  assert.equal(empty.title, 'no boot history found');
  assert.match(empty.detail, /after the next start/);
  assert.equal(empty.hint, '');
});

test('the report adds a long and a short label to every boot', () => {
  const report = buildBootReport(BOOT_XML);
  assert.equal(report.boots.length, 3);
  assert.equal(report.boots[0].label, '1 min 5 s');
  assert.equal(report.boots[0].short, '1m 5s');
  assert.equal(report.boots[2].label, '2 min 23 s');
  assert.equal(report.boots[2].short, '2m 23s');
  assert.equal(report.stats.average, '1 min 24 s');
  assert.equal(report.summary.title, 'last boot: 1 min 5 s');
});

test('the read queries the boot performance log through wevtutil', async () => {
  const calls = [];
  const report = await readBootTimes({
    run: async (args) => {
      calls.push(args);
      return BOOT_XML;
    },
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], bootArgs());
  assert.equal(calls[0][0], 'qe');
  assert.equal(calls[0][1], BOOT_CHANNEL);
  assert.equal(calls[0][2], `/q:${BOOT_QUERY}`);
  assert.equal(calls[0][3], '/c:5');
  assert.equal(calls[0][4], '/rd:true');
  assert.equal(calls[0][5], '/f:xml');
  assert.equal(report.boots.length, 3);
  await assert.rejects(
    () => readBootTimes({ run: async () => { throw new Error('missing channel'); } }),
    /did not return the boot history/
  );
});

test('the boot card is wired through preload, main, renderer and docs', () => {
  const html = read('renderer', 'index.html');
  const app = read('renderer', 'app.js');
  const preload = read('preload.js');
  const main = read('main.js');
  assert.ok(html.includes('id="bootCard"'));
  assert.ok(html.includes('id="bootLoad"'));
  assert.ok(html.includes('id="bootBars"'));
  assert.ok(html.includes('id="bootState"'));
  assert.ok(html.includes('id="bootDetail"'));
  assert.ok(html.includes('id="bootNote"'));
  assert.ok(html.includes('id="bootLast"'));
  assert.ok(html.includes('id="bootAverage"'));
  assert.ok(html.includes('id="bootSlowest"'));
  assert.ok(html.includes('id="bootFlags"'));
  assert.ok(app.includes("els.bootLoad = $('#bootLoad')"));
  assert.ok(app.includes('api.getBootTimes'));
  assert.ok(app.includes('wireBootTimes();'));
  assert.ok(preload.includes("getBootTimes: () => invoke('system:boot-times')"));
  assert.ok(main.includes("const { readBootTimes } = require('./src/boot-times');"));
  assert.ok(main.includes("handle('system:boot-times'"));
});
