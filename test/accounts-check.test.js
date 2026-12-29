'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  ACCOUNTS_TIMEOUT_MS,
  MAX_LIST,
  ACCOUNTS_SCRIPT,
  parseAccountsJson,
  formatAgo,
  sidRid,
  isSystemAccount,
  buildAccountsReport,
  accountsText,
  readAccountsCheck,
} = require('../src/accounts-check');

const NOW = Date.parse('2026-12-29T12:00:00Z');

const REAL_USERS = [
  {
    name: 'Administrator',
    enabled: true,
    passwordRequired: true,
    sid: 'S-1-5-21-1421776033-1149626076-4031208422-500',
    lastLogon: '2026-12-28T04:43:33Z',
    passwordLastSet: '2026-06-24T22:07:41Z',
  },
  {
    name: 'CodexSandboxOffline',
    enabled: true,
    passwordRequired: true,
    sid: 'S-1-5-21-1421776033-1149626076-4031208422-1005',
    lastLogon: '2026-09-14T23:59:56Z',
    passwordLastSet: '2026-09-14T23:14:08Z',
  },
  {
    name: 'CodexSandboxOnline',
    enabled: true,
    passwordRequired: true,
    sid: 'S-1-5-21-1421776033-1149626076-4031208422-1006',
    lastLogon: '',
    passwordLastSet: '2026-09-14T23:14:08Z',
  },
  {
    name: 'DefaultAccount',
    enabled: false,
    passwordRequired: false,
    sid: 'S-1-5-21-1421776033-1149626076-4031208422-503',
    lastLogon: '',
    passwordLastSet: '',
  },
  {
    name: 'Guest',
    enabled: false,
    passwordRequired: false,
    sid: 'S-1-5-21-1421776033-1149626076-4031208422-501',
    lastLogon: '',
    passwordLastSet: '',
  },
  {
    name: 'RobloxFix',
    enabled: true,
    passwordRequired: true,
    sid: 'S-1-5-21-1421776033-1149626076-4031208422-1003',
    lastLogon: '2026-07-14T06:30:27Z',
    passwordLastSet: '2026-07-14T06:02:12Z',
  },
  {
    name: 'WDAGUtilityAccount',
    enabled: false,
    passwordRequired: true,
    sid: 'S-1-5-21-1421776033-1149626076-4031208422-504',
    lastLogon: '',
    passwordLastSet: '2026-06-17T23:03:11Z',
  },
  {
    name: 'WsiAccount',
    enabled: false,
    passwordRequired: false,
    sid: 'S-1-5-21-1421776033-1149626076-4031208422-1002',
    lastLogon: '2026-06-24T23:03:30Z',
    passwordLastSet: '2026-06-24T23:03:30Z',
  },
];

const REAL_ADMINS = [
  { name: 'DESKTOP-KAGKOOO\\Administrator', sid: 'S-1-5-21-1421776033-1149626076-4031208422-500' },
  { name: 'DESKTOP-KAGKOOO\\RobloxFix', sid: 'S-1-5-21-1421776033-1149626076-4031208422-1003' },
];

const REAL_JSON = JSON.stringify({
  users: REAL_USERS,
  admins: REAL_ADMINS,
  adminsRead: true,
  autoAdminLogon: '',
  defaultUserName: '',
});

test('the script reads local users, admins and the Winlogon auto sign-in switch without a password', () => {
  assert.equal(ACCOUNTS_TIMEOUT_MS, 20000);
  assert.equal(MAX_LIST, 8);
  assert.match(ACCOUNTS_SCRIPT, /Get-LocalUser/);
  assert.match(ACCOUNTS_SCRIPT, /Get-LocalGroupMember -SID 'S-1-5-32-544'/);
  assert.match(ACCOUNTS_SCRIPT, /Winlogon/);
  assert.match(ACCOUNTS_SCRIPT, /AutoAdminLogon/);
  assert.match(ACCOUNTS_SCRIPT, /DefaultUserName/);
  assert.doesNotMatch(ACCOUNTS_SCRIPT, /DefaultPassword/i);
  assert.match(ACCOUNTS_SCRIPT, /ConvertTo-Json/);
});

