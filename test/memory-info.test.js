'use strict';

// The memory card reads the memory sticks and the slot array through one
// PowerShell call and turns them into plain lines. Every runner is injected,
// so the test never reads the real memory.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MEMORY_SCRIPT,
  ROW_LIMIT,
  formatSize,
  formatSpeed,
  parseMemoryJson,
  parseModules,
  buildMemoryReport,
  memoryText,
  readMemoryInfo,
} = require('../src/memory-info');

const GB = 1024 * 1024 * 1024;

function stick({
  capacity = 8 * GB,
  speed = 3200,
  configured = 3200,
  smbios = 26,
  cim = 0,
  form = 8,
  channel = 'P0 CHANNEL A',
  slot = 'DIMM 0',
  maker = 'Unknown',
  part = 'TEAMGROUP-UD4-3200  ',
} = {}) {
  return {
    Capacity: capacity,
    Speed: speed,
    ConfiguredClockSpeed: configured,
    SMBIOSMemoryType: smbios,
    MemoryType: cim,
    FormFactor: form,
    DeviceLocator: slot,
    BankLabel: channel,
    Manufacturer: maker,
    PartNumber: part,
  };
}

function payload(modules, array = { MemoryDevices: 4, MaxCapacityEx: 134217728 }) {
  return JSON.stringify({ modules, array });
}

const REAL_PC = payload([
  stick({ channel: 'P0 CHANNEL A', slot: 'DIMM 0' }),
  stick({ channel: 'P0 CHANNEL A', slot: 'DIMM 1' }),
  stick({ channel: 'P0 CHANNEL B', slot: 'DIMM 0' }),
  stick({ channel: 'P0 CHANNEL B', slot: 'DIMM 1' }),
]);

test('the PowerShell script reads the sticks and the slot array in one call', () => {
  assert.match(MEMORY_SCRIPT, /Get-CimInstance Win32_PhysicalMemory/);
  assert.match(MEMORY_SCRIPT, /Get-CimInstance Win32_PhysicalMemoryArray/);
  assert.match(MEMORY_SCRIPT, /ConfiguredClockSpeed/);
  assert.match(MEMORY_SCRIPT, /SMBIOSMemoryType/);
  assert.match(MEMORY_SCRIPT, /MemoryDevices/);
  assert.match(MEMORY_SCRIPT, /MaxCapacityEx/);
  assert.match(MEMORY_SCRIPT, /ConvertTo-Json -Compress/);
  assert.equal(ROW_LIMIT, 8);
});

test('parseModules reads the sticks, the channels and the slot array', () => {
  const parsed = parseModules(REAL_PC);
  assert.equal(parsed.rows.length, 4);
  assert.equal(parsed.slotsTotal, 4);
  assert.equal(parsed.maxBytes, 128 * GB);
  assert.deepEqual(parsed.rows[0], {
    capacityBytes: 8 * GB,
    sizeText: '8 GB',
    type: 'DDR4',
    form: 'DIMM',
    ratedSpeed: 3200,
    configuredSpeed: 3200,
    speed: 3200,
    channel: 'P0 CHANNEL A',
    channelKey: 'A',
    slot: 'DIMM 0',
    maker: '',
    part: 'TEAMGROUP-UD4-3200',
  });
  assert.deepEqual(parsed.rows.map((row) => `${row.channelKey}${row.slot}`), ['ADIMM 0', 'ADIMM 1', 'BDIMM 0', 'BDIMM 1']);
  assert.deepEqual(parseModules('').rows, []);
  assert.equal(parseModules('').slotsTotal, 0);
});

test('parseModules drops junk sticks and reads a single object payload', () => {
  const single = JSON.stringify({ modules: stick({ channel: 'Channel A', slot: 'DIMM 0', maker: 'Samsung', part: 'M471A1K43CB1-CRC' }), array: { MemoryDevices: 2, MaxCapacityEx: 67108864 } });
  const parsed = parseModules(single);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].maker, 'Samsung');
  assert.equal(parsed.slotsTotal, 2);
  assert.equal(parsed.maxBytes, 64 * GB);

  const junk = JSON.stringify({ modules: [stick({ capacity: 0 }), null, 'x', stick({ channel: 'Channel A' })], array: null });
  assert.equal(parseModules(junk).rows.length, 1);
  assert.equal(parseModules(junk).slotsTotal, 0);
  assert.deepEqual(parseMemoryJson(''), { modules: [], array: null });
  assert.throws(() => parseMemoryJson('not json'), /invalid memory list/);
});

