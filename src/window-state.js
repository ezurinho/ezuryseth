'use strict';

const DEFAULT_WIDTH = 1280;
const DEFAULT_HEIGHT = 920;
const MIN_WIDTH = 1000;
const MIN_HEIGHT = 720;
const MAX_SIDE = 8000;
// A saved window must show at least this much of itself on a display that
// still exists. A monitor that was unplugged used to leave the window off
// screen, where the user could not reach it.
const MIN_VISIBLE = 120;

function whole(value) {
  return Number.isInteger(value) ? value : null;
}

function clampSide(value, minimum, fallback) {
  const number = whole(value);
  if (number === null) return fallback;
  return Math.max(minimum, Math.min(MAX_SIDE, number));
}

function workAreas(displays) {
  return (Array.isArray(displays) ? displays : [])
    .map((display) => (display && display.workArea ? display.workArea : null))
    .filter((area) => (
      area
      && whole(area.x) !== null
      && whole(area.y) !== null
      && Number.isInteger(area.width) && area.width > 0
      && Number.isInteger(area.height) && area.height > 0
    ));
}

/**
 * The size, position and maximized flag to give the main window.
 *
 * A hand-edited settings file, a monitor that is gone or a window saved by a
 * larger display must never leave the window unreachable. The size is kept
 * when possible; the position only when enough of the window is on a display.
 */
function sanitizeWindowState(saved, displays = []) {
  const fallback = {
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    x: null,
    y: null,
    maximized: false,
  };
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return fallback;

  const width = clampSide(saved.width, MIN_WIDTH, DEFAULT_WIDTH);
  const height = clampSide(saved.height, MIN_HEIGHT, DEFAULT_HEIGHT);
  const maximized = saved.maximized === true;
  const x = whole(saved.x);
  const y = whole(saved.y);
  if (x === null || y === null) return { ...fallback, width, height, maximized };

  const visible = workAreas(displays).some((area) => {
    const overlapX = Math.min(x + width, area.x + area.width) - Math.max(x, area.x);
    const overlapY = Math.min(y + height, area.y + area.height) - Math.max(y, area.y);
    return overlapX >= Math.min(MIN_VISIBLE, width) &&
      overlapY >= Math.min(MIN_VISIBLE, height);
  });
  if (!visible) return { ...fallback, width, height, maximized };
  return { width, height, x, y, maximized };
}

module.exports = {
  DEFAULT_HEIGHT,
  DEFAULT_WIDTH,
  MIN_VISIBLE,
  sanitizeWindowState,
};
