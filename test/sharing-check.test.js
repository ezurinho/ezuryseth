'use strict';

// The sharing card reads how other devices can reach this PC: the Remote
// Desktop switch, the shared folders and the old SMB1 file sharing. Every
// runner is injected, so the test never reads the real PC.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  REMOTE_KEY,
  REMOTE_VALUE,
  SHARE_LIMIT,
  SMB1_QUERY,
  parseRemoteValue,
  parseShares,
  parseSmb1,
  buildSharingReport,
  sharingText,
  readSharingCheck,
} = require('../src/sharing-check');

const REG_OFF = '\r\nHKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Terminal Server\r\n    fDenyTSConnections    REG_DWORD    0x1\r\n';
const REG_ON = REG_OFF.replace('0x1', '0x0');

const SHARES_NONE = [
  '',
  'Share name   Resource                        Remark',
  '',
  '-------------------------------------------------------------------------------',
  'IPC$                                         Remote IPC',
  'The command completed successfully.',
  '',
].join('\r\n');

const SHARES_SOME = [
  '',
  'Share name   Resource                        Remark',
  '',
  '-------------------------------------------------------------------------------',
  'Documents    C:\\Users\\me\\Documents',
  'My Share     D:\\Media',
  'C$           C:\\                             Default share',
  'ADMIN$       C:\\Windows                      Remote Admin',
  'IPC$                                         Remote IPC',
  'The command completed successfully.',
  '',
].join('\r\n');

const SMB_OFF = '{"Name":"SMB1Protocol","InstallState":2}';

test('the check reads the remote desktop value, the shares and the SMB1 feature without admin rights', () => {
  assert.equal(REMOTE_KEY, 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Terminal Server');
  assert.equal(REMOTE_VALUE, 'fDenyTSConnections');
  assert.match(SMB1_QUERY, /Win32_OptionalFeature/);
  assert.match(SMB1_QUERY, /SMB1Protocol/);
  assert.match(SMB1_QUERY, /InstallState/);
  assert.equal(SHARE_LIMIT, 12);
});

test('parseRemoteValue reads the denied and allowed values and ignores junk', () => {
  assert.equal(parseRemoteValue(REG_OFF), 1);
  assert.equal(parseRemoteValue(REG_ON), 0);
  assert.equal(parseRemoteValue(REG_OFF.replace('0x1', '1')), 1);
  assert.equal(parseRemoteValue(REG_ON.replace('0x0', '0')), 0);
  assert.equal(parseRemoteValue(''), null);
  assert.equal(parseRemoteValue('no value here'), null);
  assert.equal(parseRemoteValue(REG_OFF.replace('0x1', '0x2')), null);
});

test('parseShares lists the user shares and leaves out the hidden admin shares', () => {
  assert.deepEqual(parseShares(SHARES_NONE), []);
  assert.deepEqual(parseShares(SHARES_SOME), ['Documents', 'My Share']);
  assert.deepEqual(parseShares(''), []);
  assert.deepEqual(parseShares('The command completed successfully.'), []);
  const many = ['Share name   Resource', '---'];
  for (let i = 0; i < 20; i += 1) many.push(`Share${i}    C:\\Share${i}`);
  assert.equal(parseShares(many.join('\r\n')).length, SHARE_LIMIT);
  const dupes = ['Share name   Resource', '---', 'Docs    C:\\Docs', 'Docs    D:\\Docs'];
  assert.deepEqual(parseShares(dupes.join('\r\n')), ['Docs']);
});

test('parseSmb1 reads the four InstallState values and junk', () => {
  assert.equal(parseSmb1('{"Name":"SMB1Protocol","InstallState":1}'), 'on');
  assert.equal(parseSmb1(SMB_OFF), 'off');
  assert.equal(parseSmb1('{"Name":"SMB1Protocol","InstallState":3}'), 'absent');
  assert.equal(parseSmb1('{"Name":"SMB1Protocol","InstallState":4}'), 'unknown');
  assert.equal(parseSmb1('[{"Name":"SMB1Protocol","InstallState":2}]'), 'off');
  assert.equal(parseSmb1(''), 'unknown');
  assert.equal(parseSmb1('not json'), 'unknown');
  assert.equal(parseSmb1('{"Name":"SMB1Protocol"}'), 'unknown');
});

test('the real PC shape reads calm with remote desktop off, no shared folder and smb1 off', () => {
  const report = buildSharingReport({ remote: parseRemoteValue(REG_OFF), shares: parseShares(SHARES_NONE), smb1: parseSmb1(SMB_OFF) });
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, 'remote desktop is off · no shared folder · smb1 is off.');
  assert.equal(report.detail, 'read from the Windows sharing settings · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { remote: 'off', shares: 'none', smb1: 'off', status: 'clean' });
  assert.deepEqual(report.rows, [
    { id: 'remote', label: 'remote desktop', detail: 'remote desktop is off.', state: 'off', warn: false },
    { id: 'shares', label: 'shared folders', detail: 'no folder is shared with other devices.', state: 'none', warn: false },
    { id: 'smb1', label: 'smb1', detail: 'the old smb1 file sharing is off.', state: 'off', warn: false },
  ]);
  const lines = report.text.split('\n');
  assert.equal(lines[0], 'Ezuryseth sharing');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines[3], 'remote desktop · remote desktop is off. · off');
  assert.equal(lines[4], 'shared folders · no folder is shared with other devices. · none');
  assert.equal(lines[5], 'smb1 · the old smb1 file sharing is off. · off');
  assert.equal(lines.length, 6);
  assert.equal(sharingText(report), report.text);
});

