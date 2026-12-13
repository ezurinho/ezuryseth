'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTES = 512 * 1024;
const MAX_FIELD = 600;

function clean(value) {
  if (value === null || value === undefined) return '';
  const raw = value instanceof Error ? value.message : String(value);
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_FIELD);
}

/**
 * One JSON line per event, capped by size and keeping one previous file.
 *
 * The packaged app has no console, so a failed IPC call or a startup error
 * used to leave no trace a user could send back. Rotation is a rename, and a
 * write that fails returns false instead of throwing: the log is support
 * material, never the reason an action fails.
 */
function createDiagLog({ filePath, maxBytes = MAX_BYTES, now = Date.now } = {}) {
  if (typeof filePath !== 'string' || !filePath) {
    throw new Error('A log file path is required.');
  }
  const limit = Math.max(1024, Number(maxBytes) || MAX_BYTES);

  function write(level, message, detail = '') {
    const line = `${JSON.stringify({
      at: new Date(now()).toISOString(),
      level: clean(level) || 'info',
      message: clean(message),
      detail: clean(detail),
    })}\n`;
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      let size = 0;
      try {
        size = fs.statSync(filePath).size;
      } catch {
        size = 0;
      }
      // Rename replaces the old rotated file on Windows and POSIX, so there is
      // no moment with neither file.
      if (size > 0 && size + Buffer.byteLength(line) > limit) {
        fs.renameSync(filePath, `${filePath}.1`);
      }
      fs.appendFileSync(filePath, line, { encoding: 'utf8', mode: 0o600 });
      return true;
    } catch {
      return false;
    }
  }

  return { filePath, write };
}

module.exports = { createDiagLog, MAX_BYTES };
