'use strict';

// Read-only sharing check. It reads how other devices can reach this PC:
// the Remote Desktop switch, the shared folders and the old SMB1 file
// sharing. Nothing is written, no admin rights are needed and no network
// call is made.

const { execFile } = require('node:child_process');
const { parseRegValue, REG_TIMEOUT_MS } = require('./pending-restart');

const REMOTE_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Terminal Server';
const REMOTE_VALUE = 'fDenyTSConnections';
const NET_TIMEOUT_MS = 2500;
const SMB_TIMEOUT_MS = 12000;
const SHARE_LIMIT = 12;
const SMB1_QUERY = "Get-CimInstance Win32_OptionalFeature -Filter \"Name='SMB1Protocol'\" | Select-Object Name, InstallState | ConvertTo-Json -Compress";

function runRegQuery(args = ['query', REMOTE_KEY, '/v', REMOTE_VALUE], timeoutMs = REG_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'reg',
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 128 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'reg query failed.'));
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

function runNetShare(args = ['share'], timeoutMs = NET_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'net',
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 128 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'net share failed.'));
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

function runSmb1Feature(script = SMB1_QUERY, timeoutMs = SMB_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 256 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'PowerShell failed.'));
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

// fDenyTSConnections is 1 when Remote Desktop is denied and 0 when it is
// allowed. Anything else is unknown.
function parseRemoteValue(stdout) {
  const raw = cleanText(parseRegValue(stdout, REMOTE_VALUE));
  if (!raw) return null;
  if (/^0x0*0$/i.test(raw) || /^0$/.test(raw)) return 0;
  if (/^0x0*1$/i.test(raw) || /^1$/.test(raw)) return 1;
  return null;
}

// net share prints one row per share: the name, the resource and a remark.
// Hidden and admin shares end with $ and are left out.
function parseShares(stdout) {
  const names = [];
  for (const raw of String(stdout || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^share name\b/i.test(line)) continue;
    if (/^-+$/.test(line)) continue;
    if (/^the command completed successfully/i.test(line)) continue;
    if (/^the name has already been shared/i.test(line)) continue;
    const name = line.split(/\s{2,}/)[0].trim();
    if (!name || name.endsWith('$')) continue;
    if (!names.includes(name)) names.push(name.slice(0, 60));
  }
  return names.slice(0, SHARE_LIMIT);
}

// Win32_OptionalFeature InstallState: 1 enabled, 2 disabled, 3 absent,
// 4 unknown.
function parseSmb1(stdout) {
  const content = String(stdout || '').replace(/^\uFEFF/, '').trim();
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start === -1 || end <= start) return 'unknown';
  let parsed;
  try {
    parsed = JSON.parse(content.slice(start, end + 1));
  } catch {
    return 'unknown';
  }
  const item = Array.isArray(parsed) ? parsed[0] : parsed;
  const state = Number(item && item.InstallState);
  if (state === 1) return 'on';
  if (state === 2) return 'off';
  if (state === 3) return 'absent';
  return 'unknown';
}

function sharingDetail() {
  return 'read from the Windows sharing settings · read-only. nothing is changed.';
}

