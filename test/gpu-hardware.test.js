'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DISPLAY_CLASS_KEY,
  parseRegistryValues,
  parseWindowsGpuInfo,
  readWindowsGpuInfo,
} = require('../src/gpu-hardware');

const ADAPTER_KEY = `${DISPLAY_CLASS_KEY}\\0000`;
const SECOND_ADAPTER_KEY = `${DISPLAY_CLASS_KEY}\\0001`;
const VIRTUAL_ADAPTER_KEY = `${DISPLAY_CLASS_KEY}\\0002`;

const driverOutput = [
  ADAPTER_KEY,
  '    DriverDesc    REG_SZ    NVIDIA GeForce RTX 4060 Ti',
  '',
  SECOND_ADAPTER_KEY,
  '    DriverDesc    REG_SZ    Intel(R) UHD Graphics 770',
  '',
  `${DISPLAY_CLASS_KEY}\\Configuration`,
  '    DriverDesc    REG_SZ    Configuration is not hardware',
  '',
  VIRTUAL_ADAPTER_KEY,
  '    DriverDesc    REG_SZ    Microsoft Basic Display Adapter',
  '',
].join('\r\n');

const memoryOutput = [
  ADAPTER_KEY,
  '    HardwareInformation.qwMemorySize    REG_QWORD    0x1ffc00000',
  '',
  SECOND_ADAPTER_KEY,
  '    HardwareInformation.qwMemorySize    REG_QWORD    0x20000000',
  '',
].join('\r\n');

test('parsea adaptadores físicos y memoria desde el registro de Windows', () => {
  assert.equal(
    parseRegistryValues(driverOutput, 'DriverDesc').get(ADAPTER_KEY),
    'NVIDIA GeForce RTX 4060 Ti'
  );

  const info = parseWindowsGpuInfo(driverOutput, memoryOutput, {
    width: 2560,
    height: 1440,
    refreshRate: 165,
  });

  assert.deepEqual(info.gpu.allModels, [
    'NVIDIA GeForce RTX 4060 Ti',
    'Intel(R) UHD Graphics 770',
  ]);
  assert.equal(info.gpu.model, 'NVIDIA GeForce RTX 4060 Ti');
  assert.equal(info.gpu.vendor, 'NVIDIA');
  assert.equal(info.gpu.vramGB, 8);
  assert.deepEqual(info.display, {
    width: 2560,
    height: 1440,
    refreshRate: 165,
    model: '',
  });
  assert.equal(info.refreshRate, 165);
});

test('la memoria reportada pertenece al adaptador que se muestra', () => {
  // El registro no garantiza el orden: una iGPU listada primero no puede
  // heredar los 8 GB de la dedicada que aparece despues.
  const reversedDrivers = [
    SECOND_ADAPTER_KEY,
    '    DriverDesc    REG_SZ    Intel(R) UHD Graphics 770',
    '',
    ADAPTER_KEY,
    '    DriverDesc    REG_SZ    NVIDIA GeForce RTX 4060 Ti',
  ].join('\r\n');
  const info = parseWindowsGpuInfo(reversedDrivers, memoryOutput);
  assert.deepEqual(info.gpu.allModels, [
    'Intel(R) UHD Graphics 770',
    'NVIDIA GeForce RTX 4060 Ti',
  ]);
  assert.equal(info.gpu.model, 'NVIDIA GeForce RTX 4060 Ti', 'the discrete card leads');
  assert.equal(info.gpu.vendor, 'NVIDIA');
  assert.equal(info.gpu.vramGB, 8, 'and the memory is its own');
});

test('descarta adaptadores virtuales y no inventa hardware si no queda ninguno', () => {
  const virtualOnly = [
    VIRTUAL_ADAPTER_KEY,
    '    DriverDesc    REG_SZ    Microsoft Basic Display Adapter',
  ].join('\r\n');

  assert.equal(parseWindowsGpuInfo(virtualOnly, ''), null);
  assert.equal(parseWindowsGpuInfo('', ''), null);
});

test(
  'lee DriverDesc y qwMemorySize mediante dos consultas reg',
  { skip: process.platform !== 'win32' },
  async () => {
    const calls = [];
    const info = await readWindowsGpuInfo({
      display: { width: 1920, height: 1080, refreshRate: 240 },
      runner: async (file, args, timeout) => {
        calls.push({ file, args, timeout });
        return args.at(-1) === 'DriverDesc' ? driverOutput : memoryOutput;
      },
    });

    assert.equal(calls.length, 2);
    assert.ok(calls.every((call) => call.file === 'reg'));
    assert.ok(
      calls.every(
        (call) => call.args[0] === 'query' && call.args[1] === DISPLAY_CLASS_KEY && call.args[2] === '/s'
      )
    );
    assert.deepEqual(
      calls.map((call) => call.args.at(-1)).sort(),
      ['DriverDesc', 'HardwareInformation.qwMemorySize']
    );
    assert.equal(info.gpu.model, 'NVIDIA GeForce RTX 4060 Ti');
    assert.equal(info.gpu.vramGB, 8);
  }
);
