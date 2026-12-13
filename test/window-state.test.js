'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeWindowState } = require('../src/window-state');

const display = { workArea: { x: 0, y: 0, width: 1920, height: 1040 } };

test('a window on a display keeps its size and position', () => {
  assert.deepEqual(
    sanitizeWindowState({ width: 1400, height: 900, x: 200, y: 120, maximized: false }, [display]),
    { width: 1400, height: 900, x: 200, y: 120, maximized: false }
  );
});

test('a monitor that is gone drops the position but keeps the size', () => {
  // The window was last used on a second screen at x=2500.
  assert.deepEqual(
    sanitizeWindowState({ width: 1400, height: 900, x: 2500, y: 100 }, [display]),
    { width: 1400, height: 900, x: null, y: null, maximized: false }
  );
});

test('a hand-edited size is clamped inside the usable range', () => {
  const tiny = sanitizeWindowState({ width: 10, height: 10 }, [display]);
  assert.equal(tiny.width, 1000);
  assert.equal(tiny.height, 720);
  const huge = sanitizeWindowState({ width: 10 ** 9, height: 10 ** 9 }, [display]);
  assert.equal(huge.width, 8000);
  assert.equal(huge.height, 8000);
});

test('a corrupt record falls back to the default window', () => {
  const fallback = { width: 1280, height: 920, x: null, y: null, maximized: false };
  assert.deepEqual(sanitizeWindowState(null, [display]), fallback);
  assert.deepEqual(sanitizeWindowState([], [display]), fallback);
  assert.deepEqual(
    sanitizeWindowState({ width: 'wide', height: null, x: 'left', y: 2 }, [display]),
    fallback
  );
});

test('a maximized window stays maximized, even when its position is lost', () => {
  const saved = sanitizeWindowState(
    { width: 1400, height: 900, x: 9000, y: 9000, maximized: true },
    [display]
  );
  assert.equal(saved.maximized, true);
  assert.equal(saved.x, null);
});

test('a display list that is missing keeps the size and drops the position', () => {
  const saved = sanitizeWindowState({ width: 1200, height: 800, x: 20, y: 20 }, []);
  assert.deepEqual(saved, { width: 1200, height: 800, x: null, y: null, maximized: false });
});