test('parseAccountsJson reads the object and rejects junk, arrays and missing users', () => {
  const parsed = parseAccountsJson(REAL_JSON);
  assert.equal(parsed.users.length, 8);
  assert.equal(parsed.admins.length, 2);
  assert.equal(parsed.adminsRead, true);
  assert.equal(parsed.autoAdminLogon, '');
  assert.equal(parsed.defaultUserName, '');
  assert.equal(parseAccountsJson(''), null);
  assert.equal(parseAccountsJson(null), null);
  assert.equal(parseAccountsJson('junk'), null);
  assert.equal(parseAccountsJson('[]'), null);
  assert.equal(parseAccountsJson('null'), null);
  assert.equal(parseAccountsJson('{"users":"nope"}'), null);
  const one = parseAccountsJson('{"users":[{"name":"Alex"},null,"x"],"admins":null}');
  assert.deepEqual(one.users, [{ name: 'Alex' }]);
  assert.deepEqual(one.admins, []);
  assert.equal(one.adminsRead, true);
  const unreadable = parseAccountsJson('{"users":[],"adminsRead":false}');
  assert.equal(unreadable.adminsRead, false);
});

test('formatAgo names today, days, months and years', () => {
  assert.equal(formatAgo('2026-12-29T08:00:00Z', NOW), 'today');
  assert.equal(formatAgo('2026-12-28T08:00:00Z', NOW), '1 day ago');
  assert.equal(formatAgo('2026-12-17T08:00:00Z', NOW), '12 days ago');
  assert.equal(formatAgo('2026-11-29T08:00:00Z', NOW), '1 month ago');
  assert.equal(formatAgo('2026-06-24T22:07:41Z', NOW), '6 months ago');
  assert.equal(formatAgo('2025-12-20T08:00:00Z', NOW), '1 year ago');
  assert.equal(formatAgo('2024-12-20T08:00:00Z', NOW), '2 years ago');
  assert.equal(formatAgo('', NOW), '');
  assert.equal(formatAgo('junk', NOW), '');
  assert.equal(formatAgo(null, NOW), '');
});

test('sidRid and isSystemAccount name the built-in and Windows service accounts', () => {
  assert.equal(sidRid('S-1-5-21-1-2-3-500'), 500);
  assert.equal(sidRid('S-1-5-21-1-2-3-501'), 501);
  assert.equal(sidRid('S-1-5-21-1-2-3-1001'), 1001);
  assert.equal(sidRid('junk'), null);
  assert.equal(sidRid(''), null);
  assert.equal(isSystemAccount({ name: 'DefaultAccount', sid: 'S-1-5-21-1-2-3-503' }), true);
  assert.equal(isSystemAccount({ name: 'WDAGUtilityAccount', sid: 'S-1-5-21-1-2-3-504' }), true);
  assert.equal(isSystemAccount({ name: 'WsiAccount', sid: 'S-1-5-21-1-2-3-1002' }), true);
  assert.equal(isSystemAccount({ name: 'HomeGroupUser$', sid: 'S-1-5-21-1-2-3-1003' }), true);
  assert.equal(isSystemAccount({ name: 'Administrator', sid: 'S-1-5-21-1-2-3-500' }), false);
  assert.equal(isSystemAccount({ name: 'Guest', sid: 'S-1-5-21-1-2-3-501' }), false);
  assert.equal(isSystemAccount({ name: 'Alex', sid: 'S-1-5-21-1-2-3-1001' }), false);
});

