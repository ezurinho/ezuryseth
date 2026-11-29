'use strict';

const { execFile } = require('node:child_process');
const os = require('node:os');

const SKIP_ENV = 'FPSBOOSTER_SKIP_RAM_TRIM';
const MIN_WORKING_SET_BYTES = 64 * 1024 * 1024;

const EXCLUDED_PROCESSES = Object.freeze([
  'System',
  'Idle',
  'Registry',
  'Memory Compression',
  'csrss',
  'wininit',
  'services',
  'lsass',
  'winlogon',
  'smss',
  'fontdrvhost',
  'dwm',
  'explorer',
  'sihost',
  'taskhostw',
  'ctfmon',
  'StartMenuExperienceHost',
  'ShellExperienceHost',
  'SearchHost',
  'TextInputHost',
  'RuntimeBroker',
  'ApplicationFrameHost',
  'WmiPrvSE',
  'SecurityHealthService',
  'MsMpEng',
  'NisSrv',
  'audiodg',
  'spoolsv',
  'dllhost',
  'powershell',
  'pwsh',
  'conhost',
  'node',
  'Ezuryseth',
  'FPS Booster Pro',
  'electron',
  'msedgewebview2',
]);

function quotePowerShell(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function buildTrimScript() {
  const exclude = EXCLUDED_PROCESSES.map(quotePowerShell).join(', ');
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "Add-Type -TypeDefinition @'",
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class FpsbMemory {',
    '  [DllImport("psapi.dll", SetLastError = true)]',
    '  public static extern bool EmptyWorkingSet(IntPtr hProcess);',
    '}',
    "'@",
    `$exclude = @(${exclude})`,
    `$min = ${MIN_WORKING_SET_BYTES}`,
    '$trimmed = 0',
    '$freed = 0',
    '$attempted = 0',
    '$current = $PID',
    'foreach ($p in Get-Process) {',
    '  if ($p.Id -eq $current) { continue }',
    '  if ($exclude -contains $p.ProcessName) { continue }',
    '  $before = [int64]$p.WorkingSet64',
    '  if ($before -lt $min) { continue }',
    '  $attempted += 1',
    '  try {',
    '    $handle = $p.Handle',
    '    if ([FpsbMemory]::EmptyWorkingSet($handle)) {',
    '      $p.Refresh()',
    '      $after = [int64]$p.WorkingSet64',
    '      if ($after -lt $before) { $trimmed += 1; $freed += ($before - $after) }',
    '    }',
    '  } catch {}',
    '}',
    'Write-Output ("TRIM_RESULT|{0}|{1}|{2}" -f $trimmed, $freed, $attempted)',
  ].join('\r\n');
}

function parseTrimResult(stdout) {
  const line = String(stdout || '')
    .split(/\r?\n/)
    .reverse()
    .find((entry) => entry.trim().startsWith('TRIM_RESULT|'));

  if (!line) throw new Error('Memory trim did not return a result.');

  const [, rawTrimmed, rawFreed, rawAttempted] = line.trim().split('|');
  const trimmed = Number(rawTrimmed);
  const workingSetFreedBytes = Number(rawFreed);
  const attempted = Number(rawAttempted);

  if (![trimmed, workingSetFreedBytes, attempted].every(Number.isFinite)) {
    throw new Error('Memory trim returned an invalid result.');
  }

  return { trimmed, workingSetFreedBytes, attempted };
}

function runPowerShell(script) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: 30000 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(String(stderr || error.message).trim() || 'PowerShell failed to trim memory.'));
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

async function optimizeMemory({
  isAdmin = false,
  dryRun = false,
  skip = process.env[SKIP_ENV] === '1',
  runner = runPowerShell,
} = {}) {
  const beforeFree = os.freemem();

  if (skip || dryRun) {
    return {
      skipped: false,
      simulated: true,
      beforeFree,
      afterFree: beforeFree,
      trimmed: 0,
      workingSetFreedBytes: 0,
      attempted: 0,
      limited: !isAdmin,
    };
  }

  const output = await runner(buildTrimScript());
  const parsed = parseTrimResult(output);
  const afterFree = os.freemem();

  return {
    skipped: false,
    simulated: false,
    beforeFree,
    afterFree,
    ...parsed,
    limited: !isAdmin,
  };
}

module.exports = {
  EXCLUDED_PROCESSES,
  MIN_WORKING_SET_BYTES,
  buildTrimScript,
  parseTrimResult,
  optimizeMemory,
};
