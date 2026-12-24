'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  POWERCFG_TIMEOUT_MS,
  DISPLAY_OFF_GUID,
  DISK_OFF_GUID,
  CPU_MAX_GUID,
  CPU_MIN_GUID,
  USB_SUSPEND_GUID,
  PCIE_ASPM_GUID,
  KNOWN_PLANS,
  classifyPlan,
  parseScheme,
  buildPowerReport,
  powerText,
  readPowerCheck,
} = require('../src/power-check');

const POWER_REAL = [
  'Power Scheme GUID: de58d1d7-a8d5-4de4-97a5-0e34835e1600  (Ultimate Performance)',
  '    Power Setting GUID: 6738e2c4-e8a5-4a42-b16a-e040e769756e  (Turn off hard disk after)',
  '      GUID Alias: DISKIDLE',
  '      Minimum Possible Setting: 0x00000000',
  '      Maximum Possible Setting: 0xffffffff',
  '      Possible Settings increment: 0x00000001',
  '      Possible Settings units: Seconds',
  '    Current AC Power Setting Index: 0x00000000',
  '    Current DC Power Setting Index: 0x00000000',
  '',
  '    Power Setting GUID: 48e6b7a6-50f5-4782-a5d4-53bb8f07e226  (USB selective suspend setting)',
  '      Possible Setting Index: 000',
  '      Possible Setting Friendly Name: Disabled',
  '      Possible Setting Index: 001',
  '      Possible Setting Friendly Name: Enabled',
  '    Current AC Power Setting Index: 0x00000000',
  '    Current DC Power Setting Index: 0x00000001',
  '',
  '    Power Setting GUID: ee12f906-d277-404b-b6da-e5fa1a576df5  (Link State Power Management)',
  '      GUID Alias: ASPM',
  '      Possible Setting Index: 000',
  '      Possible Setting Friendly Name: Off',
  '      Possible Setting Index: 001',
  '      Possible Setting Friendly Name: Moderate power savings',
  '      Possible Setting Index: 002',
  '      Possible Setting Friendly Name: Maximum power savings',
  '    Current AC Power Setting Index: 0x00000000',
  '    Current DC Power Setting Index: 0x00000002',
  '',
  '    Power Setting GUID: 893dee8e-2bef-41e0-89c6-b55d0929964c  (Minimum processor state)',
  '      GUID Alias: PROCTHROTTLEMIN',
  '      Minimum Possible Setting: 0x00000000',
  '      Maximum Possible Setting: 0x00000064',
  '      Possible Settings increment: 0x00000001',
  '      Possible Settings units: %',
  '    Current AC Power Setting Index: 0x00000064',
  '    Current DC Power Setting Index: 0x00000005',
  '',
  '    Power Setting GUID: bc5038f7-23e0-4960-96da-33abaf5935ec  (Maximum processor state)',
  '      GUID Alias: PROCTHROTTLEMAX',
  '      Minimum Possible Setting: 0x00000000',
  '      Maximum Possible Setting: 0x00000064',
  '      Possible Settings increment: 0x00000001',
  '      Possible Settings units: %',
  '    Current AC Power Setting Index: 0x00000064',
  '    Current DC Power Setting Index: 0x00000064',
  '',
  '    Power Setting GUID: 3c0bc021-c8a8-4e07-a973-6b14cbcb2b7e  (Turn off display after)',
  '      GUID Alias: VIDEOIDLE',
  '      Minimum Possible Setting: 0x00000000',
  '      Maximum Possible Setting: 0xffffffff',
  '      Possible Settings increment: 0x00000001',
  '      Possible Settings units: Seconds',
  '    Current AC Power Setting Index: 0x00000000',
  '    Current DC Power Setting Index: 0x00000000',
].join('\r\n');

function block(guid, ac, dc) {
  return [
    `    Power Setting GUID: ${guid}  (setting)`,
    `    Current AC Power Setting Index: 0x${ac.toString(16).padStart(8, '0')}`,
    `    Current DC Power Setting Index: 0x${dc.toString(16).padStart(8, '0')}`,
  ].join('\r\n');
}

function scheme(guid, name) {
  return `Power Scheme GUID: ${guid}  (${name})`;
}

