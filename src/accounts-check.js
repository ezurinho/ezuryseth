'use strict';

// Read-only local accounts check. It reads the local user accounts, the local
// administrators, the built-in Administrator and Guest state and the auto
// sign-in setting with one hidden PowerShell call. Nothing is written, no
// admin rights are needed, no window is shown and no password is read.

const { execFile } = require('node:child_process');

const ACCOUNTS_TIMEOUT_MS = 20000;
const MAX_LIST = 8;

const ACCOUNTS_SCRIPT = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  "try { $users = @(Get-LocalUser -ErrorAction Stop | ForEach-Object { [pscustomobject]@{ name = [string]$_.Name; enabled = [bool]$_.Enabled; passwordRequired = [bool]$_.PasswordRequired; sid = [string]$_.SID.Value; lastLogon = if ($_.LastLogon) { $_.LastLogon.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') } else { '' }; passwordLastSet = if ($_.PasswordLastSet) { $_.PasswordLastSet.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') } else { '' } } }) } catch { exit 1 }",
  '$admins = @()',
  '$adminsRead = $true',
  "try { $admins = @(Get-LocalGroupMember -SID 'S-1-5-32-544' -ErrorAction Stop | ForEach-Object { [pscustomobject]@{ name = [string]$_.Name; sid = [string]$_.SID.Value } }) } catch { $adminsRead = $false }",
  "$k = Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon' -ErrorAction SilentlyContinue",
  '$out = [pscustomobject]@{ users = $users; admins = $admins; adminsRead = $adminsRead; autoAdminLogon = [string]$k.AutoAdminLogon; defaultUserName = [string]$k.DefaultUserName }',
  '$out | ConvertTo-Json -Depth 4 -Compress',
].join('\n');

function runAccountsScript(timeoutMs = ACCOUNTS_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', ACCOUNTS_SCRIPT],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'powershell failed.'));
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

function parseAccountsJson(stdout) {
  const text = cleanText(stdout);
  if (!text) return null;
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    if (!Array.isArray(data.users)) return null;
    const users = data.users.filter((item) => item && typeof item === 'object' && !Array.isArray(item));
    const admins = Array.isArray(data.admins)
      ? data.admins.filter((item) => item && typeof item === 'object' && !Array.isArray(item))
      : [];
    return {
      users,
      admins,
      adminsRead: data.adminsRead !== false,
      autoAdminLogon: cleanText(String(data.autoAdminLogon || '')),
      defaultUserName: cleanText(String(data.defaultUserName || '')),
    };
  } catch {
    return null;
  }
}

function formatAgo(iso, now = Date.now()) {
  if (!iso) return '';
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return '';
  const days = Math.max(0, Math.floor((now - time) / 86400000));
  if (days === 0) return 'today';
  if (days === 1) return '1 day ago';
  if (days < 30) return `${days} days ago`;
  if (days < 365) {
    const months = Math.floor(days / 30);
    return months === 1 ? '1 month ago' : `${months} months ago`;
  }
  const years = Math.floor(days / 365);
  return years === 1 ? '1 year ago' : `${years} years ago`;
}

function sidRid(sid) {
  const text = cleanText(String(sid || ''));
  const match = text.match(/-(\d+)$/);
  return match ? Number(match[1]) : null;
}

// Windows ships a few service accounts that no person signs in with: the
// DefaultAccount (RID 503), the WDAGUtilityAccount (RID 504) and the Web
// Sign-in account. They stay out of the list and the counts.
function isSystemAccount(user = {}) {
  const rid = sidRid(user.sid);
  if (rid === 503 || rid === 504) return true;
  const name = cleanText(user.name || '').toLowerCase();
  return name === 'wsiaccount' || name === 'homegroupuser$';
}

function adminIdentity(entry) {
  const sid = cleanText(String(entry.sid || '')).toLowerCase();
  const rawName = cleanText(String(entry.name || ''));
  const shortName = rawName.includes('\\') ? rawName.split('\\').pop().trim() : rawName;
  return { sid, shortName, key: sid || shortName.toLowerCase() };
}

