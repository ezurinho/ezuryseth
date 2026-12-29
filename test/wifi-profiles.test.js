'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  WIFI_TIMEOUT_MS,
  MAX_LIST,
  WIFI_PROFILE_ARGS,
  runWifiProfiles,
  parseWifiProfiles,
  classifyWifiProfile,
  buildWifiReport,
  wifiText,
  readWifiProfiles,
} = require('../src/wifi-profiles');

const REAL_NETSH = `
Profile HomeNet on interface Wi-Fi: 
======================================================================= 

Applied: All User Profile    

Profile information 
------------------- 
    Version                : 1
    Type                   : Wireless LAN
    Name                   : HomeNet
    Control options        : 
        Connection mode    : Connect automatically
        Network broadcast  : Connect only if this network is broadcasting
        AutoSwitch         : Do not switch to other networks
        MAC Randomization  : Disabled

Connectivity settings 
--------------------- 
    Number of SSIDs        : 1
    SSID name              : "HomeNet"
    Network type           : Infrastructure
    Radio type             : [ Any Radio Type ]
    Vendor extension          : Not present

Security settings 
----------------- 
    Authentication         : WPA3-Personal
    Cipher                 : GCMP-256
    Authentication         : WPA3-Personal
    Cipher                 : GCMP
    Authentication         : WPA3-Personal
    Cipher                 : CCMP
    Security key           : Present

Cost settings 
------------- 
    Cost                   : Not available


Profile Cafe5G on interface Wi-Fi: 
======================================================================= 

Applied: All User Profile    

Profile information 
------------------- 
    Version                : 1
    Type                   : Wireless LAN
    Name                   : Cafe5G
    Control options        : 
        Connection mode    : Connect manually
        Network broadcast  : Connect only if this network is broadcasting
        AutoSwitch         : Do not switch to other networks
        MAC Randomization  : Disabled

Connectivity settings 
--------------------- 
    Number of SSIDs        : 1
    SSID name              : "Cafe5G"
    Network type           : Infrastructure
    Radio type             : [ Any Radio Type ]
    Vendor extension          : Not present

Security settings 
----------------- 
    Authentication         : WPA3-Personal
    Cipher                 : CCMP
    Security key           : Present

Cost settings 
------------- 
    Cost                   : Not available
`;

test('the netsh call reads every saved profile without the key flag', () => {
  assert.equal(WIFI_TIMEOUT_MS, 8000);
  assert.equal(MAX_LIST, 8);
  assert.deepEqual(WIFI_PROFILE_ARGS, ['wlan', 'show', 'profile', 'name=*']);
  assert.doesNotMatch(WIFI_PROFILE_ARGS.join(' '), /key=clear/i);
  assert.equal(typeof runWifiProfiles, 'function');
});

test('parseWifiProfiles reads the real netsh blocks, the ciphers and the connection mode', () => {
  const profiles = parseWifiProfiles(REAL_NETSH);
  assert.equal(profiles.length, 2);
  assert.deepEqual(profiles[0], {
    name: 'HomeNet',
    auto: true,
    auth: ['wpa3-personal'],
    ciphers: ['gcmp-256', 'gcmp', 'ccmp'],
  });
  assert.deepEqual(profiles[1], {
    name: 'Cafe5G',
    auto: false,
    auth: ['wpa3-personal'],
    ciphers: ['ccmp'],
  });
});

test('parseWifiProfiles drops duplicate blocks, handles missing fields, junk and empty output', () => {
  assert.equal(parseWifiProfiles(''), null);
  assert.equal(parseWifiProfiles('   \r\n'), null);
  assert.equal(parseWifiProfiles(null), null);
  assert.deepEqual(parseWifiProfiles('There is no wireless interface on the system.'), []);
  assert.deepEqual(parseWifiProfiles('junk\r\nmore junk'), []);
  const duplicate = [
    'Profile HomeNet on interface Wi-Fi:',
    '    Name : HomeNet',
    '    Connection mode : Connect automatically',
    '    Authentication : WPA2-Personal',
    '    Cipher : CCMP',
    '',
    'Profile homenet on interface Wi-Fi:',
    '    Connection mode : Connect manually',
    '    Authentication : Open',
  ].join('\r\n');
  const parsed = parseWifiProfiles(duplicate);
  assert.equal(parsed.length, 1);
  assert.deepEqual(parsed[0], {
    name: 'HomeNet',
    auto: true,
    auth: ['wpa2-personal'],
    ciphers: ['ccmp'],
  });
  const bare = parseWifiProfiles('Profile Bare on interface Wi-Fi:\r\n    Name : Bare\r\n');
  assert.deepEqual(bare, [{ name: 'Bare', auto: null, auth: [], ciphers: [] }]);
});