function fixture(schemeLine, values) {
  const parts = [schemeLine];
  if (values.displayOff) parts.push(block(DISPLAY_OFF_GUID, values.displayOff[0], values.displayOff[1]));
  if (values.diskOff) parts.push(block(DISK_OFF_GUID, values.diskOff[0], values.diskOff[1]));
  if (values.cpuMax) parts.push(block(CPU_MAX_GUID, values.cpuMax[0], values.cpuMax[1]));
  if (values.cpuMin) parts.push(block(CPU_MIN_GUID, values.cpuMin[0], values.cpuMin[1]));
  if (values.usbSuspend) parts.push(block(USB_SUSPEND_GUID, values.usbSuspend[0], values.usbSuspend[1]));
  if (values.pcieLink) parts.push(block(PCIE_ASPM_GUID, values.pcieLink[0], values.pcieLink[1]));
  return parts.join('\r\n');
}

const BALANCED_GUID = '381b4222-f694-41f0-9685-ff5bb260df2e';
const PERFORMANCE_GUID = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
const SAVER_GUID = 'a1841308-3541-4fab-bc81-f71556f20b4a';
const ULTIMATE_GUID = 'e9a42b02-d5df-448d-aa00-03f14749eb61';

const POWER_BALANCED = fixture(scheme(BALANCED_GUID, 'Balanced'), {
  displayOff: [600, 300],
  diskOff: [1200, 600],
  cpuMax: [100, 100],
  cpuMin: [5, 5],
  usbSuspend: [1, 1],
  pcieLink: [1, 2],
});

const POWER_CAPPED = fixture(scheme(BALANCED_GUID, 'Balanced'), {
  displayOff: [600, 300],
  diskOff: [1200, 600],
  cpuMax: [80, 60],
  cpuMin: [5, 5],
  usbSuspend: [1, 1],
  pcieLink: [0, 0],
});

const POWER_SAVER = fixture(scheme(SAVER_GUID, 'Power saver'), {
  displayOff: [300, 120],
  diskOff: [600, 300],
  cpuMax: [100, 100],
  cpuMin: [5, 5],
  usbSuspend: [1, 1],
  pcieLink: [0, 2],
});

const POWER_CUSTOM = fixture(scheme('11111111-2222-3333-4444-555555555555', 'My Plan (home)'), {
  displayOff: [900, 600],
  diskOff: [0, 0],
  cpuMax: [100, 100],
  cpuMin: [0, 0],
  usbSuspend: [0, 0],
  pcieLink: [0, 0],
});

const POWER_UNKNOWN = scheme('11111111-2222-3333-4444-555555555555', 'Mystery Plan');

function reportFrom(stdout) {
  const plan = parseScheme(stdout);
  const settings = {};
  const blocks = stdout.split(/Power Setting GUID:\s*/i).slice(1);
  for (const part of blocks) {
    const guid = (part.match(/^([0-9a-f-]{36})/i) || [])[1];
    if (!guid) continue;
    const ac = part.match(/Current AC Power Setting Index:\s*0x([0-9a-f]+)/i);
    const dc = part.match(/Current DC Power Setting Index:\s*0x([0-9a-f]+)/i);
    if (!ac || !dc) continue;
    settings[guid.toLowerCase()] = { ac: Number.parseInt(ac[1], 16), dc: Number.parseInt(dc[1], 16) };
  }
  return buildPowerReport({
    plan,
    displayOff: settings[DISPLAY_OFF_GUID] || null,
    diskOff: settings[DISK_OFF_GUID] || null,
    cpuMax: settings[CPU_MAX_GUID] || null,
    cpuMin: settings[CPU_MIN_GUID] || null,
    usbSuspend: settings[USB_SUSPEND_GUID] || null,
    pcieLink: settings[PCIE_ASPM_GUID] || null,
  });
}

test('classifyPlan reads the known GUIDs and the plan names', () => {
  assert.equal(classifyPlan(BALANCED_GUID, 'Balanced'), 'balanced');
  assert.equal(classifyPlan(PERFORMANCE_GUID, 'High performance'), 'performance');
  assert.equal(classifyPlan(SAVER_GUID, 'Power saver'), 'saver');
  assert.equal(classifyPlan(ULTIMATE_GUID, 'Ultimate Performance'), 'ultimate');
  assert.equal(classifyPlan('de58d1d7-a8d5-4de4-97a5-0e34835e1600', 'Ultimate Performance'), 'ultimate');
  assert.equal(classifyPlan('11111111-2222-3333-4444-555555555555', 'High performance'), 'performance');
  assert.equal(classifyPlan('11111111-2222-3333-4444-555555555555', 'Power saver'), 'saver');
  assert.equal(classifyPlan('11111111-2222-3333-4444-555555555555', 'Balanced'), 'balanced');
  assert.equal(classifyPlan('11111111-2222-3333-4444-555555555555', 'My Plan'), 'custom');
  assert.equal(classifyPlan('', ''), 'custom');
  assert.equal(KNOWN_PLANS[BALANCED_GUID], 'balanced');
  assert.equal(POWERCFG_TIMEOUT_MS, 2500);
});