test('the real PC shape reads warn with the built-in administrator on', () => {
  const report = buildAccountsReport({
    users: REAL_USERS,
    admins: REAL_ADMINS,
    adminsRead: true,
    autoAdminLogon: '',
    defaultUserName: '',
    now: NOW,
  });
  assert.equal(report.summary, '5 local accounts \u00b7 4 enabled \u00b7 2 admins \u00b7 1 risk.');
  assert.equal(report.detail, 'read from the local user accounts and sign-in settings \u00b7 read-only. nothing is changed.');
  assert.equal(report.tone, 'warn');
  assert.deepEqual(report.stats, { accounts: '5', admins: '2', enabled: '4', risks: '1', status: 'check' });
  assert.deepEqual(report.rows.map((row) => row.label), [
    'Administrator',
    'RobloxFix',
    'CodexSandboxOffline',
    'CodexSandboxOnline',
    'Guest',
    'auto sign-in',
  ]);
  assert.deepEqual(report.rows.map((row) => row.state), ['admin', 'admin', 'user', 'user', 'off', 'off']);
  assert.deepEqual(report.rows.map((row) => row.warn), [true, false, false, false, false, false]);
  assert.equal(report.rows[0].detail, 'built-in administrator \u00b7 password set 6 months ago \u00b7 last sign-in 1 day ago.');
  assert.equal(report.rows[0].id, 'account:administrator');
  assert.equal(report.rows[1].detail, 'administrator \u00b7 password set 5 months ago \u00b7 last sign-in 5 months ago.');
  assert.equal(report.rows[2].detail, 'standard user \u00b7 password set 3 months ago \u00b7 last sign-in 3 months ago.');
  assert.equal(report.rows[3].detail, 'standard user \u00b7 password set 3 months ago \u00b7 never signed in.');
  assert.equal(report.rows[4].detail, 'the guest account is off.');
  assert.equal(report.rows[5].detail, 'auto sign-in is off. windows asks for the password at start.');
  assert.equal(report.text.split('\n').length, 9);
  assert.equal(report.text.split('\n')[0], 'Ezuryseth accounts');
  assert.equal(report.text.split('\n')[3], 'Administrator \u00b7 built-in administrator \u00b7 password set 6 months ago \u00b7 last sign-in 1 day ago. \u00b7 admin');
});