function sharingText(report) {
  const lines = ['Ezuryseth sharing', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} · ${row.detail} · ${row.state}`);
  return lines.join('\n');
}

function buildSharingReport({ remote = null, shares = [], smb1 = 'unknown' } = {}) {
  const detail = sharingDetail();
  const remoteState = remote === 0 ? 'on' : remote === 1 ? 'off' : 'unknown';
  const shareList = Array.isArray(shares) ? shares : null;
  const smbState = ['on', 'off', 'absent', 'unknown'].includes(smb1) ? smb1 : 'unknown';
  const remoteRow = remoteState === 'on'
    ? { id: 'remote', label: 'remote desktop', detail: 'remote desktop is on · other devices can sign in to this pc with a password.', state: 'on', warn: true }
    : remoteState === 'off'
      ? { id: 'remote', label: 'remote desktop', detail: 'remote desktop is off.', state: 'off', warn: false }
      : { id: 'remote', label: 'remote desktop', detail: 'the remote desktop setting could not be read.', state: 'unknown', warn: false };
  const shareNames = shareList && shareList.length
    ? `${shareList.slice(0, 3).join(', ')}${shareList.length > 3 ? ` and ${shareList.length - 3} more` : ''}`
    : '';
  const sharesRow = shareList === null
    ? { id: 'shares', label: 'shared folders', detail: 'the shared folders could not be read.', state: 'unknown', warn: false }
    : shareList.length === 0
      ? { id: 'shares', label: 'shared folders', detail: 'no folder is shared with other devices.', state: 'none', warn: false }
      : { id: 'shares', label: 'shared folders', detail: `${shareList.length === 1 ? '1 folder is shared' : `${shareList.length} folders are shared`}: ${shareNames}.`, state: String(shareList.length), warn: true };
  const smbRow = smbState === 'on'
    ? { id: 'smb1', label: 'smb1', detail: 'the old smb1 file sharing is on. windows recommends leaving it off.', state: 'on', warn: true }
    : smbState === 'off'
      ? { id: 'smb1', label: 'smb1', detail: 'the old smb1 file sharing is off.', state: 'off', warn: false }
      : smbState === 'absent'
        ? { id: 'smb1', label: 'smb1', detail: 'the old smb1 file sharing is not installed.', state: 'none', warn: false }
        : { id: 'smb1', label: 'smb1', detail: 'the smb1 setting could not be read.', state: 'unknown', warn: false };
  const parts = [
    remoteState === 'on' ? 'remote desktop is on' : remoteState === 'off' ? 'remote desktop is off' : 'remote desktop is unknown',
    shareList === null
      ? 'shared folders are unknown'
      : shareList.length === 0
        ? 'no shared folder'
        : `${shareList.length} shared folder${shareList.length === 1 ? '' : 's'}: ${shareNames}`,
    smbState === 'on' ? 'smb1 is on' : smbState === 'off' ? 'smb1 is off' : smbState === 'absent' ? 'smb1 is not installed' : 'smb1 is unknown',
  ];
  const warn = remoteState === 'on' || (shareList !== null && shareList.length > 0) || smbState === 'on';
  const report = {
    rows: [remoteRow, sharesRow, smbRow],
    tone: warn ? 'warn' : 'ok',
    stats: {
      remote: remoteState,
      shares: shareList === null ? 'unknown' : (shareList.length ? String(shareList.length) : 'none'),
      smb1: smbState === 'absent' ? 'none' : smbState,
      status: warn ? 'check' : 'clean',
    },
    summary: `${parts.join(' · ')}.`,
    detail,
  };
  report.text = sharingText(report);
  return report;
}

async function readSharingCheck({ platform = process.platform, runReg = runRegQuery, runShares = runNetShare, runSmb1 = runSmb1Feature } = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      rows: [],
      tone: 'ok',
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
      stats: { remote: '—', shares: '—', smb1: '—', status: '—' },
    };
  }
  const [regResult, sharesResult, smbResult] = await Promise.allSettled([runReg(), runShares(), runSmb1()]);
  if (regResult.status === 'rejected' && sharesResult.status === 'rejected' && smbResult.status === 'rejected') {
    throw new Error('Windows did not return the sharing settings.');
  }
  const remote = regResult.status === 'fulfilled' ? parseRemoteValue(regResult.value) : null;
  const shares = sharesResult.status === 'fulfilled' ? parseShares(sharesResult.value) : null;
  const smb1 = smbResult.status === 'fulfilled' ? parseSmb1(smbResult.value) : 'unknown';
  return { available: true, readable: true, ...buildSharingReport({ remote, shares, smb1 }) };
}

module.exports = {
  REMOTE_KEY,
  REMOTE_VALUE,
  NET_TIMEOUT_MS,
  SMB_TIMEOUT_MS,
  SHARE_LIMIT,
  SMB1_QUERY,
  parseRemoteValue,
  parseShares,
  parseSmb1,
  buildSharingReport,
  sharingText,
  readSharingCheck,
};