test('classifyWifiProfile names the secure, open, wep, old wpa and enhanced open networks', () => {
  assert.deepEqual(
    classifyWifiProfile({ auto: true, auth: ['wpa3-personal'], ciphers: ['gcmp-256', 'ccmp'] }),
    {
      security: 'wpa3',
      label: 'wpa3-personal',
      detail: 'wpa3-personal \u00b7 connects automatically.',
      state: 'secure',
      warn: false,
    }
  );
  assert.deepEqual(
    classifyWifiProfile({ auto: false, auth: ['wpa2-personal'], ciphers: ['ccmp'] }),
    {
      security: 'wpa2',
      label: 'wpa2-personal',
      detail: 'wpa2-personal \u00b7 connects manually.',
      state: 'secure',
      warn: false,
    }
  );
  assert.equal(
    classifyWifiProfile({ auto: true, auth: ['wpa2-enterprise'], ciphers: ['ccmp'] }).detail,
    'wpa2-enterprise \u00b7 connects automatically.'
  );
  assert.deepEqual(
    classifyWifiProfile({ auto: true, auth: ['wpa2-personal'], ciphers: ['tkip'] }),
    {
      security: 'old wpa',
      label: 'old wpa',
      detail: 'wpa2-personal with tkip \u00b7 old cipher \u00b7 connects automatically.',
      state: 'old wpa',
      warn: true,
    }
  );
  assert.deepEqual(
    classifyWifiProfile({ auto: false, auth: ['wpa-personal'], ciphers: ['tkip'] }),
    {
      security: 'old wpa',
      label: 'old wpa',
      detail: 'old wpa \u00b7 uses tkip \u00b7 connects manually.',
      state: 'old wpa',
      warn: true,
    }
  );
  assert.deepEqual(
    classifyWifiProfile({ auto: true, auth: ['open'], ciphers: ['none'] }),
    {
      security: 'open',
      label: 'open',
      detail: 'open \u00b7 no password \u00b7 connects automatically.',
      state: 'open',
      warn: true,
    }
  );
  assert.deepEqual(
    classifyWifiProfile({ auto: false, auth: ['open'], ciphers: ['wep'] }),
    {
      security: 'wep',
      label: 'wep',
      detail: 'wep \u00b7 old and broken \u00b7 connects manually.',
      state: 'wep',
      warn: true,
    }
  );
  assert.equal(
    classifyWifiProfile({ auto: true, auth: ['shared'], ciphers: [] }).state,
    'wep'
  );
  assert.deepEqual(
    classifyWifiProfile({ auto: true, auth: ['open'], ciphers: ['ccmp'] }),
    {
      security: 'enhanced open',
      label: 'enhanced open',
      detail: 'enhanced open \u00b7 encrypts with no password \u00b7 connects automatically.',
      state: 'secure',
      warn: false,
    }
  );
  assert.deepEqual(
    classifyWifiProfile({ auto: null, auth: [], ciphers: [] }),
    {
      security: 'unknown',
      label: 'unknown',
      detail: 'the security type could not be read \u00b7 connection mode unknown.',
      state: 'unknown',
      warn: false,
    }
  );
  assert.equal(
    classifyWifiProfile({ auto: false, auth: [], ciphers: [] }).detail,
    'the security type could not be read \u00b7 connects manually.'
  );
});

