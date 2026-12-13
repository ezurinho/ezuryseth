'use strict';

/**
 * The battery state is not static. The first version cached the whole profile
 * at boot, so a laptop unplugged at noon still told the optimizer it was on AC
 * until the app restarted. The chassis and the Windows build do not change,
 * but re-reading the profile once a minute is cheap next to that lie.
 */
function createDeviceProfileCache({ detect, now = Date.now, ttlMs = 60_000 } = {}) {
  if (typeof detect !== 'function') {
    throw new TypeError('A detect function is required.');
  }
  const life = Math.max(0, Number(ttlMs) || 0);
  let entry = null;
  let loading = null;

  function fresh(at) {
    if (life <= 0) return false;
    return entry !== null && at - entry.at < life;
  }

  async function get() {
    const at = now();
    if (fresh(at)) return entry.value;
    if (!loading) {
      loading = Promise.resolve()
        .then(() => detect())
        .then((value) => {
          entry = { value, at: now() };
          return value;
        })
        .finally(() => {
          loading = null;
        });
    }
    return loading;
  }

  function clear() {
    entry = null;
  }

  return { get, clear };
}

module.exports = { createDeviceProfileCache };
