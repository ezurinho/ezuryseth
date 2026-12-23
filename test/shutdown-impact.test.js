'use strict';

// The shutdown impact card reads the Diagnostics-Performance event 200 and
// 203 log through wevtutil and turns the newest shutdown into plain lines.
// Every runner is injected, so the test never reads the real event log.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  SHUTDOWN_CHANNEL,
  SHUTDOWN_QUERY,
  ITEM_QUERY,
  SHUTDOWN_LIMIT,
  ITEM_LIMIT,
  shutdownArgs,
  itemArgs,
  parseShutdownEvents,
  parseShutdownItems,
  buildShutdownReport,
  shutdownText,
  readShutdownImpact,
} = require('../src/shutdown-impact');

const NEWEST = '2026-10-20T04:10:04.9133408Z';
const OLDER = '2026-10-19T03:41:53.8993414Z';

function shutdownXml({
  start = NEWEST,
  at = '2026-10-20T20:00:33.4213692Z',
  time = 10170,
  degraded = 'true',
  id = 200,
  provider = 'Microsoft-Windows-Diagnostics-Performance',
} = {}) {
  return `<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><Provider Name='${provider}'/><EventID>${id}</EventID><Level>3</Level><TimeCreated SystemTime='${at}'/><Channel>${SHUTDOWN_CHANNEL}</Channel></System><EventData><Data Name='ShutdownStartTime'>${start}</Data><Data Name='ShutdownTime'>${time}</Data><Data Name='ShutdownServicesTime'>5000</Data><Data Name='ShutdownKernelTime'>974</Data><Data Name='ShutdownIsDegradation'>${degraded}</Data></EventData></Event>`;
}

function itemXml({
  start = NEWEST,
  at = '2026-10-20T20:00:33.4213826Z',
  name,
  friendly = '',
  total,
  added = 0,
  id = 203,
  provider = 'Microsoft-Windows-Diagnostics-Performance',
}) {
  return `<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><Provider Name='${provider}'/><EventID>${id}</EventID><Level>2</Level><TimeCreated SystemTime='${at}'/><Channel>${SHUTDOWN_CHANNEL}</Channel></System><EventData><Data Name='StartTime'>${start}</Data><Data Name='Name'>${name}</Data><Data Name='FriendlyName'>${friendly}</Data><Data Name='TotalTime'>${total}</Data><Data Name='DegradationTime'>${added}</Data></EventData></Event>`;
}

const SHUTDOWN_XML = [
  shutdownXml({ start: NEWEST, time: 10170, degraded: 'true' }),
  shutdownXml({ start: OLDER, at: '2026-10-19T20:03:31.6542746Z', time: 10691, degraded: 'false' }),
  shutdownXml({ start: NEWEST, time: 5000, id: 201 }),
  shutdownXml({ start: NEWEST, time: 5000, provider: 'Other-Provider' }),
  shutdownXml({ start: NEWEST, time: 0 }),
].join('');

const ITEM_XML = [
  itemXml({ start: NEWEST, name: 'GameInputSvc', friendly: 'GameInput Host Service', total: 4976, added: 976 }),
  itemXml({ start: NEWEST, name: 'GameInputSvc', total: 3000, added: 100 }),
  itemXml({ start: OLDER, name: 'old.exe', friendly: 'Old App', total: 9999, added: 9999 }),
  itemXml({ start: NEWEST, name: 'bad.exe', total: 5000, added: 100, id: 201 }),
  itemXml({ start: NEWEST, name: 'other.exe', total: 5000, added: 100, provider: 'Other-Provider' }),
  itemXml({ start: NEWEST, name: '', total: 5000, added: 100 }),
  itemXml({ start: NEWEST, name: 'zero.exe', total: 0, added: 0 }),
].join('');

