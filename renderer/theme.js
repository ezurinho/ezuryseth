'use strict';

/* The theme is chosen before the first paint, so the light layer never
   flashes over the dark app. Dark is the default; a stored choice wins.
   One button walks the three skins: dark, rgb (dark with a hue that moves
   the accents), then light. Reduced motion freezes rgb on one hue. The
   themes panel in Advanced picks any of the three directly through set(). */
(function () {
  const KEY = 'ezuryseth-theme';
  const DARK = 'dark';
  const RGB = 'rgb';
  const LIGHT = 'light';
  const root = document.documentElement;

  function stored() {
    try {
      const value = localStorage.getItem(KEY);
      if (value === LIGHT || value === RGB || value === DARK) return value;
    } catch {
      // A blocked storage keeps the default.
    }
    return '';
  }

  function system() {
    try {
      return window.matchMedia('(prefers-color-scheme: light)').matches ? LIGHT : DARK;
    } catch {
      return DARK;
    }
  }

  function apply(theme) {
    root.dataset.theme = theme;
    root.style.colorScheme = theme === LIGHT ? LIGHT : DARK;
  }

  function current() {
    const value = root.dataset.theme;
    return value === LIGHT || value === RGB ? value : DARK;
  }

  function nextOf(theme) {
    if (theme === DARK) return RGB;
    if (theme === RGB) return LIGHT;
    return DARK;
  }

  function labelFor(theme) {
    if (theme === DARK) return 'switch to rgb accents';
    if (theme === RGB) return 'switch to light theme';
    return 'switch to dark theme';
  }

  function announce(value) {
    try {
      if (typeof document.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        document.dispatchEvent(new CustomEvent('ezuryseth:theme', { detail: value }));
      }
    } catch {
      // A panel that is not on the page loses the event, not the theme.
    }
  }

  function set(theme) {
    const next = theme === LIGHT || theme === RGB ? theme : DARK;
    apply(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // The choice lasts for this window only.
    }
    paintButton();
    announce(next);
    return next;
  }

  function toggle() {
    return set(nextOf(current()));
  }

  function paintButton() {
    const button = document.getElementById('themeToggle');
    if (!button) return;
    const theme = current();
    const label = labelFor(theme);
    button.dataset.theme = theme;
    button.setAttribute('aria-pressed', String(theme === LIGHT));
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  // Dark wins until the user picks a theme; only then does the system hint
  // decide the first value.
  const start = stored() || DARK;
  apply(start);

  function wire() {
    const button = document.getElementById('themeToggle');
    if (button && !button.dataset.wired) {
      button.dataset.wired = '1';
      button.addEventListener('click', toggle);
    }
    paintButton();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wire, { once: true });
  } else {
    wire();
  }

  window.ezurysethTheme = {
    key: KEY, dark: DARK, rgb: RGB, light: LIGHT, current, toggle, set, next: nextOf, system,
  };
}());