test('parseScheme reads the real PC line, a name with parentheses and junk', () => {
  const real = parseScheme(POWER_REAL);
  assert.equal(real.guid, 'de58d1d7-a8d5-4de4-97a5-0e34835e1600');
  assert.equal(real.name, 'Ultimate Performance');
  assert.equal(real.kind, 'ultimate');

  const custom = parseScheme(POWER_CUSTOM);
  assert.equal(custom.name, 'My Plan (home)');
  assert.equal(custom.kind, 'custom');

  assert.equal(parseScheme(''), null);
  assert.equal(parseScheme('junk line'), null);
  assert.equal(parseScheme('Power Scheme GUID: not-a-guid  (Balanced)'), null);
});

test('the real PC shape reads warn with the ultimate plan and the display never off', () => {
  const report = reportFrom(POWER_REAL);
  assert.equal(report.summary, 'power plan ultimate performance · display off never · cpu max 100% · usb suspend off.');
  assert.equal(report.detail, 'read from the Windows power settings · read-only. nothing is changed.');
  assert.equal(report.tone, 'warn');
  assert.deepEqual(report.stats, { plan: 'ultimate performance', displayOff: 'never', cpuMax: '100%', usbSuspend: 'off', status: 'check' });
  assert.equal(report.rows.length, 7);
  assert.deepEqual(report.rows.map((row) => row.id), ['plan', 'displayoff', 'diskoff', 'cpumax', 'cpumin', 'usb', 'pcie']);
  assert.equal(report.rows[0].detail, 'ultimate performance is the active power plan.');
  assert.equal(report.rows[0].state, 'ultimate performance');
  assert.equal(report.rows[1].detail, 'the screen never turns off by itself.');
  assert.equal(report.rows[1].state, 'never');
  assert.equal(report.rows[1].warn, true);
  assert.equal(report.rows[2].detail, 'the hard disk never turns off by itself.');
  assert.equal(report.rows[2].state, 'never');
  assert.equal(report.rows[2].warn, false);
  assert.equal(report.rows[3].detail, 'the cpu can use up to 100% on ac and battery.');
  assert.equal(report.rows[3].state, '100%');
  assert.equal(report.rows[4].detail, 'the cpu stays at 100% on ac · it never slows down.');
  assert.equal(report.rows[4].state, '100%');
  assert.equal(report.rows[4].warn, true);
  assert.equal(report.rows[5].detail, 'usb devices stay awake on ac and can sleep on battery.');
  assert.equal(report.rows[5].state, 'off');
  assert.equal(report.rows[6].detail, 'pcie link power management is off on ac and maximum on battery.');
  assert.equal(report.rows[6].state, 'off');
  assert.match(report.text, /^Ezuryseth power\npower plan ultimate performance · display off never · cpu max 100% · usb suspend off\./);
});

test('a balanced laptop reads calm with timeouts on ac and battery', () => {
  const report = reportFrom(POWER_BALANCED);
  assert.equal(report.summary, 'power plan balanced · display off 10 min · cpu max 100% · usb suspend on.');
  assert.equal(report.tone, 'ok');
  assert.equal(report.stats.status, 'clean');
  assert.equal(report.rows[0].detail, 'balanced is the active power plan · windows balances speed and power.');
  assert.equal(report.rows[1].detail, 'the screen turns off after 10 min on ac and 5 min on battery.');
  assert.equal(report.rows[1].state, '10 min');
  assert.equal(report.rows[2].detail, 'the hard disk turns off after 20 min on ac and 10 min on battery.');
  assert.equal(report.rows[2].state, '20 min');
  assert.equal(report.rows[3].detail, 'the cpu can use up to 100% on ac and battery.');
  assert.equal(report.rows[4].detail, 'the cpu stays at 5% or more.');
  assert.equal(report.rows[5].detail, 'usb devices can sleep to save power.');
  assert.equal(report.rows[5].state, 'on');
  assert.equal(report.rows[6].detail, 'pcie link power management is moderate on ac and maximum on battery.');
  assert.equal(report.rows[6].state, 'moderate');
  assert.equal(report.rows.some((row) => row.warn), false);
});

