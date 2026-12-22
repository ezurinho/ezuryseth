'use strict';

// The stability card reads the Windows System event log through wevtutil and
// turns it into plain lines. Every runner is injected, so the test never reads
// the real event log.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { wevtutilPath, parseEventBlocks, decodeXml, attribute } = require('../src/event-log');
const {
  CRASH_QUERY,
  ERROR_QUERY,
  APP_QUERY,
  crashArgs,
  errorArgs,
  appArgs,
  formatStopCode,
  stopCodeFromParam,
  parseCrashEvents,
  parseErrorEvents,
  parseAppCrashes,
  formatWhen,
  stabilitySummary,
  stabilityDetail,
  stabilityEvents,
  stabilityText,
  buildStabilityReport,
  readStability,
} = require('../src/stability-report');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
const UTC = { timeZone: 'UTC' };

function eventXml({ provider, source = '', id, level = 2, at, data = {} }) {
  const sourceAttr = source ? ` EventSourceName='${source}'` : '';
  const fields = Object.entries(data)
    .map(([name, value]) => `<Data Name='${name}'>${value}</Data>`)
    .join('');
  return `<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><Provider Name='${provider}'${sourceAttr}/><EventID Qualifiers='16384'>${id}</EventID><Level>${level}</Level><TimeCreated SystemTime='${at}'/><Channel>System</Channel></System><EventData>${fields}</EventData></Event>`;
}

const CRASH_XML = [
  eventXml({
    provider: 'Microsoft-Windows-Kernel-Power',
    source: 'Microsoft-Windows-Kernel-Power',
    id: 41,
    level: 1,
    at: '2026-12-18T21:14:00.0000000Z',
    data: { BugcheckCode: '159', PowerButtonTimestamp: '0' },
  }),
  eventXml({
    provider: 'Microsoft-Windows-WER-SystemErrorReporting',
    source: 'BugCheck',
    id: 1001,
    at: '2026-12-18T21:14:02.0000000Z',
    data: { param1: '0x0000009f (0x0000000000000003, 0xffffa48f1ca69060, 0x0, 0x0)', param2: 'C:\\Windows\\Minidump\\121826.dmp' },
  }),
  eventXml({
    provider: 'EventLog',
    source: 'EventLog',
    id: 6008,
    at: '2026-12-18T21:14:05.0000000Z',
    data: {},
  }),
  eventXml({
    provider: 'Microsoft-Windows-Kernel-Power',
    source: 'Microsoft-Windows-Kernel-Power',
    id: 41,
    level: 1,
    at: '2026-12-10T10:00:00.0000000Z',
    data: { BugcheckCode: '0', PowerButtonTimestamp: '131728546170882432' },
  }),
  eventXml({
    provider: 'Microsoft-Windows-WER-SystemErrorReporting',
    source: 'BugCheck',
    id: 1001,
    at: '2026-12-01T08:00:00.0000000Z',
    data: { param1: '0x000000d1 (0x000000000000010f)', param2: 'C:\\Windows\\MEMORY.DMP' },
  }),
  eventXml({
    provider: 'Microsoft-Windows-Dhcp-Client',
    id: 1001,
    level: 2,
    at: '2026-12-02T08:00:00.0000000Z',
    data: { address: '192.168.1.20' },
  }),
  eventXml({
    provider: 'Service Control Manager',
    id: 7036,
    level: 4,
    at: '2026-12-03T08:00:00.0000000Z',
    data: {},
  }),
].join('');

const ERROR_XML = [
  eventXml({ provider: 'Volsnap', id: 36, level: 2, at: '2026-12-22T09:45:51.0000000Z' }),
  eventXml({ provider: 'Microsoft-Windows-Devices-AccessBroker', id: 200, level: 2, at: '2026-12-22T09:40:00.0000000Z' }),
  eventXml({ provider: 'Microsoft-Windows-Devices-AccessBroker', id: 200, level: 2, at: '2026-12-22T09:41:00.0000000Z' }),
  eventXml({ provider: 'Service Control Manager', id: 7000, level: 1, at: '2026-12-21T09:00:00.0000000Z' }),
  eventXml({ provider: 'Microsoft-Windows-Dhcp-Client', id: 1001, level: 2, at: '2026-12-20T09:00:00.0000000Z' }),
  eventXml({ provider: 'Service Control Manager', id: 7036, level: 4, at: '2026-12-20T09:00:00.0000000Z' }),
].join('');