test('the real PC shape reads two secure WPA3 networks and one auto connect', () => {
  const report = buildWifiReport({ profiles: parseWifiProfiles(REAL_NETSH) });
  assert.equal(report.summary, '2 saved networks \u00b7 2 secure \u00b7 0 weak \u00b7 1 auto connect.');
  assert.equal(report.detail, 'read from the saved Wi-Fi profiles \u00b7 read-only. nothing is changed.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { saved: '2', secure: '2', weak: '0', auto: '1', status: 'clean' });
  assert.deepEqual(report.rows.map((row) => row.label), ['Cafe5G', 'HomeNet']);
  assert.equal(report.rows[0].detail, 'wpa3-personal \u00b7 connects manually.');
  assert.equal(report.rows[0].state, 'secure');
  assert.equal(report.rows[0].warn, false);
  assert.equal(report.rows[1].detail, 'wpa3-personal \u00b7 connects automatically.');
  assert.equal(report.rows[1].id, 'wifi:homenet');
  assert.equal(report.text.split('\n').length, 5);
});

test('a clean shape reads calm with WPA2 and WPA3 networks', () => {
  const report = buildWifiReport({
    profiles: [
      { name: 'HomeNet', auto: true, auth: ['wpa3-personal'], ciphers: ['ccmp'] },
      { name: 'Office', auto: true, auth: ['wpa2-enterprise'], ciphers: ['ccmp'] },
      { name: 'Studio-5G', auto: false, auth: ['wpa2-personal'], ciphers: ['ccmp'] },
    ],
  });
  assert.equal(report.summary, '3 saved networks \u00b7 3 secure \u00b7 0 weak \u00b7 2 auto connect.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { saved: '3', secure: '3', weak: '0', auto: '2', status: 'clean' });
  assert.equal(report.rows.every((row) => row.warn === false), true);
  assert.deepEqual(report.rows.map((row) => row.label), ['HomeNet', 'Office', 'Studio-5G']);
});

test('open, WEP and old WPA networks turn the card amber and sort first', () => {
  const report = buildWifiReport({
    profiles: [
      { name: 'HomeNet', auto: true, auth: ['wpa3-personal'], ciphers: ['ccmp'] },
      { name: 'Old Router', auto: false, auth: ['open'], ciphers: ['wep'] },
      { name: 'Coffee Shop', auto: true, auth: ['open'], ciphers: ['none'] },
      { name: 'Cabin', auto: false, auth: ['wpa-personal'], ciphers: ['tkip'] },
    ],
  });
  assert.equal(report.summary, '4 saved networks \u00b7 1 secure \u00b7 3 weak \u00b7 2 auto connect.');
  assert.equal(report.tone, 'warn');
  assert.deepEqual(report.stats, { saved: '4', secure: '1', weak: '3', auto: '2', status: 'check' });
  assert.deepEqual(report.rows.map((row) => row.label), ['Coffee Shop', 'Old Router', 'Cabin', 'HomeNet']);
  assert.deepEqual(report.rows.map((row) => row.state), ['open', 'wep', 'old wpa', 'secure']);
  assert.deepEqual(report.rows.map((row) => row.warn), [true, true, true, false]);
  assert.equal(report.rows[0].detail, 'open \u00b7 no password \u00b7 connects automatically.');
  assert.equal(report.rows[1].detail, 'wep \u00b7 old and broken \u00b7 connects manually.');
  assert.equal(report.rows[2].detail, 'old wpa \u00b7 uses tkip \u00b7 connects manually.');
});

test('an empty list reads calm and a single open network reads singular', () => {
  const none = buildWifiReport({ profiles: [] });
  assert.equal(none.summary, 'no saved Wi-Fi network was found.');
  assert.equal(none.tone, 'ok');
  assert.deepEqual(none.stats, { saved: '0', secure: '0', weak: '0', auto: '0', status: 'clean' });
  assert.equal(none.rows.length, 0);
  assert.equal(
    none.text,
    'Ezuryseth wi-fi profiles\nno saved Wi-Fi network was found.\nread from the saved Wi-Fi profiles \u00b7 read-only. nothing is changed.'
  );
  const one = buildWifiReport({
    profiles: [{ name: 'Coffee Shop', auto: false, auth: ['open'], ciphers: ['none'] }],
  });
  assert.equal(one.summary, '1 saved network \u00b7 0 secure \u00b7 1 weak \u00b7 0 auto connect.');
  assert.equal(one.tone, 'warn');
  assert.equal(one.rows.length, 1);
  assert.equal(one.rows[0].detail, 'open \u00b7 no password \u00b7 connects manually.');
  assert.equal(one.rows[0].warn, true);
});

test('unknown security stays calm, names the count and drops duplicate names', () => {
  const report = buildWifiReport({
    profiles: [
      { name: 'HomeNet', auto: true, auth: ['wpa3-personal'], ciphers: ['ccmp'] },
      { name: 'Mystery', auto: true, auth: [], ciphers: [] },
      { name: 'homenet', auto: false, auth: ['open'], ciphers: ['none'] },
    ],
  });
  assert.equal(report.summary, '2 saved networks \u00b7 1 secure \u00b7 0 weak \u00b7 1 unknown \u00b7 2 auto connect.');
  assert.equal(report.tone, 'ok');
  assert.deepEqual(report.stats, { saved: '2', secure: '1', weak: '0', auto: '2', status: 'clean' });
  assert.deepEqual(report.rows.map((row) => row.label), ['Mystery', 'HomeNet']);
  assert.equal(report.rows[0].state, 'unknown');
  assert.equal(report.rows[0].warn, false);
  assert.equal(report.rows[0].detail, 'the security type could not be read \u00b7 connects automatically.');
  assert.equal(report.rows[1].state, 'secure');
});

test('the list stops at eight rows and names the cap in the detail', () => {
  const profiles = Array.from({ length: 10 }, (_, index) => ({
    name: `Net ${String(index).padStart(2, '0')}`,
    auto: index % 2 === 0,
    auth: ['wpa2-personal'],
    ciphers: ['ccmp'],
  }));
  const report = buildWifiReport({ profiles });
  assert.equal(report.summary, '10 saved networks \u00b7 10 secure \u00b7 0 weak \u00b7 5 auto connect.');
  assert.equal(report.rows.length, 8);
  assert.equal(
    report.detail,
    'read from the saved Wi-Fi profiles \u00b7 the first 8 are shown \u00b7 read-only. nothing is changed.'
  );
  assert.equal(report.text.split('\n').length, 3 + 8);
  const lines = wifiText(report).split('\n');
  assert.equal(lines[0], 'Ezuryseth wi-fi profiles');
  assert.equal(lines[3], 'Net 00 \u00b7 wpa2-personal \u00b7 connects automatically. \u00b7 secure');
});

test('readWifiProfiles runs netsh once and names the failing and non-Windows paths', async () => {
  let calls = 0;
  const real = await readWifiProfiles({
    platform: 'win32',
    run: async () => {
      calls += 1;
      return REAL_NETSH;
    },
  });
  assert.equal(calls, 1);
  assert.equal(real.available, true);
  assert.equal(real.readable, true);
  assert.equal(real.summary, '2 saved networks \u00b7 2 secure \u00b7 0 weak \u00b7 1 auto connect.');
  assert.equal(real.tone, 'ok');

  const none = await readWifiProfiles({
    platform: 'win32',
    run: async () => 'There is no wireless interface on the system.\r\n',
  });
  assert.equal(none.summary, 'no saved Wi-Fi network was found.');
  assert.equal(none.rows.length, 0);

  await assert.rejects(
    () => readWifiProfiles({ platform: 'win32', run: async () => { throw new Error('boom'); } }),
    /Windows did not return the saved Wi-Fi profiles\./
  );
  await assert.rejects(
    () => readWifiProfiles({ platform: 'win32', run: async () => '' }),
    /Windows did not return the saved Wi-Fi profiles\./
  );

  const other = await readWifiProfiles({ platform: 'linux', run: async () => REAL_NETSH });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.deepEqual(other.stats, { saved: '\u2014', secure: '\u2014', weak: '\u2014', auto: '\u2014', status: '\u2014' });
  assert.equal(other.rows.length, 0);
});
