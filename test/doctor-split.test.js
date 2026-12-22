'use strict';

// The setup check moved out of app.js into doctor.js. The page loads doctor.js
// after app.js, both share the global scope, and the tests read them as one
// source through tools/renderer-source.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { scriptNames, rendererSource } = require('../tools/renderer-source');

const ROOT = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

test('doctor.js loads after app.js and before the lazy chunks', () => {
  const names = scriptNames();
  assert.equal(names[0], 'app.js');
  assert.ok(names.includes('doctor.js'), 'doctor.js is part of the renderer source');
  assert.ok(names.indexOf('doctor.js') < names.indexOf('advanced.js'), 'doctor.js loads before advanced.js');
  assert.ok(names.indexOf('doctor.js') < names.indexOf('storage.js'), 'doctor.js loads before storage.js');

  const html = read('renderer', 'index.html');
  const appAt = html.indexOf('<script src="app.js"></script>');
  const doctorAt = html.indexOf('<script src="doctor.js"></script>');
  assert.ok(appAt > 0, 'index.html loads app.js');
  assert.ok(doctorAt > appAt, 'index.html loads doctor.js after app.js');
});

test('the setup check lives in doctor.js and app.js keeps the start hook', () => {
  const app = read('renderer', 'app.js');
  const doctor = read('renderer', 'doctor.js');
  assert.doesNotMatch(app, /function doctorReport\(/);
  assert.doesNotMatch(app, /async function openDoctor\(/);
  assert.match(doctor, /function doctorReport\(/);
  assert.match(doctor, /function doctorRows\(/);
  assert.match(doctor, /function doctorHtmlText\(/);
  assert.match(doctor, /function setupHistoryEntry\(/);
  assert.match(doctor, /function nextSetupStep\(/);
  assert.match(doctor, /async function openDoctor\(/);
  assert.match(app, /document\.addEventListener\('DOMContentLoaded', start\);/);
  assert.doesNotMatch(doctor, /DOMContentLoaded/);
  assert.ok(app.split('\n').length < 6000, 'app.js is smaller than the old 6,300-line file');
  assert.ok(doctor.split('\n').length > 600, 'doctor.js holds the setup check');
});

test('the renderer source still finds every moved function', () => {
  const source = rendererSource();
  for (const name of [
    'doctorReport',
    'doctorRows',
    'doctorOverall',
    'doctorText',
    'doctorHtmlText',
    'setupHistoryEntry',
    'setupHistorySummary',
    'setupHistoryChanges',
    'nextSetupStep',
    'renderDoctor',
    'openDoctor',
    'closeDoctor',
  ]) {
    assert.ok(source.includes(`function ${name}(`), `${name} is in the renderer source`);
  }
});

test('eslint knows doctor.js shares the renderer globals', () => {
  const config = read('eslint.config.js');
  assert.match(config, /renderer\/doctor\.js/);
});
