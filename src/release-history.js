'use strict';

// Cache the release list only after it loads. A failed request clears the
// slot, so the next call tries the network again instead of serving the error
// until the app restarts.
function cacheSuccess(load) {
  let pending = null;
  return function read() {
    if (!pending) {
      pending = Promise.resolve()
        .then(load)
        .catch((error) => {
          pending = null;
          throw error;
        });
    }
    return pending;
  };
}

module.exports = { cacheSuccess };
