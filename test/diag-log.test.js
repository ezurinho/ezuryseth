'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDiagLog } = require('../src/diag-log');

const AT = Date.UTC(2026, 11, 13, 5, 0, 0);

function withFolder(run) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-log-'));
  try {
    return run(folder);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

function lines(file) {
  return fs.readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
}

test('each event is one json line with a time and a level', () => {
  withFolder((folder) => {
    const file = path.join(folder, 'main-log.jsonl');
    const log = createDiagLog({ filePath: file, now: () => AT });

    assert.equal(log.write('error', 'ipc prefs:save', 'disk full'), true);
    assert.equal(log.write('warn', 'ipc rejected', 'optimize:run'), true);

    const rows = lines(file);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0], {
      at: new Date(AT).toISOString(),
      level: 'error',
      message: 'ipc prefs:save',
      detail: 'disk full',
    });
    assert.equal(rows[1].level, 'warn');
  });
});

test('the file rotates once it passes the cap and keeps the previous one', () => {
  withFolder((folder) => {
    const file = path.join(folder, 'main-log.jsonl');
    const log = createDiagLog({ filePath: file, maxBytes: 1024, now: () => AT });
    const long = 'x'.repeat(400);

    for (let index = 0; index < 3; index += 1) {
      log.write('error', `event ${index}`, long);
    }

    assert.equal(fs.existsSync(`${file}.1`), true);
    const previous = lines(`${file}.1`);
    const current = lines(file);
    assert.equal(previous.length, 2);
    assert.equal(current.length, 1);
    assert.equal(current[0].message, 'event 2');
  });
});

test('a write that cannot reach the disk returns false and never throws', () => {
  withFolder((folder) => {
    const blocker = path.join(folder, 'not-a-folder');
    fs.writeFileSync(blocker, 'x');
    const log = createDiagLog({ filePath: path.join(blocker, 'main-log.jsonl') });

    assert.equal(log.write('error', 'anything'), false);
  });
});
