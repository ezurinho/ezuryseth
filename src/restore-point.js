'use strict';

const { execFile } = require('node:child_process');

const RESTORE_POINT_ARGS = [
  '-NoProfile',
  '-NonInteractive',
  '-ExecutionPolicy',
  'Bypass',
  '-Command',
  'Checkpoint-Computer -Description "Ezuryseth pass" -RestorePointType MODIFY_SETTINGS',
];

function runCheckpointComputer(command, args) {
  return new Promise((resolve) => {
    execFile(command, args, { windowsHide: true, timeout: 60000 }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        stdout: String(stdout || ''),
        stderr: String(stderr || (error ? error.message : '')),
      });
    });
  });
}

async function createRestorePoint({ isAdmin = false, platform = process.platform, runner = runCheckpointComputer } = {}) {
  if (platform !== 'win32') {
    return { status: 'skipped', ok: false, reason: 'Only available on Windows.' };
  }
  if (!isAdmin) {
    return { status: 'skipped', ok: false, reason: 'Needs administrator rights.' };
  }
  if (typeof runner !== 'function') {
    return { status: 'failed', ok: false, reason: 'The restore point runner is not available.' };
  }
  try {
    const result = await runner('powershell.exe', RESTORE_POINT_ARGS);
    if (result && result.ok) {
      return { status: 'created', ok: true, reason: 'Restore point created.' };
    }
    const reason = String((result && (result.stderr || result.stdout)) || 'Checkpoint-Computer failed.')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
    return { status: 'failed', ok: false, reason: reason || 'Checkpoint-Computer failed.' };
  } catch (error) {
    return { status: 'failed', ok: false, reason: String(error && error.message ? error.message : error).slice(0, 180) };
  }
}

function restorePointStep(result) {
  const value = result || { status: 'skipped', ok: false, reason: 'Not requested.' };
  if (value.status === 'created') {
    return {
      id: 'restore-point',
      status: 'ok',
      title: 'System restore point',
      detail: 'Restore point created before the pass.',
    };
  }
  if (value.status === 'skipped') {
    return {
      id: 'restore-point',
      status: 'info',
      title: 'System restore point',
      detail: `Restore point skipped: ${value.reason}`,
    };
  }
  return {
    id: 'restore-point',
    status: 'warn',
    title: 'System restore point',
    detail: `Restore point not created: ${value.reason}`,
  };
}

module.exports = {
  createRestorePoint,
  restorePointStep,
  RESTORE_POINT_ARGS,
};
