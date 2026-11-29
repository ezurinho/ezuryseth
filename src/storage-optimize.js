'use strict';

const { execFile } = require('node:child_process');

const STORAGE_VOLUME_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$items = @()
foreach ($volume in @(Get-Volume | Where-Object { $_.DriveType -eq 'Fixed' -and $_.DriveLetter })) {
  $disk = Get-Partition -DriveLetter $volume.DriveLetter | Get-Disk | Select-Object -First 1
  $physical = if ($disk) {
    Get-PhysicalDisk | Where-Object { [string]$_.DeviceId -eq [string]$disk.Number } | Select-Object -First 1
  } else {
    $null
  }
  $reliability = if ($physical) {
    @($physical | Get-StorageReliabilityCounter -ErrorAction SilentlyContinue) | Select-Object -First 1
  } else {
    $null
  }
  $items += [ordered]@{
    letter = [string]$volume.DriveLetter
    label = [string]$volume.FileSystemLabel
    fileSystem = [string]$volume.FileSystem
    size = [int64]$volume.Size
    free = [int64]$volume.SizeRemaining
    media = if ($physical) { [string]$physical.MediaType } else { '' }
    bus = if ($physical) { [string]$physical.BusType } else { '' }
    health = if ($physical) { [string]$physical.HealthStatus } else { '' }
    operationalStatus = if ($physical) { [string]($physical.OperationalStatus -join ',') } else { '' }
    temperatureC = if ($reliability -and $null -ne $reliability.Temperature -and [int]$reliability.Temperature -gt 0) { [int]$reliability.Temperature } else { $null }
    wearPercent = if ($reliability -and $null -ne $reliability.Wear) { [int]$reliability.Wear } else { $null }
    powerOnHours = if ($reliability -and $null -ne $reliability.PowerOnHours) { [int64]$reliability.PowerOnHours } else { $null }
    readErrors = if ($reliability -and $null -ne $reliability.ReadErrorsTotal) { [int64]$reliability.ReadErrorsTotal } else { $null }
    writeErrors = if ($reliability -and $null -ne $reliability.WriteErrorsTotal) { [int64]$reliability.WriteErrorsTotal } else { $null }
  }
}
$items | ConvertTo-Json -Depth 3 -Compress
`;

function runProcess(command, args, timeout = 30000) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { windowsHide: true, timeout, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          stdout: String(stdout || ''),
          stderr: String(stderr || '').trim(),
        });
      }
    );
  });
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function integer(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number) : 0;
}

function nullableInteger(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number) : null;
}

function extractJson(stdout) {
  const content = String(stdout || '')
    .replace(/^\uFEFF/, '')
    .trim();
  if (!content) return [];
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  const arrayStart = content.indexOf('[');
  const arrayEnd = content.lastIndexOf(']');
  const raw =
    arrayStart !== -1 && arrayEnd > arrayStart
      ? content.slice(arrayStart, arrayEnd + 1)
      : start !== -1 && end > start
        ? content.slice(start, end + 1)
        : '';
  if (!raw) throw new Error('Windows did not return a readable storage scan.');
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('Windows returned an invalid storage scan.');
  }
}

function parseStorageVolumes(stdout) {
  const parsed = extractJson(stdout);
  const list = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  return list
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry) => {
      const letter = text(entry.letter).replace(':', '').toUpperCase();
      if (!/^[A-Z]$/.test(letter)) return null;
      const media = text(entry.media);
      const bus = text(entry.bus);
      return {
        letter,
        label: text(entry.label) || `${letter}:`,
        fileSystem: text(entry.fileSystem),
        size: integer(entry.size),
        free: integer(entry.free),
        media,
        bus,
        health: text(entry.health),
        operationalStatus: text(entry.operationalStatus),
        temperatureC: nullableInteger(entry.temperatureC),
        wearPercent: nullableInteger(entry.wearPercent),
        powerOnHours: nullableInteger(entry.powerOnHours),
        readErrors: nullableInteger(entry.readErrors),
        writeErrors: nullableInteger(entry.writeErrors),
        ssd: /ssd|nvme|solid/i.test(`${media} ${bus}`),
      };
    })
    .filter(Boolean);
}

async function listStorageVolumes({ runner = runProcess, now = new Date() } = {}) {
  const result = await runner(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      STORAGE_VOLUME_SCRIPT,
    ],
    30000
  );

  if (!result.ok && !String(result.stdout || '').trim()) {
    throw new Error(
      result.stderr || 'Windows did not return the storage list. Check the disk and try again.'
    );
  }

  return {
    volumes: parseStorageVolumes(result.stdout),
    checkedAt: new Date(now).toISOString(),
  };
}

function buildTrimScript(letter) {
  const drive = text(letter).replace(':', '').toUpperCase();
  if (!/^[A-Z]$/.test(drive)) throw new Error('Choose a valid drive letter.');
  return [
    "$ErrorActionPreference = 'Stop'",
    `Optimize-Volume -DriveLetter ${drive} -ReTrim -ErrorAction Stop | Out-Null`,
    `Write-Output 'TRIM|${drive}|ok'`,
  ].join('\r\n');
}

async function trimStorageVolumes({ isAdmin = false, runner = runProcess, volumes = null } = {}) {
  if (!isAdmin) {
    throw new Error(
      'Administrator rights are required to run SSD TRIM. Click Elevate and try again.'
    );
  }

  const current = volumes
    ? { volumes: Array.isArray(volumes) ? volumes : [] }
    : await listStorageVolumes({ runner });
  const candidates = current.volumes.filter((volume) => volume.ssd);
  if (!candidates.length) {
    return {
      skipped: true,
      reason: 'no-ssd',
      volumes: current.volumes,
      trimmed: [],
      failed: [],
    };
  }

  const trimmed = [];
  const failed = [];
  for (const volume of candidates) {
    const result = await runner(
      'powershell.exe',
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        buildTrimScript(volume.letter),
      ],
      120000
    );
    if (result.ok) {
      trimmed.push(volume.letter);
    } else {
      failed.push({
        letter: volume.letter,
        error: result.stderr || 'Windows rejected the TRIM request.',
      });
    }
  }

  return {
    skipped: false,
    volumes: current.volumes,
    trimmed,
    failed,
  };
}

module.exports = {
  STORAGE_VOLUME_SCRIPT,
  buildTrimScript,
  listStorageVolumes,
  parseStorageVolumes,
  trimStorageVolumes,
};
