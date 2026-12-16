'use strict';

// Read-only Windows release probe for the setup check: the release name, the
// build and the last day of updates for that release. `reg query` reads the
// same values winver shows and comes from the well-known key; nothing is
// written and no administrator rights are needed.
//
// Release dates come from Microsoft's release health table:
// https://learn.microsoft.com/en-us/windows/release-health/supported-versions-windows-client
const { execFile } = require('node:child_process');
const os = require('node:os');

const QUERY_TIMEOUT_MS = 2500;
const VERSION_KEY = 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion';
// The final Windows 10 release reached end of servicing on this date.
const WINDOWS_10_END = '2025-10-14';
const WINDOWS_10_BUILD = 19045;
const WINDOWS_11_FIRST_BUILD = 22000;

// `home` is the end of updates for Home, Pro, Pro Education and Pro for
// Workstations; `enterprise` is the end for Enterprise, Education and IoT.
const WINDOWS_11_RELEASES = Object.freeze([
  { build: 22000, name: 'Windows 11 21H2', home: '2023-10-10', enterprise: '2024-10-08' },
  { build: 22621, name: 'Windows 11 22H2', home: '2024-10-08', enterprise: '2025-10-14' },
  { build: 22631, name: 'Windows 11 23H2', home: '2025-11-11', enterprise: '2025-11-11' },
  { build: 26100, name: 'Windows 11 24H2', home: '2026-10-13', enterprise: '2027-10-12' },
  { build: 26200, name: 'Windows 11 25H2', home: '2027-10-12', enterprise: '2028-10-10' },
  { build: 26300, name: 'Windows 11 26H2', home: '2028-10-10', enterprise: '2029-10-09' },
  { build: 28000, name: 'Windows 11 26H1', home: '2028-03-14', enterprise: '2029-03-13' },
]);

const UNAVAILABLE = {
  available: false,
  readable: false,
  family: '',
  name: '',
  edition: '',
  build: '',
  buildNumber: 0,
  supported: null,
  endDate: '',
  detail: 'Not available on this system.',
};

const UNREADABLE = {
  available: true,
  readable: false,
  family: '',
  name: '',
  edition: '',
  build: '',
  buildNumber: 0,
  supported: null,
  endDate: '',
  detail: 'Could not read the Windows version.',
};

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

// `reg query KEY` prints one indented line per value: the name, the type and
// the data. REG_DWORD arrives as hex, the rest as plain text.
function parseCurrentVersion(stdout) {
  const values = {};
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const match = line.match(/^\s+(\S+)\s+REG_[A-Z_]+\s+(.*\S)\s*$/);
    if (!match) continue;
    values[match[1]] = match[2];
  }
  const build = Number(values.CurrentBuild || values.CurrentBuildNumber || 0);
  let revision = null;
  if (values.UBR !== undefined) {
    const parsed = /^0x/i.test(values.UBR) ? Number.parseInt(values.UBR, 16) : Number(values.UBR);
    if (Number.isFinite(parsed) && parsed >= 0) revision = parsed;
  }
  return {
    productName: values.ProductName || values.ProductName || '',
    displayVersion: values.DisplayVersion || values.ReleaseId || '',
    editionId: values.EditionID || '',
    buildNumber: Number.isFinite(build) ? build : 0,
    revision,
  };
}

// The build number is the stable part: the display name is localized and the
// product name still says Windows 10 on Windows 11.
function releaseName(buildNumber, displayVersion) {
  const known = WINDOWS_11_RELEASES.find((release) => release.build === buildNumber);
  if (known) return known.name;
  if (buildNumber >= WINDOWS_11_FIRST_BUILD) {
    return displayVersion ? `Windows 11 ${displayVersion}` : 'Windows 11';
  }
  if (buildNumber >= WINDOWS_10_BUILD) return 'Windows 10 22H2';
  if (buildNumber > 0) return 'Windows 10';
  return '';
}

function isBusinessEdition(editionId) {
  return /enterprise|education|iot/i.test(String(editionId || ''));
}

// `now` is the date the check runs: the same machine reads WARN after a
// release reaches the end of updates and PASS before it does.
function classifyWindowsRelease({ buildNumber, revision = null, displayVersion = '', editionId = '', now = Date.now() } = {}) {
  const build = Number(buildNumber);
  if (!Number.isFinite(build) || build <= 0) {
    return { ...UNREADABLE };
  }
  const buildText = Number.isFinite(Number(revision)) && revision !== null && revision !== undefined
    ? `${build}.${revision}`
    : String(build);
  const name = releaseName(build, displayVersion);
  const edition = String(editionId || '');
  const business = isBusinessEdition(edition);
  const today = new Date(now);
  const todayText = Number.isNaN(today.getTime()) ? '' : today.toISOString().slice(0, 10);
  const base = { available: true, readable: true, name, edition, build: buildText, buildNumber: build };

  if (build < WINDOWS_11_FIRST_BUILD) {
    return {
      ...base,
      family: 'windows10',
      supported: false,
      endDate: WINDOWS_10_END,
      detail: `${name}, build ${buildText}. Support ended ${WINDOWS_10_END}; Windows 11 is the current release.`,
    };
  }

  const known = WINDOWS_11_RELEASES.find((release) => release.build === build);
  if (!known) {
    return {
      ...base,
      family: 'windows11',
      supported: null,
      endDate: '',
      detail: `${name}, build ${buildText}. This build is not in the release table.`,
    };
  }
  const endDate = business ? known.enterprise : known.home;
  const ended = Boolean(todayText) && todayText > endDate;
  if (ended) {
    return {
      ...base,
      family: 'windows11',
      supported: false,
      endDate,
      detail: `${known.name} reached end of updates on ${endDate}. Move to the newest release in Windows Update.`,
    };
  }
  return {
    ...base,
    family: 'windows11',
    supported: true,
    endDate,
    detail: `${known.name}, build ${buildText}. Updates to ${endDate}.`,
  };
}

async function readWindowsVersion({
  platform = process.platform,
  runner = runRegQuery,
  release = os.release(),
  now = Date.now(),
} = {}) {
  if (platform !== 'win32') return { ...UNAVAILABLE };
  let parsed = { productName: '', displayVersion: '', editionId: '', buildNumber: 0, revision: null };
  try {
    const result = await runner('reg', ['query', VERSION_KEY]);
    if (result && result.ok) parsed = parseCurrentVersion(result.stdout);
  } catch {
    // The os.release() number below still names the release.
  }
  let buildNumber = parsed.buildNumber;
  if (!buildNumber) {
    const parts = String(release || '').split('.');
    const fromRelease = Number(parts[2] || 0);
    if (Number.isFinite(fromRelease) && fromRelease > 0) buildNumber = fromRelease;
  }
  if (!buildNumber) return { ...UNREADABLE };
  return classifyWindowsRelease({
    buildNumber,
    revision: parsed.revision,
    displayVersion: parsed.displayVersion,
    editionId: parsed.editionId,
    now,
  });
}

module.exports = {
  VERSION_KEY,
  WINDOWS_10_END,
  WINDOWS_11_RELEASES,
  parseCurrentVersion,
  releaseName,
  classifyWindowsRelease,
  readWindowsVersion,
};
