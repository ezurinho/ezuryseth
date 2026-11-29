'use strict';

const { execFile } = require('node:child_process');

const MAX_PROCESSES = 12;

const PROCESS_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
Get-Process |
  Sort-Object -Property WorkingSet64 -Descending |
  Select-Object -First 12 Name, Id, WorkingSet64 |
  ConvertTo-Json -Compress
`;

function runPowerShell() {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PROCESS_SCRIPT],
      { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error && !String(stdout || '').includes('[') && !String(stdout || '').includes('{')) {
          reject(
            new Error(
              String(stderr || '').trim() ||
                'Windows did not return the process list. Run as administrator and try again.'
            )
          );
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

function parseProcessOutput(stdout) {
  const text = String(stdout || '')
    .replace(/^\uFEFF/, '')
    .trim();
  const start = Math.min(
    ...[text.indexOf('['), text.indexOf('{')].filter((position) => position >= 0)
  );
  const end = Math.max(text.lastIndexOf(']'), text.lastIndexOf('}'));
  if (!Number.isFinite(start) || start < 0 || end <= start) {
    throw new Error('Windows did not return a readable process list.');
  }

  let parsed;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error('Windows returned an invalid process list.');
  }

  const items = Array.isArray(parsed) ? parsed : [parsed];
  return items
    .filter(
      (item) =>
        item &&
        typeof item.Name === 'string' &&
        item.Name.length > 0 &&
        Number.isInteger(Number(item.Id)) &&
        Number(item.Id) > 0
    )
    .map((item) => ({
      name: item.Name,
      pid: Number(item.Id),
      workingSet: Math.max(0, Number(item.WorkingSet64) || 0),
    }))
    .sort((left, right) => right.workingSet - left.workingSet)
    .slice(0, MAX_PROCESSES);
}

async function listTopProcesses({ runner = runPowerShell } = {}) {
  return parseProcessOutput(await runner());
}

module.exports = {
  MAX_PROCESSES,
  PROCESS_SCRIPT,
  listTopProcesses,
  parseProcessOutput,
};
