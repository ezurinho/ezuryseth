'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const sheets = ['styles.css', 'theme.css', 'mauve.css'];

function readSheet(name) {
  return fs.readFileSync(path.join(root, 'renderer', name), 'utf8');
}

function rule(css, selector) {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `${selector} rule is missing`);
  return css.slice(start, css.indexOf('}', start) + 1);
}

test('the decorative glows stay removed from every loaded sheet', () => {
  for (const name of sheets) {
    assert.doesNotMatch(readSheet(name), /--shadow-glow/, `${name} defines or uses a glow`);
  }
});

test('no loaded sheet paints a colour gradient', () => {
  for (const name of sheets) {
    for (const [index, line] of readSheet(name).split('\n').entries()) {
      if (!/gradient\(/.test(line)) continue;
      // A mask uses a gradient as geometry, not as paint.
      assert.match(line, /mask:/, `${name}:${index + 1}: colour gradient: ${line.trim()}`);
    }
  }
});

test('no sheet paints a coloured halo behind a control', () => {
  for (const name of sheets) {
    for (const [index, line] of readSheet(name).split('\n').entries()) {
      if (!/box-shadow:/.test(line)) continue;
      if (/0 0 0 \d+px/.test(line)) continue; // a flat ring, not a halo
      if (/inset/.test(line)) continue; // an inner highlight
      assert.doesNotMatch(
        line,
        /rgba?\((?!0,\s*0,\s*0)|color-mix|var\(--(?:accent|card-accent|green|cyan|violet|amber|red)\)/,
        `${name}:${index + 1}: coloured shadow: ${line.trim()}`
      );
    }
  }
});

test('the body, stat cards and action bar use flat backgrounds', () => {
  const styles = readSheet('styles.css');
  assert.doesNotMatch(rule(styles, 'body'), /gradient\(/);
  assert.doesNotMatch(rule(styles, '.stat-card'), /gradient\(/);
  assert.doesNotMatch(rule(styles, '.cta-wrap'), /gradient\(/);
  assert.match(rule(styles, '.stat-card'), /background: #0d1421;/);
  assert.match(rule(styles, '.cta-wrap'), /background: #0b111c;/);
});

test('the quick card keeps its flat panel and neutral shadow', () => {
  const theme = readSheet('theme.css');
  const card = rule(theme, '.quick-card');
  assert.doesNotMatch(card, /gradient\(/);
  assert.match(card, /background: #0b111c;/);
  assert.match(card, /box-shadow: var\(--shadow-card\);/);
});