test('parseShutdownEvents keeps event 200 from the diagnostics provider only', () => {
  const records = parseShutdownEvents(SHUTDOWN_XML);
  assert.equal(records.length, 2);
  assert.deepEqual(records[0], {
    startIso: NEWEST,
    startMs: Date.parse(NEWEST),
    timeMs: 10170,
    degraded: true,
    servicesMs: 5000,
    kernelMs: 974,
  });
  assert.equal(records[1].timeMs, 10691);
  assert.equal(records[1].degraded, false);
  assert.deepEqual(parseShutdownEvents(''), []);

  const fallback = parseShutdownEvents(shutdownXml({ start: '', at: '2026-10-21T10:00:00Z', time: 9000 }));
  assert.equal(fallback[0].startIso, '2026-10-21T10:00:00Z');
  assert.equal(fallback[0].startMs, Date.parse('2026-10-21T10:00:00Z'));
});

test('parseShutdownItems keeps event 203 items and drops junk', () => {
  const items = parseShutdownItems(ITEM_XML);
  assert.equal(items.length, 3);
  assert.deepEqual(items[0], {
    startIso: NEWEST,
    startMs: Date.parse(NEWEST),
    name: 'GameInputSvc',
    friendly: 'GameInput Host Service',
    totalMs: 4976,
    addedMs: 976,
  });
  assert.equal(items[1].addedMs, 100);
  assert.equal(items[2].name, 'old.exe');
  assert.deepEqual(parseShutdownItems(''), []);
});

test('the report keeps the newest shutdown and its items', () => {
  const report = buildShutdownReport(SHUTDOWN_XML, ITEM_XML, { timeZone: 'UTC' });
  assert.equal(report.tone, 'warn');
  assert.equal(report.total, 1);
  assert.equal(report.records, 2);
  assert.equal(report.timeMs, 10170);
  assert.equal(report.degraded, true);
  assert.equal(report.startIso, NEWEST);
  assert.equal(report.startLabel, 'oct 20, 04:10');
  assert.equal(report.startDay, 'oct 20');
  assert.equal(report.summary, 'last shutdown 10.2 s · windows flagged it as slow · 1 item logged: GameInputSvc (1.0 s added).');
  assert.equal(report.detail, 'read from the Windows shutdown log · last shutdown oct 20, 04:10 · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { last: '10.2 s', average: '10.4 s', slowest: '10.7 s', items: '1' });
  assert.deepEqual(report.rows, [{
    name: 'GameInputSvc',
    friendly: 'GameInput Host Service',
    totalMs: 4976,
    addedMs: 976,
    totalText: '5.0 s',
    addedText: '1.0 s',
    slow: true,
  }]);
  assert.deepEqual(report.slowest, { name: 'GameInputSvc', addedMs: 976, totalMs: 4976, addedText: '1.0 s' });
  const lines = report.text.split('\n');
  assert.equal(lines[0], 'Ezuryseth shutdown impact');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines[3], 'GameInputSvc · 1.0 s added · 5.0 s to stop · GameInput Host Service');
  assert.equal(shutdownText(report), report.text);
});

