'use strict';

// The renderer is a set of classic scripts. app.js is the launch path;
// advanced.js and storage.js are lazy chunks that app.js appends the first
// time they are needed. Read them as one source so a function keeps the same
// test after it moves to another file, and so a script added to one place
// cannot be forgotten in the other.

const fs = require('node:fs');
const path = require('node:path');

const RENDERER = path.join(__dirname, '..', 'renderer');

// The lazy chunks are named in app.js, not in index.html: a <script src> tag
// would load them on startup and defeat the split. Read the names from the
// loader so a renamed chunk fails here instead of in the browser.
function lazyScriptNames() {
  const app = fs.readFileSync(path.join(RENDERER, 'app.js'), 'utf8');
  const names = Array.from(
    app.matchAll(/script\.src = '([^']+\.js)'/g),
    (match) => match[1]
  );
  return names;
}

// theme.js and mode.js run before the stylesheets so the first frame is
// already the chosen theme and the chosen Simple/Advanced view. They hold no
// app logic, so they stay out of the app source the tests read; they are
// checked here for order and for their own files.
const PREPAINT = new Set(['theme.js', 'mode.js']);

function scriptNames() {
  const html = fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8');
  const listed = Array.from(
    html.matchAll(/<script src="([^"]+)"><\/script>/g),
    (match) => match[1]
  );
  const bootstrap = listed.filter((name) => PREPAINT.has(name));
  const names = listed.filter((name) => !PREPAINT.has(name));
  if (!names.length) throw new Error('index.html lists no renderer scripts');
  if (names[0] !== 'app.js') throw new Error('app.js must load first');
  if (!bootstrap.includes('theme.js')) throw new Error('theme.js must load before app.js');
  const firstStyle = html.indexOf('rel="stylesheet"');
  const themeAt = html.indexOf('src="theme.js"');
  if (firstStyle < 0 || themeAt < 0 || themeAt > firstStyle) {
    throw new Error('theme.js must load before the first stylesheet');
  }
  for (const name of lazyScriptNames()) {
    if (!names.includes(name)) names.push(name);
  }
  for (const name of names) {
    if (!fs.existsSync(path.join(RENDERER, name))) {
      throw new Error(`the renderer names a missing script: ${name}`);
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