const APP_XML = [
  eventXml({
    provider: 'Application Error',
    id: 1000,
    level: 2,
    at: '2026-12-22T15:40:52.0000000Z',
    data: { AppName: 'test-common.exe', ModuleName: 'ntdll.dll' },
  }),
  eventXml({
    provider: 'Application Error',
    id: 1000,
    level: 2,
    at: '2026-12-22T06:51:38.0000000Z',
    data: { AppName: 'AOT3.exe', ModuleName: 'nvwgf2umx.dll' },
  }),
  eventXml({
    provider: 'Application Error',
    id: 1000,
    level: 2,
    at: '2026-12-21T10:00:00.0000000Z',
    data: { AppName: 'AOT3.exe', ModuleName: 'nvwgf2umx.dll' },
  }),
  eventXml({
    provider: 'CodexSandboxService.OpenAI.Codex',
    id: 1000,
    level: 4,
    at: '2026-12-20T05:59:59.0000000Z',
    data: { note: 'service started' },
  }),
  eventXml({
    provider: 'Application Error',
    id: 1000,
    level: 2,
    at: '2026-12-19T05:00:00.0000000Z',
    data: { AppName: '', ModuleName: 'ntdll.dll' },
  }),
].join('');

test('the event parser reads provider, id, level, time and data fields', () => {
  const events = parseEventBlocks(CRASH_XML);
  assert.equal(events.length, 7);
  assert.equal(events[0].id, 41);
  assert.equal(events[0].level, 1);
  assert.equal(events[0].provider, 'Microsoft-Windows-Kernel-Power');
  assert.equal(events[0].source, 'Microsoft-Windows-Kernel-Power');
  assert.equal(events[0].at, '2026-12-18T21:14:00.0000000Z');
  assert.equal(events[0].data.BugcheckCode, '159');
  assert.equal(events[1].source, 'BugCheck');
  assert.match(events[1].data.param1, /^0x0000009f/);
  assert.equal(attribute("<Provider Name='EventLog' EventSourceName='X'/>", 'Name'), 'EventLog');
  assert.equal(attribute("<Provider Name='EventLog' EventSourceName='X'/>", 'EventSourceName'), 'X');
  assert.equal(decodeXml('a &amp; b &lt;c&gt;'), 'a & b <c>');
  assert.deepEqual(parseEventBlocks('not xml'), []);
});

test('timestamps and stop codes turn into the Windows forms', () => {
  assert.equal(formatStopCode('159'), '0x0000009f');
  assert.equal(formatStopCode('0x9F'), '0x0000009f');
  assert.equal(formatStopCode('0x000000d1'), '0x000000d1');
  assert.equal(formatStopCode('0'), '');
  assert.equal(formatStopCode(''), '');
  assert.equal(formatStopCode('junk'), '');
  assert.equal(stopCodeFromParam('0x0000003b (0x00000000c0000005, 0x0)'), '0x0000003b');
  assert.equal(stopCodeFromParam('no code'), '');
  assert.equal(formatWhen('2026-12-18T21:14:00.000Z', UTC), 'Dec 18, 9:14 PM');
  assert.equal(formatWhen('junk', UTC), 'unknown time');
});

