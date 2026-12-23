'use strict';

// The network card reads the active adapter, the IPv4 address, the gateway,
// the DNS servers, the network profile and the Wi-Fi state from Windows and
// turns them into plain lines. Every runner is injected, so the test never
// reads the real PC.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DNS_LIMIT,
  WEAK_SIGNAL,
  NETWORK_QUERY,
  formatSpeed,
  maskToPrefix,
  parseNetworkInfo,
  parseWlanInterfaces,
  buildNetworkReport,
  networkText,
  readNetworkInfo,
} = require('../src/network-info');

const ETHERNET_JSON = JSON.stringify({
  available: true,
  adapter: { name: 'Ethernet 4', description: 'Realtek PCIe GbE Family Controller #2', status: 'up', speed: 1000000000, wireless: false },
  address: { ip: '10.0.0.189', mask: '255.255.255.0', gateway: '10.0.0.1', dhcp: 'True' },
  dns: ['1.1.1.1', '1.0.0.1'],
  profile: 'Private',
});

const WIFI_JSON = JSON.stringify({
  available: true,
  adapter: { name: 'Wi-Fi', description: 'Realtek 8821CE Wireless LAN 802.11ac PCI-E NIC', status: 'up', speed: 866700000, wireless: true },
  address: { ip: '192.168.1.24', mask: '255.255.255.0', gateway: '192.168.1.1', dhcp: 'True' },
  dns: ['192.168.1.1'],
  profile: 'Public',
});

const WLAN_CONNECTED = [
  'There is 1 interface on the system:',
  '',
  '    Name                   : Wi-Fi',
  '    Description            : Realtek 8821CE Wireless LAN 802.11ac PCI-E NIC',
  '    GUID                   : 45b35a11-f7f1-4bd0-b497-2fd194f3d0fe',
  '    Physical address       : 26:31:fd:bf:4e:d2',
  '    Interface type         : Primary',
  '    State                  : connected',
  '    SSID                   : HomeNet',
  '    BSSID                  : 10:20:30:40:50:60',
  '    Network type           : Infrastructure',
  '    Authentication         : WPA2-Personal',
  '    Cipher                 : CCMP',
  '    Connection mode        : Auto Connect',
  '    Channel                : 36',
  '    Receive rate (Mbps)    : 866.7',
  '    Transmit rate (Mbps)   : 866.7',
  '    Signal                 : 78%',
  '    Profile                : HomeNet',
  '',
  '    Hosted network status  : Not available',
  '',
].join('\r\n');

const WLAN_OFF = [
  'There is 1 interface on the system:',
  '',
  '    Name                   : Wi-Fi',
  '    Description            : Realtek 8821CE Wireless LAN 802.11ac PCI-E NIC',
  '    GUID                   : 45b35a11-f7f1-4bd0-b497-2fd194f3d0fe',
  '    Physical address       : 26:31:fd:bf:4e:d2',
  '    Interface type         : Primary',
  '    State                  : disconnected',
  '    Radio status           : Hardware On',
  '                             Software Off',
  '',
].join('\r\n');

const WLAN_DISCONNECTED = [
  'There is 1 interface on the system:',
  '',
  '    Name                   : Wi-Fi',
  '    State                  : disconnected',
  '    Radio status           : Hardware On',
  '                             Software On',
  '',
].join('\r\n');

test('the query reads the adapter, the address, the DNS servers and the profile without admin rights', () => {
  assert.match(NETWORK_QUERY, /Win32_NetworkAdapterConfiguration/);
  assert.match(NETWORK_QUERY, /Win32_NetworkAdapter/);
  assert.match(NETWORK_QUERY, /Get-NetConnectionProfile/);
  assert.match(NETWORK_QUERY, /DefaultIPGateway/);
  assert.match(NETWORK_QUERY, /DNSServerSearchOrder/);
  assert.match(NETWORK_QUERY, /169\\\.254/);
  assert.equal(DNS_LIMIT, 4);
  assert.equal(WEAK_SIGNAL, 40);
});

test('formatSpeed turns bits per second into a short link speed', () => {
  assert.equal(formatSpeed(1000000000), '1 Gbps');
  assert.equal(formatSpeed(2500000000), '2.5 Gbps');
  assert.equal(formatSpeed(866700000), '866.7 Mbps');
  assert.equal(formatSpeed(100000000), '100 Mbps');
  assert.equal(formatSpeed(3000000), '3 Mbps');
  assert.equal(formatSpeed(56000), '56 Kbps');
  assert.equal(formatSpeed(0), '');
  assert.equal(formatSpeed('junk'), '');
});

