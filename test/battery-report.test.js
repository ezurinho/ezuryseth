'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { parseBatteryReportXml, readBatteryReport } = require('../src/battery-report');
const fixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'battery-report.xml'), 'utf8');

test('parses real capacity and the daily history from the Windows XML', () => {
  const report = parseBatteryReportXml(fixture);
  assert.equal(report.available, true);
  assert.equal(report.designCapacity, 50000);
  assert.equal(report.fullChargeCapacity, 45500);
  assert.equal(report.cycles, 210);
  assert.equal(report.health, 91);
  assert.equal(report.history.length, 3);
  assert.deepEqual(report.history.map((entry) => entry.date), [
    '2026-12-11', '2026-12-12', '2026-12-13',
  ]);
  assert.equal(report.history[0].health, 92.2);
  assert.equal(report.history[2].health, 91);
  assert.equal(report.detail, '3 daily capacity readings.');
});

test('drops duplicate days and keeps the report in date order', () => {
  const duplicate = fixture.replace(
    'LocalStartDate="2026-12-13T00:00:00"',
    'LocalStartDate="2026-12-12T00:00:00"'
  );
  const report = parseBatteryReportXml(duplicate);
  assert.equal(report.history.length, 2);
});

test('a report without a battery or capacity is rejected with a cause', () => {
  assert.throws(
    () => parseBatteryReportXml('<BatteryReport><Batteries></Batteries></BatteryReport>'),
    /no installed battery/
  );
  assert.throws(
    () => parseBatteryReportXml('<BatteryReport><Batteries><Battery><DesignCapacity>0</DesignCapacity></Battery></Batteries></BatteryReport>'),
    /no usable capacity/
  );
  assert.throws(() => parseBatteryReportXml('<html></html>'), /battery report/);
});

test('a non-Windows host does not start powercfg', async () => {
  let called = false;
  const report = await readBatteryReport({
    platform: 'linux',
    execFileImpl: () => { called = true; },
  });
  assert.equal(called, false);
  assert.equal(report.available, false);
  assert.equal(report.error, false);
  assert.match(report.detail, /Windows/);
});

test('runs powercfg with an XML output file and removes the file', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-battery-test-'));
  let output = '';
  let command = '';
  try {
    const report = await readBatteryReport({
      platform: 'win32',
      tmpdir: dir,
      execFileImpl: (name, args, _options, callback) => {
        command = name;
        output = args[2];
        fs.writeFileSync(output, fixture);
        callback(null, '', '');
      },
    });
    assert.equal(command, 'powercfg');
    assert.match(output, /ezuryseth-battery-/);
    assert.equal(report.available, true);
    assert.equal(report.history.length, 3);
    assert.equal(fs.existsSync(output), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('turns a timed out process into a visible error and removes the file', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-battery-test-'));
  try {
    const report = await readBatteryReport({
      platform: 'win32',
      tmpdir: dir,
      execFileImpl: (_name, _args, _options, callback) => {
        const error = new Error('killed');
        error.killed = true;
        callback(error, '', '');
      },
    });
    assert.equal(report.available, false);
    assert.equal(report.error, true);
    assert.match(report.detail, /timed out/);
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a bad report becomes a visible error, not a crash', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-battery-test-'));
  try {
    const report = await readBatteryReport({
      platform: 'win32',
      tmpdir: dir,
      execFileImpl: (_name, args, _options, callback) => {
        fs.writeFileSync(args[2], '<BatteryReport><Batteries></Batteries></BatteryReport>');
        callback(null, '', '');
      },
    });
    assert.equal(report.available, false);
    assert.equal(report.error, true);
    assert.match(report.detail, /no installed battery/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