function describeAccount(item, { enabled, isAdmin, isBuiltIn, isGuest, adminsRead, now }) {
  if (!enabled) {
    if (isGuest) return { detail: 'the guest account is off.', state: 'off', warn: false };
    if (isBuiltIn) return { detail: 'the built-in administrator account is off.', state: 'off', warn: false };
    return { detail: 'disabled \u00b7 cannot sign in.', state: 'off', warn: false };
  }
  if (isGuest) {
    return {
      detail: 'guest account \u00b7 anyone can sign in with no password.',
      state: 'guest',
      warn: true,
    };
  }
  const parts = [];
  if (isBuiltIn) parts.push('built-in administrator');
  else if (isAdmin) parts.push('administrator');
  else parts.push(adminsRead ? 'standard user' : 'local user');
  if (item.passwordRequired === false) {
    parts.push('no password needed');
  } else {
    const setAgo = formatAgo(item.passwordLastSet, now);
    parts.push(setAgo ? `password set ${setAgo}` : 'password age unknown');
  }
  const loginAgo = formatAgo(item.lastLogon, now);
  parts.push(loginAgo ? `last sign-in ${loginAgo}` : 'never signed in');
  const warn = isBuiltIn || item.passwordRequired === false;
  const state = isBuiltIn || isAdmin ? 'admin' : adminsRead ? 'user' : 'on';
  return { detail: `${parts.join(' \u00b7 ')}.`, state, warn };
}