test('maskToPrefix counts the mask bits and ignores junk', () => {
  assert.equal(maskToPrefix('255.255.255.0'), 24);
  assert.equal(maskToPrefix('255.255.255.255'), 32);
  assert.equal(maskToPrefix('255.255.0.0'), 16);
  assert.equal(maskToPrefix('255.255.255.252'), 30);
  assert.equal(maskToPrefix(''), 0);
  assert.equal(maskToPrefix('junk'), 0);
  assert.equal(maskToPrefix('255.255.255.300'), 0);
});

test('parseNetworkInfo reads the real PC shape and the Wi-Fi shape', () => {
  const ethernet = parseNetworkInfo(ETHERNET_JSON);
  assert.equal(ethernet.available, true);
  assert.deepEqual(ethernet.adapter, {
    name: 'Ethernet 4',
    description: 'Realtek PCIe GbE Family Controller #2',
    status: 'up',
    linkSpeed: '1 Gbps',
    wireless: false,
  });
  assert.deepEqual(ethernet.address, { ip: '10.0.0.189', prefix: 24, gateway: '10.0.0.1', dhcp: 'true' });
  assert.deepEqual(ethernet.dns, ['1.1.1.1', '1.0.0.1']);
  assert.equal(ethernet.profile, 'private');

  const wifi = parseNetworkInfo(WIFI_JSON);
  assert.equal(wifi.adapter.wireless, true);
  assert.equal(wifi.adapter.linkSpeed, '866.7 Mbps');
  assert.deepEqual(wifi.dns, ['192.168.1.1']);
  assert.equal(wifi.profile, 'public');
});

test('parseNetworkInfo handles a single DNS string, long lists, missing pieces and junk', () => {
  const single = parseNetworkInfo(JSON.stringify({
    available: true,
    adapter: { name: 'Wi-Fi', wireless: true, speed: 0 },
    address: { ip: '192.168.1.24', mask: '255.255.255.0', gateway: '192.168.1.1', dhcp: 'False' },
    dns: '192.168.1.1',
    profile: 'DomainAuthenticated',
  }));
  assert.deepEqual(single.dns, ['192.168.1.1']);
  assert.equal(single.adapter.linkSpeed, '');
  assert.equal(single.address.dhcp, 'false');
  assert.equal(single.profile, 'domainauthenticated');

  const many = parseNetworkInfo(JSON.stringify({
    available: true,
    adapter: { name: 'Ethernet', speed: 1000000000 },
    address: { ip: '10.0.0.2', mask: '255.255.255.0', gateway: '10.0.0.1', dhcp: 'True' },
    dns: ['1.1.1.1', '1.0.0.1', '8.8.8.8', '8.8.4.4', '9.9.9.9'],
    profile: 'Public',
  }));
  assert.equal(many.dns.length, DNS_LIMIT);
  assert.deepEqual(many.dns, ['1.1.1.1', '1.0.0.1', '8.8.8.8', '8.8.4.4']);

  assert.deepEqual(parseNetworkInfo(''), { available: false });
  assert.deepEqual(parseNetworkInfo('not json'), { available: false });
  assert.deepEqual(parseNetworkInfo('{"available":false}'), { available: false });
  assert.deepEqual(parseNetworkInfo('{"available":true}'), {
    available: true,
    adapter: { name: '', description: '', status: '', linkSpeed: '', wireless: false },
    address: { ip: '', prefix: 0, gateway: '', dhcp: '' },
    dns: [],
    profile: '',
  });
});

test('parseWlanInterfaces reads a connected interface, a radio that is off and a missing adapter', () => {
  const connected = parseWlanInterfaces(WLAN_CONNECTED);
  assert.deepEqual(connected, { found: true, name: 'Wi-Fi', state: 'connected', ssid: 'HomeNet', signal: 78, radioOff: false });

  const off = parseWlanInterfaces(WLAN_OFF);
  assert.equal(off.found, true);
  assert.equal(off.state, 'disconnected');
  assert.equal(off.ssid, '');
  assert.equal(off.signal, null);
  assert.equal(off.radioOff, true);

  const disconnected = parseWlanInterfaces(WLAN_DISCONNECTED);
  assert.equal(disconnected.found, true);
  assert.equal(disconnected.radioOff, false);

  assert.deepEqual(parseWlanInterfaces('There is no wireless interface on the system.'), { found: false, name: '', state: '', ssid: '', signal: null, radioOff: false });
  assert.deepEqual(parseWlanInterfaces(''), { found: false, name: '', state: '', ssid: '', signal: null, radioOff: false });
});

