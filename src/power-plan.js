'use strict';

// Read-only probe for the active Windows power plan. `powercfg
// /getactivescheme` prints the scheme GUID and its name; nothing is written.
// The well-known GUIDs are classified instead of the name, because the name is
// localized while the GUID is the same on every language install.
const { execFile } = require('node:child_process');

const QUERY_TIMEOUT_MS = 2500;

const KNOWN_PLANS = Object.freeze({
  '381b4222-f694-41f0-9685-ff5bb260df2e': { kind: 'balanced', label: 'Balanced' },
  '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c': { kind: 'performance', label: 'High performance' },
  'a1841308-3541-4fab-bc81-f71556f20b4a': { kind: 'saver', label: 'Power saver' },
  'e9a42b02-d5df-448d-aa00-03f14749eb61': { kind: 'performance', label: 'Ultimate performance' },
});

function runPowercfg(command, args) {
  return new Promise((resolve) => {
    execFile(command, args, { windowsHide: true, timeout: QUERY_TIMEOUT_MS }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        stdout: String(stdout || ''),
        stderr: String(stderr || (error ? error.message : '')),
      });
    });
  });
}

// The plan name can hold its own parentheses, so take the last complete group
// on the line instead of the first.
function parseSchemeName(stdout) {
  const guidMatch = String(stdout || '').match(
    /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
  );
  if (!guidMatch) return null;
  const guid = guidMatch[1].toLowerCase();
  const rest = String(stdout || '').split(/\r?\n/).find((line) => line.toLowerCase().includes(guid));
  const match = String(rest || '').match(/\((.+)\)\s*$/);
  return { guid, name: match ? match[1].trim() : '' };
}

function classifyPlan({ guid, name }) {
  const known = KNOWN_PLANS[guid];
  if (known) {
    return { kind: known.kind, name: name || known.label };
  }
  if (/power saver/i.test(name)) return { kind: 'saver', name };
  if (/balanced/i.test(name)) return { kind: 'balanced', name };
  if (/performance/i.test(name)) return { kind: 'performance', name };
  return { kind: 'custom', name: name || 'Unnamed plan' };
}

function planDetail(plan) {
  if (plan.kind === 'saver') {
    return 'Power saver is the active power plan. Windows caps the CPU to save power.';
  }
  if (plan.kind === 'custom') {
    return `Custom power plan: ${plan.name}.`;
  }
  return `${plan.name} is the active power plan.`;
}

async function readPowerPlan({
  platform = process.platform,
  runner = runPowercfg,
  now = Date.now(),
} = {}) {
  const checkedAt = new Date(now).toISOString();
  const empty = { guid: '', name: '', kind: 'unknown' };
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      ...empty,
      detail: 'Only available on Windows.',
      checkedAt,
    };
  }
  if (typeof runner !== 'function') {
    return {
      available: false,
      readable: false,
      ...empty,
      detail: 'The power plan reader is not available.',
      checkedAt,
    };
  }
  let result;
  try {
    result = await runner('powercfg', ['/getactivescheme']);
  } catch {
    result = null;
  }
  const parsed = result && result.ok ? parseSchemeName(result.stdout) : null;
  if (!parsed) {
    return {
      available: true,
      readable: false,
      ...empty,
      detail: 'Could not read the active power plan.',
      checkedAt,
    };
  }
  const plan = classifyPlan(parsed);
  return {
    available: true,
    readable: true,
    guid: parsed.guid,
    name: plan.name,
    kind: plan.kind,
    detail: planDetail(plan),
    checkedAt,
  };
}

module.exports = {
  KNOWN_PLANS,
  parseSchemeName,
  classifyPlan,
  planDetail,
  readPowerPlan,
};