function buildAccountsReport({
  users = [],
  admins = [],
  adminsRead = true,
  autoAdminLogon = '',
  defaultUserName = '',
  now = Date.now(),
} = {}) {
  const list = Array.isArray(users) ? users : [];
  const adminList = Array.isArray(admins) ? admins : [];
  const adminSids = new Set();
  const adminNames = new Set();
  const adminLabels = [];
  const seenAdmins = new Set();
  for (const entry of adminList) {
    if (!entry || typeof entry !== 'object') continue;
    const { sid, shortName, key } = adminIdentity(entry);
    if (!key || seenAdmins.has(key)) continue;
    seenAdmins.add(key);
    if (sid) adminSids.add(sid);
    if (!sid && shortName) adminNames.add(shortName.toLowerCase());
    if (shortName) adminLabels.push(shortName);
  }
  const seenUsers = new Set();
  const accountRows = [];
  let accounts = 0;
  let enabledCount = 0;
  let guestSeen = false;
  let risks = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const name = cleanText(item.name || '');
    if (!name) continue;
    const key = name.toLowerCase();
    if (seenUsers.has(key)) continue;
    seenUsers.add(key);
    if (isSystemAccount(item)) continue;
    accounts += 1;
    const rid = sidRid(item.sid);
    const isBuiltIn = rid === 500;
    const isGuest = rid === 501;
    if (isGuest) guestSeen = true;
    const enabled = item.enabled === true;
    const sid = cleanText(String(item.sid || '')).toLowerCase();
    const isAdmin = adminsRead && (adminSids.has(sid) || adminNames.has(key));
    if (enabled) enabledCount += 1;
    if (enabled && isBuiltIn) risks += 1;
    if (enabled && isGuest) risks += 1;
    if (enabled && !isGuest && item.passwordRequired === false) risks += 1;
    const info = describeAccount(item, { enabled, isAdmin, isBuiltIn, isGuest, adminsRead, now });
    let rank = 3;
    if (info.warn) rank = 0;
    else if (enabled && (isAdmin || isBuiltIn)) rank = 1;
    else if (enabled) rank = 2;
    accountRows.push({
      id: `account:${key}`,
      label: name,
      detail: info.detail,
      state: info.state,
      warn: info.warn,
      rank,
    });
  }
  if (!guestSeen) {
    accountRows.push({
      id: 'account:guest',
      label: 'guest account',
      detail: 'the guest account was not found.',
      state: 'not found',
      warn: false,
      rank: 4,
    });
  }
  const autoOn = /^(1|true|yes)$/i.test(cleanText(autoAdminLogon));
  if (autoOn) risks += 1;
  const autoRow = {
    id: 'auto-sign-in',
    label: 'auto sign-in',
    detail: autoOn
      ? (defaultUserName
        ? `auto sign-in is on for ${defaultUserName}. windows signs in with no password at start.`
        : 'auto sign-in is on. windows signs in with no password at start.')
      : 'auto sign-in is off. windows asks for the password at start.',
    state: autoOn ? 'on' : 'off',
    warn: autoOn,
    rank: autoOn ? 0 : 4,
  };
  const sorted = [...accountRows, autoRow].sort((a, b) => {
    const diff = a.rank - b.rank;
    if (diff !== 0) return diff;
    return a.label.toLowerCase().localeCompare(b.label.toLowerCase());
  });
  const cut = sorted.length > MAX_LIST;
  let kept = sorted.slice(0, MAX_LIST);
  if (cut && !kept.includes(autoRow)) kept = [...kept.slice(0, MAX_LIST - 1), autoRow];
  const rows = kept.map(({ id, label, detail, state, warn }) => ({
    id,
    label,
    detail,
    state,
    warn,
  }));
  const adminCount = adminLabels.length;
  const warn = risks > 0;
  const detail = cut
    ? `read from the local user accounts and sign-in settings \u00b7 the first ${MAX_LIST} are shown \u00b7 read-only. nothing is changed.`
    : 'read from the local user accounts and sign-in settings \u00b7 read-only. nothing is changed.';
  const empty = accounts === 0 && adminCount === 0 && !autoOn && adminsRead;
  const parts = [
    `${accounts} local ${accounts === 1 ? 'account' : 'accounts'}`,
    `${enabledCount} enabled`,
    adminsRead ? `${adminCount} ${adminCount === 1 ? 'admin' : 'admins'}` : 'admins unknown',
    risks === 0 ? 'no risk' : `${risks} ${risks === 1 ? 'risk' : 'risks'}`,
  ];
  const report = {
    rows,
    tone: warn ? 'warn' : 'ok',
    stats: {
      accounts: String(accounts),
      admins: adminsRead ? String(adminCount) : '\u2014',
      enabled: String(enabledCount),
      risks: String(risks),
      status: warn ? 'check' : 'clean',
    },
    summary: empty ? 'no local account was found.' : `${parts.join(' \u00b7 ')}.`,
    detail,
  };
  report.text = accountsText(report);
  return report;
}

function accountsText(report) {
  const lines = ['Ezuryseth accounts', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} \u00b7 ${row.detail} \u00b7 ${row.state}`);
  return lines.join('\n');
}

async function readAccountsCheck({
  platform = process.platform,
  runScript = runAccountsScript,
} = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      rows: [],
      tone: 'ok',
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
      stats: { accounts: '\u2014', admins: '\u2014', enabled: '\u2014', risks: '\u2014', status: '\u2014' },
    };
  }
  let stdout = '';
  try {
    stdout = await runScript();
  } catch {
    throw new Error('Windows did not return the local accounts.');
  }
  const data = parseAccountsJson(stdout);
  if (data === null) throw new Error('Windows did not return the local accounts.');
  return {
    available: true,
    readable: true,
    ...buildAccountsReport({
      users: data.users,
      admins: data.admins,
      adminsRead: data.adminsRead,
      autoAdminLogon: data.autoAdminLogon,
      defaultUserName: data.defaultUserName,
    }),
  };
}

module.exports = {
  ACCOUNTS_TIMEOUT_MS,
  MAX_LIST,
  ACCOUNTS_SCRIPT,
  runAccountsScript,
  parseAccountsJson,
  formatAgo,
  sidRid,
  isSystemAccount,
  buildAccountsReport,
  accountsText,
  readAccountsCheck,
};