test('the real PC shape reads calm with the adapter, the address, the DNS servers and the profile', () => {
  const report = buildNetworkReport(parseNetworkInfo(ETHERNET_JSON), parseWlanInterfaces(WLAN_OFF));
  assert.equal(report.connected, true);
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, 'ethernet 4 · 1 Gbps · 10.0.0.189 · gateway 10.0.0.1 · dns 1.1.1.1, 1.0.0.1.');
  assert.equal(report.detail, 'read from the Windows network settings · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { adapter: 'Ethernet 4', speed: '1 Gbps', address: '10.0.0.189', gateway: '10.0.0.1' });
  assert.deepEqual(report.rows, [
    { id: 'adapter', label: 'adapter', detail: 'ethernet · Realtek PCIe GbE Family Controller #2 · up.', state: '1 Gbps', warn: false },
    { id: 'address', label: 'address', detail: '10.0.0.189/24 · set by the router.', state: 'dhcp', warn: false },
    { id: 'dns', label: 'dns', detail: 'the servers that turn names into addresses.', state: '1.1.1.1, 1.0.0.1', warn: false },
    { id: 'profile', label: 'network profile', detail: 'private network · other devices on this network can see this pc.', state: 'private', warn: false },
    { id: 'wifi', label: 'wi-fi', detail: 'Wi-Fi is turned off.', state: 'off', warn: false },
  ]);
  const lines = report.text.split('\n');
  assert.equal(lines[0], 'Ezuryseth network');
  assert.equal(lines[1], report.summary);
  assert.equal(lines[2], report.detail);
  assert.equal(lines[3], 'adapter · ethernet · Realtek PCIe GbE Family Controller #2 · up. · 1 Gbps');
  assert.equal(lines[4], 'address · 10.0.0.189/24 · set by the router. · dhcp');
  assert.equal(lines[5], 'dns · the servers that turn names into addresses. · 1.1.1.1, 1.0.0.1');
  assert.equal(lines[6], 'network profile · private network · other devices on this network can see this pc. · private');
  assert.equal(lines[7], 'wi-fi · Wi-Fi is turned off. · off');
  assert.equal(lines.length, 8);
  assert.equal(networkText(report), report.text);
});

test('a connected Wi-Fi adapter reads calm and names the network and the signal', () => {
  const report = buildNetworkReport(parseNetworkInfo(WIFI_JSON), parseWlanInterfaces(WLAN_CONNECTED));
  assert.equal(report.tone, 'ok');
  assert.equal(report.summary, 'wi-fi · 866.7 Mbps · 192.168.1.24 · gateway 192.168.1.1 · dns 192.168.1.1.');
  assert.deepEqual(report.stats, { adapter: 'Wi-Fi', speed: '866.7 Mbps', address: '192.168.1.24', gateway: '192.168.1.1' });
  assert.equal(report.rows[0].detail, 'wi-fi · Realtek 8821CE Wireless LAN 802.11ac PCI-E NIC · up.');
  assert.equal(report.rows[3].detail, 'public network · this pc is hidden from other devices.');
  assert.equal(report.rows[3].state, 'public');
  assert.equal(report.rows[4].detail, 'connected to HomeNet · signal 78%.');
  assert.equal(report.rows[4].state, '78%');
  assert.equal(report.rows[4].warn, false);
});

test('a weak Wi-Fi signal turns the card amber and shows the signal in amber', () => {
  const weak = WLAN_CONNECTED.replace('Signal                 : 78%', 'Signal                 : 28%');
  const report = buildNetworkReport(parseNetworkInfo(WIFI_JSON), parseWlanInterfaces(weak));
  assert.equal(report.tone, 'warn');
  assert.equal(report.summary, 'wi-fi · 866.7 Mbps · 192.168.1.24 · gateway 192.168.1.1 · dns 192.168.1.1 · signal 28% (weak).');
  assert.equal(report.rows[4].detail, 'connected to HomeNet · signal 28% (weak).');
  assert.equal(report.rows[4].state, '28%');
  assert.equal(report.rows[4].warn, true);
  assert.equal(report.rows[0].warn, false);
});

test('a missing DNS server turns the card amber and says so', () => {
  const noDns = JSON.parse(ETHERNET_JSON);
  noDns.dns = [];
  const report = buildNetworkReport(parseNetworkInfo(JSON.stringify(noDns)), parseWlanInterfaces(WLAN_OFF));
  assert.equal(report.tone, 'warn');
  assert.equal(report.summary, 'ethernet 4 · 1 Gbps · 10.0.0.189 · gateway 10.0.0.1 · no dns server is set.');
  assert.equal(report.rows[2].detail, 'no dns server is set.');
  assert.equal(report.rows[2].state, 'none');
  assert.equal(report.rows[2].warn, true);
});

