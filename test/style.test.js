'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const sheets = ['styles.css', 'flat.css', 'redesign.css'];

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

// A shadow can span several lines; reading only the line with
// "box-shadow:" let a coloured halo sit on the next one.
function shadows(source) {
  const found = [];
  const lines = source.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    if (!/box-shadow:/.test(lines[index])) continue;
    let value = lines[index].slice(lines[index].indexOf('box-shadow:') + 'box-shadow:'.length).trim();
    while (!value.endsWith(';') && index + 1 < lines.length) {
      index += 1;
      value += ` ${lines[index].trim()}`;
    }
    found.push({ line: index + 1, value: value.replace(/;$/, '') });
  }
  return found;
}

function layers(value) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const char of value) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

test('no sheet paints a coloured halo behind a control', () => {
  for (const name of sheets) {
    for (const { line, value } of shadows(readSheet(name))) {
      for (const layer of layers(value)) {
        const coloured = /rgba?\((?!0,\s*0,\s*0)|color-mix|var\(--(?:accent|card-accent|green|cyan|violet|amber|red)\)/.test(layer);
        if (!coloured) continue;
        if (/^0 0 0 \d+px/.test(layer)) continue; // a flat ring, not a halo
        if (/inset/.test(layer)) continue; // an inner highlight
        assert.fail(`${name}:${line}: coloured shadow: ${layer}`);
      }
    }
  }
});

test('the body and the main cards use flat backgrounds', () => {
  const styles = readSheet('styles.css');
  const flat = readSheet('flat.css');
  assert.doesNotMatch(rule(styles, 'body'), /gradient\(/);
  assert.doesNotMatch(rule(styles, '.quick-card'), /gradient\(/);
  assert.doesNotMatch(rule(flat, '.score-card'), /gradient\(/);
  assert.match(rule(flat, '.quick-card'), /background: var\(--panel\);/);
  assert.match(rule(flat, '.startup-bar i'), /background: var\(--lime\);/);
});

test('the quick card keeps its flat panel with no shadow', () => {
  const flat = readSheet('flat.css');
  const card = rule(flat, '.quick-card');
  assert.doesNotMatch(card, /gradient\(/);
  assert.match(card, /background: var\(--panel\);/);
  assert.doesNotMatch(card, /box-shadow:/);
});

test('the action detail wraps instead of cutting its words', () => {
  const detail = rule(readSheet('styles.css'), '.quick-action-copy small');
  assert.doesNotMatch(detail, /white-space: nowrap/);
  assert.doesNotMatch(detail, /text-overflow: ellipsis/);
  assert.match(detail, /white-space: normal/);
});

test('no loaded sheet paints a glow filter', () => {
  for (const name of sheets) {
    assert.doesNotMatch(readSheet(name), /drop-shadow\(/, `${name} paints a glow`);
  }
});

test('the brief is a flat strip and stacks on a narrow window', () => {
  const flat = readSheet('flat.css');
  const brief = rule(flat, '.brief');
  assert.match(brief, /background: var\(--panel-2\);/);
  assert.doesNotMatch(brief, /box-shadow/);
  assert.doesNotMatch(brief, /gradient\(/);
  const narrow = flat.slice(flat.indexOf('@media (max-width: 760px)'));
  assert.match(narrow, /\.brief \{[\s\S]*?grid-template-columns: 1fr;/);
  assert.match(narrow, /\.brief-copy \{[\s\S]*?width: 100%;/);
});

test('the narrow titlebar keeps every control inside 390 px', () => {
  const css = readSheet('flat.css');
  const start = css.indexOf('@media (max-width: 520px)');
  assert.notEqual(start, -1, 'the narrow titlebar query is missing');
  const narrow = css.slice(start);
  assert.doesNotMatch(narrow, /\.elevate-btn \{ display: none; \}/);
  assert.match(narrow, /\.elevate-btn \{[\s\S]*?width: 29px;/);
  assert.match(narrow, /\.elevate-btn \.elevate-label \{[\s\S]*?display: none;/);
  assert.match(narrow, /\.win-btn \{[\s\S]*?width: 29px;[\s\S]*?height: 29px;/);
  assert.match(narrow, /\.brand-sub \{[\s\S]*?display: none;/);
});
