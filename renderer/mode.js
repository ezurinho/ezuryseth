'use strict';

/* Simple is the default view: the cleanup pass and the key facts. Advanced
   shows every card and the full tools panel. The choice is stored before the
   first paint, so the page never flashes the view the user did not pick.
   One button in the title bar walks the two views. */
(function () {
  const KEY = 'ezuryseth-mode';
  const SIMPLE = 'simple';
  const ADVANCED = 'advanced';
  const root = document.documentElement;

  function stored() {
    try {
      const value = localStorage.getItem(KEY);
      if (value === SIMPLE || value === ADVANCED) return value;
    } catch {
      // A blocked storage keeps the default.
    }
    return SIMPLE;
  }

  function apply(mode) {
    root.dataset.mode = mode === ADVANCED ? ADVANCED : SIMPLE;
  }

  function current() {
    return root.dataset.mode === ADVANCED ? ADVANCED : SIMPLE;
  }

  function labelFor(mode) {
    return mode === ADVANCED ? 'simple' : 'advanced';
  }

  function titleFor(mode) {
    return mode === ADVANCED ? 'switch to simple view' : 'switch to advanced view';
  }

  function paintButton() {
    const button = document.getElementById('modeToggle');
    if (!button) return;
    const mode = current();
    button.dataset.mode = mode;
    button.textContent = labelFor(mode);
    button.setAttribute('aria-pressed', String(mode === ADVANCED));
    button.setAttribute('aria-label', titleFor(mode));
    button.title = titleFor(mode);
  }

  function set(mode) {
    const next = mode === ADVANCED ? ADVANCED : SIMPLE;
    apply(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // A blocked storage keeps the choice for this page only.
    }
    paintButton();
    return next;
  }

  function toggle() {
    return set(current() === ADVANCED ? SIMPLE : ADVANCED);
  }

  apply(stored());

  function wire() {
    const button = document.getElementById('modeToggle');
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

  window.ezurysethMode = {
    key: KEY, simple: SIMPLE, advanced: ADVANCED, current, set, toggle,
  };
}());
