'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  PCIE_ARGS,
  parsePcieLink,
  pcieLinkItem,
  readPcieLink,
} = require('../src/pcie-link');

test('parsea la generación y el ancho del enlace PCIe de nvidia-smi', () => {
  assert.deepEqual(parsePcieLink('\uFEFF3, 3, 8, 8\r\n'), {
    gen: 3,
    genMax: 3,
    width: 8,
    widthMax: 8,
    driver: '',
  });
  assert.deepEqual(parsePcieLink('4, 4, 16, 16'), {
    gen: 4,
    genMax: 4,
    width: 16,
    widthMax: 16,
    driver: '',
  });
  assert.deepEqual(parsePcieLink('3, 3, 8, 8, 621.14'), {
    gen: 3,
    genMax: 3,
    width: 8,
    widthMax: 8,
    driver: '621.14',
  });
  assert.deepEqual(parsePcieLink('1, 3, 8, 8'), {
    gen: 1,
    genMax: 3,
    width: 8,
    widthMax: 8,
    driver: '',
  });
  assert.equal(parsePcieLink('[N/A], [N/A], [N/A], [N/A]'), null);
  assert.equal(parsePcieLink(''), null);
});

test('clasifica el enlace sin prometer FPS', () => {
  const gen3 = pcieLinkItem({ gen: 3, genMax: 3, width: 8, widthMax: 8 });
  assert.equal(gen3.value, 'Gen3 x8');
  assert.equal(gen3.state, 'info', 'un límite de plataforma no se marca como advertencia');
  assert.match(gen3.detail, /cannot raise it/);
  assert.match(gen3.detail, /half the bandwidth/);

  const gen4 = pcieLinkItem({ gen: 4, genMax: 4, width: 16, widthMax: 16 });
  assert.equal(gen4.value, 'Gen4 x16');
  assert.equal(gen4.state, 'ok');

  const idle = pcieLinkItem({ gen: 1, genMax: 4, width: 16, widthMax: 16 });
  assert.match(idle.detail, /drop at idle/);

  const gen3x16 = pcieLinkItem({ gen: 3, genMax: 3, width: 16, widthMax: 16 });
  assert.equal(gen3x16.state, 'info');
  assert.match(gen3x16.detail, /matches the bandwidth of Gen4 x8/);
  assert.doesNotMatch(gen3x16.detail, /half the bandwidth/, 'x16 en Gen3 no pierde la mitad');

  const broken = pcieLinkItem({ gen: 1, genMax: 1, width: 1, widthMax: 1 });
  assert.equal(broken.state, 'warn', 'un enlace Gen1 x1 sí es un problema');
  assert.match(broken.detail, /far below/);

  const withDriver = pcieLinkItem({
    gen: 3,
    genMax: 3,
    width: 8,
    widthMax: 8,
    driver: '621.14',
  });
  assert.match(withDriver.detail, /Driver reported: 621\.14/);

  const missing = pcieLinkItem(null);
  assert.equal(missing.value, 'Unavailable');
  assert.equal(missing.state, 'info');
});

test(
  'lee el enlace con nvidia-smi y devuelve null si el driver no responde',
  { skip: process.platform !== 'win32' },
  async () => {
    const calls = [];
    const link = await readPcieLink({
      nvidiaCommands: ['nvidia-smi'],
      runner: async (file, args) => {
        calls.push({ file, args });
        return '3, 3, 8, 8\n';
      },
    });

    assert.deepEqual(link, { gen: 3, genMax: 3, width: 8, widthMax: 8, driver: '' });
    assert.deepEqual(calls[0].args, PCIE_ARGS);

    const missing = await readPcieLink({
      nvidiaCommands: ['nvidia-smi'],
      runner: async () => {
        throw new Error('nvidia-smi is not available');
      },
    });
    assert.equal(missing, null);
  }
);