test('a capped cpu turns the card amber', () => {
  const report = reportFrom(POWER_CAPPED);
  assert.equal(report.summary, 'power plan balanced · display off 10 min · cpu max 80% · usb suspend on.');
  assert.equal(report.tone, 'warn');
  assert.equal(report.stats.cpuMax, '80%');
  assert.equal(report.stats.status, 'check');
  assert.equal(report.rows[3].detail, 'the cpu is capped at 80% on ac and 60% on battery.');
  assert.equal(report.rows[3].state, '80%');
  assert.equal(report.rows[3].warn, true);
  assert.equal(report.rows[6].detail, 'pcie link power management is off.');
  assert.equal(report.rows[6].state, 'off');
});

test('a power saver plan turns the card amber', () => {
  const report = reportFrom(POWER_SAVER);
  assert.equal(report.summary, 'power plan power saver · display off 5 min · cpu max 100% · usb suspend on.');
  assert.equal(report.tone, 'warn');
  assert.equal(report.stats.plan, 'power saver');
  assert.equal(report.rows[0].detail, 'power saver is the active power plan · windows caps the cpu to save power.');
  assert.equal(report.rows[0].state, 'power saver');
  assert.equal(report.rows[0].warn, true);
  assert.equal(report.rows[1].detail, 'the screen turns off after 5 min on ac and 2 min on battery.');
  assert.equal(report.rows[2].detail, 'the hard disk turns off after 10 min on ac and 5 min on battery.');
});

test('a custom plan reads plainly with its name', () => {
  const report = reportFrom(POWER_CUSTOM);
  assert.equal(report.summary, 'power plan custom · display off 15 min · cpu max 100% · usb suspend off.');
  assert.equal(report.tone, 'ok');
  assert.equal(report.stats.plan, 'custom');
  assert.equal(report.rows[0].detail, 'a custom power plan is active: My Plan (home).');
  assert.equal(report.rows[0].state, 'custom');
  assert.equal(report.rows[1].detail, 'the screen turns off after 15 min on ac and 10 min on battery.');
  assert.equal(report.rows[2].detail, 'the hard disk never turns off by itself.');
  assert.equal(report.rows[4].detail, 'the cpu stays at 0% or more.');
  assert.equal(report.rows[5].detail, 'usb devices stay awake.');
  assert.equal(report.rows[5].state, 'off');
});

