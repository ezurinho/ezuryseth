'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');

function extract(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} exists`);
  const open = source.indexOf('{', start);
  let depth = 0;
  let end = open;
  for (; end < source.length; end += 1) {
    if (source[end] === '{') depth += 1;
    if (source[end] === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  return source.slice(start, end + 1);
}

const sandbox = {};
vm.runInNewContext(
  `${extract('versionParts')}\n${extract('compareVersions')}\n${extract('startupAppsSummary')}
${extract('doctorReport')}\n${extract('doctorRows')}\n${extract('doctorOverall')}\n${extract('doctorText')}\n${extract('batteryHistoryModel')}\n${extract('batteryReportSummary')}\n${extract('releaseSizeRows')}\n${extract('releaseSizeSummary')}\n`
    + 'this.startupAppsSummary = startupAppsSummary; this.doctorReport = doctorReport; this.doctorRows = doctorRows; this.doctorOverall = doctorOverall; this.doctorText = doctorText; this.batteryHistoryModel = batteryHistoryModel; this.batteryReportSummary = batteryReportSummary; this.releaseSizeRows = releaseSizeRows; this.releaseSizeSummary = releaseSizeSummary;',
  sandbox,
);

const report = sandbox.doctorReport({
  version: '1.38.46',
  releases: [{ version: '1.38.46' }, { version: '1.38.45' }],
});
assert.equal(report.version, '1.38.46');
assert.equal(report.latest, '1.38.46');
assert.equal(report.update, 'This build is current.');
assert.equal(report.missing, 'No required data is missing.');
assert.equal(report.error, 'No error recorded.');

const reportRows = sandbox.doctorRows(report);
assert.equal(reportRows.length, 17);
assert.equal(reportRows.map((row) => row.state).join(','), 'pass,pass,pass,pass,warn,info,info,info,info,info,info,info,info,info,info,pass,pass');
assert.equal(reportRows[9].term, 'Power plan');
assert.equal(reportRows[10].term, 'Startup apps');
assert.match(reportRows[10].value, /Not read yet/);
assert.equal(reportRows[10].state, 'info');
assert.equal(reportRows[11].term, 'Memory');
assert.equal(reportRows[11].state, 'info');
assert.equal(reportRows[12].term, 'Uptime');
assert.equal(reportRows[12].state, 'info');
assert.equal(reportRows[13].term, 'Windows build');
assert.equal(reportRows[13].state, 'info');
assert.equal(reportRows[14].term, 'Drive health');
assert.equal(reportRows[14].state, 'info');
assert.equal(reportRows[15].term, 'Missing data');
assert.equal(reportRows[16].term, 'Last error');

const startupRows = sandbox.doctorRows(sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  startupApps: [{ name: 'a', disabled: false }, { name: 'b', disabled: true }],
}));
const startupRow = startupRows.find((row) => row.term === 'Startup apps');
assert.equal(startupRow.value, '1 enabled, 1 disabled. Review them in Advanced.');
assert.equal(startupRow.state, 'pass');
const manyRows = sandbox.doctorRows(sandbox.doctorReport({
  version: '1.40.3',
  startupApps: Array.from({ length: 12 }, (_, i) => ({ name: `app${i}`, disabled: false })),
}));
assert.equal(manyRows.find((row) => row.term === 'Startup apps').state, 'warn');
const factRows = sandbox.doctorRows(sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  facts: {
    memory: { available: true, detail: '8.0 GB free of 16 GB (50%).' },
    uptime: { available: true, detail: 'Up for 3 days, 4 hours.' },
  },
}));
assert.equal(factRows.find((row) => row.term === 'Memory').state, 'pass');
assert.equal(factRows.find((row) => row.term === 'Uptime').state, 'pass');
const tightRows = sandbox.doctorRows(sandbox.doctorReport({
  version: '1.40.3',
  facts: {
    memory: { available: true, detail: 'Low memory: 6% free, 1.0 GB of 16 GB.' },
    uptime: { available: true, detail: 'Windows has been up for 21 days. A restart clears memory and finishes updates.' },
  },
}));
assert.equal(tightRows.find((row) => row.term === 'Memory').state, 'warn');
assert.equal(tightRows.find((row) => row.term === 'Uptime').state, 'warn');
const unavailableFacts = sandbox.doctorRows(sandbox.doctorReport({
  version: '1.40.3',
  facts: { memory: { available: false }, uptime: { available: false } },
}));
assert.equal(unavailableFacts.find((row) => row.term === 'Memory').state, 'info');
assert.equal(unavailableFacts.find((row) => row.term === 'Uptime').state, 'info');
assert.match(sandbox.startupAppsSummary([]), /^No startup apps found/);
assert.match(sandbox.startupAppsSummary(null), /Not read yet/);
assert.equal(reportRows[5].term, 'Storage trend');
assert.match(reportRows[5].value, /Not read yet/);
assert.equal(sandbox.doctorOverall(reportRows).state, 'attention');
assert.match(sandbox.doctorOverall(reportRows).text, /1 check needs attention/);
assert.match(sandbox.doctorText(report), /^\[PASS\] Installed build: 1\.38\.46$/m);
assert.match(sandbox.doctorText(report), /^\[WARN\] Battery chart:/m);

const newer = sandbox.doctorReport({
  version: '1.38.45',
  releases: [{ version: '1.38.46' }],
  error: 'Release feed failed.',
});
assert.equal(newer.update, 'Build 1.38.46 is newer.');
assert.equal(newer.error, 'Release feed failed.');
assert.equal(newer.cause, 'Read the error above, then retry the card it names.');
assert.equal(sandbox.doctorOverall(sandbox.doctorRows(newer)).state, 'problem');
assert.match(sandbox.doctorOverall(sandbox.doctorRows(newer)).text, /1 check failed/);

const missing = sandbox.doctorReport({});
assert.equal(missing.version, 'Unknown');
assert.equal(missing.latest, 'Unknown');
assert.match(missing.missing, /version is missing/);
assert.match(missing.missing, /release list did not load/);
assert.equal(sandbox.doctorOverall(sandbox.doctorRows(missing)).state, 'problem');

const rows = sandbox.releaseSizeRows({
  releases: [
    { version: '1.38.46', setup: { bytes: 90 * 1024 * 1024 } },
    { version: '1.38.45', setup: { bytes: 45 * 1024 * 1024 } },
    { version: '1.38.44', setup: { bytes: 0 } },
  ],
});
assert.equal(rows.length, 2);
assert.equal(rows[0].pct, 100);
assert.equal(rows[1].pct, 50);

const summary = sandbox.releaseSizeSummary(rows);
assert.equal(summary.average, 67.5 * 1024 * 1024);
assert.equal(summary.delta, 45 * 1024 * 1024);
assert.equal(sandbox.releaseSizeSummary([]), null);
assert.equal(sandbox.releaseSizeSummary([{ bytes: 10 }, { bytes: 20 }]).delta, -10);
assert.equal(sandbox.releaseSizeSummary([{ bytes: 10 }]).delta, null);

const feedError = sandbox.doctorReport({
  version: '1.38.47',
  releases: [],
  error: 'Build feed: HTTP 503',
  errorCause: 'The GitHub build feed did not answer. Check the network and press retry in Build history.',
});
assert.equal(feedError.error, 'Build feed: HTTP 503');
assert.match(feedError.cause, /press retry in Build history/);

const batteryReport = {
  available: true,
  health: 91,
  history: [
    { date: '2026-12-11', health: 92.2 },
    { date: '2026-12-12', health: 91.6 },
    { date: '2026-12-13', health: 91 },
  ],
};
const batteryModel = sandbox.batteryHistoryModel(batteryReport.history);
assert.equal(batteryModel.ready, true);
assert.equal(batteryModel.count, 3);
assert.equal(batteryModel.delta, -1.2);
assert.equal(batteryModel.points.split(' ').length, 3);
assert.match(batteryModel.points, /^8,/);
assert.match(sandbox.batteryReportSummary(batteryReport), /down 1\.2 points/);
assert.match(sandbox.batteryReportSummary({ available: true, history: [] }), /One capacity reading|no capacity history/);
assert.match(sandbox.batteryReportSummary(null), /Not read yet/);

const withBattery = sandbox.doctorReport({
  version: '1.38.49',
  releases: [{ version: '1.38.49' }],
  battery: sandbox.batteryReportSummary(batteryReport),
});
assert.match(withBattery.battery, /3 daily readings/);

const filling = sandbox.doctorReport({
  version: '1.40.1',
  releases: [{ version: '1.40.1' }],
  storageTrend: { value: 'Full in about 12 days', detail: 'At the saved rate, around 2026-12-26.' },
});
const fillingRow = sandbox.doctorRows(filling).find((row) => row.term === 'Storage trend');
assert.equal(fillingRow.state, 'warn');
assert.match(fillingRow.value, /Full in about 12 days\. At the saved rate/);

const steadyTrend = sandbox.doctorReport({
  version: '1.40.1',
  releases: [{ version: '1.40.1' }],
  storageTrend: { value: 'No fill trend', detail: '3 saved days.' },
});
assert.equal(sandbox.doctorRows(steadyTrend).find((row) => row.term === 'Storage trend').state, 'pass');
assert.match(sandbox.doctorText(withBattery), /Battery chart: 3 daily readings/);
assert.equal(sandbox.doctorRows(withBattery).find((row) => row.term === 'Battery chart').state, 'pass');
assert.equal(sandbox.doctorOverall(sandbox.doctorRows(withBattery)).state, 'ready');

const cleanPass = sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  lastPass: { state: 'ok', title: 'Clean pass', big: '700 MB', detail: '12 files deleted. 8 s.' },
});
const cleanPassRow = sandbox.doctorRows(cleanPass).find((row) => row.term === 'Last pass');
assert.equal(cleanPassRow.state, 'pass');
assert.match(cleanPassRow.value, /^Clean pass\. 700 MB/);

const failedPass = sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  lastPass: { state: 'error', title: 'Pass did not finish', big: 'No receipt', detail: 'Access denied.' },
});
assert.equal(sandbox.doctorRows(failedPass).find((row) => row.term === 'Last pass').state, 'warn');
assert.match(sandbox.doctorText(failedPass), /^\[WARN\] Last pass: Pass did not finish/m);

const weekPass = sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  passWeek: { passes: 4, measured: 3, unmeasured: 1, doctor: '820 MB freed in 4 passes over 3 days, 1 without a number.' },
});
const weekRow = sandbox.doctorRows(weekPass).find((row) => row.term === 'Pass week');
assert.equal(weekRow.state, 'pass');
assert.match(weekRow.value, /^820 MB freed in 4 passes over 3 days/);

const quietWeek = sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  passWeek: { passes: 0, measured: 0, unmeasured: 0, doctor: 'No passes in the last 7 days.' },
});
const quietWeekRow = sandbox.doctorRows(quietWeek).find((row) => row.term === 'Pass week');
assert.equal(quietWeekRow.state, 'info');
assert.equal(quietWeekRow.value, 'No passes in the last 7 days.');

// A week with no measured pass is information, and it never becomes the next
// step, so it cannot hide a real setup warning.
const unknownWeek = sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  passWeek: { passes: 2, measured: 0, unmeasured: 2, doctor: '2 passes in the last 7 days, no freed number saved.' },
});
assert.equal(sandbox.doctorRows(unknownWeek).find((row) => row.term === 'Pass week').state, 'info');
assert.equal(sandbox.doctorRows(unknownWeek).find((row) => row.term === 'Pass week').value.includes('no freed number'), true);

// The pending restart row reads the read-only restart probe: WARN names the
// reason, PASS is a clean system and INFO is an unread or unsupported one.
const pendingRestart = sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  reboot: { available: true, pending: true, reasons: ['Windows update', 'Pending file rename'] },
});
const pendingRestartRow = sandbox.doctorRows(pendingRestart).find((row) => row.term === 'Pending restart');
assert.equal(pendingRestartRow.state, 'warn');
assert.match(pendingRestartRow.value, /^Restart pending: Windows update, Pending file rename\./);
assert.match(sandbox.doctorText(pendingRestart), /^\[WARN\] Pending restart:/m);

const cleanRestart = sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  reboot: { available: true, pending: false, reasons: [] },
});
assert.equal(sandbox.doctorRows(cleanRestart).find((row) => row.term === 'Pending restart').state, 'pass');
assert.equal(sandbox.doctorRows(cleanRestart).find((row) => row.term === 'Pending restart').value, 'No restart pending.');

const unknownRestart = sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  reboot: { available: false, pending: false, reasons: [] },
});
assert.equal(sandbox.doctorRows(unknownRestart).find((row) => row.term === 'Pending restart').state, 'info');
assert.match(sandbox.doctorRows(unknownRestart).find((row) => row.term === 'Pending restart').value, /Not available/);
assert.notEqual(sandbox.doctorOverall(sandbox.doctorRows(unknownRestart)).state, 'problem');

// The power plan row reads the active scheme: a saver plan reads WARN, a
// standard plan reads PASS and an unread or unsupported one reads INFO.
const saverPlan = sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  powerPlan: {
    available: true,
    readable: true,
    name: 'Power saver',
    kind: 'saver',
    detail: 'Power saver is the active power plan. Windows caps the CPU to save power.',
  },
});
const saverPlanRow = sandbox.doctorRows(saverPlan).find((row) => row.term === 'Power plan');
assert.equal(saverPlanRow.state, 'warn');
assert.match(saverPlanRow.value, /^Power saver is the active power plan/);
assert.match(sandbox.doctorText(saverPlan), /^\[WARN\] Power plan:/m);

const balancedPlan = sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  powerPlan: {
    available: true,
    readable: true,
    name: 'Balanced',
    kind: 'balanced',
    detail: 'Balanced is the active power plan.',
  },
});
const balancedPlanRow = sandbox.doctorRows(balancedPlan).find((row) => row.term === 'Power plan');
assert.equal(balancedPlanRow.state, 'pass');
assert.equal(balancedPlanRow.value, 'Balanced is the active power plan.');

const customPlan = sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  powerPlan: { available: true, readable: true, name: 'OEM Turbo', kind: 'custom', detail: 'Custom power plan: OEM Turbo.' },
});
assert.equal(sandbox.doctorRows(customPlan).find((row) => row.term === 'Power plan').state, 'pass');

const unreadPlan = sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  powerPlan: { available: true, readable: false, name: '', kind: 'unknown', detail: 'Could not read the active power plan.' },
});
const unreadPlanRow = sandbox.doctorRows(unreadPlan).find((row) => row.term === 'Power plan');
assert.equal(unreadPlanRow.state, 'info');
assert.match(unreadPlanRow.value, /Could not read/);

const noPlan = sandbox.doctorReport({
  version: '1.40.3',
  releases: [{ version: '1.40.3' }],
  powerPlan: { available: false, readable: false, name: '', kind: 'unknown', detail: 'Only available on Windows.' },
});
const noPlanRow = sandbox.doctorRows(noPlan).find((row) => row.term === 'Power plan');
assert.equal(noPlanRow.state, 'info');
assert.match(noPlanRow.value, /Not available/);
assert.notEqual(sandbox.doctorOverall(sandbox.doctorRows(noPlan)).state, 'problem');

// The Windows build row reads the release: a supported Windows 11 build is
// PASS, an ended release or Windows 10 is WARN and an unread one is INFO.
const supportedWindows = sandbox.doctorReport({
  version: '1.42.0',
  releases: [{ version: '1.42.0' }],
  windowsVersion: { available: true, readable: true, detail: 'Windows 11 25H2, build 26200.10253. Updates to 2027-10-12.' },
});
const supportedWindowsRow = sandbox.doctorRows(supportedWindows).find((row) => row.term === 'Windows build');
assert.equal(supportedWindowsRow.state, 'pass');
assert.match(supportedWindowsRow.value, /^Windows 11 25H2/);
const endedWindows = sandbox.doctorReport({
  version: '1.42.0',
  releases: [{ version: '1.42.0' }],
  windowsVersion: { available: true, readable: true, detail: 'Windows 11 24H2 reached end of updates on 2026-10-13. Move to the newest release in Windows Update.' },
});
assert.equal(sandbox.doctorRows(endedWindows).find((row) => row.term === 'Windows build').state, 'warn');
assert.match(sandbox.doctorText(endedWindows), /^\[WARN\] Windows build:/m);
const windows10 = sandbox.doctorReport({
  version: '1.42.0',
  releases: [{ version: '1.42.0' }],
  windowsVersion: { available: true, readable: true, detail: 'Windows 10 22H2, build 19045.5247. Support ended 2025-10-14; Windows 11 is the current release.' },
});
assert.equal(sandbox.doctorRows(windows10).find((row) => row.term === 'Windows build').state, 'warn');
const unknownBuild = sandbox.doctorRows(sandbox.doctorReport({
  version: '1.42.0',
  windowsVersion: { available: true, readable: true, detail: 'Windows 11, build 27000.1. This build is not in the release table.' },
})).find((row) => row.term === 'Windows build');
assert.equal(unknownBuild.state, 'info');
const windowsOff = sandbox.doctorRows(sandbox.doctorReport({
  version: '1.42.0',
  windowsVersion: { available: false, readable: false, detail: 'Not available on this system.' },
})).find((row) => row.term === 'Windows build');
assert.equal(windowsOff.state, 'info');
assert.match(windowsOff.value, /Not available/);

// The drive health row reads the reliability counters: a healthy drive is
// PASS, a warning status or worn drive is WARN and a silent one is INFO.
const healthyDrive = sandbox.doctorReport({
  version: '1.42.0',
  releases: [{ version: '1.42.0' }],
  driveHealth: { available: true, readable: true, state: 'ok', detail: 'Healthy: the C drive is an SSD, 4% wear.' },
});
const healthyDriveRow = sandbox.doctorRows(healthyDrive).find((row) => row.term === 'Drive health');
assert.equal(healthyDriveRow.state, 'pass');
assert.equal(healthyDriveRow.value, 'Healthy: the C drive is an SSD, 4% wear.');
const warningDrive = sandbox.doctorReport({
  version: '1.42.0',
  releases: [{ version: '1.42.0' }],
  driveHealth: { available: true, readable: true, state: 'warn', detail: 'The C drive reports Warning. Back up first and check the drive.' },
});
assert.equal(sandbox.doctorRows(warningDrive).find((row) => row.term === 'Drive health').state, 'warn');
assert.match(sandbox.doctorText(warningDrive), /^\[WARN\] Drive health:/m);
const wornDrive = sandbox.doctorRows(sandbox.doctorReport({
  version: '1.42.0',
  driveHealth: { available: true, readable: true, state: 'warn', detail: 'The C drive wear is 84%. Plan a replacement.' },
})).find((row) => row.term === 'Drive health');
assert.equal(wornDrive.state, 'warn');
const silentReport = sandbox.doctorReport({
  version: '1.42.0',
  releases: [{ version: '1.42.0' }],
  driveHealth: { available: true, readable: true, state: 'unknown', detail: 'The C drive did not report health or wear.' },
});
const silentDrive = sandbox.doctorRows(silentReport).find((row) => row.term === 'Drive health');
assert.equal(silentDrive.state, 'info');
assert.notEqual(sandbox.doctorOverall(sandbox.doctorRows(silentReport)).state, 'problem');
const unreadDrive = sandbox.doctorRows(sandbox.doctorReport({
  version: '1.42.0',
  driveHealth: { available: true, readable: false, detail: 'Could not read the drive health.' },
})).find((row) => row.term === 'Drive health');
assert.equal(unreadDrive.state, 'info');
assert.match(unreadDrive.value, /Could not read/);
const offDrive = sandbox.doctorRows(sandbox.doctorReport({
  version: '1.42.0',
  driveHealth: { available: false, readable: false, detail: 'Not available on this system.' },
})).find((row) => row.term === 'Drive health');
assert.equal(offDrive.state, 'info');
assert.match(offDrive.value, /Not available/);

console.log('doctor and setup size ok');
