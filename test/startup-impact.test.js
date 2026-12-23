'use strict';

// The startup impact card reads the Diagnostics-Performance event 101 log
// through wevtutil and turns the newest start into plain lines. Every runner
// is injected, so the test never reads the real event log.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  IMPACT_CHANNEL,
  IMPACT_QUERY,
  IMPACT_LIMIT,
  impactArgs,
  formatSeconds,
  parseImpactEvents,
  latestStartGroup,
  buildImpactReport,
  impactText,
  readStartupImpact,
} = require('../src/startup-impact');

function impactXml({
  start = '2026-10-20T19:58:49.7385988Z',
  at = start,
  name,
  friendly = '',
  total,
  added = 0,
  id = 101,
  provider = 'Microsoft-Windows-Diagnostics-Performance',
}) {
  return `<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><Provider Name='${provider}'/><EventID>${id}</EventID><Level>2</Level><TimeCreated SystemTime='${at}'/><Channel>${IMPACT_CHANNEL}</Channel></System><EventData><Data Name='StartTime'>${start}</Data><Data Name='Name'>${name}</Data><Data Name='FriendlyName'>${friendly}</Data><Data Name='TotalTime'>${total}</Data><Data Name='DegradationTime'>${added}</Data></EventData></Event>`;
}

const NEWEST = '2026-10-20T19:58:49.7385988Z';
const OLDER = '2026-10-19T20:01:51.7364565Z';

const IMPACT_XML = [
  impactXml({ start: NEWEST, name: 'MsMpEng.exe', friendly: 'Microsoft Defender Antimalware Service', total: 82342, added: 77342 }),
  impactXml({ start: NEWEST, name: 'explorer.exe', friendly: 'Windows Explorer', total: 2812, added: 312 }),
  impactXml({ start: NEWEST, name: 'Discord.exe', total: 9337, added: 4337 }),
  impactXml({ start: NEWEST, name: 'Discord.exe', total: 20190, added: 15190 }),
  impactXml({ start: NEWEST, name: 'brave.exe', friendly: 'Brave Browser', total: 35375, added: 30375 }),
  impactXml({ start: OLDER, name: 'old.exe', friendly: 'Old App', total: 99999, added: 99999 }),
  impactXml({ start: NEWEST, name: 'bad.exe', total: 5000, added: 100, id: 100 }),
  impactXml({ start: NEWEST, name: 'other.exe', total: 5000, added: 100, provider: 'Other-Provider' }),
  impactXml({ start: NEWEST, name: '', total: 5000, added: 100 }),
  impactXml({ start: NEWEST, name: 'zero.exe', total: 0, added: 0 }),
].join('');

test('formatSeconds reads milliseconds in plain seconds', () => {
  assert.equal(formatSeconds(82342), '82.3 s');
  assert.equal(formatSeconds(9337), '9.3 s');
  assert.equal(formatSeconds(312), '0.3 s');
  assert.equal(formatSeconds(0), '0 s');
  assert.equal(formatSeconds(120000), '120 s');
  assert.equal(formatSeconds('junk'), '—');
  assert.equal(formatSeconds(-1), '—');
});

test('parseImpactEvents keeps event 101 from the diagnostics provider only', () => {
  const events = parseImpactEvents(IMPACT_XML);
  assert.equal(events.length, 6);
  assert.deepEqual(events[0], {
    startIso: NEWEST,
    startMs: Date.parse(NEWEST),
    name: 'MsMpEng.exe',
    friendly: 'Microsoft Defender Antimalware Service',
    totalMs: 82342,
    addedMs: 77342,
  });
  assert.equal(events[2].name, 'Discord.exe');
  assert.equal(events[2].friendly, '');
  assert.equal(events[5].name, 'old.exe');
  assert.deepEqual(parseImpactEvents(''), []);
});