test('restarts merge the 41, 6008 and 1001 records of one crash', () => {
  const { restarts, bugchecks } = parseCrashEvents(CRASH_XML);
  assert.equal(restarts.length, 2);
  assert.equal(restarts[0].at, '2026-12-18T21:14:00.000Z');
  assert.equal(restarts[0].code, '0x0000009f');
  assert.equal(restarts[0].powerButton, false);
  assert.equal(restarts[1].at, '2026-12-10T10:00:00.000Z');
  assert.equal(restarts[1].code, '');
  assert.equal(restarts[1].powerButton, true);
  assert.equal(bugchecks.length, 2);
  assert.deepEqual(bugchecks.map((item) => item.code), ['0x0000009f', '0x000000d1']);
  assert.equal(bugchecks[1].at, '2026-12-01T08:00:00.000Z');
});

test('error events group by source and strip the Windows prefix', () => {
  const errors = parseErrorEvents(ERROR_XML);
  assert.equal(errors.total, 5);
  assert.equal(errors.capped, false);
  assert.deepEqual(errors.sources, [
    { source: 'Devices-AccessBroker', count: 2 },
    { source: 'Dhcp-Client', count: 1 },
    { source: 'Service Control Manager', count: 1 },
    { source: 'Volsnap', count: 1 },
  ]);
  const many = Array.from({ length: 200 }, (_, index) => (
    eventXml({ provider: 'Volsnap', id: 36, level: 2, at: `2026-12-22T09:00:${String(index % 60).padStart(2, '0')}.000Z` })
  )).join('');
  const capped = parseErrorEvents(many);
  assert.equal(capped.total, 200);
  assert.equal(capped.capped, true);
});

test('the summary names restarts, the last time and blue screens', () => {
  const empty = { restarts: [], bugchecks: [], errors: { total: 0, sources: [] } };
  assert.equal(stabilitySummary(empty, UTC), 'no unexpected restarts in the last 30 days.');
  const { restarts, bugchecks } = parseCrashEvents(CRASH_XML);
  assert.equal(
    stabilitySummary({ restarts, bugchecks }, UTC),
    '2 unexpected restarts in the last 30 days · last: Dec 18, 9:14 PM · 2 blue screens (0x0000009f).'
  );
  const oneRestart = stabilitySummary({
    restarts: [{ at: '2026-12-18T21:14:00.000Z', code: '', powerButton: true }],
    bugchecks: [{ at: '2026-12-18T21:14:00.000Z', code: '0x0000009f' }],
  }, UTC);
  assert.equal(oneRestart, '1 unexpected restart in the last 30 days · last: Dec 18, 9:14 PM · 1 blue screen (0x0000009f).');
  const onlyCrash = stabilitySummary({
    restarts: [],
    bugchecks: [{ at: '2026-12-01T08:00:00.000Z', code: '0x000000d1' }],
  }, UTC);
  assert.equal(onlyCrash, '1 blue screen in the last 30 days · last: Dec 1, 8:00 AM (0x000000d1).');
});

test('the detail line counts recent errors and names the top sources', () => {
  assert.equal(stabilityDetail({ errors: { total: 0, sources: [] } }), 'no system errors in the last 7 days.');
  const errors = parseErrorEvents(ERROR_XML);
  assert.equal(
    stabilityDetail({ errors }),
    '5 system errors in the last 7 days · top: Devices-AccessBroker (2), Dhcp-Client (1), Service Control Manager (1).'
  );
  assert.equal(
    stabilityDetail({ errors: { total: 1, capped: false, sources: [{ source: 'Volsnap', count: 1 }] } }),
    '1 system error in the last 7 days · top: Volsnap (1).'
  );
  assert.equal(
    stabilityDetail({ errors: { total: 200, capped: true, sources: [{ source: 'Volsnap', count: 200 }] } }),
    '200+ system errors in the last 7 days · top: Volsnap (200).'
  );
  assert.equal(stabilityDetail({ errors: { total: 3, sources: [] } }), '3 system errors in the last 7 days.');
});

