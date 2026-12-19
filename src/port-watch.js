'use strict';

// Watched ports: a small list of port numbers the app keeps an eye on between
// scans. The renderer stores it in prefs and compares two scans; nothing here
// touches the network or the process list.

const MAX_WATCH_PORTS = 24;

function normalizePortWatch(input) {
  const list = Array.isArray(input) ? input : [];
  const seen = new Set();
  for (const item of list) {
    const number = Math.trunc(Number(item));
    if (!Number.isFinite(number) || number < 1 || number > 65535) continue;
    seen.add(number);
    if (seen.size >= MAX_WATCH_PORTS) break;
  }
  return [...seen].sort((a, b) => a - b);
}

function openPortMap(ports) {
  const map = new Map();
  for (const port of Array.isArray(ports) ? ports : []) {
    const number = Math.trunc(Number(port && port.port));
    if (!Number.isFinite(number) || number < 1) continue;
    // The first listener wins so the label stays stable when a port is bound
    // on both IPv4 and IPv6 by the same process.
    if (!map.has(number)) map.set(number, String(port.process || 'unknown'));
  }
  return map;
}

// First scan (previous === null) is a baseline: it never reports events.
// Later scans report a watched port that appeared (opened) or vanished (closed).
function watchDiff(previousPorts, nextPorts, watch) {
  const wanted = normalizePortWatch(watch);
  const opened = [];
  const closed = [];
  if (previousPorts === null || previousPorts === undefined) {
    return { opened, closed, first: true };
  }
  const before = openPortMap(previousPorts);
  const after = openPortMap(nextPorts);
  for (const number of wanted) {
    const was = before.has(number);
    const now = after.has(number);
    if (now && !was) opened.push({ port: number, process: after.get(number) });
    if (was && !now) closed.push({ port: number });
  }
  return { opened, closed, first: false };
}

// Watched ports with their current state, for the chips under the filter box.
function watchStates(watch, ports) {
  const open = openPortMap(ports);
  return normalizePortWatch(watch).map((number) => ({
    port: number,
    open: open.has(number),
    process: open.has(number) ? open.get(number) : '',
  }));
}

module.exports = {
  MAX_WATCH_PORTS,
  normalizePortWatch,
  watchDiff,
  watchStates,
};