test('remote desktop on turns the card amber and says what it allows', () => {
  const report = buildSharingReport({ remote: parseRemoteValue(REG_ON), shares: [], smb1: 'off' });
  assert.equal(report.tone, 'warn');
  assert.equal(report.summary, 'remote desktop is on · no shared folder · smb1 is off.');
  assert.equal(report.rows[0].detail, 'remote desktop is on · other devices can sign in to this pc with a password.');
  assert.equal(report.rows[0].state, 'on');
  assert.equal(report.rows[0].warn, true);
  assert.equal(report.stats.remote, 'on');
  assert.equal(report.stats.status, 'check');
});

test('shared folders turn the card amber and name the folders', () => {
  const one = buildSharingReport({ remote: 1, shares: ['Documents'], smb1: 'off' });
  assert.equal(one.tone, 'warn');
  assert.equal(one.summary, 'remote desktop is off · 1 shared folder: Documents · smb1 is off.');
  assert.equal(one.rows[1].detail, '1 folder is shared: Documents.');
  assert.equal(one.rows[1].state, '1');
  assert.equal(one.rows[1].warn, true);
  assert.equal(one.stats.shares, '1');

  const many = buildSharingReport({ remote: 1, shares: ['Documents', 'Media', 'Backup', 'Games', 'Photos'], smb1: 'off' });
  assert.equal(many.summary, 'remote desktop is off · 5 shared folders: Documents, Media, Backup and 2 more · smb1 is off.');
  assert.equal(many.rows[1].detail, '5 folders are shared: Documents, Media, Backup and 2 more.');
  assert.equal(many.rows[1].state, '5');
});

test('smb1 on turns the card amber, smb1 absent reads not installed', () => {
  const on = buildSharingReport({ remote: 1, shares: [], smb1: 'on' });
  assert.equal(on.tone, 'warn');
  assert.equal(on.summary, 'remote desktop is off · no shared folder · smb1 is on.');
  assert.equal(on.rows[2].detail, 'the old smb1 file sharing is on. windows recommends leaving it off.');
  assert.equal(on.rows[2].state, 'on');
  assert.equal(on.rows[2].warn, true);

  const absent = buildSharingReport({ remote: 1, shares: [], smb1: 'absent' });
  assert.equal(absent.tone, 'ok');
  assert.equal(absent.summary, 'remote desktop is off · no shared folder · smb1 is not installed.');
  assert.equal(absent.rows[2].detail, 'the old smb1 file sharing is not installed.');
  assert.equal(absent.rows[2].state, 'none');
  assert.equal(absent.stats.smb1, 'none');
});

test('unknown values read plainly and stay calm', () => {
  const report = buildSharingReport({ remote: null, shares: null, smb1: 'unknown' });
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, 'remote desktop is unknown · shared folders are unknown · smb1 is unknown.');
  assert.deepEqual(report.stats, { remote: 'unknown', shares: 'unknown', smb1: 'unknown', status: 'clean' });
  assert.equal(report.rows[0].detail, 'the remote desktop setting could not be read.');
  assert.equal(report.rows[0].state, 'unknown');
  assert.equal(report.rows[1].detail, 'the shared folders could not be read.');
  assert.equal(report.rows[1].state, 'unknown');
  assert.equal(report.rows[2].detail, 'the smb1 setting could not be read.');
  assert.equal(report.rows[2].state, 'unknown');
});

test('all three warnings read together in one summary', () => {
  const report = buildSharingReport({ remote: 0, shares: ['Documents'], smb1: 'on' });
  assert.equal(report.tone, 'warn');
  assert.equal(report.summary, 'remote desktop is on · 1 shared folder: Documents · smb1 is on.');
  assert.equal(report.rows[0].warn, true);
  assert.equal(report.rows[1].warn, true);
  assert.equal(report.rows[2].warn, true);
});

test('readSharingCheck runs the runners once and names the failing and non-Windows paths', async () => {
  let regCalls = 0;
  let shareCalls = 0;
  let smbCalls = 0;
  const report = await readSharingCheck({
    platform: 'win32',
    runReg: async () => { regCalls += 1; return REG_OFF; },
    runShares: async () => { shareCalls += 1; return SHARES_NONE; },
    runSmb1: async () => { smbCalls += 1; return SMB_OFF; },
  });
  assert.equal(regCalls, 1);
  assert.equal(shareCalls, 1);
  assert.equal(smbCalls, 1);
  assert.equal(report.available, true);
  assert.equal(report.readable, true);
  assert.equal(report.summary, 'remote desktop is off · no shared folder · smb1 is off.');

  const partial = await readSharingCheck({
    platform: 'win32',
    runReg: async () => { throw new Error('reg failed'); },
    runShares: async () => { throw new Error('net failed'); },
    runSmb1: async () => SMB_OFF,
  });
  assert.equal(partial.rows[0].state, 'unknown');
  assert.equal(partial.rows[1].state, 'unknown');
  assert.equal(partial.rows[2].state, 'off');
  assert.equal(partial.tone, 'ok');

  const other = await readSharingCheck({ platform: 'linux', runReg: async () => { throw new Error('should not run'); } });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.equal(other.detail, 'Not available on this system.');
  assert.deepEqual(other.rows, []);
  assert.deepEqual(other.stats, { remote: '—', shares: '—', smb1: '—', status: '—' });

  await assert.rejects(
    readSharingCheck({
      platform: 'win32',
      runReg: async () => { throw new Error('a'); },
      runShares: async () => { throw new Error('b'); },
      runSmb1: async () => { throw new Error('c'); },
    }),
    /Windows did not return the sharing settings/
  );
});
