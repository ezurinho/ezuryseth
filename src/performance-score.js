'use strict';

const GB = 1024 ** 3;
const MB = 1024 ** 2;

const WEIGHTS = {
  cpu: 30,
  memory: 20,
  storage: 15,
  windows: 20,
  network: 15,
};

const LABELS = {
  cpu: 'CPU',
  memory: 'Memory',
  storage: 'Storage',
  windows: 'Windows',
  network: 'Network',
};

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

function round(value, decimals = 0) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function formatGb(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value < 0) return '—';
  if (value === 0) return '0 MB';
  // 300 KB is free space, not zero: "0 MB" read as a full disk.
  if (value < MB) return '<1 MB';
  // Rounding to whole GB hid the last free slice: 0.4 GB printed "0 GB free"
  // next to "98% used". Keep megabytes below one GB and one decimal below 10.
  if (value < 1023.5 * MB) return `${Math.round(value / MB)} MB`;
  const gb = value / GB;
  if (gb < 10) return `${round(gb, 1)} GB`;
  return `${Math.round(gb)} GB`;
}

// A rounded 100 next to free memory reads as a full PC. Keep 100 for a read
// where nothing is free, and cap the display at 99 while a slice is left.
function memoryUsedPercent(total, used) {
  const all = Number(total);
  const taken = Number(used);
  if (!Number.isFinite(all) || all <= 0 || !Number.isFinite(taken)) return 0;
  const percent = clamp((taken / all) * 100);
  return all - taken > 0 ? Math.min(99, round(percent)) : round(percent);
}

function gradeFor(score) {
  if (score >= 90) return 'Excellent';
  if (score >= 75) return 'Good';
  if (score >= 60) return 'Fair';
  if (score >= 40) return 'Needs attention';
  return 'Poor';
}

function cpuMetric(live = {}) {
  const load = Number(live.cpuLoad);
  if (!Number.isFinite(load)) return null;
  const normalized = clamp(load);
  return {
    score: round(100 - normalized),
    detail: `${round(normalized)}% load`,
  };
}

function memoryMetric(live = {}) {
  const total = Number(live.memTotal);
  const used = Number(live.memUsed);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(used) || used < 0) return null;

  const percent = clamp((used / total) * 100);
  const free = Math.max(0, total - used);
  let score;
  if (percent <= 40) score = 100;
  else if (percent <= 70) score = 100 - ((percent - 40) / 30) * 20;
  else if (percent <= 85) score = 80 - ((percent - 70) / 15) * 30;
  else score = 50 - ((percent - 85) / 15) * 50;

  return {
    score: round(score),
    detail: `${memoryUsedPercent(total, used)}% used · ${formatGb(free)} free`,
  };
}

function storageMetric(disk = null) {
  const total = Number(disk?.total);
  const free = Number(disk?.free);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(free) || free < 0) return null;

  const percent = clamp((free / total) * 100);
  let score;
  if (percent >= 20) score = 100;
  else if (percent >= 10) score = 60 + (percent - 10) * 4;
  else score = percent * 6;

  return {
    score: round(score),
    detail: `${round(percent)}% free · ${formatGb(free)} available`,
  };
}

function stateScore(item) {
  if (!item) return null;
  if (item.state === 'ok') return 100;
  if (item.state === 'warn') return 45;
  if (item.state === 'error') return 20;
  return 90;
}

/**
 * Custom OEM plans (for example "Paragon Perf V4") are performance plans even
 * when they do not use Microsoft's exact names. Check the power-saver words
 * first so "Power saver" is never mistaken for a performance plan.
 */
function powerPlanScore(value) {
  const text = String(value || '').toLowerCase();
  if (/power saver|ahorro/.test(text)) return 45;
  if (/ultimate|high performance|alto rendimiento|perf|performance/.test(text)) return 100;
  if (/balanced|equilibrado/.test(text)) return 80;
  return 85;
}

function windowsMetric(audit = null) {
  const items = Array.isArray(audit?.items) ? audit.items : [];
  if (!items.length) return null;

  const find = (id) => items.find((item) => item.id === id) || null;
  const weighted = [];

  const gameMode = find('game-mode');
  if (gameMode) weighted.push({ weight: 2, score: stateScore(gameMode) });

  const capture = find('capture');
  if (capture) weighted.push({ weight: 1, score: stateScore(capture) });

  const windowed = find('windowed-optimizations');
  if (windowed) weighted.push({ weight: 1, score: stateScore(windowed) });

  const power = find('power-plan');
  if (power) weighted.push({ weight: 2, score: powerPlanScore(power.value) });

  if (!weighted.length) return null;

  const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0);
  const score = weighted.reduce((sum, item) => sum + item.score * item.weight, 0) / totalWeight;
  const warnings = items.filter((item) => item.state === 'warn').length;
  const powerLabel = power?.value ? `Power plan: ${power.value}` : 'Power plan not reported';

  return {
    score: round(score),
    detail: warnings
      ? `${warnings} warning${warnings === 1 ? '' : 's'} · ${powerLabel}`
      : `Game Mode and capture look ready · ${powerLabel}`,
  };
}

