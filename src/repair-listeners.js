'use strict';

// Closes the listeners the ports card flags: TCP ports reachable from the
// network (0.0.0.0, ::, a LAN address) held by an ordinary user process.
// Loopback listeners (127.0.0.1, ::1) are never touched: a local dev server
// or a database bound to localhost is not exposure. Windows services and
// critical processes are refused by name and by pid, so a stale row can never
// take down System, lsass or Explorer.
const { execFile } = require('node:child_process');

const KILL_TIMEOUT_MS = 8000;
const MIN_KILLABLE_PID = 8;

// Lowercase process names without .exe. A listener held by any of these is
// reported as skipped, never killed.
const CRITICAL_PROCESSES = new Set([
  'system', 'system idle process', 'idle', 'registry', 'memory compression', 'memcompression',
  'smss', 'csrss', 'wininit', 'winlogon', 'services', 'lsass', 'lsaiso', 'lsm',
  'svchost', 'fontdrvhost', 'dwm', 'explorer', 'sihost', 'taskhostw', 'ctfmon',
  'runtimebroker', 'searchhost', 'startmenuexperiencehost', 'shellexperiencehost',
  'spoolsv', 'msmpeng', 'msmpsvc', 'nissrv', 'securityhealthservice', 'securityhealthsystray',
  'wudfhost', 'dashost', 'audiodg', 'conhost', 'winlogon', 'wlanext', 'spooler',
  'antimalware service executable', 'ezuryseth', 'electron',
]);

function text(value) {
  return typeof value === 'string' ? value.trim() : value === null || value === undefined ? '' : String(value).trim();
}

function pidNumber(value) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= 4294967295 ? number : 0;
}

function normalizedName(name) {
  return text(name).toLowerCase().replace(/\.exe$/, '');
}

function isCriticalProcess(name, pid, selfPid) {
  const id = pidNumber(pid);
  if (id < MIN_KILLABLE_PID) return true;
  if (selfPid && id === pidNumber(selfPid)) return true;
  const lower = normalizedName(name);
  if (!lower || lower === 'unknown') return true;
  if (CRITICAL_PROCESSES.has(lower)) return true;
  return false;
}

// One entry per pid holding at least one exposed listener. Ports are listed
// so the result can say what was freed.
function repairTargets(ports, { selfPid = process.pid } = {}) {
  const list = Array.isArray(ports) ? ports : [];
  const byPid = new Map();
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const exposed = row.exposed === true || row.scope === 'exposed';
    if (!exposed) continue;
    const pid = pidNumber(row.pid);
    const name = text(row.process);
    if (isCriticalProcess(name, pid, selfPid)) continue;
    const port = pidNumber(row.port);
    if (!byPid.has(pid)) byPid.set(pid, { pid, process: name, ports: [], addresses: [] });
    const target = byPid.get(pid);
    if (port && !target.ports.includes(port)) target.ports.push(port);
    const address = text(row.address);
    if (address && !target.addresses.includes(address)) target.addresses.push(address);
  }
  return [...byPid.values()]
    .map((target) => ({
      ...target,
      ports: [...target.ports].sort((a, b) => a - b),
      addresses: [...target.addresses].sort(),
    }))
    .sort((left, right) => left.ports[0] - right.ports[0] || left.pid - right.pid);
}

// Only pids the caller listed AND the fresh scan still flags are allowed.
// A null/omitted list means "all flagged targets". A pid that is not flagged
// now (the process exited, the port closed, it became critical) is skipped.
function repairPlan(ports, requestedPids, { selfPid = process.pid } = {}) {
  const targets = repairTargets(ports, { selfPid });
  const flagged = new Set((Array.isArray(ports) ? ports : [])
    .filter((row) => row && (row.exposed === true || row.scope === 'exposed'))
    .map((row) => pidNumber(row.pid)));
  const allowed = new Set(targets.map((target) => target.pid));
  const requested = Array.isArray(requestedPids)
    ? [...new Set(requestedPids.map(pidNumber).filter((pid) => pid > 0))]
    : null;
  const plan = requested === null
    ? targets
    : targets.filter((target) => requested.includes(target.pid));
  const skipped = (requested || [])
    .filter((pid) => !allowed.has(pid))
    .map((pid) => ({
      pid,
      ports: [],
      process: '',
      reason: flagged.has(pid) ? 'protected process' : 'not a flagged listener',
    }));
  return { targets, plan, skipped };
}

function killProcessTree(pid, {
  platform = process.platform,
  exec = execFile,
  timeout = KILL_TIMEOUT_MS,
} = {}) {
  return new Promise((resolve) => {
    if (platform !== 'win32') {
      resolve({ ok: false, detail: 'Only available on Windows.' });
      return;
    }
    if (pidNumber(pid) < MIN_KILLABLE_PID) {
      resolve({ ok: false, detail: 'Refused: protected process.' });
      return;
    }
    try {
      exec(
        'taskkill.exe',
        ['/PID', String(pid), '/T', '/F'],
        { windowsHide: true, timeout, maxBuffer: 256 * 1024 },
        (error, stdout, stderr) => {
          const detail = `${text(stdout)} ${text(stderr)}`.trim();
          if (error) {
            const gone = /not found|no running instance/i.test(detail);
            resolve({ ok: false, detail: detail || error.message, gone });
            return;
          }
          resolve({ ok: true, detail: detail || 'stopped' });
        }
      );
    } catch (error) {
      resolve({ ok: false, detail: error.message });
    }
  });
}

// Kills one target at a time so Cancel takes effect between processes. Each
// kill result is recorded; a failure never stops the rest.
async function repairListeners({
  ports,
  pids = null,
  selfPid = process.pid,
  platform = process.platform,
  isCancelled = () => false,
  kill = killProcessTree,
  onStep = () => {},
} = {}) {
  if (platform !== 'win32') {
    return { ok: false, platform, closed: [], skipped: [], failed: [], cancelled: false, detail: 'Repair is only available on Windows.' };
  }
  const { plan, skipped } = repairPlan(ports, pids, { selfPid });
  const closed = [];
  const failed = [];
  let cancelled = false;
  for (const target of plan) {
    if (isCancelled()) {
      cancelled = true;
      break;
    }
    onStep(target);
    const result = await kill(target.pid);
    if (result && result.ok) {
      closed.push({ pid: target.pid, process: target.process, ports: target.ports });
    } else {
      failed.push({
        pid: target.pid,
        process: target.process,
        ports: target.ports,
        detail: (result && result.detail) || 'could not stop the process',
        gone: Boolean(result && result.gone),
      });
    }
  }
  const remaining = cancelled ? plan.slice(closed.length + failed.length).map((t) => ({ pid: t.pid, process: t.process, ports: t.ports })) : [];
  return {
    ok: true,
    platform,
    closed,
    failed,
    skipped,
    cancelled,
    remaining,
    detail: `${closed.length} closed · ${failed.length} failed${skipped.length ? ` · ${skipped.length} skipped` : ''}${cancelled ? ' · cancelled' : ''}.`,
  };
}

module.exports = {
  CRITICAL_PROCESSES,
  KILL_TIMEOUT_MS,
  MIN_KILLABLE_PID,
  isCriticalProcess,
  repairTargets,
  repairPlan,
  killProcessTree,
  repairListeners,
};
