'use strict';

// The device card reads present Plug and Play devices through PowerShell and
// lists the ones with a ConfigManagerErrorCode that is not zero. Every runner
// is injected, so the test never touches the real device list.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  DEVICE_QUERY,
  DEVICE_ERROR_MEANINGS,
  deviceErrorMeaning,
  parseDeviceProblems,
  deviceProblemSummary,
  deviceProblemDetail,
  deviceProblemsText,
  buildDeviceReport,
  readDeviceProblems,
} = require('../src/device-problems');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');

const DEVICES_JSON = JSON.stringify([
  {
    Name: 'XBOX Synthetic Gamepad Bus',
    PNPClass: 'HIDClass',
    ConfigManagerErrorCode: 10,
    Status: 'Error',
    PNPDeviceID: 'SWD\\SYNTHETICGAMEPADENUM\\SYNTHETICGAMEPAD0',
  },
  { Name: 'Realtek Audio', PNPClass: 'MEDIA', ConfigManagerErrorCode: 0, Status: 'OK', PNPDeviceID: 'HDAUDIO\\FUNC_01' },
  { Name: 'Old Webcam', PNPClass: 'Camera', ConfigManagerErrorCode: 22, Status: 'Error', PNPDeviceID: 'USB\\VID_1234' },
  { Name: 'Ghost Printer', PNPClass: 'Printer', ConfigManagerErrorCode: 45, Status: 'Unknown', PNPDeviceID: 'USB\\VID_9999', Present: false },
  { Name: 'Wi-Fi Adapter', PNPClass: 'Net', ConfigManagerErrorCode: 28, Status: 'Error', PNPDeviceID: 'PCI\\VEN_8086' },
]);

test('the device parser keeps present devices with a problem and explains each code', () => {
  const parsed = parseDeviceProblems(DEVICES_JSON);
  assert.equal(parsed.total, 4);
  assert.deepEqual(parsed.problems.map((item) => item.name), [
    'Old Webcam',
    'Wi-Fi Adapter',
    'XBOX Synthetic Gamepad Bus',
  ]);
  assert.deepEqual(parsed.problems.map((item) => item.code), [22, 28, 10]);
  assert.equal(parsed.problems[0].meaning, 'This device is disabled.');
  assert.equal(parsed.problems[1].meaning, 'The drivers for this device are not installed.');
  assert.equal(parsed.problems[2].meaning, 'This device cannot start.');
  assert.equal(parsed.problems[2].deviceClass, 'HIDClass');
  assert.equal(parsed.problems[2].status, 'Error');
  assert.equal(parsed.problems[2].id, 'SWD\\SYNTHETICGAMEPADENUM\\SYNTHETICGAMEPAD0');

  const single = parseDeviceProblems(JSON.stringify({
    Name: 'Bluetooth Radio',
    PNPClass: 'Bluetooth',
    ConfigManagerErrorCode: 43,
    Status: 'Error',
  }));
  assert.equal(single.total, 1);
  assert.equal(single.problems[0].meaning, 'Windows has stopped this device because it has reported problems.');

  assert.deepEqual(parseDeviceProblems(''), { total: 0, problems: [] });
  assert.deepEqual(parseDeviceProblems('[]'), { total: 0, problems: [] });
  assert.throws(() => parseDeviceProblems('not json'), /invalid device list/);
  assert.equal(deviceErrorMeaning(99), 'Windows reports problem code 99 for this device.');
  assert.equal(deviceErrorMeaning('junk'), 'Windows reports problem code unknown for this device.');
  assert.match(DEVICE_ERROR_MEANINGS[52], /digital signature/);
  assert.match(DEVICE_ERROR_MEANINGS[31], /cannot load the drivers/);
});

