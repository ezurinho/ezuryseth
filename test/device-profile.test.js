'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { applySystemTweaks, DEFAULT_TWEAKS } = require('../src/system-tweaks');
const { getTweakAudit } = require('../src/tweak-audit');
const {
  classifyDevice,
  deviceLabel,
  isTweakAvailable,
  parseWindowsBuild,
  windowsNameForBuild,
} = require('../src/device-profile');

test('reconoce Windows 10 y Windows 11 por el build', () => {
  assert.equal(parseWindowsBuild('10.0.19045'), 19045);
  assert.equal(parseWindowsBuild('10.0.22631.4169'), 22631);
  assert.equal(parseWindowsBuild('not-a-release'), null);
  assert.equal(windowsNameForBuild(19045), 'Windows 10');
  assert.equal(windowsNameForBuild(22631), 'Windows 11');
  assert.equal(windowsNameForBuild(7601), 'Windows 8.1 or earlier');
  assert.equal(windowsNameForBuild(null), 'Windows');
});

test('distingue portátil, escritorio y equipo desconocido', () => {
  const laptop = classifyDevice({
    platform: 'win32',
    release: '10.0.19045',
    totalmem: 8 * 1024 ** 3,
    battery: { hasbattery: true, acconnected: false },
    chassis: { type: 'Notebook' },
  });
  assert.equal(laptop.isLaptop, true);
  assert.equal(laptop.deviceKind, 'laptop');
  assert.equal(laptop.isWindows10, true);
  assert.equal(laptop.onBattery, true);
  assert.equal(laptop.lowMemory, false);

  const desktop = classifyDevice({
    platform: 'win32',
    release: '10.0.26200',
    totalmem: 16 * 1024 ** 3,
    battery: { hasbattery: false, acconnected: true },
    chassis: { type: 'Desktop' },
  });
  assert.equal(desktop.isLaptop, false);
  assert.equal(desktop.deviceKind, 'desktop');
  assert.equal(desktop.isWindows11, true);
  assert.equal(desktop.onBattery, false);

  const unknown = classifyDevice({
    platform: 'win32',
    release: '10.0.22631',
    totalmem: 4 * 1024 ** 3,
    battery: null,
    chassis: null,
  });
  assert.equal(unknown.isLaptop, null);
  assert.equal(unknown.deviceKind, 'unknown');
  assert.equal(unknown.lowMemory, true);
});

test('describe el equipo y su alimentación para el diálogo', () => {
  assert.equal(deviceLabel({ deviceKind: 'laptop', onBattery: true }), 'Laptop · on battery');
  assert.equal(deviceLabel({ deviceKind: 'laptop', onBattery: false }), 'Laptop · plugged in');
  assert.equal(deviceLabel({ deviceKind: 'desktop', onBattery: false }), 'Desktop · plugged in');
  assert.equal(deviceLabel({ deviceKind: 'unknown', onBattery: null }), 'Unknown device');
  assert.equal(deviceLabel(null), 'Unknown device');
});

test('un host que no es Windows no se declara soportado', () => {
  const linux = classifyDevice({ platform: 'linux', release: '6.8.0-45-generic', totalmem: 16 * 1024 ** 3 });
  assert.equal(linux.windowsBuild, null);
  assert.equal(linux.isSupported, false);
  assert.equal(linux.isLaptop, null);
  assert.equal(linux.deviceKind, 'unknown');
});

test('Windows 10 omite los valores exclusivos y un portátil conserva su plan de energía', async () => {
  const commands = [];
  const runner = async (command, args) => {
    commands.push([command, ...args].join(' '));
    if (command === 'powercfg' && args[0] === '/getactivescheme') {
      return {
        ok: true,
        stdout: 'Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)',
        stderr: '',
      };
    }
    return { ok: true, stdout: '', stderr: '' };
  };

  const result = await applySystemTweaks({
    isAdmin: true,
    windowsBuild: 19045,
    deviceProfile: {
      windowsBuild: 19045,
      windowsName: 'Windows 10',
      isLaptop: true,
      onBattery: true,
    },
    runner,
  });

  assert.equal(DEFAULT_TWEAKS.length, 70);
  assert.equal(result.applicable, 61);
  assert.equal(result.applied.length, 61);
  assert.ok(!result.applied.includes('start-recommendations'));
  assert.ok(!result.applied.includes('widgets'));
  assert.deepEqual(result.skippedForOs.sort(), [
    'chat-taskbar',
    'click-to-do',
    'copilot-button',
    'copilot-policy',
    'recall',
    'recall-policy',
    'recall-snapshots',
    'start-recommendations',
    'widgets',
  ]);
  const power = result.steps.find((step) => step.id === 'power');
  assert.equal(power.status, 'info');
  assert.match(power.detail, /Laptop detected/);
  assert.ok(!commands.some((line) => line.startsWith('powercfg /setactive')));

  const start = DEFAULT_TWEAKS.find((tweak) => tweak.id === 'start-recommendations');
  assert.equal(isTweakAvailable(start, 19045), false);
  assert.equal(isTweakAvailable(start, 22631), true);
});

test('Windows 11 aplica los 70 y un escritorio confirmado usa Alto rendimiento', async () => {
  const commands = [];
  const runner = async (command, args) => {
    commands.push([command, ...args].join(' '));
    if (command === 'powercfg' && args[0] === '/getactivescheme') {
      return {
        ok: true,
        stdout: 'Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)',
        stderr: '',
      };
    }
    return { ok: true, stdout: '', stderr: '' };
  };

  const result = await applySystemTweaks({
    isAdmin: true,
    windowsBuild: 22631,
    deviceProfile: {
      windowsBuild: 22631,
      windowsName: 'Windows 11',
      isLaptop: false,
      onBattery: false,
    },
    runner,
  });

  assert.equal(result.applicable, 70);
  assert.equal(result.applied.length, 70);
  assert.deepEqual(result.skippedForOs, []);
  assert.equal(result.steps.find((step) => step.id === 'power').status, 'ok');
  assert.ok(commands.some((line) => line.startsWith('powercfg /setactive SCHEME_MIN')));
});

test('la auditoría de Windows 10 muestra solo los 61 valores aplicables', () => {
  const audit = getTweakAudit({ windowsBuild: 19045 });
  assert.equal(audit.total, 61);
  assert.equal(audit.allTotal, 70);
  assert.deepEqual(audit.counts, { DF: 25, RC: 20, CU: 16, SO: 0, SD: 0 });
  assert.deepEqual(audit.purposeCounts, { performance: 11, privacy: 30, ui: 20 });
  assert.deepEqual(audit.skippedForOs.map((item) => item.id).sort(), [
    'chat-taskbar',
    'click-to-do',
    'copilot-button',
    'copilot-policy',
    'recall',
    'recall-policy',
    'recall-snapshots',
    'start-recommendations',
    'widgets',
  ]);
  assert.equal(audit.items.some((item) => item.windows11Only), false);
  assert.equal(audit.windowsName, 'Windows 10');
});