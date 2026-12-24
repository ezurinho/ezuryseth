'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  SERVICES_TIMEOUT_MS,
  SERVICES,
  parseServicesJson,
  normalizeStatus,
  normalizeStart,
  buildServicesReport,
  servicesText,
  readServicesCheck,
} = require('../src/services-check');

const REAL = [
  { name: 'wuauserv', status: 'Stopped', start: 'Automatic' },
  { name: 'BITS', status: 'Running', start: 'Automatic' },
  { name: 'DoSvc', status: 'Running', start: 'Manual' },
  { name: 'Spooler', status: 'Stopped', start: 'Manual' },
  { name: 'WSearch', status: 'Stopped', start: 'Disabled' },
  { name: 'SysMain', status: 'Stopped', start: 'Disabled' },
  { name: 'Audiosrv', status: 'Running', start: 'Automatic' },
  { name: 'W32Time', status: 'Stopped', start: 'Manual' },
  { name: 'Dnscache', status: 'Running', start: 'Automatic' },
  { name: 'mpssvc', status: 'Running', start: 'Automatic' },
  { name: 'EventLog', status: 'Running', start: 'Automatic' },
  { name: 'DiagTrack', status: 'Stopped', start: 'Disabled' },
];

const REAL_JSON = JSON.stringify(REAL);

function withEntry(name, patch) {
  return REAL.map((entry) => (entry.name === name ? { ...entry, ...patch } : entry));
}

test('normalizeStatus and normalizeStart read the Windows names and junk', () => {
  assert.equal(normalizeStatus('Running'), 'running');
  assert.equal(normalizeStatus('Stopped'), 'stopped');
  assert.equal(normalizeStatus('Paused'), 'paused');
  assert.equal(normalizeStatus('StartPending'), 'pending');
  assert.equal(normalizeStatus('StopPending'), 'pending');
  assert.equal(normalizeStatus('missing'), 'missing');
  assert.equal(normalizeStatus('weird'), 'unknown');
  assert.equal(normalizeStatus(''), 'unknown');
  assert.equal(normalizeStart('Automatic'), 'automatic');
  assert.equal(normalizeStart('Manual'), 'manual');
  assert.equal(normalizeStart('Disabled'), 'disabled');
  assert.equal(normalizeStart('Boot'), 'automatic');
  assert.equal(normalizeStart('System'), 'automatic');
  assert.equal(normalizeStart('weird'), 'unknown');
  assert.equal(SERVICES_TIMEOUT_MS, 15000);
  assert.equal(SERVICES.length, 12);
});

test('parseServicesJson reads an array, a single object and rejects junk', () => {
  assert.equal(parseServicesJson(REAL_JSON).length, 12);
  assert.deepEqual(parseServicesJson('{"name":"BITS","status":"Running","start":"Automatic"}'), [{ name: 'BITS', status: 'Running', start: 'Automatic' }]);
  assert.equal(parseServicesJson(''), null);
  assert.equal(parseServicesJson('junk'), null);
  assert.equal(parseServicesJson('[1,2]'), null);
  assert.equal(parseServicesJson('[]'), null);
  assert.equal(parseServicesJson('null'), null);
});

