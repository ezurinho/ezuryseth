'use strict';

// The proxy card reads the Windows internet settings through reg query and
// turns the proxy switch, the proxy server, the setup script and the bypass
// list into plain lines. Every runner is injected, so the test never reads
// the real registry.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  PROXY_KEY,
  TILE_LIMIT,
  parseProxyValues,
  buildProxyReport,
  proxyText,
  readProxySettings,
} = require('../src/proxy-settings');

function regOutput({ enable = '0x0', server = '', override = '*.local', autoConfig = '' } = {}) {
  const lines = [
    '',
    `HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings`,
    '    CertificateRevocation    REG_DWORD    0x1',
    '    MigrateProxy    REG_DWORD    0x1',
  ];
  if (enable !== null) lines.push(`    ProxyEnable    REG_DWORD    ${enable}`);
  if (server) lines.push(`    ProxyServer    REG_SZ    ${server}`);
  if (override) lines.push(`    ProxyOverride    REG_SZ    ${override}`);
  if (autoConfig) lines.push(`    AutoConfigURL    REG_SZ    ${autoConfig}`);
  lines.push('    User Agent    REG_SZ    Mozilla/4.0 (compatible; MSIE 8.0; Win32)');
  lines.push('');
  return lines.join('\r\n');
}

const REAL_PC = regOutput();

test('the key is the current user internet settings key', () => {
  assert.equal(PROXY_KEY, 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings');
  assert.equal(TILE_LIMIT, 16);
});

test('parseProxyValues reads the switch, the server, the bypass list and the setup script', () => {
  assert.deepEqual(parseProxyValues(REAL_PC), { enable: false, server: '', override: '*.local', autoConfig: '' });
  assert.deepEqual(parseProxyValues(regOutput({ enable: '0x1', server: '10.0.0.5:8080', override: '*.local;<local>', autoConfig: 'http://proxy.example.com/pac' })), {
    enable: true,
    server: '10.0.0.5:8080',
    override: '*.local;<local>',
    autoConfig: 'http://proxy.example.com/pac',
  });
  assert.equal(parseProxyValues(regOutput({ enable: '1' })).enable, true);
  assert.equal(parseProxyValues(regOutput({ enable: 'true' })).enable, true);
  assert.equal(parseProxyValues(regOutput({ enable: '0x0' })).enable, false);
  assert.equal(parseProxyValues(regOutput({ enable: '0' })).enable, false);
  assert.equal(parseProxyValues(regOutput({ enable: null })).enable, false);
  assert.deepEqual(parseProxyValues(''), { enable: false, server: '', override: '', autoConfig: '' });
});

test('the real PC shape reads clean with the default bypass list', () => {
  const report = buildProxyReport(REAL_PC);
  assert.equal(report.tone, 'ok');
  assert.equal(report.proxyOn, false);
  assert.equal(report.scriptSet, false);
  assert.equal(report.summary, 'no proxy is set on this PC.');
  assert.equal(report.detail, 'read from the Windows internet settings · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { proxy: 'off', script: 'none', bypass: '*.local', status: 'clean' });
  assert.deepEqual(report.rows, [
    { id: 'proxy', label: 'proxy', detail: 'no proxy is set.', state: 'off', warn: false },
    { id: 'script', label: 'setup script', detail: 'no setup script is set.', state: 'none', warn: false },
    { id: 'bypass', label: 'bypass list', detail: 'names that skip the proxy: *.local.', state: '*.local', warn: false },
  ]);
  const lines = report.text.split('\n');
  assert.equal(lines[0], 'Ezuryseth proxy');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines[3], 'proxy · no proxy is set. · off');
  assert.equal(lines[4], 'setup script · no setup script is set. · none');
  assert.equal(lines[5], 'bypass list · names that skip the proxy: *.local. · *.local');
  assert.equal(lines.length, 6);
  assert.equal(proxyText(report), report.text);
});

test('a proxy with a server turns the card amber and names the server', () => {
  const report = buildProxyReport(regOutput({ enable: '0x1', server: '10.0.0.5:8080' }));
  assert.equal(report.tone, 'warn');
  assert.equal(report.proxyOn, true);
  assert.equal(report.summary, 'a proxy is set: 10.0.0.5:8080.');
  assert.deepEqual(report.stats, { proxy: 'on', script: 'none', bypass: '*.local', status: 'check' });
  assert.equal(report.rows[0].detail, 'a proxy is set: 10.0.0.5:8080.');
  assert.equal(report.rows[0].state, 'on');
  assert.equal(report.rows[0].warn, true);
  assert.equal(report.rows[1].warn, false);
});

test('a setup script turns the card amber and names the address', () => {
  const report = buildProxyReport(regOutput({ autoConfig: 'http://proxy.example.com/pac' }));
  assert.equal(report.tone, 'warn');
  assert.equal(report.scriptSet, true);
  assert.equal(report.summary, 'a setup script is set: http://proxy.example.com/pac.');
  assert.deepEqual(report.stats, { proxy: 'off', script: 'set', bypass: '*.local', status: 'check' });
  assert.equal(report.rows[1].detail, 'a setup script is set: http://proxy.example.com/pac.');
  assert.equal(report.rows[1].state, 'set');
  assert.equal(report.rows[1].warn, true);
  assert.equal(report.rows[0].warn, false);
});

test('a proxy and a setup script read together in one summary', () => {
  const report = buildProxyReport(regOutput({ enable: '0x1', server: '10.0.0.5:8080', autoConfig: 'http://proxy.example.com/pac' }));
  assert.equal(report.tone, 'warn');
  assert.equal(report.summary, 'a proxy is set: 10.0.0.5:8080 · a setup script is set: http://proxy.example.com/pac.');
  assert.equal(report.rows[0].warn, true);
  assert.equal(report.rows[1].warn, true);
});

test('a proxy switch with no server is named plainly and still turns the card amber', () => {
  const report = buildProxyReport(regOutput({ enable: '0x1', server: '' }));
  assert.equal(report.tone, 'warn');
  assert.equal(report.summary, 'a proxy is turned on but no server is named.');
  assert.equal(report.rows[0].detail, 'a proxy is turned on but no server is named.');
  assert.equal(report.rows[0].state, 'on');
  assert.equal(report.rows[0].warn, true);
});

test('a saved server with the proxy off stays calm and names the saved server', () => {
  const report = buildProxyReport(regOutput({ enable: '0x0', server: '10.0.0.5:8080' }));
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, 'no proxy is set on this PC.');
  assert.equal(report.rows[0].detail, 'no proxy is set (a server is saved: 10.0.0.5:8080).');
  assert.equal(report.rows[0].state, 'off');
  assert.equal(report.rows[0].warn, false);
  assert.equal(report.stats.status, 'clean');
});

