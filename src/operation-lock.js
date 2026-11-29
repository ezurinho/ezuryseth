'use strict';

function createOperationLock() {
  let active = null;

  return {
    get active() {
      return active;
    },
    async run(label, action) {
      if (typeof action !== 'function') {
        throw new TypeError('An operation function is required.');
      }
      if (active) {
        throw new Error(`Wait for ${active} to finish before starting ${label}.`);
      }

      active = label;
      try {
        return await action();
      } finally {
        active = null;
      }
    },
  };
}

module.exports = { createOperationLock };
