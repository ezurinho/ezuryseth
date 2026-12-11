'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { buildPerformanceScore, comparePerformanceScores, gradeFor } = require('../src/performance-score');

const GB = 1024 ** 3;

function auditItems({
  gameMode = 'ok',
  capture = 'ok',
  windowed = 'ok',
  powerPlan = 'High performance',
  memoryIntegrity = 'warn',
} = {}) {
  return [
    { id: 'game-mode', title: 'Game Mode', state: gameMode, value: gameMode === 'ok' ? 'On' : 'Off' },
    { id: 'capture', title: 'Game capture', state: capture, value: capture === 'ok' ? 'Off' : 'On' },
    {
      id: 'memory-integrity',
      title: 'Memory integrity',
      state: memoryIntegrity,
      value: memoryIntegrity === 'warn' ? 'Off' : 'Running',
    },
    { id: 'hags', title: 'Hardware GPU scheduling', state: 'info', value: 'Default' },
    {
      id: 'windowed-optimizations',
      title: 'Windowed game optimizations',
      state: windowed,
      value: windowed === 'ok' ? 'On' : 'Off',
    },
    { id: 'power-plan', title: 'Power plan', state: 'info', value: powerPlan },
  ];
}

function healthyScore() {
  return buildPerformanceScore({
    live: { cpuLoad: 8, memUsed: 8 * GB, memTotal: 32 * GB },
    disk: { total: 1000 * GB, free: 400 * GB },
    audit: { items: auditItems(), warnings: 1 },
    latency: {
      quality: 'good',
      targets: [{ id: 'internet', sent: 5, received: 5, avg: 18, jitter: 2, lossPercent: 0 }],
    },
    now: new Date('2026-11-08T00:00:00.000Z'),
  });
}

test('scores a healthy computer without counting memory integrity as performance', () => {
  const score = healthyScore();

  assert.equal(score.score, 98);
  assert.equal(score.grade, 'Excellent');
  assert.equal(score.confidence, 'high');
  assert.equal(score.categories.length, 5);
  assert.equal(score.categories.find((category) => category.id === 'memory-integrity'), undefined);
  assert.equal(score.categories.find((category) => category.id === 'windows').score, 100);
  assert.equal(score.categories.find((category) => category.id === 'network').available, true);
  assert.match(score.summary, /No obvious bottleneck/);
  assert.equal(gradeFor(98), 'Excellent');
});

test('penalizes real pressure and does not invent a network category without sample', () => {
  const score = buildPerformanceScore({
    live: { cpuLoad: 85, memUsed: 30 * GB, memTotal: 32 * GB },
    disk: { total: 1000 * GB, free: 50 * GB },
    audit: {
      items: auditItems({
        gameMode: 'warn',
        capture: 'info',
        windowed: 'warn',
        powerPlan: 'Power saver',
      }),
      warnings: 2,
    },
  });

  assert.ok(score.score < 45, `expected a low score, got ${score.score}`);
  assert.equal(score.grade, 'Poor');
  assert.equal(score.confidence, 'medium');
  assert.equal(score.categories.find((category) => category.id === 'network').available, false);
  assert.equal(score.categories.find((category) => category.id === 'network').score, null);
  assert.ok(score.score < healthyScore().score);
  assert.ok(score.recommendations.length > 0);
});

test('compare before and after by category and keep absent network as null', () => {
  const after = healthyScore();
  const before = buildPerformanceScore({
    live: { cpuLoad: 70, memUsed: 28 * GB, memTotal: 32 * GB },
    disk: { total: 1000 * GB, free: 100 * GB },
    audit: {
      items: auditItems({ gameMode: 'warn', powerPlan: 'Balanced' }),
      warnings: 1,
    },
  });

  const comparison = comparePerformanceScores(before, after);
  assert.equal(comparison.before, before.score);
  assert.equal(comparison.after, after.score);
  assert.equal(comparison.delta, after.score - before.score);
  assert.ok(comparison.delta > 0);
  assert.equal(comparison.categories.length, 5);
  assert.equal(comparison.categories.find((category) => category.id === 'network').before, null);
  assert.ok(comparison.categories.find((category) => category.id === 'cpu').delta > 0);
});

test('tolerates a lost ICMP reply and recognizes a performance OEM power plan', () => {
  const score = buildPerformanceScore({
    live: { cpuLoad: 20, memUsed: 11.5 * GB, memTotal: 32 * GB },
    disk: { total: 1800 * GB, free: 1150 * GB },
    audit: {
      items: auditItems({ powerPlan: 'Paragon Perf V4 Power Plan' }),
      warnings: 1,
    },
    latency: {
      targets: [
        { id: 'internet', sent: 5, received: 4, lossCount: 1, avg: 13, jitter: 1.7, lossPercent: 20 },
      ],
    },
  });

  const network = score.categories.find((category) => category.id === 'network');
  const windows = score.categories.find((category) => category.id === 'windows');
  assert.equal(network.available, true);
  assert.ok(network.score >= 85, `expected a tolerant network score, got ${network.score}`);
  assert.match(network.detail, /4\/5 replies/);
  assert.equal(windows.score, 100);
  assert.ok(score.score >= 90, `expected a high score, got ${score.score}`);
});