test('the real PC shape reads as 32 GB in dual channel with 4 of 4 slots used', () => {
  const report = buildMemoryReport(REAL_PC);
  assert.equal(report.tone, 'ok');
  assert.equal(report.total, 4);
  assert.equal(report.totalBytes, 32 * GB);
  assert.equal(report.totalText, '32 GB');
  assert.equal(report.speed, 3200);
  assert.equal(report.speedText, '3200 MT/s');
  assert.equal(report.slow, false);
  assert.equal(report.channels, 2);
  assert.equal(report.channelText, 'dual channel');
  assert.equal(report.sharedChannel, false);
  assert.equal(report.slotsText, '4 of 4');
  assert.equal(report.maxText, '128 GB');
  assert.equal(report.summary, '32 GB of memory · 4 sticks · 3200 MT/s · dual channel · 4 of 4 slots used.');
  assert.equal(report.detail, 'read from the Windows memory records · 4 of 4 slots used · max 128 GB · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { total: '32 GB', sticks: '4', speed: '3200 MT/s', slots: '4 of 4' });
  assert.equal(report.rows.length, 4);
  assert.deepEqual(report.rows[0], {
    title: '8 GB · DDR4 DIMM',
    meta: 'P0 CHANNEL A · DIMM 0 · TEAMGROUP-UD4-3200',
    state: '3200 MT/s',
    speedText: '3200 MT/s',
    slow: false,
    text: '8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL A · DIMM 0 · TEAMGROUP-UD4-3200',
  });
  const lines = report.text.split('\n');
  assert.equal(lines[0], 'Ezuryseth memory');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines[3], '8 GB · DDR4 DIMM · 3200 MT/s · P0 CHANNEL A · DIMM 0 · TEAMGROUP-UD4-3200');
  assert.equal(lines.length, 7);
  assert.equal(memoryText(report), report.text);
});