test('a calm shutdown with no items reads clean', () => {
  const xml = shutdownXml({ start: NEWEST, time: 8000, degraded: 'false' });
  const report = buildShutdownReport(xml, '', { timeZone: 'UTC' });
  assert.equal(report.tone, 'ok');
  assert.equal(report.total, 0);
  assert.equal(report.records, 1);
  assert.equal(report.degraded, false);
  assert.deepEqual(report.rows, []);
  assert.equal(report.slowest, null);
  assert.equal(report.summary, 'last shutdown 8.0 s · no slow shutdown item was logged.');
  assert.equal(report.detail, 'read from the Windows shutdown log · last shutdown oct 20, 04:10 · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { last: '8.0 s', average: '8.0 s', slowest: '8.0 s', items: '0' });
});

test('two items read plural and the slowest comes first', () => {
  const xml = shutdownXml({ start: NEWEST, time: 12000, degraded: 'false' });
  const items = [
    itemXml({ start: NEWEST, name: 'b.exe', total: 3000, added: 800 }),
    itemXml({ start: NEWEST, name: 'a.exe', friendly: 'App A', total: 4000, added: 2500 }),
    itemXml({ start: NEWEST, name: 'c.exe', total: 1000, added: 100 }),
  ].join('');
  const report = buildShutdownReport(xml, items, { timeZone: 'UTC' });
  assert.equal(report.tone, 'ok');
  assert.equal(report.total, 3);
  assert.equal(report.summary, 'last shutdown 12.0 s · 3 items logged · slowest a.exe (2.5 s added).');
  assert.deepEqual(report.rows.map((row) => row.name), ['a.exe', 'b.exe', 'c.exe']);
  assert.deepEqual(report.rows.map((row) => row.slow), [true, true, false]);
  assert.equal(report.rows[0].friendly, 'App A');

  const heavy = buildShutdownReport(xml, itemXml({ start: NEWEST, name: 'hog.exe', total: 6000, added: 5500 }), { timeZone: 'UTC' });
  assert.equal(heavy.tone, 'warn');
  assert.equal(heavy.summary, 'last shutdown 12.0 s · 1 item logged: hog.exe (5.5 s added).');
});

test('no records read empty', () => {
  const report = buildShutdownReport('', '', { timeZone: 'UTC' });
  assert.equal(report.tone, 'ok');
  assert.equal(report.total, 0);
  assert.equal(report.records, 0);
  assert.equal(report.timeMs, 0);
  assert.deepEqual(report.rows, []);
  assert.equal(report.summary, 'no shutdown records were found.');
  assert.equal(report.detail, 'read from the Windows shutdown log · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { last: '—', average: '—', slowest: '—', items: '—' });
  assert.equal(report.text, 'Ezuryseth shutdown impact\nno shutdown records were found.\nread from the Windows shutdown log · read-only. nothing is changed.');
});

test('items with no shutdown record still list', () => {
  const items = itemXml({ start: NEWEST, name: 'GameInputSvc', total: 4976, added: 976 });
  const report = buildShutdownReport('', items, { timeZone: 'UTC' });
  assert.equal(report.tone, 'ok');
  assert.equal(report.records, 0);
  assert.equal(report.timeMs, 0);
  assert.equal(report.total, 1);
  assert.equal(report.summary, '1 item logged: GameInputSvc (1.0 s added).');
  assert.equal(report.detail, 'read from the Windows shutdown log · last shutdown oct 20, 04:10 · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { last: '—', average: '—', slowest: '—', items: '1' });
});

test('the report caps the rows at 6 and keeps the full count', () => {
  const xml = shutdownXml({ start: NEWEST, time: 15000, degraded: 'false' });
  const items = [];
  for (let index = 0; index < 8; index += 1) {
    items.push(itemXml({ start: NEWEST, name: `app${index + 1}.exe`, total: 4000 - index * 200, added: 3000 - index * 200 }));
  }
  const report = buildShutdownReport(xml, items.join(''), { timeZone: 'UTC' });
  assert.equal(report.total, 8);
  assert.equal(report.rows.length, 6);
  assert.equal(report.rows[0].name, 'app1.exe');
  assert.equal(report.rows[5].name, 'app6.exe');
  assert.equal(report.summary, 'last shutdown 15.0 s · 8 items logged · slowest app1.exe (3.0 s added).');
  assert.equal(report.text.split('\n').length, 9);
});

test('readShutdownImpact runs wevtutil twice and names a failing runner', async () => {
  assert.deepEqual(shutdownArgs(), ['qe', SHUTDOWN_CHANNEL, `/q:${SHUTDOWN_QUERY}`, `/c:${SHUTDOWN_LIMIT}`, '/rd:true', '/f:xml']);
  assert.deepEqual(itemArgs(), ['qe', SHUTDOWN_CHANNEL, `/q:${ITEM_QUERY}`, `/c:${ITEM_LIMIT}`, '/rd:true', '/f:xml']);
  const calls = [];
  const report = await readShutdownImpact({
    timeZone: 'UTC',
    run: async (args) => {
      calls.push(args);
      return args[2] === `/q:${ITEM_QUERY}` ? ITEM_XML : SHUTDOWN_XML;
    },
  });
  assert.equal(calls.length, 2);
  assert.equal(report.total, 1);
  assert.equal(report.summary, 'last shutdown 10.2 s · windows flagged it as slow · 1 item logged: GameInputSvc (1.0 s added).');

  await assert.rejects(
    readShutdownImpact({ run: async () => { throw new Error('access denied'); } }),
    /did not return the shutdown log/
  );
});