test('the summary, detail and copy text name the count, the codes and the devices', () => {
  const parsed = parseDeviceProblems(DEVICES_JSON);
  assert.equal(deviceProblemSummary(parsed), '2 devices need attention · codes 10, 28.');
  assert.equal(deviceProblemDetail(parsed), 'checked 4 devices · 2 need attention · 1 is disabled.');
  assert.deepEqual(deviceProblemsText(parsed).split('\n'), [
    'Ezuryseth device check',
    '2 devices need attention · codes 10, 28.',
    'checked 4 devices · 2 need attention · 1 is disabled.',
    'Old Webcam (Camera) · code 22 · This device is disabled.',
    'Wi-Fi Adapter (Net) · code 28 · The drivers for this device are not installed.',
    'XBOX Synthetic Gamepad Bus (HIDClass) · code 10 · This device cannot start.',
  ]);

  assert.equal(deviceProblemSummary({ total: 4, problems: [] }), 'no device problems found.');
  assert.equal(deviceProblemDetail({ total: 4, problems: [] }), 'checked 4 devices · all report no problem.');
  assert.equal(deviceProblemSummary({ total: 4, problems: [{ code: 22 }] }), '1 device is disabled.');
  assert.equal(deviceProblemDetail({ total: 4, problems: [{ code: 22 }] }), 'checked 4 devices · 1 is disabled.');
  assert.equal(deviceProblemSummary({ total: 4, problems: [{ code: 10 }] }), '1 device needs attention · code 10.');
  assert.equal(
    deviceProblemSummary({
      total: 4,
      problems: [{ code: 10 }, { code: 12 }, { code: 28 }, { code: 43 }],
    }),
    '4 devices need attention · codes 10, 12, 28, +1 more.'
  );

  const report = buildDeviceReport(DEVICES_JSON);
  assert.equal(report.tone, 'warn');
  assert.equal(report.problems.length, 3);
  assert.equal(buildDeviceReport('[]').tone, 'ok');
  assert.equal(buildDeviceReport(JSON.stringify([{ Name: 'Cam', PNPClass: 'Camera', ConfigManagerErrorCode: 22 }])).tone, 'ok');
});

test('the reader runs the PowerShell query and reports a plain error when it fails', async () => {
  const offWindows = await readDeviceProblems({ platform: 'linux' });
  assert.equal(offWindows.available, false);
  assert.equal(offWindows.readable, false);
  assert.equal(offWindows.detail, 'Not available on this system.');

  const report = await readDeviceProblems({ platform: 'win32', runner: async () => DEVICES_JSON });
  assert.equal(report.available, true);
  assert.equal(report.readable, true);
  assert.equal(report.total, 4);
  assert.equal(report.problems.length, 3);
  assert.equal(report.tone, 'warn');
  assert.match(report.text, /^Ezuryseth device check/);

  await assert.rejects(
    () => readDeviceProblems({ platform: 'win32', runner: async () => { throw new Error('denied'); } }),
    /did not return the device list/
  );
  assert.match(DEVICE_QUERY, /Win32_PnPEntity/);
  assert.match(DEVICE_QUERY, /ConfigManagerErrorCode/);
  assert.match(DEVICE_QUERY, /ConvertTo-Json/);
});

test('the device card is wired through preload, main, renderer, styles and docs', () => {
  const html = read('renderer', 'index.html');
  const app = read('renderer', 'app.js');
  const preload = read('preload.js');
  const main = read('main.js');
  const css = read('renderer', 'redesign.css');
  const readme = read('README.md');
  assert.ok(html.includes('id="deviceCard"'));
  assert.ok(html.includes('id="deviceLoad"'));
  assert.ok(html.includes('id="deviceCopy"'));
  assert.ok(html.includes('id="deviceList"'));
  assert.ok(app.includes("els.deviceLoad = $('#deviceLoad')"));
  assert.ok(app.includes('api.getDeviceProblems'));
  assert.ok(app.includes('wireDeviceCheck();'));
  assert.ok(preload.includes("getDeviceProblems: () => invoke('system:device-problems')"));
  assert.ok(main.includes("const { readDeviceProblems } = require('./src/device-problems');"));
  assert.ok(main.includes("handle('system:device-problems'"));
  assert.match(css, /\.device-card \.stability-list/);
  assert.match(readme, /device check/i);
});
