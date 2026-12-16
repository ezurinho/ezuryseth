'use strict';

// Read-only probe for the Windows restart flags. Nothing is written: the keys
// below are the ones Windows itself sets before it asks for a restart, so a
// pending update, a pending servicing package or a pending file rename is
// visible without touching a value.
const { execFile } = require('node:child_process');

const REBOOT_KEYS = Object.freeze([
  {
    id: 'servicing',
    label: 'Windows servicing',
    key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Component Based Servicing\\RebootPending',
  },
  {
    id: 'update',
    label: 'Windows update',
    key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\WindowsUpdate\\Auto Update\\RebootRequired',
  },
  {
    id: 'packages',
    label: 'Pending packages',
    key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Component Based Servicing\\PackagesPending',
  },
]);

const PENDING_RENAME_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager';
const PENDING_RENAME_NAME = 'PendingFileRenameOperations';
const QUERY_TIMEOUT_MS = 2500;

function runRegQuery(command, args) {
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

// `reg query KEY /v VALUE` prints one line with the value name and its type.
// The data follows the type on the same line, or on the next lines for a
// REG_MULTI_SZ value. An empty value is listed with no data after the type,
// which is not a pending rename.
function hasPendingRename(stdout) {
  const lines = String(stdout || '').split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/PendingFileRenameOperations\s+REG_[A-Z_]+\s*(.*)$/i);
    if (!match) continue;
    if (match[1].trim()) return true;
    for (let next = index + 1; next < lines.length; next += 1) {
      const rest = lines[next].trim();
      if (rest && !rest.startsWith('HKEY_')) return true;
    }
    return false;
  }
  return false;
}

async function queryPresent(runner, key) {
  try {
    const result = await runner('reg', ['query', key]);
    return Boolean(result && result.ok);
  } catch {
    return false;
  }
}

async function queryPendingRename(runner) {
  try {
    const result = await runner('reg', ['query', PENDING_RENAME_KEY, '/v', PENDING_RENAME_NAME]);
    return Boolean(result && result.ok && hasPendingRename(result.stdout));
  } catch {
    return false;
  }
}

async function readRebootPending({
  platform = process.platform,
  runner = runRegQuery,
  now = Date.now(),
} = {}) {
  const checkedAt = new Date(now).toISOString();
  if (platform !== 'win32') {
    return {
      available: false,
      pending: false,
      reasons: [],
      detail: 'Only available on Windows.',
      checkedAt,
    };
  }
  if (typeof runner !== 'function') {
    return {
      available: false,
      pending: false,
      reasons: [],
      detail: 'The registry reader is not available.',
      checkedAt,
    };
  }
  const [keyResults, rename] = await Promise.all([
    Promise.all(REBOOT_KEYS.map((entry) => queryPresent(runner, entry.key))),
    queryPendingRename(runner),
  ]);
  const reasons = [];
  REBOOT_KEYS.forEach((entry, index) => {
    if (keyResults[index]) reasons.push(entry.label);
  });
  if (rename) reasons.push('Pending file rename');
  return {
    available: true,
    pending: reasons.length > 0,
    reasons,
    detail: reasons.length
      ? `Windows asked for a restart: ${reasons.join(', ')}.`
      : 'No restart flag is set.',
    checkedAt,
  };
}

module.exports = {
  REBOOT_KEYS,
  PENDING_RENAME_KEY,
  PENDING_RENAME_NAME,
  hasPendingRename,
  readRebootPending,
};
