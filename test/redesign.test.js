'use strict';

// The Ink & Rose layer: the page loads it last, the light layer has every
// colour token, the section nav points at real sections, and the new sheet
// keeps the flat rules (no colour gradients, no coloured shadows, no glow)
// and no text below 11px.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');
const HTML = read('renderer', 'index.html');
const CSS = read('renderer', 'redesign.css');
const LIGHT = read('renderer', 'light.css');
const APP = read('renderer', 'app.js');

test('the redesign layer loads after every other sheet', () => {
  const redesignAt = HTML.indexOf('href="redesign.css"');
  assert.ok(redesignAt > 0, 'redesign.css is linked');
  for (const name of ['styles.css', 'theme.css', 'flat.css', 'light.css', 'rgb.css']) {
    assert.ok(HTML.indexOf(`href="${name}"`) < redesignAt, `${name} loads before redesign.css`);
  }
});

test('the page has a skip link and a section navigator that points at real sections', () => {
  assert.match(HTML, /<a class="skip-link" href="#main">skip to content<\/a>/);
  const nav = HTML.match(/<nav class="section-nav" id="sectionNav"[\s\S]*?<\/nav>/);
  assert.ok(nav, 'section nav is in the page');
  const targets = [...nav[0].matchAll(/href="#([A-Za-z0-9_-]+)"/g)].map((match) => match[1]);
  assert.deepEqual(targets, ['simplePrimary', 'performanceSection', 'startupSection', 'storageSection', 'advancedPanel']);
  for (const id of targets) assert.ok(HTML.includes(`id="${id}"`), `#${id} exists`);
  assert.match(APP, /function wireSectionNav\(/);
  assert.match(APP, /wireSectionNav\(\);/);
  assert.match(CSS, /\.section-nav\s*\{[\s\S]*?position: sticky;/);
});

test('the redesign keeps the flat surface rules', () => {
  assert.doesNotMatch(CSS, /gradient\(/);
  assert.doesNotMatch(CSS, /drop-shadow\(/);
  for (const line of CSS.split('\n')) {
    if (!/box-shadow:/.test(line)) continue;
    assert.match(line, /box-shadow:\s*none;/, `only box-shadow: none is allowed: ${line.trim()}`);
  }
});

test('the type floor stays readable', () => {
  const sizes = [...CSS.matchAll(/font(?:-size)?:\s*(?:[^;]*?\s)?(\d+(?:\.\d+)?)px/g)].map((match) => Number(match[1]));
  assert.ok(sizes.length > 20, 'the sheet sets a type scale');
  assert.ok(Math.min(...sizes) >= 11, `smallest font is ${Math.min(...sizes)}px`);
});

test('the light layer carries the full token set the redesign reads', () => {
  for (const token of [
    '--bg:', '--bg-deep:', '--bg-soft:', '--panel:', '--panel-2:', '--line:', '--line-strong:',
    '--text:', '--muted:', '--faint:', '--lime:', '--lime-strong:', '--on-accent:', '--accent-soft:',
    '--green:', '--amber:', '--red:',
  ]) {
    assert.ok(LIGHT.includes(token), `light.css defines ${token}`);
  }
  assert.doesNotMatch(LIGHT, /display:\s*none/);
});

test('the redesign respects reduced motion and never animates on load', () => {
  assert.match(CSS, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(CSS, /\.section \{[\s\S]*?animation: none;/);
  assert.match(CSS, /\.simple-card \{[\s\S]*?animation: none;/);
  assert.doesNotMatch(CSS, /transition:\s*all/);
});

test('the confirmation dialog focuses the close button so the title stays in view', () => {
  assert.match(APP, /els\.quickDialog\.scrollTop = 0;/);
  assert.match(APP, /els\.quickDialogClose\.focus\(\);/);
  assert.doesNotMatch(APP, /els\.quickDialogConfirm\.focus\(\);/);
});
