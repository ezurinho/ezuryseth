'use strict';

// Save battery report is a real download of one plain-text file: charge,
// health, cycles, runway estimate and the capacity history summary. The text
// functions run from app.js in a VM, like the cleanup report test does.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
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

function batterySandbox() {
  const sandbox = {};
  const names = ['formatBatteryMinutes', 'batteryRunway', 'batteryHistoryModel', 'batteryReportText'];
  vm.runInNewContext(
    `${names.map(functionSource).join('\n')}\nthis.batteryReportText = batteryReportText;`,
    sandbox
  );
  return sandbox;
}

test('batteryReportText writes battery, runway and capacity history with no paths', () => {
  const sandbox = batterySandbox();
  const text = sandbox.batteryReportText({
    version: '1.40.3',
    generatedAt: '2026-12-15T10:00:00.000Z',
    battery: {
      available: true,
      state: 'On battery',
      percent: 82,
      health: 90,
      cycles: 120,
      minutes: 130,
    },
    capacity: {
      available: true,
      health: 91,
      history: [
        { date: '2026-12-11', health: 92.2 },
        { date: '2026-12-12', health: 91.6 },
        { date: '2026-12-13', health: 91 },
      ],
    },
  });
  assert.match(text, /^Ezuryseth battery report\nVersion: 1\.40\.3\nGenerated: 2026-12-15T10:00:00\.000Z/);
  assert.match(text, /Battery\nState: On battery/);
  assert.match(text, /Charge: 82%/);
  assert.match(text, /Health: 90%/);
  assert.match(text, /Cycles: 120/);
  assert.match(text, /Time left: 2 h 10 min/);
  assert.match(text, /Runway: about 120 cycles to 80% \(90% health, 10% wear, 120 cycles\)/);
  assert.match(text, /Capacity history\n3 daily readings from 2026-12-11 to 2026-12-13\. Health 92\.2% to 91% \(down 1\.2 points\)\./);
  assert.doesNotMatch(text, /C:\\|Users\\/i);
});

test('batteryReportText says what is missing instead of inventing data', () => {
  const sandbox = batterySandbox();
  const text = sandbox.batteryReportText({ version: '1.40.3' });
  assert.match(text, /State: Battery data unavailable/);
  assert.match(text, /Detail: Windows did not return battery data\./);
  assert.match(text, /No Windows battery report read yet\./);

  const noCapacity = sandbox.batteryReportText({
    version: '1.40.3',
    battery: { available: true, state: 'AC power', health: 100, cycles: 0, minutes: 0 },
    capacity: { available: false, state: 'Battery report unavailable', detail: 'No battery on this PC.' },
  });
  assert.match(noCapacity, /Time left: not reported/);
  assert.match(noCapacity, /Runway: cycle count not reported \(100% health\)/);
  assert.match(noCapacity, /No battery on this PC\./);
});

test('the page has the save button and the app wires the download', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8');
  assert.match(html, /id="batteryHistorySave" type="button" disabled>Save report</);
  assert.match(html, /class="battery-report-actions"/);
  assert.match(source, /els\.batteryHistorySave\?\.addEventListener\('click', downloadBatteryReport\)/);
  assert.match(source, /ezuryseth-battery-\$\{now\.toISOString\(\)\.slice\(0, 10\)\}\.txt/);
});
