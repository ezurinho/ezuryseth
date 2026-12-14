'use strict';

// The renderer is a set of classic scripts loaded in one order by index.html.
// Read them as one source so a function keeps the same test after it moves to
// another file, and so a script tag added to one place cannot be forgotten in
// the other.

const fs = require('node:fs');
const path = require('node:path');

const RENDERER = path.join(__dirname, '..', 'renderer');

function scriptNames() {
  const html = fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8');
  const names = Array.from(
    html.matchAll(/<script src="([^"]+)"><\/script>/g),
    (match) => match[1]
  );
  if (!names.length) throw new Error('index.html lists no renderer scripts');
  if (names[0] !== 'app.js') throw new Error('app.js must load first');
  for (const name of names) {
    if (!fs.existsSync(path.join(RENDERER, name))) {
      throw new Error(`index.html names a missing script: ${name}`);
    }
  }
  return names;
}

function rendererSource() {
  return scriptNames()
    .map((name) => fs.readFileSync(path.join(RENDERER, name), 'utf8'))
    .join('\n');
}

module.exports = { rendererSource, scriptNames };