test('one laptop stick reads single channel and keeps the maker and part', () => {
  const laptop = payload([stick({
    channel: 'Channel A',
    slot: 'DIMM 0',
    speed: 2400,
    configured: 2400,
    form: 12,
    maker: 'Samsung',
    part: 'M471A1K43CB1-CRC',
  })], { MemoryDevices: 2, MaxCapacityEx: 67108864 });
  const report = buildMemoryReport(laptop);
  assert.equal(report.tone, 'ok');
  assert.equal(report.total, 1);
  assert.equal(report.channelText, 'single channel');
  assert.equal(report.sharedChannel, false);
  assert.equal(report.summary, '8 GB of memory · 1 stick · 2400 MT/s · single channel · 1 of 2 slots used.');
  assert.equal(report.detail, 'read from the Windows memory records · 1 of 2 slots used · max 64 GB · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { total: '8 GB', sticks: '1', speed: '2400 MT/s', slots: '1 of 2' });
  assert.equal(report.rows[0].title, '8 GB · DDR4 SODIMM');
  assert.equal(report.rows[0].meta, 'Channel A · DIMM 0 · Samsung M471A1K43CB1-CRC');
  assert.equal(report.rows[0].state, '2400 MT/s');
  assert.equal(report.rows[0].slow, false);
});

test('a stick below its rated speed turns the card amber and names both speeds', () => {
  const slow = payload([
    stick({ channel: 'P0 CHANNEL A', slot: 'DIMM 0', speed: 3200, configured: 2133 }),
    stick({ channel: 'P0 CHANNEL B', slot: 'DIMM 0', speed: 3200, configured: 2133 }),
  ], { MemoryDevices: 4, MaxCapacityEx: 67108864 });
  const report = buildMemoryReport(slow);
  assert.equal(report.tone, 'warn');
  assert.equal(report.slow, true);
  assert.equal(report.speed, 2133);
  assert.equal(report.ratedSpeed, 3200);
  assert.equal(report.summary, '16 GB of memory · 2 sticks · running at 2133 MT/s (rated 3200 MT/s) · dual channel · 2 of 4 slots used.');
  assert.equal(report.detail, 'read from the Windows memory records · running below the rated speed · 2 of 4 slots used · max 64 GB · read-only. nothing is changed.');
  assert.equal(report.rows[0].slow, true);
  assert.equal(report.rows[0].state, '2133 MT/s');
  assert.equal(report.rows[0].text, '8 GB · DDR4 DIMM · 2133 MT/s · P0 CHANNEL A · DIMM 0 · TEAMGROUP-UD4-3200');
});

test('two sticks in one channel turn the card amber and say so', () => {
  const shared = payload([
    stick({ channel: 'P0 CHANNEL A', slot: 'DIMM 0' }),
    stick({ channel: 'P0 CHANNEL A', slot: 'DIMM 1' }),
  ]);
  const report = buildMemoryReport(shared);
  assert.equal(report.tone, 'warn');
  assert.equal(report.channels, 1);
  assert.equal(report.sharedChannel, true);
  assert.equal(report.summary, '16 GB of memory · 2 sticks · 3200 MT/s · single channel · 2 of 4 slots used.');
  assert.equal(report.detail, 'read from the Windows memory records · 2 sticks share one channel · 2 of 4 slots used · max 128 GB · read-only. nothing is changed.');
});

test('missing channel labels and a missing slot array leave those words out', () => {
  const unknown = JSON.stringify({
    modules: [
      stick({ channel: '', slot: 'DIMM 0' }),
      stick({ channel: '', slot: 'DIMM 1' }),
    ],
    array: null,
  });
  const report = buildMemoryReport(unknown);
  assert.equal(report.tone, 'ok');
  assert.equal(report.channels, 0);
  assert.equal(report.channelText, '');
  assert.equal(report.slotsText, '');
  assert.equal(report.maxText, '');
  assert.equal(report.summary, '16 GB of memory · 2 sticks · 3200 MT/s.');
  assert.equal(report.detail, 'read from the Windows memory records · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { total: '16 GB', sticks: '2', speed: '3200 MT/s', slots: '—' });
  assert.equal(report.rows[0].meta, 'DIMM 0 · TEAMGROUP-UD4-3200');
});

test('no sticks read empty with calm stats and a short copy text', () => {
  const report = buildMemoryReport('');
  assert.equal(report.tone, 'ok');
  assert.equal(report.total, 0);
  assert.equal(report.totalText, '');
  assert.deepEqual(report.rows, []);
  assert.equal(report.summary, 'no memory sticks were found.');
  assert.equal(report.detail, 'read from the Windows memory records · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { total: '—', sticks: '—', speed: '—', slots: '—' });
  assert.equal(report.text, 'Ezuryseth memory\nno memory sticks were found.\nread from the Windows memory records · read-only. nothing is changed.');
});

test('the report caps the rows at 8 and keeps the full count', () => {
  const modules = [];
  for (let index = 0; index < 10; index += 1) {
    modules.push(stick({ channel: index % 2 === 0 ? 'P0 CHANNEL A' : 'P0 CHANNEL B', slot: `DIMM ${Math.floor(index / 2)}` }));
  }
  const report = buildMemoryReport(payload(modules, { MemoryDevices: 10, MaxCapacityEx: 134217728 }));
  assert.equal(report.total, 10);
  assert.equal(report.rows.length, 8);
  assert.equal(report.totalText, '80 GB');
  assert.equal(report.summary, '80 GB of memory · 10 sticks · 3200 MT/s · dual channel · 10 of 10 slots used.');
  assert.equal(report.text.split('\n').length, 11);
});

test('DDR5, the MemoryType fallback and unknown types are named plainly', () => {
  const ddr5 = buildMemoryReport(payload([stick({ smbios: 34, cim: 0, form: 12, channel: 'Channel A' })], { MemoryDevices: 2, MaxCapacityEx: 67108864 }));
  assert.equal(ddr5.rows[0].title, '8 GB · DDR5 SODIMM');
  assert.equal(ddr5.summary, '8 GB of memory · 1 stick · 3200 MT/s · single channel · 1 of 2 slots used.');

  const fallback = buildMemoryReport(payload([stick({ smbios: 0, cim: 26, channel: 'Channel A' })]));
  assert.equal(fallback.rows[0].title, '8 GB · DDR4 DIMM');

  const unknown = buildMemoryReport(payload([stick({ smbios: 0, cim: 0, form: 0, channel: 'Channel A' })]));
  assert.equal(unknown.rows[0].title, '8 GB');
  assert.equal(unknown.rows[0].text, '8 GB · 3200 MT/s · Channel A · DIMM 0 · TEAMGROUP-UD4-3200');
});

test('formatSize and formatSpeed keep plain units', () => {
  assert.equal(formatSize(32 * GB), '32 GB');
  assert.equal(formatSize(1.5 * GB), '1.5 GB');
  assert.equal(formatSize(512 * 1024 * 1024), '512 MB');
  assert.equal(formatSize(0), '');
  assert.equal(formatSize('x'), '');
  assert.equal(formatSpeed(3200), '3200 MT/s');
  assert.equal(formatSpeed(0), '');
  assert.equal(formatSpeed('x'), '');
});

test('readMemoryInfo runs the runner once and names the failing and non-Windows paths', async () => {
  let calls = 0;
  const report = await readMemoryInfo({
    platform: 'win32',
    runner: async () => {
      calls += 1;
      return REAL_PC;
    },
  });
  assert.equal(calls, 1);
  assert.equal(report.available, true);
  assert.equal(report.readable, true);
  assert.equal(report.summary, '32 GB of memory · 4 sticks · 3200 MT/s · dual channel · 4 of 4 slots used.');

  const other = await readMemoryInfo({ platform: 'linux', runner: async () => { throw new Error('should not run'); } });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.equal(other.detail, 'Not available on this system.');
  assert.deepEqual(other.rows, []);
  assert.deepEqual(other.stats, { total: '—', sticks: '—', speed: '—', slots: '—' });

  await assert.rejects(
    readMemoryInfo({ platform: 'win32', runner: async () => { throw new Error('access denied'); } }),
    /access denied/
  );
  await assert.rejects(
    readMemoryInfo({ platform: 'win32', runner: async () => 'not json' }),
    /invalid memory list/
  );
});