function networkMetric(latency = null) {
  const targets = Array.isArray(latency?.targets) ? latency.targets : [];
  const internet =
    targets.find((target) => target.id === 'internet') ||
    targets.find((target) => Number(target.received) > 0) ||
    null;
  if (!internet) return null;

  const sent = Number(internet.sent);
  const received = Number(internet.received);
  const avg = Number(internet.avg);
  const jitter = Number(internet.jitter);
  const loss = Number(internet.lossPercent);
  if (!Number.isFinite(received) || received <= 0 || !Number.isFinite(avg)) return null;

  const sampleSize = Number.isFinite(sent) && sent > 0 ? Math.max(round(sent), received) : received;
  const replies = `${received}/${sampleSize} replies`;
  const safeJitter = Number.isFinite(jitter) ? Math.max(0, jitter) : 0;
  const safeLoss = Number.isFinite(loss) ? Math.max(0, loss) : 0;

  // ICMP can be rate-limited, and 1 lost packet out of 5 is 20%. A single lost
  // reply must not turn a fast connection into 0/100; a mostly lost sample is
  // inconclusive instead of a score.
  if (received === 1 || safeLoss >= 60) {
    return {
      inconclusive: true,
      detail: `Inconclusive ICMP sample · ${replies}`,
    };
  }

  let score = 100;
  if (avg > 30) score -= (avg - 30) * 0.6;
  if (safeJitter > 3) score -= (safeJitter - 3) * 1.5;
  if (safeLoss > 5) score -= Math.min(35, (safeLoss - 5) * 0.6);

  return {
    score: round(clamp(score)),
    detail: `${round(avg)} ms · ${round(safeJitter)} ms jitter · ${round(safeLoss)}% loss · ${replies}`,
  };
}

function confidenceFor(categories) {
  const available = categories.filter((category) => category.available).length;
  if (available >= 5) return 'high';
  if (available >= 3) return 'medium';
  return 'low';
}

function recommendationsFor(categories) {
  const copy = {
    cpu: 'Close CPU-heavy background apps if the CPU stays high.',
    memory: 'Close unused apps or run the memory step.',
    storage: 'Free space on the Windows drive; keep at least 15–20% free.',
    windows: 'Review the Windows readiness warnings and run OPTIMIZE NOW.',
    network: 'Test again and prefer Ethernet if possible; the app cannot fix ISP routing.',
  };

  return categories
    .filter((category) => category.available && category.score < 75)
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map((category) => copy[category.id])
    .filter(Boolean);
}

function buildPerformanceScore({
  live = {},
  audit = null,
  disk = null,
  latency = null,
  now = new Date(),
} = {}) {
  const metrics = [
    ['cpu', cpuMetric(live)],
    ['memory', memoryMetric(live)],
    ['storage', storageMetric(disk)],
    ['windows', windowsMetric(audit)],
    ['network', networkMetric(latency)],
  ];

  const categories = metrics.map(([id, metric]) => ({
    id,
    label: LABELS[id],
    weight: WEIGHTS[id],
    available: Boolean(metric && !metric.inconclusive),
    score: metric && !metric.inconclusive ? round(metric.score) : null,
    detail: metric?.detail || 'Not available in this check',
  }));

  const available = categories.filter((category) => category.available);
  if (!available.length) {
    throw new Error('Windows did not return enough data for a PC score.');
  }

  const totalWeight = available.reduce((sum, category) => sum + category.weight, 0);
  const score = round(
    available.reduce((sum, category) => sum + category.score * category.weight, 0) / totalWeight
  );
  const weakest = [...available].sort((a, b) => a.score - b.score)[0];
  const grade = gradeFor(score);
  const recommendations = recommendationsFor(categories);
  const summary =
    score >= 85
      ? 'No obvious bottleneck in these checks.'
      : `${weakest.label} has the most room (${weakest.score}/100).`;

  return {
    version: 1,
    score,
    grade,
    summary,
    confidence: confidenceFor(categories),
    categories,
    recommendations:
      recommendations.length
        ? recommendations
        : ['No obvious bottleneck in these checks. This is not an FPS benchmark.'],
    metrics: {
      cpuLoad: Number.isFinite(Number(live.cpuLoad)) ? round(Number(live.cpuLoad)) : null,
      // The category score clamps the ratio, so the raw metric must clamp too.
      // A read where used is above total (compressed or cached memory) used to
      // report 116% used next to a category that said 100%.
      memoryUsedPercent: memoryMetric(live)
        ? memoryUsedPercent(Number(live.memTotal), Number(live.memUsed))
        : null,
      memoryFree: Number.isFinite(Number(live.memTotal)) && Number.isFinite(Number(live.memUsed))
        ? Math.max(0, Number(live.memTotal) - Number(live.memUsed))
        : null,
      diskFreePercent: storageMetric(disk)
        ? round(clamp((Number(disk.free) / Number(disk.total)) * 100))
        : null,
      diskFree: Number.isFinite(Number(disk?.free)) ? Number(disk.free) : null,
      windowsWarnings: Array.isArray(audit?.items)
        ? audit.items.filter((item) => item.state === 'warn').length
        : null,
    },
    checkedAt: new Date(now).toISOString(),
  };
}

function comparePerformanceScores(before, after) {
  if (!before || !after) return null;

  const beforeById = new Map((before.categories || []).map((category) => [category.id, category]));
  const categories = (after.categories || []).map((category) => {
    const previous = beforeById.get(category.id);
    const beforeScore = previous?.available ? previous.score : null;
    const afterScore = category.available ? category.score : null;
    return {
      id: category.id,
      label: category.label,
      before: beforeScore,
      after: afterScore,
      delta:
        beforeScore !== null && afterScore !== null
          ? round(afterScore - beforeScore)
          : null,
    };
  });

  return {
    before: before.score,
    after: after.score,
    delta: round(after.score - before.score),
    grade: after.grade,
    categories,
  };
}

module.exports = {
  WEIGHTS,
  buildPerformanceScore,
  comparePerformanceScores,
  gradeFor,
};
