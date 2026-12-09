'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  classifyBottleneck,
  createGpuLoadCache,
  parseNvidiaSmi,
  parseWindowsGpuLoad,
  readGpuLoad,
} = require('../src/gpu-load');

test('parses the CSV output of nvidia-smi and choose the most loaded adapter', () => {
  const parsed = parseNvidiaSmi('98, 5120, 8192, 71\n12, 512, 8192, 48\n');
  assert.equal(parsed.source, 'nvidia-smi');
  assert.equal(parsed.utilization, 98);
  assert.equal(parsed.memoryUsedMiB, 5120);
  assert.equal(parsed.memoryTotalMiB, 8192);
  assert.equal(parsed.temperatureC, 71);
  assert.equal(parsed.gpuCount, 2);
});

test('The most loaded adapter also contributes its memory and temperature', () => {
  const parsed = parseNvidiaSmi('12, 512, 8192, 48\n98, 5120, 16384, 71\n');
  assert.equal(parsed.utilization, 98);
  assert.equal(parsed.memoryUsedMiB, 5120);
  assert.equal(parsed.memoryTotalMiB, 16384);
  assert.equal(parsed.temperatureC, 71);
});

test('ignores nvidia-smi rows without valid usage', () => {
  const parsed = parseNvidiaSmi('[Not Supported], [N/A], [N/A], [N/A]\n45, 1024, 8192, [N/A]');
  assert.equal(parsed.utilization, 45);
  assert.equal(parsed.temperatureC, null);
  assert.equal(parsed.gpuCount, 1);
  assert.equal(parseNvidiaSmi('not a sample'), null);
});

test('parses and limit the Windows counter', () => {
  assert.deepEqual(parseWindowsGpuLoad('{"utilization":126.4,"engines":3}'), {
    source: 'windows-counters',
    utilization: 100,
    engines: 3,
  });
  assert.equal(parseWindowsGpuLoad('{"utilization":null,"engines":0}'), null);
  assert.equal(parseWindowsGpuLoad('no json here'), null);
});

test('uses nvidia-smi and drop to windows counters if missing', async () => {
  const calls = [];
  const sample = await readGpuLoad({
    nvidiaCommands: ['nvidia-smi'],
    runner: async (file) => {
      calls.push(file);
      if (file === 'nvidia-smi') throw new Error('not installed');
      return '{"utilization":42.5,"engines":2}';
    },
  });

  assert.deepEqual(calls, ['nvidia-smi', 'powershell.exe']);
  assert.equal(sample.available, true);
  assert.equal(sample.source, 'windows-counters');
  assert.equal(sample.utilization, 42.5);
  assert.ok(sample.sampledAt);
});

test('returns unavailable if there is no GPU reader', async () => {
  const sample = await readGpuLoad({
    nvidiaCommands: ['nvidia-smi'],
    runner: async () => {
      throw new Error('blocked');
    },
  });
  assert.equal(sample.available, false);
  assert.equal(sample.source, null);
  assert.match(sample.reason, /not available/i);
});

test('classifies GPU-bound, CPU-bound and both near the limit', () => {
  assert.equal(
    classifyBottleneck({ gpuLoad: 98, cpuLoad: 44 }).state,
    'gpu'
  );
  assert.equal(
    classifyBottleneck({ gpuLoad: 40, cpuLoad: 94 }).state,
    'cpu'
  );
  assert.equal(
    classifyBottleneck({ gpuLoad: 91, cpuLoad: 89 }).state,
    'mixed'
  );
});

test('does not rank without a GPU sample', () => {
  assert.equal(classifyBottleneck({ gpuLoad: null, cpuLoad: 44 }).state, 'unavailable');
});

test('shows headroom or standby when load is light', () => {
  assert.equal(
    classifyBottleneck({ gpuLoad: 51, cpuLoad: 40 }).state,
    'headroom'
  );
  assert.equal(
    classifyBottleneck({ gpuLoad: 5, cpuLoad: 8 }).state,
    'warming'
  );
});

test('reuses a GPU sample instead of starting a probe every five seconds', async () => {
  let now = 0;
  let reads = 0;
  const cached = createGpuLoadCache({
    read: async () => {
      reads += 1;
      return { available: true, utilization: 40 };
    },
    now: () => now,
    ttlMs: 15000,
  });

  await cached();
  now = 5000;
  await cached();
  assert.equal(reads, 1);
  now = 15001;
  await cached();
  assert.equal(reads, 2);
});

test('keeps an unavailable GPU result longer than a live one', async () => {
  let now = 0;
  let reads = 0;
  const cached = createGpuLoadCache({
    read: async () => {
      reads += 1;
      return { available: false, reason: 'no driver' };
    },
    now: () => now,
    ttlMs: 15000,
    unavailableTtlMs: 60000,
  });

  await cached();
  now = 30000;
  await cached();
  assert.equal(reads, 1);
  now = 60001;
  await cached();
  assert.equal(reads, 2);
});

test('shares one in-flight GPU probe between callers', async () => {
  let reads = 0;
  const cached = createGpuLoadCache({
    read: async () => {
      reads += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { available: true, utilization: 55 };
    },
  });

  const [first, second] = await Promise.all([cached(), cached()]);
  assert.equal(reads, 1);
  assert.equal(first.utilization, second.utilization);
});