test('a clean shape reads calm with the built-in administrator and guest off', () => {
  const report = buildAccountsReport({
    users: [
      { name: 'Administrator', enabled: false, passwordRequired: true, sid: 'S-1-5-21-1-2-3-500' },
      { name: 'Alex', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1001', passwordLastSet: '2026-09-01T00:00:00Z', lastLogon: '2026-12-28T00:00:00Z' },
      { name: 'Sam', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1002', passwordLastSet: '2026-11-29T12:00:00Z', lastLogon: '2026-12-29T06:00:00Z' },
      { name: 'Guest', enabled: false, passwordRequired: false, sid: 'S-1-5-21-1-2-3-501' },
    ],
    admins: [{ name: 'PC\\Alex', sid: 'S-1-5-21-1-2-3-1001' }],
    autoAdminLogon: '0',
    defaultUserName: '',
    now: NOW,
  });
  assert.equal(report.summary, '4 local accounts \u00b7 2 enabled \u00b7 1 admin \u00b7 no risk.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { accounts: '4', admins: '1', enabled: '2', risks: '0', status: 'clean' });
  assert.deepEqual(report.rows.map((row) => row.label), ['Alex', 'Sam', 'Administrator', 'Guest', 'auto sign-in']);
  assert.equal(report.rows[0].detail, 'administrator \u00b7 password set 3 months ago \u00b7 last sign-in 1 day ago.');
  assert.equal(report.rows[0].state, 'admin');
  assert.equal(report.rows[1].detail, 'standard user \u00b7 password set 1 month ago \u00b7 last sign-in today.');
  assert.equal(report.rows[1].state, 'user');
  assert.equal(report.rows[2].detail, 'the built-in administrator account is off.');
  assert.equal(report.rows[2].state, 'off');
  assert.equal(report.rows[3].detail, 'the guest account is off.');
  assert.equal(report.rows[4].detail, 'auto sign-in is off. windows asks for the password at start.');
  assert.equal(report.rows.every((row) => row.warn === false), true);
});

test('guest on, auto sign-in on and a blank password turn the card amber', () => {
  const report = buildAccountsReport({
    users: [
      { name: 'Administrator', enabled: false, passwordRequired: true, sid: 'S-1-5-21-1-2-3-500' },
      { name: 'Alice', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1001', passwordLastSet: '2026-12-01T12:00:00Z', lastLogon: '2026-12-29T00:00:00Z' },
      { name: 'Bob', enabled: true, passwordRequired: false, sid: 'S-1-5-21-1-2-3-1004', passwordLastSet: '', lastLogon: '' },
      { name: 'Guest', enabled: true, passwordRequired: false, sid: 'S-1-5-21-1-2-3-501' },
    ],
    admins: [{ name: 'PC\\Alice', sid: 'S-1-5-21-1-2-3-1001' }],
    autoAdminLogon: '1',
    defaultUserName: 'Alice',
    now: NOW,
  });
  assert.equal(report.summary, '4 local accounts \u00b7 3 enabled \u00b7 1 admin \u00b7 3 risks.');
  assert.equal(report.tone, 'warn');
  assert.deepEqual(report.stats, { accounts: '4', admins: '1', enabled: '3', risks: '3', status: 'check' });
  assert.deepEqual(report.rows.map((row) => row.label), ['auto sign-in', 'Bob', 'Guest', 'Alice', 'Administrator']);
  assert.deepEqual(report.rows.map((row) => row.warn), [true, true, true, false, false]);
  assert.equal(report.rows[0].detail, 'auto sign-in is on for Alice. windows signs in with no password at start.');
  assert.equal(report.rows[0].state, 'on');
  assert.equal(report.rows[1].detail, 'standard user \u00b7 no password needed \u00b7 never signed in.');
  assert.equal(report.rows[1].state, 'user');
  assert.equal(report.rows[2].detail, 'guest account \u00b7 anyone can sign in with no password.');
  assert.equal(report.rows[2].state, 'guest');
  assert.equal(report.rows[3].detail, 'administrator \u00b7 password set 28 days ago \u00b7 last sign-in today.');
  assert.equal(report.rows[3].state, 'admin');
  assert.equal(report.rows[4].detail, 'the built-in administrator account is off.');
});

test('auto sign-in with no user name, a disabled user and a missing guest account', () => {
  const report = buildAccountsReport({
    users: [
      { name: 'Alex', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1001', passwordLastSet: '', lastLogon: '' },
      { name: 'OldUser', enabled: false, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1002' },
    ],
    admins: [],
    autoAdminLogon: '1',
    defaultUserName: '',
    now: NOW,
  });
  assert.equal(report.summary, '2 local accounts \u00b7 1 enabled \u00b7 0 admins \u00b7 1 risk.');
  assert.equal(report.tone, 'warn');
  const auto = report.rows.find((row) => row.id === 'auto-sign-in');
  assert.equal(auto.detail, 'auto sign-in is on. windows signs in with no password at start.');
  assert.equal(auto.state, 'on');
  const alex = report.rows.find((row) => row.id === 'account:alex');
  assert.equal(alex.detail, 'standard user \u00b7 password age unknown \u00b7 never signed in.');
  assert.equal(alex.state, 'user');
  const old = report.rows.find((row) => row.id === 'account:olduser');
  assert.equal(old.detail, 'disabled \u00b7 cannot sign in.');
  assert.equal(old.state, 'off');
  const guest = report.rows.find((row) => row.id === 'account:guest');
  assert.equal(guest.label, 'guest account');
  assert.equal(guest.detail, 'the guest account was not found.');
  assert.equal(guest.state, 'not found');
  assert.equal(guest.warn, false);
  assert.deepEqual(report.rows.map((row) => row.label), ['auto sign-in', 'Alex', 'OldUser', 'guest account']);
});

test('an unreadable admin list stays honest and marks no account as admin', () => {
  const report = buildAccountsReport({
    users: [
      { name: 'Alex', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1001', passwordLastSet: '2026-12-29T00:00:00Z', lastLogon: '' },
      { name: 'Administrator', enabled: false, passwordRequired: true, sid: 'S-1-5-21-1-2-3-500' },
      { name: 'Guest', enabled: false, passwordRequired: false, sid: 'S-1-5-21-1-2-3-501' },
    ],
    admins: [],
    adminsRead: false,
    autoAdminLogon: '',
    defaultUserName: '',
    now: NOW,
  });
  assert.equal(report.summary, '3 local accounts \u00b7 1 enabled \u00b7 admins unknown \u00b7 no risk.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { accounts: '3', admins: '\u2014', enabled: '1', risks: '0', status: 'clean' });
  const alex = report.rows.find((row) => row.id === 'account:alex');
  assert.equal(alex.detail, 'local user \u00b7 password set today \u00b7 never signed in.');
  assert.equal(alex.state, 'on');
  assert.equal(alex.warn, false);
});

test('an admin entry without a SID matches a local user by name and duplicates are dropped', () => {
  const report = buildAccountsReport({
    users: [
      { name: 'Alex', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1001', passwordLastSet: '2026-12-29T00:00:00Z', lastLogon: '2026-12-29T00:00:00Z' },
      { name: 'alex', enabled: true, passwordRequired: true, sid: 'S-1-5-21-1-2-3-1009', passwordLastSet: '2026-12-29T00:00:00Z', lastLogon: '2026-12-29T00:00:00Z' },
    ],
    admins: [{ name: 'PC\\Alex' }, { name: 'PC\\Alex' }, { name: 'PC\\Other', sid: 'S-1-5-21-1-2-3-2000' }],
    autoAdminLogon: '0',
    defaultUserName: '',
    now: NOW,
  });
  assert.equal(report.summary, '1 local account \u00b7 1 enabled \u00b7 2 admins \u00b7 no risk.');
  assert.equal(report.stats.admins, '2');
  assert.equal(report.rows[0].label, 'Alex');
  assert.equal(report.rows[0].state, 'admin');
  assert.equal(report.rows[0].detail, 'administrator \u00b7 password set today \u00b7 last sign-in today.');
});

test('the empty shape reads calm and names the missing guest account', () => {
  const report = buildAccountsReport({ users: [], admins: [], now: NOW });
  assert.equal(report.summary, 'no local account was found.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { accounts: '0', admins: '0', enabled: '0', risks: '0', status: 'clean' });
  assert.deepEqual(report.rows.map((row) => row.label), ['auto sign-in', 'guest account']);
  assert.equal(
    report.text,
    'Ezuryseth accounts\nno local account was found.\nread from the local user accounts and sign-in settings \u00b7 read-only. nothing is changed.\nauto sign-in \u00b7 auto sign-in is off. windows asks for the password at start. \u00b7 off\nguest account \u00b7 the guest account was not found. \u00b7 not found'
  );
});

test('the list stops at eight rows and always keeps the auto sign-in row', () => {
  const users = Array.from({ length: 10 }, (_, index) => ({
    name: `User ${String(index + 1).padStart(2, '0')}`,
    enabled: true,
    passwordRequired: true,
    sid: `S-1-5-21-1-2-3-${1000 + index}`,
    passwordLastSet: '2026-12-29T00:00:00Z',
    lastLogon: '',
  }));
  const report = buildAccountsReport({ users, admins: [], autoAdminLogon: '', now: NOW });
  assert.equal(report.summary, '10 local accounts \u00b7 10 enabled \u00b7 0 admins \u00b7 no risk.');
  assert.equal(report.rows.length, 8);
  assert.equal(
    report.detail,
    'read from the local user accounts and sign-in settings \u00b7 the first 8 are shown \u00b7 read-only. nothing is changed.'
  );
  assert.equal(report.rows[7].label, 'auto sign-in');
  assert.equal(report.rows[0].label, 'User 01');
  assert.equal(report.text.split('\n').length, 3 + 8);
  const lines = accountsText(report).split('\n');
  assert.equal(lines[0], 'Ezuryseth accounts');
  assert.equal(lines[3], 'User 01 \u00b7 standard user \u00b7 password set today \u00b7 never signed in. \u00b7 user');
});

test('readAccountsCheck runs the script once and names the failing and non-Windows paths', async () => {
  let calls = 0;
  const real = await readAccountsCheck({
    platform: 'win32',
    runScript: async () => {
      calls += 1;
      return REAL_JSON;
    },
  });
  assert.equal(calls, 1);
  assert.equal(real.available, true);
  assert.equal(real.readable, true);
  assert.equal(real.tone, 'warn');
  assert.match(real.summary, /^5 local accounts \u00b7 4 enabled \u00b7 2 admins \u00b7 1 risk\.$/);

  await assert.rejects(
    () => readAccountsCheck({ platform: 'win32', runScript: async () => { throw new Error('boom'); } }),
    /Windows did not return the local accounts\./
  );
  await assert.rejects(
    () => readAccountsCheck({ platform: 'win32', runScript: async () => '' }),
    /Windows did not return the local accounts\./
  );
  await assert.rejects(
    () => readAccountsCheck({ platform: 'win32', runScript: async () => 'junk' }),
    /Windows did not return the local accounts\./
  );

  const other = await readAccountsCheck({ platform: 'linux', runScript: async () => REAL_JSON });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.deepEqual(other.stats, { accounts: '\u2014', admins: '\u2014', enabled: '\u2014', risks: '\u2014', status: '\u2014' });
});
