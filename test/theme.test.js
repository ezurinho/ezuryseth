'use strict';

// The theme module runs before the stylesheets, so the first frame is already
// the chosen theme. Dark is the default; a stored choice wins and one button
// flips it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const SOURCE = fs.readFileSync(path.join(ROOT, 'renderer', 'theme.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'renderer', 'index.html'), 'utf8');

function boot({ stored = null, readyState = 'loading' } = {}) {
  const root = { dataset: {}, style: {} };
  const button = {
    dataset: {},
    attrs: {},
    listeners: {},
    setAttribute(name, value) { this.attrs[name] = String(value); },
    addEventListener(name, fn) { this.listeners[name] = fn; },
    click() { this.listeners.click(); },
  };
  const documentListeners = {};
  const storage = new Map();
  if (stored !== null) storage.set('ezuryseth-theme', stored);
  const context = {
    document: {
      documentElement: root,
      readyState,
      getElementById: (id) => (id === 'themeToggle' ? button : null),
      addEventListener: (name, fn) => { documentListeners[name] = fn; },
    },
    window: { matchMedia: () => ({ matches: false }) },
    localStorage: {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => storage.set(key, String(value)),
    },
  };
  context.window.localStorage = context.localStorage;
  vm.runInNewContext(SOURCE, context, { filename: 'theme.js' });
  return {
    root,
    button,
    storage,
    api: context.window.ezurysethTheme,
    finishLoading: () => documentListeners.DOMContentLoaded?.(),
  };
}

test('the first paint is dark when nothing is stored', () => {
  const { root, api } = boot();
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(root.style.colorScheme, 'dark');
  assert.equal(api.current(), 'dark');
});

test('a stored light choice is applied before the first paint', () => {
  const { root, api } = boot({ stored: 'light' });
  assert.equal(root.dataset.theme, 'light');
  assert.equal(root.style.colorScheme, 'light');
  assert.equal(api.current(), 'light');
});

test('a stored rgb choice is applied before the first paint and stays dark', () => {
  const { root, api } = boot({ stored: 'rgb' });
  assert.equal(root.dataset.theme, 'rgb');
  assert.equal(root.style.colorScheme, 'dark');
  assert.equal(api.current(), 'rgb');
});

test('one click walks dark, rgb, light and keeps each choice for the next start', () => {
  const { root, button, storage, finishLoading } = boot();
  finishLoading();
  assert.equal(button.attrs['aria-pressed'], 'false');
  assert.equal(button.attrs['aria-label'], 'switch to rgb accents');
  button.click();
  assert.equal(root.dataset.theme, 'rgb');
  assert.equal(root.style.colorScheme, 'dark');
  assert.equal(storage.get('ezuryseth-theme'), 'rgb');
  assert.equal(button.attrs['aria-pressed'], 'false');
  assert.equal(button.attrs['aria-label'], 'switch to light theme');
  button.click();
  assert.equal(root.dataset.theme, 'light');
  assert.equal(root.style.colorScheme, 'light');
  assert.equal(storage.get('ezuryseth-theme'), 'light');
  assert.equal(button.attrs['aria-pressed'], 'true');
  assert.equal(button.attrs['aria-label'], 'switch to dark theme');
  button.click();
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(root.style.colorScheme, 'dark');
  assert.equal(storage.get('ezuryseth-theme'), 'dark');
  assert.equal(button.attrs['aria-label'], 'switch to rgb accents');
});

test('the rgb skin animates a hue token and stops it under reduced motion', () => {
  assert.ok(INDEX.includes('href="rgb.css"'), 'rgb.css is not linked');
  const rgb = fs.readFileSync(path.join(ROOT, 'renderer', 'rgb.css'), 'utf8');
  assert.match(rgb, /@property --ez-hue/);
  assert.match(rgb, /@keyframes ez-rgb-hue/);
  assert.match(rgb, /html\[data-theme="rgb"\][^}]*animation: ez-rgb-hue/);
  assert.match(rgb, /--lime: hsl\(calc\(var\(--ez-hue\)/);
  assert.match(rgb, /prefers-reduced-motion: reduce[\s\S]*animation: none/);
  assert.doesNotMatch(rgb, /gradient\(/);
  assert.ok(INDEX.includes('class="theme-icon theme-icon-rgb"'), 'rgb icon is missing');
});

test('the page loads the theme before any stylesheet and shows one toggle', () => {
  const scriptAt = INDEX.indexOf('src="theme.js"');
  const firstCssAt = INDEX.indexOf('rel="stylesheet"');
  assert.ok(scriptAt > 0, 'theme.js is missing from index.html');
  assert.ok(scriptAt < firstCssAt, 'theme.js must load before the first stylesheet');
  assert.equal((INDEX.match(/id="themeToggle"/g) || []).length, 1);
  assert.ok(INDEX.includes('light.css'), 'the light layer is not linked');
});

test('the light layer changes the dark tokens, not the structure', () => {
  const light = fs.readFileSync(path.join(ROOT, 'renderer', 'light.css'), 'utf8');
  assert.match(light, /html\[data-theme="light"\]/);
  assert.match(light, /--bg:/);
  assert.match(light, /--text:/);
  assert.doesNotMatch(light, /display:\s*none/);
  const styles = fs.readFileSync(path.join(ROOT, 'renderer', 'styles.css'), 'utf8');
  assert.match(styles, /\.theme-toggle/);
  assert.match(styles, /prefers-reduced-motion: reduce/);
});

test('set() picks any skin directly, saves it and keeps the button label in step', () => {
  const { root, button, storage, finishLoading, api } = boot();
  finishLoading();
  assert.equal(api.set('rgb'), 'rgb');
  assert.equal(root.dataset.theme, 'rgb');
  assert.equal(root.style.colorScheme, 'dark');
  assert.equal(storage.get('ezuryseth-theme'), 'rgb');
  assert.equal(button.attrs['aria-label'], 'switch to light theme');
  assert.equal(api.set('light'), 'light');
  assert.equal(storage.get('ezuryseth-theme'), 'light');
  assert.equal(button.attrs['aria-pressed'], 'true');
  assert.equal(api.set('nonsense'), 'dark');
  assert.equal(storage.get('ezuryseth-theme'), 'dark');
  assert.equal(api.current(), 'dark');
});

test('the rgb strip is a short transform loop that stops under reduced motion', () => {
  const themeCss = fs.readFileSync(path.join(ROOT, 'renderer', 'flat.css'), 'utf8');
  const html = INDEX;
  assert.match(html, /id="themePanel"/);
  assert.match(html, /id="themePicks"/);
  assert.match(html, /data-theme-pick="rgb"/);
  assert.match(html, /class="theme-strip"/);
  assert.match(themeCss, /@keyframes ez-theme-strip\s*\{[\s\S]*?transform: translateX\(0\)[\s\S]*?transform: translateX\(-50%\)/);
  assert.match(themeCss, /html\[data-theme="rgb"\] \.theme-strip-track\s*\{[\s\S]*?animation: ez-theme-strip 2\.8s linear infinite/);
  assert.match(themeCss, /prefers-reduced-motion: reduce[\s\S]*?\.theme-strip-track\s*\{ animation: none; \}/);
  assert.doesNotMatch(themeCss.slice(themeCss.indexOf('.theme-strip')), /gradient\(/);
});