test('the real PC shape reads calm with 6 running, 3 stopped and 3 disabled', () => {
  const report = buildServicesReport({ services: REAL });
  assert.equal(report.summary, '6 running · 3 stopped · 3 disabled.');
  assert.equal(report.detail, 'read from the Windows services · read-only. nothing is changed.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { running: '6', stopped: '3', disabled: '3', automatic: '6', status: 'clean' });
  assert.equal(report.rows.length, 12);
  assert.deepEqual(report.rows.map((row) => row.id), ['update', 'bits', 'delivery', 'spooler', 'search', 'sysmain', 'audio', 'time', 'dns', 'firewall', 'eventlog', 'telemetry']);
  assert.equal(report.rows[0].detail, 'stopped · starts automatically. keeps windows and defender up to date.');
  assert.equal(report.rows[0].state, 'stopped');
  assert.equal(report.rows[0].warn, false);
  assert.equal(report.rows[1].detail, 'running · starts automatically. downloads updates in the background.');
  assert.equal(report.rows[1].state, 'running');
  assert.equal(report.rows[2].detail, 'running · starts on demand. shares update files with other pcs.');
  assert.equal(report.rows[3].detail, 'stopped · starts on demand. sends print jobs to your printers.');
  assert.equal(report.rows[4].detail, 'disabled · does not start. indexes files for search.');
  assert.equal(report.rows[4].state, 'disabled');
  assert.equal(report.rows[4].warn, false);
  assert.equal(report.rows[5].detail, 'disabled · does not start. preloads apps into memory.');
  assert.equal(report.rows[6].detail, 'running · starts automatically. plays sound on this pc.');
  assert.equal(report.rows[7].detail, 'stopped · starts on demand. keeps the clock in sync.');
  assert.equal(report.rows[8].detail, 'running · starts automatically. looks up web addresses.');
  assert.equal(report.rows[9].detail, 'running · starts automatically. blocks unwanted network traffic.');
  assert.equal(report.rows[10].detail, 'running · starts automatically. records system events.');
  assert.equal(report.rows[11].detail, 'disabled · does not start. sends usage data to microsoft.');
  assert.equal(report.rows.some((row) => row.warn), false);
  assert.match(report.text, /^Ezuryseth services\n6 running · 3 stopped · 3 disabled\./);
});

test('a clean PC shape reads calm with every service running', () => {
  const clean = SERVICES.map((definition) => ({ name: definition.name, status: 'Running', start: 'Automatic' }));
  const report = buildServicesReport({ services: clean });
  assert.equal(report.summary, '12 running · 0 stopped · 0 disabled.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { running: '12', stopped: '0', disabled: '0', automatic: '12', status: 'clean' });
  assert.equal(report.rows.every((row) => row.state === 'running' && row.warn === false), true);
});

test('a stopped core service turns the card amber', () => {
  const report = buildServicesReport({ services: withEntry('mpssvc', { status: 'Stopped' }) });
  assert.equal(report.summary, '5 running · 4 stopped · 3 disabled.');
  assert.equal(report.tone, 'warn');
  assert.equal(report.stats.status, 'check');
  assert.equal(report.rows[9].detail, 'stopped · starts automatically. blocks unwanted network traffic.');
  assert.equal(report.rows[9].state, 'stopped');
  assert.equal(report.rows[9].warn, true);

  const audio = buildServicesReport({ services: withEntry('Audiosrv', { status: 'Stopped', start: 'Disabled' }) });
  assert.equal(audio.tone, 'warn');
  assert.equal(audio.rows[6].detail, 'disabled · does not start. plays sound on this pc.');
  assert.equal(audio.rows[6].state, 'disabled');
  assert.equal(audio.rows[6].warn, true);
  assert.equal(audio.summary, '5 running · 3 stopped · 4 disabled.');
});

test('a disabled on-demand service turns the card amber and optional services stay calm', () => {
  const spooler = buildServicesReport({ services: withEntry('Spooler', { status: 'Stopped', start: 'Disabled' }) });
  assert.equal(spooler.tone, 'warn');
  assert.equal(spooler.rows[3].detail, 'disabled · does not start. sends print jobs to your printers.');
  assert.equal(spooler.rows[3].state, 'disabled');
  assert.equal(spooler.rows[3].warn, true);
  assert.equal(spooler.summary, '6 running · 2 stopped · 4 disabled.');

  const update = buildServicesReport({ services: withEntry('wuauserv', { status: 'Stopped', start: 'Disabled' }) });
  assert.equal(update.tone, 'warn');
  assert.equal(update.rows[0].warn, true);

  const optional = buildServicesReport({ services: withEntry('WSearch', { status: 'Running', start: 'Automatic' }) });
  assert.equal(optional.tone, 'ok');
  assert.equal(optional.rows[4].detail, 'running · starts automatically. indexes files for search.');
  assert.equal(optional.rows[4].warn, false);
});

test('paused and pending services read plainly', () => {
  const paused = buildServicesReport({ services: withEntry('EventLog', { status: 'Paused' }) });
  assert.equal(paused.rows[10].detail, 'paused · starts automatically. records system events.');
  assert.equal(paused.rows[10].state, 'paused');
  assert.equal(paused.rows[10].warn, true);
  assert.equal(paused.summary, '5 running · 4 stopped · 3 disabled.');

  const pending = buildServicesReport({ services: withEntry('BITS', { status: 'StartPending' }) });
  assert.equal(pending.rows[1].detail, 'changing state · starts automatically. downloads updates in the background.');
  assert.equal(pending.rows[1].state, 'pending');
  assert.equal(pending.rows[1].warn, false);
  assert.equal(pending.tone, 'ok');
});

test('a missing service reads not found and stays calm', () => {
  const report = buildServicesReport({ services: REAL.filter((entry) => entry.name !== 'DiagTrack') });
  assert.equal(report.rows[11].detail, 'this service was not found on this pc.');
  assert.equal(report.rows[11].state, 'not found');
  assert.equal(report.rows[11].warn, false);
  assert.equal(report.summary, '6 running · 3 stopped · 2 disabled · 1 not found.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { running: '6', stopped: '3', disabled: '2', automatic: '6', status: 'clean' });
});

test('unknown values read plainly and stay calm', () => {
  const report = buildServicesReport({ services: withEntry('mpssvc', { status: 'weird', start: 'weird' }) });
  assert.equal(report.rows[9].detail, 'state unknown · start type unknown. blocks unwanted network traffic.');
  assert.equal(report.rows[9].state, 'unknown');
  assert.equal(report.rows[9].warn, false);
  assert.equal(report.summary, '5 running · 3 stopped · 3 disabled · 1 unknown.');
  assert.equal(report.tone, 'ok');

  const empty = buildServicesReport({});
  assert.equal(empty.summary, '0 running · 0 stopped · 0 disabled · 12 not found.');
  assert.equal(empty.tone, 'ok');
  assert.equal(empty.rows.every((row) => row.state === 'not found'), true);
});

test('servicesText lists one plain line per row', () => {
  const report = buildServicesReport({ services: REAL });
  const lines = servicesText(report).split('\n');
  assert.equal(lines[0], 'Ezuryseth services');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines.length, 3 + report.rows.length);
  assert.equal(lines[3], 'windows update · stopped · starts automatically. keeps windows and defender up to date. · stopped');
});

test('readServicesCheck runs the script once and names the failing and non-Windows paths', async () => {
  let calls = 0;
  const real = await readServicesCheck({ platform: 'win32', runScript: async () => { calls += 1; return REAL_JSON; } });
  assert.equal(calls, 1);
  assert.equal(real.summary, '6 running · 3 stopped · 3 disabled.');
  assert.equal(real.tone, 'ok');

  const warn = await readServicesCheck({ platform: 'win32', runScript: async () => JSON.stringify(withEntry('mpssvc', { status: 'Stopped' })) });
  assert.equal(warn.tone, 'warn');
  assert.equal(warn.stats.status, 'check');

  await assert.rejects(() => readServicesCheck({ platform: 'win32', runScript: async () => { throw new Error('boom'); } }), /Windows did not return the service status\./);
  await assert.rejects(() => readServicesCheck({ platform: 'win32', runScript: async () => 'junk' }), /Windows did not return the service status\./);

  const other = await readServicesCheck({ platform: 'linux', runScript: async () => REAL_JSON });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.deepEqual(other.stats, { running: '—', stopped: '—', disabled: '—', automatic: '—', status: '—' });
  assert.equal(other.rows.length, 0);
});