test('the event list names power button holds and skips a repeated blue screen', () => {
  const { restarts, bugchecks } = parseCrashEvents(CRASH_XML);
  const rows = stabilityEvents({ restarts, bugchecks }, UTC);
  assert.deepEqual(rows, [
    { at: '2026-12-18T21:14:00.000Z', when: 'Dec 18, 9:14 PM', label: 'unexpected restart · blue screen 0x0000009f' },
    { at: '2026-12-10T10:00:00.000Z', when: 'Dec 10, 10:00 AM', label: 'unexpected restart · power button held' },
    { at: '2026-12-01T08:00:00.000Z', when: 'Dec 1, 8:00 AM', label: 'blue screen 0x000000d1' },
  ]);
  const many = Array.from({ length: 8 }, (_, index) => ({
    at: `2026-12-0${index + 1}T08:00:00.000Z`, code: '', powerButton: false,
  }));
  assert.equal(stabilityEvents({ restarts: many, bugchecks: [] }, UTC).length, 5);
});

test('the copy text carries the summary, the detail and the events', () => {
  const report = buildStabilityReport({ crashXml: CRASH_XML, errorXml: ERROR_XML }, UTC);
  assert.equal(report.tone, 'warn');
  assert.equal(report.events.length, 3);
  assert.equal(report.text, [
    'Ezuryseth stability check',
    '2 unexpected restarts in the last 30 days · last: Dec 18, 9:14 PM · 2 blue screens (0x0000009f).',
    '5 system errors in the last 7 days · top: Devices-AccessBroker (2), Dhcp-Client (1), Service Control Manager (1).',
    'Dec 18, 9:14 PM · unexpected restart · blue screen 0x0000009f',
    'Dec 10, 10:00 AM · unexpected restart · power button held',
    'Dec 1, 8:00 AM · blue screen 0x000000d1',
  ].join('\n'));
  const calm = buildStabilityReport({}, UTC);
  assert.equal(calm.tone, 'ok');
  assert.equal(calm.summary, 'no unexpected restarts in the last 30 days.');
  assert.equal(calm.detail, 'no system errors in the last 7 days.');
  assert.equal(calm.events.length, 0);
  assert.equal(stabilityText({ restarts: [], bugchecks: [], errors: { total: 0 } }, UTC).split('\n').length, 3);
});

test('app crashes group by app and keep the module that failed', () => {
  const apps = parseAppCrashes(APP_XML);
  assert.equal(apps.total, 3);
  assert.equal(apps.capped, false);
  assert.deepEqual(apps.apps, [
    { app: 'AOT3.exe', count: 2 },
    { app: 'test-common.exe', count: 1 },
  ]);
  assert.deepEqual(apps.crashes.map((item) => item.app), ['test-common.exe', 'AOT3.exe', 'AOT3.exe']);
  assert.equal(apps.crashes[0].module, 'ntdll.dll');
  assert.equal(apps.crashes[0].at, '2026-12-22T15:40:52.000Z');
  assert.deepEqual(parseAppCrashes(''), { total: 0, capped: false, apps: [], crashes: [] });
});

