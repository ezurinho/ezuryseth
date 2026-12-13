'use strict';

// The smoke flag is a gate, not a timer: a missing renderer must fail it.

const assert = require('node:assert/strict');
const { cpSync, mkdirSync, rmSync, symlinkSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');

// Windows keeps a handle on the tree of a just-exited Electron process for a
// moment, so the first remove can fail with EPERM after the assertion passed.
function removeWithRetry(folder, attempts = 10) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      rmSync(folder, { recursive: true, force: true });
      return;
    } catch (error) {
      if (attempt === attempts - 1) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
    }
  }
}

test('the smoke run fails when the renderer cannot load', { timeout: 60000 }, () => {
  const folder = path.join(os.tmpdir(), `ezuryseth-smoke-${process.pid}`);
  removeWithRetry(folder);
  mkdirSync(folder, { recursive: true });
  cpSync(ROOT, folder, {
    recursive: true,
    filter: (source) => !source.includes(`${path.sep}node_modules`) &&
      !source.includes(`${path.sep}.git`) && !source.includes(`${path.sep}dist`) &&
      // Other test files create and remove .tmp-* folders under test/ while
      // this copy walks the tree, which crashed the copy with ENOENT.
      !source.split(path.sep).some((part) => part.startsWith('.tmp-')),
  });
  symlinkSync(path.join(ROOT, 'node_modules'), path.join(folder, 'node_modules'),
    process.platform === 'win32' ? 'junction' : 'dir');
  rmSync(path.join(folder, 'renderer', 'index.html'), { force: true });

  const electron = require('electron');
  const args = ['.', '--smoke-test'];
  if (process.platform === 'linux') args.push('--no-sandbox');
  const result = spawnSync(electron, args, {
    cwd: folder,
    timeout: 45000,
    encoding: 'utf8',
    env: { ...process.env, ELECTRON_ENABLE_LOGGING: '0' },
  });
  removeWithRetry(folder);
  assert.equal(result.status, 1,
    `smoke exit was ${result.status}\n${result.stdout || ''}\n${result.stderr || ''}`);
});
