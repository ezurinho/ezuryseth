'use strict';

const os = require('node:os');

const WINDOWS_11_BUILD = 22000;
const WINDOWS_10_BUILD = 10240;
const LOW_MEMORY_BYTES = 8 * 1024 ** 3;

function parseWindowsBuild(release) {
  const text = String(release || '').trim();
  const match = text.match(/^(\d+)\.(\d+)\.(\d+)(?:\.\d+)?$/);
  if (!match) return null;
  const build = Number(match[3]);
  return Number.isInteger(build) && build > 0 ? build : null;
}

function windowsNameForBuild(build) {
  const value = Number(build);
  if (!Number.isInteger(value) || value <= 0) return 'Windows';
  if (value >= WINDOWS_11_BUILD) return 'Windows 11';
  if (value >= WINDOWS_10_BUILD) return 'Windows 10';
  return 'Windows 8.1 or earlier';
}

/**
 * A Windows 11-only value is harmless on Windows 10, but writing it there is
 * not a real optimization. Skip it instead of inflating the applied count.
 */
function isTweakAvailable(tweak, windowsBuild = null) {
  if (!tweak) return false;
  const build = Number(windowsBuild);
  if (!tweak.windows11Only || !Number.isInteger(build) || build <= 0) return true;
  return build >= WINDOWS_11_BUILD;
}

function classifyDevice({
  platform = process.platform,
  release = os.release(),
  totalmem = os.totalmem(),
  battery = null,
  chassis = null,
} = {}) {
  const windowsBuild = platform === 'win32' ? parseWindowsBuild(release) : null;
  const windowsName = platform === 'win32' ? windowsNameForBuild(windowsBuild) : 'Windows';
  const batteryKnown = battery && typeof battery.hasbattery === 'boolean';
  const batteryPresent = batteryKnown ? battery.hasbattery === true : null;
  const chassisType = String(chassis?.type || '').trim().toLowerCase();
  const chassisLaptop = /notebook|laptop|portable|tablet|convertible|detachable/.test(chassisType);
  const chassisDesktop = /desktop|tower|rack|all-in-one|mini pc/.test(chassisType);

  let isLaptop = null;
  if (batteryPresent === true || chassisLaptop) isLaptop = true;
  else if (batteryPresent === false || chassisDesktop) isLaptop = false;

  const onBattery =
    battery && battery.acconnected === false
      ? true
      : battery && battery.acconnected === true
        ? false
        : null;
  const totalBytes = Math.max(0, Number(totalmem) || 0);

  return Object.freeze({
    platform,
    windowsBuild,
    windowsName,
    isWindows10: windowsBuild !== null && windowsBuild < WINDOWS_11_BUILD,
    isWindows11: windowsBuild !== null && windowsBuild >= WINDOWS_11_BUILD,
    isSupported: platform === 'win32' && windowsBuild !== null && windowsBuild >= WINDOWS_10_BUILD,
    isLaptop,
    onBattery,
    totalMemoryBytes: totalBytes,
    lowMemory: totalBytes > 0 && totalBytes < LOW_MEMORY_BYTES,
    deviceKind: isLaptop === true ? 'laptop' : isLaptop === false ? 'desktop' : 'unknown',
  });
}

function deviceLabel(profile) {
  if (!profile) return 'Unknown device';
  const kind = profile.deviceKind === 'laptop'
    ? 'Laptop'
    : profile.deviceKind === 'desktop'
      ? 'Desktop'
      : 'Unknown device';
  if (profile.onBattery === true) return `${kind} · on battery`;
  if (profile.onBattery === false) return `${kind} · plugged in`;
  return kind;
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

/**
 * Reads the battery and chassis only when a pass needs to choose a safe power
 * policy. Detection failure is not fatal: unknown devices keep their plan.
 */
async function detectDeviceProfile({
  platform = process.platform,
  release = os.release(),
  totalmem = os.totalmem(),
  systeminformation = null,
  timeoutMs = 3000,
} = {}) {
  let battery = null;
  let chassis = null;

  if (platform === 'win32') {
    try {
      const si = systeminformation || require('systeminformation');
      const [batteryResult, chassisResult] = await Promise.allSettled([
        withTimeout(si.battery(), timeoutMs, 'Battery detection'),
        withTimeout(si.chassis(), timeoutMs, 'Chassis detection'),
      ]);
      if (batteryResult.status === 'fulfilled') battery = batteryResult.value;
      if (chassisResult.status === 'fulfilled') chassis = chassisResult.value;
    } catch {
      // Device detection is best-effort; classifyDevice returns unknown below.
    }
  }

  return classifyDevice({ platform, release, totalmem, battery, chassis });
}

module.exports = {
  LOW_MEMORY_BYTES,
  WINDOWS_10_BUILD,
  WINDOWS_11_BUILD,
  classifyDevice,
  detectDeviceProfile,
  deviceLabel,
  isTweakAvailable,
  parseWindowsBuild,
  windowsNameForBuild,
};
