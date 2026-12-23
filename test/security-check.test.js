'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseRegValue,
  buildSecurityReport,
  securityCheckText,
  readSecurityCheck,
} = require('../src/security-check');

const ALL_ON = {
  firewallDomain: 1,
  firewallPrivate: 1,
  firewallPublic: 1,
  defender: 0,
  secureBoot: 1,
  memoryIntegrity: 1,
  uac: 1,
  smartScreen: 'Prompt',
};

test('parseRegValue reads dword and string values and returns null when the value is missing', () => {
  assert.equal(parseRegValue('    EnableFirewall    REG_DWORD    0x1\n', 'EnableFirewall'), 1);
  assert.equal(parseRegValue('    EnableLUA    REG_DWORD    0x0\n', 'EnableLUA'), 0);
  assert.equal(parseRegValue('    SmartScreenEnabled    REG_SZ    Prompt\n', 'SmartScreenEnabled'), 'Prompt');
  assert.equal(parseRegValue('    SmartScreenEnabled    REG_SZ    Off\n', 'SmartScreenEnabled'), 'Off');
  assert.equal(parseRegValue('    Other    REG_DWORD    0x1\n', 'EnableFirewall'), null);
  assert.equal(parseRegValue('', 'EnableFirewall'), null);
});

test('all six security checks on reads clean and keeps the fixed order', () => {
  const report = buildSecurityReport(ALL_ON);
  assert.equal(report.total, 6);
  assert.equal(report.on, 6);
  assert.equal(report.off, 0);
  assert.equal(report.unknown, 0);
  assert.equal(report.notSupported, 0);
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, 'all 6 security checks are on.');
  assert.equal(report.detail, 'read 6 Windows security settings · read-only. nothing is changed.');
  assert.deepEqual(report.rows.map((row) => row.id), [
    'firewall',
    'defender',
    'secure-boot',
    'memory-integrity',
    'uac',
    'smartscreen',
  ]);
  assert.equal(report.rows[0].state, 'on');
  assert.equal(report.rows[0].stateText, 'on');
  assert.equal(report.rows[0].guidance, 'Windows Firewall is on for domain, private and public networks.');
  assert.match(report.text, /^Ezuryseth security check\nall 6 security checks are on\.\nread 6 Windows security settings · read-only\. nothing is changed\.\nfirewall: on · Windows Firewall is on for domain, private and public networks\./);
});

test('off checks come first and the summary names how many need a look', () => {
  const report = buildSecurityReport({
    firewallDomain: 1,
    firewallPrivate: 0,
    firewallPublic: 0,
    defender: 1,
    secureBoot: 0,
    memoryIntegrity: 1,
    uac: 1,
    smartScreen: 'Prompt',
  });
  assert.equal(report.on, 3);
  assert.equal(report.off, 3);
  assert.equal(report.tone, 'warn');
  assert.equal(report.summary, '3 of 6 checks are on · 3 need a look.');
  assert.deepEqual(report.rows.map((row) => row.id), [
    'firewall',
    'defender',
    'secure-boot',
    'memory-integrity',
    'uac',
    'smartscreen',
  ]);
  const firewall = report.rows[0];
  assert.equal(firewall.state, 'partial');
  assert.equal(firewall.stateText, 'partial');
  assert.equal(firewall.guidance, 'Windows Firewall is off for: private, public. Turn it on in Windows Security > Firewall & network protection.');
  const defender = report.rows[1];
  assert.equal(defender.state, 'off');
  assert.match(defender.guidance, /Real-time protection is off\. Turn it on in Windows Security > Virus & threat protection\./);
  const secureBoot = report.rows[2];
  assert.equal(secureBoot.state, 'off');
  assert.equal(secureBoot.guidance, 'Secure Boot is off. Turn it on in the UEFI firmware settings.');
  assert.match(report.text, /firewall: partial · Windows Firewall is off for: private, public\./);
  assert.match(report.text, /real-time protection: off · Real-time protection is off\./);
});

