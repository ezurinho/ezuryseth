'use strict';

/* The theme is chosen before the first paint, so the light layer never
   flashes over the dark app. Dark is the default; a stored choice wins.
   The system preference is only read when the user has never chosen. */
(function () {
  const KEY = 'ezuryseth-theme';
  const DARK = 'dark';
  const LIGHT = 'light';
  const root = document.documentElement;

  function stored() {
    try {
      const value = localStorage.getItem(KEY);
      if (value === LIGHT || value === DARK) return value;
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
    root.style.colorScheme = theme;
  }

  function current() {
    return root.dataset.theme === LIGHT ? LIGHT : DARK;
  }

  function toggle() {
    const next = current() === DARK ? LIGHT : DARK;
    apply(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // The choice lasts for this window only.
    }
    paintButton();
    return next;
  }

  function paintButton() {
    const button = document.getElementById('themeToggle');
    if (!button) return;
    const light = current() === LIGHT;
    button.dataset.theme = light ? LIGHT : DARK;
    button.setAttribute('aria-pressed', String(light));
    button.setAttribute('aria-label', light ? 'switch to dark theme' : 'switch to light theme');
    button.title = light ? 'switch to dark theme' : 'switch to light theme';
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

  window.ezurysethTheme = { key: KEY, dark: DARK, light: LIGHT, current, toggle, system };
}());