test('a missing bypass list reads none and a long one keeps the full row and a short tile', () => {
  const none = buildProxyReport(regOutput({ override: '' }));
  assert.equal(none.rows[2].detail, 'no bypass list is set.');
  assert.equal(none.rows[2].state, 'none');
  assert.equal(none.stats.bypass, 'none');

  const long = '*.local;10.0.0.*;192.168.*;<local>';
  const report = buildProxyReport(regOutput({ override: long }));
  assert.equal(report.rows[2].detail, `names that skip the proxy: ${long}.`);
  assert.equal(report.rows[2].state, long);
  assert.equal(report.stats.bypass, 'set');
});

test('empty output reads clean with no bypass list', () => {
  const report = buildProxyReport('');
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, 'no proxy is set on this PC.');
  assert.deepEqual(report.stats, { proxy: 'off', script: 'none', bypass: 'none', status: 'clean' });
  assert.equal(report.rows[2].detail, 'no bypass list is set.');
});

test('readProxySettings runs the runner once and names the failing and non-Windows paths', async () => {
  let calls = 0;
  const report = await readProxySettings({
    platform: 'win32',
    runner: async () => {
      calls += 1;
      return REAL_PC;
    },
  });
  assert.equal(calls, 1);
  assert.equal(report.available, true);
  assert.equal(report.readable, true);
  assert.equal(report.summary, 'no proxy is set on this PC.');

  const other = await readProxySettings({ platform: 'linux', runner: async () => { throw new Error('should not run'); } });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.equal(other.detail, 'Not available on this system.');
  assert.deepEqual(other.rows, []);
  assert.deepEqual(other.stats, { proxy: '—', script: '—', bypass: '—', status: '—' });

  await assert.rejects(
    readProxySettings({ platform: 'win32', runner: async () => { throw new Error('access denied'); } }),
    /access denied/
  );
});