test('a static address, a domain profile and an unnamed profile read plainly', () => {
  const staticInfo = JSON.parse(ETHERNET_JSON);
  staticInfo.address.dhcp = 'False';
  staticInfo.profile = 'DomainAuthenticated';
  const domain = buildNetworkReport(parseNetworkInfo(JSON.stringify(staticInfo)), parseWlanInterfaces(WLAN_OFF));
  assert.equal(domain.rows[1].detail, '10.0.0.189/24 · set by hand.');
  assert.equal(domain.rows[1].state, 'static');
  assert.equal(domain.rows[3].detail, 'domain network · managed by a workplace.');
  assert.equal(domain.rows[3].state, 'domain');

  const unknown = JSON.parse(ETHERNET_JSON);
  unknown.profile = '';
  const report = buildNetworkReport(parseNetworkInfo(JSON.stringify(unknown)), parseWlanInterfaces(WLAN_OFF));
  assert.equal(report.rows[3].detail, 'the network profile was not named.');
  assert.equal(report.rows[3].state, 'unknown');
});

test('no Wi-Fi adapter and a disconnected Wi-Fi adapter read plainly', () => {
  const none = buildNetworkReport(parseNetworkInfo(ETHERNET_JSON), parseWlanInterfaces('There is no wireless interface on the system.'));
  assert.equal(none.rows[4].detail, 'no Wi-Fi adapter was found.');
  assert.equal(none.rows[4].state, 'none');
  assert.equal(none.rows[4].warn, false);

  const off = buildNetworkReport(parseNetworkInfo(ETHERNET_JSON), parseWlanInterfaces(WLAN_DISCONNECTED));
  assert.equal(off.rows[4].detail, 'Wi-Fi is not connected.');
  assert.equal(off.rows[4].state, 'off');
  assert.equal(off.rows[4].warn, false);
});

test('no connection turns the card amber and names the check to do', () => {
  const report = buildNetworkReport({ available: false }, { found: false });
  assert.equal(report.connected, false);
  assert.equal(report.tone, 'warn');
  assert.equal(report.summary, 'no network connection was found.');
  assert.equal(report.detail, 'read from the Windows network settings · read-only. nothing is changed.');
  assert.deepEqual(report.stats, { adapter: '—', speed: '—', address: '—', gateway: '—' });
  assert.deepEqual(report.rows, [
    { id: 'connection', label: 'connection', detail: 'no adapter has a default route. check the cable, the wi-fi or the router.', state: 'off', warn: true },
  ]);
  assert.equal(report.text.split('\n')[0], 'Ezuryseth network');
  assert.equal(report.text.split('\n')[1], 'no network connection was found.');
});

test('readNetworkInfo runs the runners once and names the failing and non-Windows paths', async () => {
  let calls = 0;
  let wlanCalls = 0;
  const report = await readNetworkInfo({
    platform: 'win32',
    run: async () => {
      calls += 1;
      return ETHERNET_JSON;
    },
    runWlan: async () => {
      wlanCalls += 1;
      return WLAN_OFF;
    },
  });
  assert.equal(calls, 1);
  assert.equal(wlanCalls, 1);
  assert.equal(report.available, true);
  assert.equal(report.readable, true);
  assert.equal(report.summary, 'ethernet 4 · 1 Gbps · 10.0.0.189 · gateway 10.0.0.1 · dns 1.1.1.1, 1.0.0.1.');

  const noWlan = await readNetworkInfo({
    platform: 'win32',
    run: async () => ETHERNET_JSON,
    runWlan: async () => { throw new Error('netsh failed'); },
  });
  assert.equal(noWlan.rows[4].detail, 'no Wi-Fi adapter was found.');

  const offline = await readNetworkInfo({
    platform: 'win32',
    run: async () => '{"available":false}',
    runWlan: async () => { throw new Error('should not run'); },
  });
  assert.equal(offline.connected, false);
  assert.equal(offline.summary, 'no network connection was found.');

  const other = await readNetworkInfo({ platform: 'linux', run: async () => { throw new Error('should not run'); } });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.equal(other.detail, 'Not available on this system.');
  assert.deepEqual(other.rows, []);
  assert.deepEqual(other.stats, { adapter: '—', speed: '—', address: '—', gateway: '—' });

  await assert.rejects(
    readNetworkInfo({ platform: 'win32', run: async () => { throw new Error('access denied'); } }),
    /Windows did not return the network settings/
  );
});
