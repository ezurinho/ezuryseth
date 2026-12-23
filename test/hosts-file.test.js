'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  HOSTS_PATH,
  hostText,
  isIp,
  isBlocked,
  parseHosts,
  buildHostsReport,
  hostsText,
  readHostsFile,
} = require('../src/hosts-file');

const DEFAULT_HOSTS = `# Copyright (c) 1993-2009 Microsoft Corp.
#
# This is a sample HOSTS file used by Microsoft TCP/IP for Windows.
#
# localhost name resolution is handled within DNS itself.
#\t127.0.0.1       localhost
#\t::1             localhost
`;

const CUSTOM_HOSTS = `# custom lines
127.0.0.1 localhost
::1 localhost
0.0.0.0 ads.example.com
# 0.0.0.0 commented.example.com
127.0.0.1 tracker.example.net # inline comment
0.0.0.0 a.example.com b.example.com
0.0.0.0 ads.example.com
not-an-ip bad.example.com
0.0.0.0
10.0.0.5 cdn.example.org
2001:db8::1 ipv6.example.org
`;

const CHANGED_AT = Date.parse('2026-12-20T10:00:00Z');

test('isIp and isBlocked read IPv4, IPv6 and loopback block addresses', () => {
  assert.equal(isIp('0.0.0.0'), true);
  assert.equal(isIp('10.0.0.5'), true);
  assert.equal(isIp('999.1.1.1'), false);
  assert.equal(isIp('1.2.3'), false);
  assert.equal(isIp('::1'), true);
  assert.equal(isIp('2001:db8::1'), true);
  assert.equal(isIp('fe80::1%12'), true);
  assert.equal(isIp('not-an-ip'), false);
  assert.equal(isIp(''), false);
  assert.equal(isBlocked('0.0.0.0'), true);
  assert.equal(isBlocked('127.0.0.1'), true);
  assert.equal(isBlocked('::1'), true);
  assert.equal(isBlocked('::'), true);
  assert.equal(isBlocked('10.0.0.5'), false);
});

test('parseHosts keeps custom lines and drops comments, blank lines, localhost and junk', () => {
  const rows = parseHosts(CUSTOM_HOSTS);
  assert.deepEqual(rows.map((row) => `${row.ip} ${row.hosts.join(',')} ${row.kind}`), [
    '0.0.0.0 ads.example.com blocked',
    '127.0.0.1 tracker.example.net blocked',
    '0.0.0.0 a.example.com,b.example.com blocked',
    '10.0.0.5 cdn.example.org redirected',
    '2001:db8::1 ipv6.example.org redirected',
  ]);
  assert.deepEqual(parseHosts(DEFAULT_HOSTS), []);
  assert.deepEqual(parseHosts(''), []);
  assert.deepEqual(parseHosts('\uFEFF0.0.0.0 bom.example.com'), [
    { ip: '0.0.0.0', hosts: ['bom.example.com'], kind: 'blocked' },
  ]);
});

test('hostText keeps up to three names and counts the rest', () => {
  assert.equal(hostText(['a.com']), 'a.com');
  assert.equal(hostText(['a.com', 'b.com', 'c.com']), 'a.com, b.com, c.com');
  assert.equal(hostText(['a.com', 'b.com', 'c.com', 'd.com', 'e.com']), 'a.com, b.com, c.com +2 more');
});

test('the default hosts file reads clean', () => {
  const report = buildHostsReport(parseHosts(DEFAULT_HOSTS), { fileDate: '2024-04-01' });
  assert.equal(report.state, 'ok');
  assert.equal(report.tone, 'ok');
  assert.equal(report.total, 0);
  assert.equal(report.blocked, 0);
  assert.equal(report.redirected, 0);
  assert.deepEqual(report.rows, []);
  assert.equal(report.summary, 'no custom entries in the hosts file.');
  assert.equal(report.detail, 'read the hosts file · file changed 2024-04-01 · read-only. nothing is changed.');
  assert.equal(report.text, [
    'Ezuryseth hosts file',
    'no custom entries in the hosts file.',
    'read the hosts file · file changed 2024-04-01 · read-only. nothing is changed.',
  ].join('\n'));
});

test('the custom report puts redirected lines first and turns amber', () => {
  const report = buildHostsReport(parseHosts(CUSTOM_HOSTS), { fileDate: '2026-12-20' });
  assert.equal(report.tone, 'warn');
  assert.equal(report.total, 5);
  assert.equal(report.blocked, 3);
  assert.equal(report.redirected, 2);
  assert.deepEqual(report.rows.map((row) => row.kind), ['redirected', 'redirected', 'blocked', 'blocked', 'blocked']);
  assert.equal(report.rows[0].ip, '10.0.0.5');
  assert.equal(report.rows[0].hostText, 'cdn.example.org');
  assert.equal(report.rows[4].hostText, 'a.example.com, b.example.com');
  assert.equal(report.summary, '5 custom entries · 3 blocked · 2 redirected.');
  assert.equal(report.detail, 'read 5 custom entries · file changed 2026-12-20 · read-only. nothing is changed.');
  assert.equal(report.text.split('\n')[0], 'Ezuryseth hosts file');
  assert.equal(report.text.split('\n')[3], 'cdn.example.org · 10.0.0.5 · redirected');
  assert.equal(report.text.split('\n')[4], 'ipv6.example.org · 2001:db8::1 · redirected');
  assert.equal(report.text.split('\n')[5], 'ads.example.com · 0.0.0.0 · blocked');
});