test('marks a nearly lost ICMP sample as unfinished instead of scoring it', () => {
  const score = buildPerformanceScore({
    live: { cpuLoad: 20, memUsed: 12 * GB, memTotal: 32 * GB },
    disk: { total: 1000 * GB, free: 400 * GB },
    audit: { items: auditItems(), warnings: 1 },
    latency: {
      targets: [
        { id: 'internet', sent: 5, received: 1, lossCount: 4, avg: 40, jitter: 10, lossPercent: 80 },
      ],
    },
  });

  const network = score.categories.find((category) => category.id === 'network');
  assert.equal(network.available, false);
  assert.equal(network.score, null);
  assert.match(network.detail, /Inconclusive/);
  assert.equal(score.confidence, 'medium');
  assert.ok(score.score > 80);
});

test('the comparison preserves the unfinished network as null instead of inventing a crash', () => {
  const before = healthyScore();
  const after = buildPerformanceScore({
    live: { cpuLoad: 10, memUsed: 9 * GB, memTotal: 32 * GB },
    disk: { total: 1000 * GB, free: 400 * GB },
    audit: { items: auditItems(), warnings: 1 },
    latency: {
      targets: [
        { id: 'internet', sent: 5, received: 1, lossCount: 4, avg: 40, jitter: 10, lossPercent: 80 },
      ],
    },
  });

  const comparison = comparePerformanceScores(before, after);
  const network = comparison.categories.find((category) => category.id === 'network');
  assert.equal(network.before, 100);
  assert.equal(network.after, null);
  assert.equal(network.delta, null);
});

test('keeps the raw ratios inside 0 to 100 when a read is impossible', () => {
  // Windows can report more used memory than total (compressed memory), and a
  // disk read can report more free space than the size. The category clamps
  // that before scoring; the raw metric used to pass 116 straight through.
  const score = buildPerformanceScore({
    live: { cpuLoad: 10, memUsed: 40 * GB, memTotal: 32 * GB },
    disk: { total: 1000 * GB, free: 1200 * GB },
    audit: { items: auditItems(), warnings: 1 },
  });

  assert.equal(score.metrics.memoryUsedPercent, 100);
  assert.equal(score.metrics.diskFreePercent, 100);
  assert.equal(score.categories.find((category) => category.id === 'memory').score, 0);
  assert.match(score.categories.find((category) => category.id === 'memory').detail, /^100% used/);
});

test('shows free memory below one gigabyte in megabytes, not zero', () => {
  // 0.4 GB free on a 16 GB PC printed "0 GB free" next to "98% used".
  const score = buildPerformanceScore({
    live: { cpuLoad: 10, memUsed: 15.6 * GB, memTotal: 16 * GB },
    disk: { total: 1000 * GB, free: 400 * GB },
    audit: { items: auditItems(), warnings: 1 },
  });
  const memory = score.categories.find((category) => category.id === 'memory');
  assert.equal(memory.detail, '98% used · 410 MB free');

  const withDecimals = buildPerformanceScore({
    live: { cpuLoad: 10, memUsed: 11.75 * GB, memTotal: 16 * GB },
    disk: { total: 1000 * GB, free: 400 * GB },
    audit: { items: auditItems(), warnings: 1 },
  });
  assert.equal(
    withDecimals.categories.find((category) => category.id === 'memory').detail,
    '73% used · 4.3 GB free'
  );
});

test('does not round the memory share to 100% while memory is free', () => {
  // 10 MB free of 16 GB rounded the share to 100 and the detail read
  // "100% used · 10 MB free".
  const score = buildPerformanceScore({
    live: { cpuLoad: 10, memUsed: 15.99 * GB, memTotal: 16 * GB },
    disk: { total: 1000 * GB, free: 400 * GB },
    audit: { items: auditItems(), warnings: 1 },
  });
  const memory = score.categories.find((category) => category.id === 'memory');
  assert.equal(memory.detail, '99% used · 10 MB free');
  assert.equal(score.metrics.memoryUsedPercent, 99);
});

test('shows small free space as less than one megabyte, not zero', () => {
  // A read with 300 KB free printed "0 MB", which reads as a full disk.
  const score = buildPerformanceScore({
    live: { cpuLoad: 10, memUsed: 1 * GB, memTotal: 32 * GB },
    disk: { total: 1000 * GB, free: 300 * 1024 },
    audit: { items: auditItems(), warnings: 1 },
  });
  const storage = score.categories.find((category) => category.id === 'storage');
  assert.match(storage.detail, /<1 MB available/);
});
