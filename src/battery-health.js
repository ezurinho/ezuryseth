'use strict';

function numberOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function clampPercent(value) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function emptyBattery(state, detail, error = false) {
  return Object.freeze({
    available: false,
    error,
    state,
    detail,
    percent: null,
    health: null,
    cycles: null,
    minutes: null,
  });
}

/**
 * Turns the raw systeminformation battery object into the four numbers the
 * window shows. Capacity health is the full charge capacity divided by the
 * design capacity; a battery that does not report both stays without a health
 * figure instead of showing a guessed one.
 */
function summarizeBattery(raw) {
  if (!raw || typeof raw !== 'object' || raw.hasbattery !== true) {
    return emptyBattery('AC power', 'No battery detected. This PC runs on AC power.');
  }

  const percentValue = numberOrNull(raw.percent);
  const designed = numberOrNull(raw.designedcapacity);
  const maximum = numberOrNull(raw.maxcapacity);
  const cyclesValue = numberOrNull(raw.cyclecount);
  const minutesValue = numberOrNull(raw.timeremaining);

  const percent = percentValue === null ? null : clampPercent(percentValue);
  const health =
    designed !== null && designed > 0 && maximum !== null && maximum > 0
      ? clampPercent((maximum / designed) * 100)
      : null;
  const cycles =
    cyclesValue !== null && cyclesValue >= 0 ? Math.round(cyclesValue) : null;
  const minutes =
    raw.acconnected !== true && minutesValue !== null && minutesValue > 0
      ? Math.round(minutesValue)
      : null;

  const state =
    raw.ischarging === true
      ? 'Charging'
      : raw.acconnected === true
        ? 'Plugged in'
        : raw.acconnected === false
          ? 'On battery'
          : 'Battery present';
  const detail =
    health === null
      ? 'Battery is present. Windows did not report both capacities.'
      : `Full charge is ${health}% of the design capacity.`;

  return Object.freeze({
    available: true,
    error: false,
    state,
    detail,
    percent,
    health,
    cycles,
    minutes,
  });
}

function withTimeout(promise, milliseconds, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), milliseconds);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

async function readBatteryHealth({
  platform = process.platform,
  systeminformation = null,
  timeoutMs = 3000,
} = {}) {
  if (platform !== 'win32') {
    return emptyBattery('AC power', 'Battery data is read on Windows.');
  }

  try {
    const si = systeminformation || require('systeminformation');
    const battery = await withTimeout(si.battery(), timeoutMs, 'Battery read');
    return summarizeBattery(battery);
  } catch {
    return emptyBattery('Battery unavailable', 'Windows did not return battery data.', true);
  }
}

module.exports = {
  readBatteryHealth,
  summarizeBattery,
};