test('missing and unreadable values are named honestly', () => {
  const report = buildSecurityReport({
    firewallDomain: null,
    firewallPrivate: null,
    firewallPublic: null,
    defender: null,
    secureBoot: null,
    memoryIntegrity: null,
    uac: null,
    smartScreen: null,
  });
  assert.equal(report.on, 0);
  assert.equal(report.off, 1);
  assert.equal(report.unknown, 4);
  assert.equal(report.notSupported, 1);
  assert.equal(report.tone, 'warn');
  assert.equal(report.summary, '0 of 6 checks are on · 1 needs a look · 4 unknown · 1 not supported.');
  const byId = Object.fromEntries(report.rows.map((row) => [row.id, row]));
  assert.equal(byId.firewall.state, 'unknown');
  assert.equal(byId.defender.state, 'unknown');
  assert.equal(byId['secure-boot'].state, 'not-supported');
  assert.equal(byId['secure-boot'].stateText, 'not supported');
  assert.equal(byId['secure-boot'].guidance, 'This PC does not report Secure Boot. It may use legacy BIOS boot.');
  assert.equal(byId['memory-integrity'].state, 'off');
  assert.equal(byId.uac.state, 'unknown');
  assert.equal(byId.smartscreen.state, 'unknown');
  assert.equal(report.rows[0].id, 'memory-integrity');
});

test('a firewall with one profile off is partial and names the profile', () => {
  const report = buildSecurityReport({
    ...ALL_ON,
    firewallPublic: 0,
  });
  assert.equal(report.rows[0].id, 'firewall');
  assert.equal(report.rows[0].state, 'partial');
  assert.equal(report.rows[0].guidance, 'Windows Firewall is off for: public. Turn it on in Windows Security > Firewall & network protection.');
  assert.equal(report.summary, '5 of 6 checks are on · 1 needs a look.');
});

test('readSecurityCheck reads the registry through the runner and handles a missing value', async () => {
  const runner = async (command, args) => {
    assert.equal(command, 'reg');
    const key = args[1];
    const name = args[3];
    if (key.includes('SecureBoot')) {
      return { ok: false, stdout: '', stderr: 'ERROR: The system was unable to find the specified registry key or value.' };
    }
    if (name === 'SmartScreenEnabled') {
      return { ok: true, stdout: `    SmartScreenEnabled    REG_SZ    Prompt\n`, stderr: '' };
    }
    if (key.includes('Real-Time Protection')) {
      return { ok: true, stdout: `    DisableRealtimeMonitoring    REG_DWORD    0x0\n`, stderr: '' };
    }
    return { ok: true, stdout: `    ${name}    REG_DWORD    0x1\n`, stderr: '' };
  };
  const report = await readSecurityCheck({ platform: 'win32', runner });
  assert.equal(report.available, true);
  assert.equal(report.readable, true);
  assert.equal(report.on, 5);
  assert.equal(report.notSupported, 1);
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, '5 of 6 checks are on · 1 not supported.');
  assert.equal(report.rows.find((row) => row.id === 'secure-boot').state, 'not-supported');
});

test('readSecurityCheck reports unknown when the registry cannot be read and is off Windows', async () => {
  const failing = async () => ({ ok: false, stdout: '', stderr: 'Access is denied.' });
  const report = await readSecurityCheck({ platform: 'win32', runner: failing });
  assert.equal(report.unknown, 6);
  assert.equal(report.off, 0);
  assert.equal(report.summary, '0 of 6 checks are on · 6 unknown.');

  const other = await readSecurityCheck({ platform: 'linux', runner: failing });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.equal(other.text, '');
});

test('securityCheckText lists one plain line per check', () => {
  const report = buildSecurityReport(ALL_ON);
  const text = securityCheckText(report);
  assert.equal(text.split('\n').length, 9);
  assert.match(text, /secure boot: on · Secure Boot is on\./);
  assert.match(text, /memory integrity: on · Memory integrity is on\./);
  assert.match(text, /user account control: on · User Account Control is on\./);
  assert.match(text, /smartscreen: on · SmartScreen is on\./);
});
