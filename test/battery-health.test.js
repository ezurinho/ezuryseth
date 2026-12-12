'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readBatteryHealth, summarizeBattery } = require('../src/battery-health');

test('shows charge, capacity health, cycles and time left on battery', () => {
  const battery = summarizeBattery({
    hasbattery: true,
    percent: 82,
    designedcapacity: 60000,
    maxcapacity: 54000,
    cyclecount: 120,
    timeremaining: 130,
    acconnected: false,
    ischarging: false,
  });
  assert.equal(battery.available, true);
  assert.equal(battery.state, 'On battery');
  assert.equal(battery.percent, 82);
  assert.equal(battery.health, 90);
  assert.equal(battery.cycles, 120);
  assert.equal(battery.minutes, 130);
  assert.match(battery.detail, /90%/);
});

test('a charging battery has no time-left estimate', () => {
  const battery = summarizeBattery({
    hasbattery: true,
    percent: 46,
    designedcapacity: 50000,
    maxcapacity: 40000,
    cyclecount: 30,
    timeremaining: 90,
    acconnected: true,
    ischarging: true,
  });
  assert.equal(battery.state, 'Charging');
  assert.equal(battery.health, 80);
  assert.equal(battery.minutes, null);
});

test('a desktop without a battery says AC power and invents no numbers', () => {
  const battery = summarizeBattery({ hasbattery: false });
  assert.equal(battery.available, false);
  assert.equal(battery.state, 'AC power');
  assert.equal(battery.percent, null);
  assert.equal(battery.health, null);
  assert.equal(battery.cycles, null);
  assert.equal(battery.minutes, null);
  assert.match(battery.detail, /No battery/);
});

test('missing or impossible capacity values stay empty', () => {
  const battery = summarizeBattery({
    hasbattery: true,
    percent: 120,
    designedcapacity: 0,
    maxcapacity: 50000,
    cyclecount: -2,
    acconnected: false,
  });
  assert.equal(battery.percent, 100);
  assert.equal(battery.health, null);
  assert.equal(battery.cycles, null);
  assert.equal(battery.minutes, null);
});

test('a battery above its design capacity is reported at 100 percent health', () => {
  const battery = summarizeBattery({
    hasbattery: true,
    percent: 100,
    designedcapacity: 50000,
    maxcapacity: 52000,
    acconnected: true,
  });
  assert.equal(battery.health, 100);
});

test('reads a real battery payload on Windows', async () => {
  const battery = await readBatteryHealth({
    platform: 'win32',
    systeminformation: {
      battery: () => Promise.resolve({
        hasbattery: true,
        percent: 64,
        designedcapacity: 50000,
        maxcapacity: 45000,
        cyclecount: 80,
        timeremaining: 95,
        acconnected: false,
      }),
    },
  });
  assert.equal(battery.available, true);
  assert.equal(battery.percent, 64);
  assert.equal(battery.health, 90);
  assert.equal(battery.minutes, 95);
});

test('a battery read error is visible and does not look like a desktop', async () => {
  const battery = await readBatteryHealth({
    platform: 'win32',
    systeminformation: { battery: () => Promise.reject(new Error('no data')) },
  });
  assert.equal(battery.available, false);
  assert.equal(battery.error, true);
  assert.equal(battery.state, 'Battery unavailable');
});

test('a non-Windows host reports that battery data is read on Windows', async () => {
  let called = false;
  const battery = await readBatteryHealth({
    platform: 'linux',
    systeminformation: { battery: () => { called = true; return Promise.resolve({ hasbattery: true }); } },
  });
  assert.equal(called, false);
  assert.equal(battery.available, false);
  assert.match(battery.detail, /Windows/);
});