test('the detail, summary and events name app crashes when the Application log is read', () => {
  const apps = parseAppCrashes(APP_XML);
  assert.equal(
    stabilityDetail({ errors: { total: 0, sources: [] }, apps }),
    'no system errors in the last 7 days. 3 app crashes in the last 7 days · top: AOT3.exe (2), test-common.exe (1).'
  );
  assert.equal(
    stabilityDetail({ errors: parseErrorEvents(ERROR_XML), apps }),
    '5 system errors in the last 7 days · top: Devices-AccessBroker (2), Dhcp-Client (1), Service Control Manager (1). 3 app crashes in the last 7 days · top: AOT3.exe (2), test-common.exe (1).'
  );
  assert.equal(
    stabilityDetail({ errors: { total: 0, sources: [] }, apps: { total: 0, capped: false, apps: [], crashes: [] } }),
    'no system errors in the last 7 days. no app crashes in the last 7 days.'
  );
  assert.equal(
    stabilitySummary({ restarts: [], bugchecks: [], apps }, UTC),
    'no unexpected restarts in the last 30 days · 3 app crashes in the last 7 days.'
  );
  assert.equal(
    stabilitySummary({ restarts: [], bugchecks: [], apps: { total: 1, apps: [{ app: 'AOT3.exe', count: 1 }] } }, UTC),
    'no unexpected restarts in the last 30 days · 1 app crash in the last 7 days.'
  );
  const rows = stabilityEvents({ restarts: [], bugchecks: [], apps }, UTC);
  assert.deepEqual(rows, [
    { at: '2026-12-22T15:40:52.000Z', when: 'Dec 22, 3:40 PM', label: 'app crash: test-common.exe (ntdll.dll)' },
    { at: '2026-12-22T06:51:38.000Z', when: 'Dec 22, 6:51 AM', label: 'app crash: AOT3.exe (nvwgf2umx.dll)' },
    { at: '2026-12-21T10:00:00.000Z', when: 'Dec 21, 10:00 AM', label: 'app crash: AOT3.exe (nvwgf2umx.dll)' },
  ]);
  const report = buildStabilityReport({ crashXml: CRASH_XML, errorXml: ERROR_XML, appXml: APP_XML }, UTC);
  assert.equal(report.apps.total, 3);
  assert.equal(report.events.length, 5);
  assert.equal(report.events[0].label, 'app crash: test-common.exe (ntdll.dll)');
  assert.match(report.text, /3 app crashes in the last 7 days · top: AOT3\.exe \(2\), test-common\.exe \(1\)\./);
});

test('the read queries the crash records, the recent errors and the app crashes through wevtutil', async () => {
  const calls = [];
  const report = await readStability({
    options: UTC,
    run: async (args) => {
      calls.push(args);
      if (args[2] === `/q:${CRASH_QUERY}`) return CRASH_XML;
      if (args[2] === `/q:${APP_QUERY}`) return APP_XML;
      return ERROR_XML;
    },
  });
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0], crashArgs());
  assert.deepEqual(calls[1], errorArgs());
  assert.deepEqual(calls[2], appArgs());
  assert.equal(calls[0][0], 'qe');
  assert.equal(calls[0][1], 'System');
  assert.equal(calls[0][3], '/c:50');
  assert.equal(calls[1][3], '/c:200');
  assert.equal(calls[2][1], 'Application');
  assert.equal(calls[2][3], '/c:100');
  assert.match(CRASH_QUERY, /EventID=41 or EventID=6008 or EventID=1001/);
  assert.match(CRASH_QUERY, /2592000000/);
  assert.match(ERROR_QUERY, /Level=1 or Level=2/);
  assert.match(ERROR_QUERY, /604800000/);
  assert.match(APP_QUERY, /EventID=1000/);
  assert.match(APP_QUERY, /604800000/);
  assert.match(wevtutilPath(), /wevtutil\.exe$/i);
  assert.equal(report.restarts.length, 2);
  assert.equal(report.apps.total, 3);
  await assert.rejects(
    () => readStability({ run: async () => { throw new Error('denied'); } }),
    /did not return the stability history/
  );
});

test('the stability card is wired through preload, main, renderer, styles and docs', () => {
  const html = read('renderer', 'index.html');
  const app = read('renderer', 'app.js');
  const preload = read('preload.js');
  const main = read('main.js');
  const css = read('renderer', 'redesign.css');
  assert.ok(html.includes('id="stabilityCard"'));
  assert.ok(html.includes('id="stabilityLoad"'));
  assert.ok(html.includes('id="stabilityCopy"'));
  assert.ok(html.includes('id="stabilityList"'));
  assert.ok(app.includes("els.stabilityLoad = $('#stabilityLoad')"));
  assert.ok(app.includes('api.getStability'));
  assert.ok(app.includes('wireStability();'));
  assert.ok(preload.includes("getStability: () => invoke('system:stability')"));
  assert.ok(main.includes("const { readStability } = require('./src/stability-report');"));
  assert.ok(main.includes("handle('system:stability'"));
  assert.match(css, /\.stability-list\s*\{/);
  assert.match(css, /\.score-card > \.stability-card,[\s\S]*?grid-column:\s*1 \/ -1;/);
});