test('blocked lines alone stay calm', () => {
  const report = buildHostsReport(parseHosts('0.0.0.0 ads.example.com\n127.0.0.1 tracker.example.net\n'), { fileDate: '2026-12-20' });
  assert.equal(report.tone, 'ok');
  assert.equal(report.total, 2);
  assert.equal(report.blocked, 2);
  assert.equal(report.redirected, 0);
  assert.equal(report.summary, '2 custom entries · 2 blocked.');
  assert.equal(report.detail, 'read 2 custom entries · file changed 2026-12-20 · read-only. nothing is changed.');
});

test('one custom entry reads singular', () => {
  const report = buildHostsReport(parseHosts('0.0.0.0 ads.example.com'), { fileDate: '2026-12-20' });
  assert.equal(report.summary, '1 custom entry · 1 blocked.');
  assert.equal(report.detail, 'read 1 custom entry · file changed 2026-12-20 · read-only. nothing is changed.');
  assert.equal(report.text.split('\n')[3], 'ads.example.com · 0.0.0.0 · blocked');
});

test('the report caps the rows at 12 and keeps a redirected line visible', () => {
  const lines = [];
  for (let index = 0; index < 15; index += 1) lines.push(`0.0.0.0 block${index + 1}.example.com`);
  lines.push('10.0.0.9 late.example.org');
  const report = buildHostsReport(parseHosts(lines.join('\n')), { fileDate: '2026-12-20' });
  assert.equal(report.total, 16);
  assert.equal(report.rows.length, 12);
  assert.equal(report.rows[0].hostText, 'late.example.org');
  assert.equal(report.rows[0].kind, 'redirected');
  assert.equal(report.summary, '16 custom entries · 15 blocked · 1 redirected.');
  assert.equal(report.detail, 'read 16 custom entries · 12 shown · file changed 2026-12-20 · read-only. nothing is changed.');
  assert.equal(hostsText(report).split('\n').length, 15);
});

test('a missing or unreadable hosts file is named plainly', () => {
  const missing = buildHostsReport([], { state: 'missing' });
  assert.equal(missing.state, 'missing');
  assert.equal(missing.tone, 'warn');
  assert.deepEqual(missing.rows, []);
  assert.equal(missing.summary, 'the hosts file was not found on this PC.');
  assert.equal(missing.detail, 'the hosts file was not found · read-only. nothing is changed.');

  const unknown = buildHostsReport([], { state: 'unknown', fileDate: '2026-12-20' });
  assert.equal(unknown.state, 'unknown');
  assert.equal(unknown.tone, 'ok');
  assert.equal(unknown.fileDate, '');
  assert.equal(unknown.summary, 'the hosts file could not be read.');
  assert.equal(unknown.detail, 'the hosts file could not be read · read-only. nothing is changed.');
});

test('readHostsFile reads the file and date, handles missing and read errors, and is off Windows', async () => {
  const custom = await readHostsFile({
    platform: 'win32',
    readFile: async (file) => {
      assert.equal(file, HOSTS_PATH);
      return CUSTOM_HOSTS;
    },
    statFile: async () => ({ mtimeMs: CHANGED_AT }),
  });
  assert.equal(custom.available, true);
  assert.equal(custom.readable, true);
  assert.equal(custom.fileDate, '2026-12-20');
  assert.equal(custom.total, 5);
  assert.equal(custom.summary, '5 custom entries · 3 blocked · 2 redirected.');

  const noDate = await readHostsFile({
    platform: 'win32',
    readFile: async () => DEFAULT_HOSTS,
    statFile: async () => { throw new Error('no stat'); },
  });
  assert.equal(noDate.fileDate, '');
  assert.equal(noDate.summary, 'no custom entries in the hosts file.');
  assert.equal(noDate.detail, 'read the hosts file · read-only. nothing is changed.');

  const missing = await readHostsFile({
    platform: 'win32',
    readFile: async () => {
      const error = new Error('not found');
      error.code = 'ENOENT';
      throw error;
    },
    statFile: async () => ({ mtimeMs: CHANGED_AT }),
  });
  assert.equal(missing.state, 'missing');
  assert.equal(missing.tone, 'warn');

  const denied = await readHostsFile({
    platform: 'win32',
    readFile: async () => {
      const error = new Error('access denied');
      error.code = 'EACCES';
      throw error;
    },
    statFile: async () => ({ mtimeMs: CHANGED_AT }),
  });
  assert.equal(denied.state, 'unknown');
  assert.equal(denied.tone, 'ok');

  const other = await readHostsFile({ platform: 'linux', readFile: async () => CUSTOM_HOSTS });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.equal(other.text, '');
  assert.deepEqual(other.rows, []);
});
