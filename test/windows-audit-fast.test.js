'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { auditSystem } = require('../src/system-audit');
const {
  parseDeviceGuardOutput,
  parseDirectXSettings,
  parsePowerPlan,
  parseRegistryOutput,
  readWindowsAudit,
} = require('../src/windows-audit-fast');

function registryOutput(key, name, type, value) {
  return `\r\n${key}\r\n    ${name}    REG_${type}    ${value}\r\n`;
}

const fastData = {
  gameMode: 1,
  gameDvr: 0,
  appCapture: 0,
  hagsMode: 2,
  vbsStatus: 2,
  hvciRunning: false,
  windowedOptimizations: 1,
  vrrOptimizations: 1,
  powerPlan: 'Balanced',
};

test('parsea las lecturas directas del registro, DirectX, energía y DeviceGuard', () => {
  const gameMode = registryOutput(
    'HKEY_CURRENT_USER\\Software\\Microsoft\\GameBar',
    'AutoGameModeEnabled',
    'DWORD',
    '0x1'
  );
  assert.equal(parseRegistryOutput(gameMode, 'AutoGameModeEnabled'), '0x1');
  assert.equal(parseRegistryOutput('noise', 'AutoGameModeEnabled'), null);

  assert.deepEqual(parseDirectXSettings('AutoHDREnable=0;SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;'), {
    windowedOptimizations: 1,
    vrrOptimizations: 1,
  });
  assert.deepEqual(parseDirectXSettings(''), {
    windowedOptimizations: null,
    vrrOptimizations: null,
  });
  assert.equal(
    parsePowerPlan('Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)'),
    'Balanced'
  );
  assert.deepEqual(parseDeviceGuardOutput('2,0\r\n'), {
    vbsStatus: 2,
    hvciRunning: false,
  });
  assert.equal(parseDeviceGuardOutput('Device Guard unavailable'), null);
});

test(
  'lee la auditoría rápida con reg, powercfg y cscript inyectado',
  { skip: process.platform !== 'win32' },
  async () => {
    const calls = [];
    const runner = async (file, args) => {
      calls.push({ file, args });
      if (file === 'powercfg') {
        return 'Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)\r\n';
      }
      if (file !== 'reg') throw new Error(`unexpected command: ${file}`);
      const name = args[3];
      const values = {
        AutoGameModeEnabled: ['DWORD', '0x1'],
        GameDVR_Enabled: ['DWORD', '0x0'],
        AppCaptureEnabled: ['DWORD', '0x0'],
        HwSchMode: ['DWORD', '0x2'],
        DirectXUserGlobalSettings: [
          'SZ',
          'AutoHDREnable=0;SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;',
        ],
      };
      const [type, value] = values[name];
      return registryOutput(args[1], name, type, value);
    };

    const data = await readWindowsAudit({
      runner,
      deviceGuardRunner: async () => '2,0\r\n',
    });

    assert.deepEqual(data, fastData);
    assert.equal(calls.length, 6);
    assert.equal(calls.filter((call) => call.file === 'reg').length, 5);
    assert.equal(calls.filter((call) => call.file === 'powercfg').length, 1);
  }
);

test('auditSystem usa la ruta rápida y no lanza PowerShell cuando funciona', async () => {
  let fallbackCalled = false;
  const result = await auditSystem({
    fastRunner: async () => fastData,
    runner: async () => {
      fallbackCalled = true;
      throw new Error('PowerShell should not run');
    },
    linkReader: async () => null,
  });

  assert.equal(fallbackCalled, false);
  assert.equal(result.items.length, 7);
  assert.equal(result.items.find((item) => item.id === 'pcie-link').value, 'Unavailable');
  assert.equal(result.items.find((item) => item.id === 'power-plan').value, 'Balanced');
  assert.equal(result.items.find((item) => item.id === 'memory-integrity').value, 'Off');
});

test('auditSystem cae al script de PowerShell si la ruta rápida falla', async () => {
  let fallbackCalled = false;
  const result = await auditSystem({
    fastRunner: async () => {
      throw new Error('cscript is blocked');
    },
    runner: async () => {
      fallbackCalled = true;
      return JSON.stringify({
        gameMode: 1,
        gameDvr: 0,
        appCapture: 0,
        hagsMode: 2,
        vbsStatus: 2,
        hvciRunning: true,
        windowedOptimizations: 1,
        vrrOptimizations: 1,
        powerPlan: 'High performance',
      });
    },
    linkReader: async () => ({ gen: 3, genMax: 3, width: 8, widthMax: 8 }),
  });

  assert.equal(fallbackCalled, true);
  assert.equal(result.items.find((item) => item.id === 'memory-integrity').value, 'Running');
  assert.equal(result.items.find((item) => item.id === 'power-plan').value, 'High performance');
  assert.equal(result.items.find((item) => item.id === 'pcie-link').value, 'Gen3 x8');
  assert.equal(result.items.find((item) => item.id === 'pcie-link').state, 'info');
});

test('lee un plan de energia con parentesis en el nombre', () => {
  assert.equal(
    parsePowerPlan(
      'Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Paragon Performance (V4))'
    ),
    'Paragon Performance (V4)'
  );
  assert.equal(
    parsePowerPlan(
      'GUID del esquema de energia: 381b4222-f694-41f0-9685-ff5bb260df2e  (Equilibrado)'
    ),
    'Equilibrado'
  );
});

