'use strict';

// The smoke flag is a gate, not a timer: a missing renderer must fail it.

const assert = require('node:assert/strict');
const { cpSync, mkdirSync, rmSync, symlinkSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');

test('the smoke run fails when the renderer cannot load', { timeout: 60000 }, () => {
  const folder = path.join(os.tmpdir(), `ezuryseth-smoke-${process.pid}`);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  cpSync(ROOT, folder, {
    recursive: true,
    filter: (source) => !source.includes(`${path.sep}node_modules`) &&
      !source.includes(`${path.sep}.git`) && !source.includes(`${path.sep}dist`),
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
  rmSync(folder, { recursive: true, force: true });
  assert.equal(result.status, 1,
    `smoke exit was ${result.status}\n${result.stdout || ''}\n${result.stderr || ''}`);
});