test('the report keeps the newest start, drops duplicate names and sorts by added time', () => {
  const report = buildImpactReport(IMPACT_XML, { timeZone: 'UTC' });
  assert.equal(report.total, 4);
  assert.equal(report.over, 3);
  assert.deepEqual(report.rows.map((row) => row.name), ['MsMpEng.exe', 'brave.exe', 'Discord.exe', 'explorer.exe']);
  assert.deepEqual(report.rows.map((row) => row.addedText), ['77.3 s', '30.4 s', '15.2 s', '0.3 s']);
  assert.deepEqual(report.rows.map((row) => row.totalText), ['82.3 s', '35.4 s', '20.2 s', '2.8 s']);
  assert.deepEqual(report.rows.map((row) => row.slow), [true, true, true, false]);
  assert.equal(report.rows[2].friendly, '');
  assert.equal(report.startIso, NEWEST);
  assert.equal(report.startLabel, 'oct 20, 19:58');
  assert.equal(report.startDay, 'oct 20');
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, '4 items logged at the last start · 3 took over 5 s longer than usual · slowest MsMpEng.exe (77.3 s longer).');
  assert.equal(report.detail, 'read from the Windows startup log · start oct 20, 19:58 · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { items: '4', over: '3', slowest: '77.3 s', start: 'oct 20' });
  assert.deepEqual(report.slowest, { name: 'MsMpEng.exe', addedMs: 77342, totalMs: 82342, addedText: '77.3 s' });
  const lines = report.text.split('\n');
  assert.equal(lines[0], 'Ezuryseth startup impact');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines[3], 'MsMpEng.exe · 77.3 s longer than usual · 82.3 s to start · Microsoft Defender Antimalware Service');
  assert.equal(lines[4], 'brave.exe · 30.4 s longer than usual · 35.4 s to start · Brave Browser');
  assert.equal(lines[5], 'Discord.exe · 15.2 s longer than usual · 20.2 s to start');
  assert.equal(lines[6], 'explorer.exe · 0.3 s longer than usual · 2.8 s to start · Windows Explorer');
  assert.equal(impactText(report), report.text);
});

test('one small item reads singular and stays calm', () => {
  const xml = impactXml({ start: NEWEST, name: 'explorer.exe', friendly: 'Windows Explorer', total: 2812, added: 312 });
  const report = buildImpactReport(xml, { timeZone: 'UTC' });
  assert.equal(report.total, 1);
  assert.equal(report.over, 0);
  assert.equal(report.rows[0].slow, false);
  assert.equal(report.summary, '1 item logged at the last start · slowest explorer.exe (0.3 s longer).');
  assert.deepEqual(report.stats, { items: '1', over: '0', slowest: '0.3 s', start: 'oct 20' });
});

test('no events read clean', () => {
  const report = buildImpactReport('', { timeZone: 'UTC' });
  assert.equal(report.total, 0);
  assert.equal(report.over, 0);
  assert.deepEqual(report.rows, []);
  assert.equal(report.slowest, null);
  assert.equal(report.summary, 'no slow startup items were logged.');
  assert.equal(report.detail, 'read from the Windows startup log · read-only. nothing is changed.');
  assert.equal(report.text, 'Ezuryseth startup impact\nno slow startup items were logged.\nread from the Windows startup log · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { items: '0', over: '0', slowest: '—', start: '—' });
});

test('the report caps the rows at 8 and keeps the full count', () => {
  const lines = [];
  for (let index = 0; index < 10; index += 1) {
    lines.push(impactXml({
      start: NEWEST,
      name: `app${index + 1}.exe`,
      total: 20000 - index * 500,
      added: 15000 - index * 500,
    }));
  }
  const report = buildImpactReport(lines.join(''), { timeZone: 'UTC' });
  assert.equal(report.total, 10);
  assert.equal(report.rows.length, 8);
  assert.equal(report.rows[0].name, 'app1.exe');
  assert.equal(report.rows[7].name, 'app8.exe');
  assert.equal(report.summary, '10 items logged at the last start · 10 took over 5 s longer than usual · slowest app1.exe (15.0 s longer).');
  assert.equal(report.text.split('\n').length, 11);
});

test('events with no StartTime fall back to the event time', () => {
  const xml = [
    impactXml({ start: '', at: '2026-10-21T10:00:00Z', name: 'new.exe', total: 9000, added: 6000 }),
    impactXml({ start: '', at: '2026-10-20T10:00:00Z', name: 'old.exe', total: 9000, added: 6000 }),
  ].join('');
  const events = parseImpactEvents(xml);
  assert.equal(events[0].startIso, '2026-10-21T10:00:00Z');
  const report = buildImpactReport(xml, { timeZone: 'UTC' });
  assert.equal(report.total, 1);
  assert.equal(report.rows[0].name, 'new.exe');
  assert.equal(report.startDay, 'oct 21');

  const group = latestStartGroup([]);
  assert.deepEqual(group, { startIso: '', startMs: 0, rows: [] });
});

test('readStartupImpact runs wevtutil and names a failing runner', async () => {
  assert.deepEqual(impactArgs(), ['qe', IMPACT_CHANNEL, `/q:${IMPACT_QUERY}`, `/c:${IMPACT_LIMIT}`, '/rd:true', '/f:xml']);
  const calls = [];
  const report = await readStartupImpact({
    timeZone: 'UTC',
    run: async (args) => {
      calls.push(args);
      return IMPACT_XML;
    },
  });
  assert.equal(calls.length, 1);
  assert.equal(report.total, 4);
  assert.equal(report.summary, '4 items logged at the last start · 3 took over 5 s longer than usual · slowest MsMpEng.exe (77.3 s longer).');

  await assert.rejects(
    readStartupImpact({ run: async () => { throw new Error('access denied'); } }),
    /did not return the startup log/
  );
});