test('unknown values read plainly and stay calm', () => {
  const report = reportFrom(POWER_UNKNOWN);
  assert.equal(report.summary, 'power plan custom · display off unknown · cpu max unknown · usb suspend unknown.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { plan: 'custom', displayOff: 'unknown', cpuMax: 'unknown', usbSuspend: 'unknown', status: 'clean' });
  assert.equal(report.rows[1].detail, 'the screen timeout could not be read.');
  assert.equal(report.rows[2].detail, 'the hard disk timeout could not be read.');
  assert.equal(report.rows[3].detail, 'the maximum processor state could not be read.');
  assert.equal(report.rows[4].detail, 'the minimum processor state could not be read.');
  assert.equal(report.rows[5].detail, 'the usb selective suspend setting could not be read.');
  assert.equal(report.rows[6].detail, 'the pcie link power setting could not be read.');
  assert.equal(report.rows.every((row) => row.state === 'unknown' || row.id === 'plan'), true);
  assert.equal(report.rows.some((row) => row.warn), false);
});

test('timeout rows read never, ac only, battery only and equal values', () => {
  const acOnly = buildPowerReport({ plan: { kind: 'balanced', name: 'Balanced' }, displayOff: { ac: 600, dc: 0 }, diskOff: { ac: 0, dc: 300 } });
  assert.equal(acOnly.rows[1].detail, 'the screen turns off after 10 min on ac and never on battery.');
  assert.equal(acOnly.rows[1].state, '10 min');
  assert.equal(acOnly.rows[1].warn, false);
  assert.equal(acOnly.rows[2].detail, 'the hard disk never turns off on ac and turns off after 5 min on battery.');
  assert.equal(acOnly.rows[2].state, 'never');
  assert.equal(acOnly.rows[2].warn, false);

  const neverAc = buildPowerReport({ plan: { kind: 'balanced', name: 'Balanced' }, displayOff: { ac: 0, dc: 300 } });
  assert.equal(neverAc.rows[1].detail, 'the screen never turns off on ac and turns off after 5 min on battery.');
  assert.equal(neverAc.rows[1].state, 'never');
  assert.equal(neverAc.rows[1].warn, true);
  assert.equal(neverAc.tone, 'warn');

  const equal = buildPowerReport({ plan: { kind: 'balanced', name: 'Balanced' }, displayOff: { ac: 600, dc: 600 }, diskOff: { ac: 1200, dc: 1200 } });
  assert.equal(equal.rows[1].detail, 'the screen turns off after 10 min.');
  assert.equal(equal.rows[2].detail, 'the hard disk turns off after 20 min.');
  assert.equal(equal.tone, 'ok');
});

test('usb suspend and pcie link read both sides', () => {
  const usbOn = buildPowerReport({ plan: { kind: 'balanced', name: 'Balanced' }, usbSuspend: { ac: 1, dc: 0 } });
  assert.equal(usbOn.rows[5].detail, 'usb devices can sleep on ac and stay awake on battery.');
  assert.equal(usbOn.rows[5].state, 'on');
  const usbOff = buildPowerReport({ plan: { kind: 'balanced', name: 'Balanced' }, usbSuspend: { ac: 0, dc: 1 } });
  assert.equal(usbOff.rows[5].detail, 'usb devices stay awake on ac and can sleep on battery.');
  assert.equal(usbOff.rows[5].state, 'off');
  const usbBad = buildPowerReport({ plan: { kind: 'balanced', name: 'Balanced' }, usbSuspend: { ac: 7, dc: 1 } });
  assert.equal(usbBad.rows[5].state, 'unknown');
  assert.equal(usbBad.rows[5].detail, 'the usb selective suspend setting could not be read.');

  const pcieEqual = buildPowerReport({ plan: { kind: 'balanced', name: 'Balanced' }, pcieLink: { ac: 2, dc: 2 } });
  assert.equal(pcieEqual.rows[6].detail, 'pcie link power management is maximum.');
  assert.equal(pcieEqual.rows[6].state, 'maximum');
  const pcieBad = buildPowerReport({ plan: { kind: 'balanced', name: 'Balanced' }, pcieLink: { ac: 9, dc: 0 } });
  assert.equal(pcieBad.rows[6].state, 'unknown');
  assert.equal(pcieBad.rows[6].detail, 'the pcie link power setting could not be read.');
});

test('powerText lists one plain line per row', () => {
  const report = reportFrom(POWER_BALANCED);
  const lines = powerText(report).split('\n');
  assert.equal(lines[0], 'Ezuryseth power');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines.length, 3 + report.rows.length);
  assert.equal(lines[3], 'power plan · balanced is the active power plan · windows balances speed and power. · balanced');
});

test('readPowerCheck runs the runner once and names the failing and non-Windows paths', async () => {
  let calls = 0;
  const real = await readPowerCheck({ platform: 'win32', runQuery: async () => { calls += 1; return POWER_REAL; } });
  assert.equal(calls, 1);
  assert.equal(real.summary, 'power plan ultimate performance · display off never · cpu max 100% · usb suspend off.');
  assert.equal(real.tone, 'warn');

  const balanced = await readPowerCheck({ platform: 'win32', runQuery: async () => POWER_BALANCED });
  assert.equal(balanced.tone, 'ok');
  assert.equal(balanced.stats.plan, 'balanced');

  await assert.rejects(() => readPowerCheck({ platform: 'win32', runQuery: async () => { throw new Error('boom'); } }), /Windows did not return the power settings\./);
  await assert.rejects(() => readPowerCheck({ platform: 'win32', runQuery: async () => 'junk' }), /Windows did not return the power settings\./);

  const other = await readPowerCheck({ platform: 'linux', runQuery: async () => POWER_REAL });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.deepEqual(other.stats, { plan: '—', displayOff: '—', cpuMax: '—', usbSuspend: '—', status: '—' });
  assert.equal(other.rows.length, 0);
});
