'use strict';

// The headless installer command: it names the setup file, passes /S without
// quotes and checks the per-user and per-machine install folders.
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');

const {
  installerName,
  installerPath,
  silentArgs,
  installedExeCandidates,
  findInstalledExe,
  parseArgs,
  buildInstaller,
  run,
} = require('../scripts/silent-install');

test('the setup name and path follow the package version', () => {
  assert.equal(installerName('1.41.0'), 'Ezuryseth-Setup-1.41.0.exe');
  assert.equal(
    installerPath('1.41.0', 'C:\\repo'),
    path.join('C:\\repo', 'dist', 'Ezuryseth-Setup-1.41.0.exe')
  );
});

test('silent args keep /S first and the install folder last with no quotes', () => {
  assert.deepEqual(silentArgs(''), ['/S']);
  const dir = path.join('C:\\Program Files', 'My App');
  const args = silentArgs(dir);
  assert.equal(args[0], '/S');
  assert.equal(args[args.length - 1], `/D=${dir}`);
  assert.equal(args.some((arg) => arg.includes('"')), false);
});

test('installed exe candidates cover the per-user default and a custom folder', () => {
  const env = { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local', ProgramFiles: 'C:\\Program Files' };
  const defaults = installedExeCandidates({ env, homedir: 'C:\\Users\\me' });
  assert.deepEqual(defaults, [
    path.join('C:\\Users\\me\\AppData\\Local', 'Programs', 'Ezuryseth', 'Ezuryseth.exe'),
    path.join('C:\\Program Files', 'Ezuryseth', 'Ezuryseth.exe'),
  ]);
  const custom = installedExeCandidates({ env, dir: 'D:\\Apps\\Ezuryseth' });
  assert.deepEqual(custom, [path.join('D:\\Apps\\Ezuryseth', 'Ezuryseth.exe')]);
  const fallback = installedExeCandidates({ env: {}, homedir: 'C:\\Users\\me' });
  assert.equal(fallback[0], path.join('C:\\Users\\me', 'AppData', 'Local', 'Programs', 'Ezuryseth', 'Ezuryseth.exe'));
});

test('findInstalledExe returns the first existing candidate or an empty string', () => {
  const env = { LOCALAPPDATA: 'C:\\L', ProgramFiles: 'C:\\P' };
  const first = findInstalledExe({ env, exists: (file) => file.includes('Programs') });
  assert.match(first, /Programs[\\/]Ezuryseth[\\/]Ezuryseth\.exe$/);
  assert.equal(findInstalledExe({ env, exists: () => false }), '');
});

test('parseArgs reads --no-build and --dir', () => {
  assert.deepEqual(parseArgs([]), { build: true, dir: '' });
  assert.deepEqual(parseArgs(['--no-build']), { build: false, dir: '' });
  assert.deepEqual(parseArgs(['--dir', 'D:\\Apps']), { build: true, dir: 'D:\\Apps' });
  assert.deepEqual(parseArgs(['--dir']), { build: true, dir: '' });
  assert.deepEqual(parseArgs(['--unknown', '--dir', 'D:\\Apps', '--no-build']), { build: false, dir: 'D:\\Apps' });
});

test('run skips off Windows and fails when the setup is missing without a build', () => {
  assert.equal(run([], { platform: 'linux', root: os.tmpdir() }), 0);
  const root = path.join(os.tmpdir(), `ezuryseth-silent-${process.pid}`);
  const version = '9.9.9';
  const dir = path.join(root, 'dist');
  const fs = require('node:fs');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version }));
  const originalError = console.error;
  let message = '';
  console.error = (line) => { message += `${line}\n`; };
  try {
    assert.equal(run(['--no-build'], { platform: 'win32', root, env: {} }), 1);
  } finally {
    console.error = originalError;
    fs.rmSync(root, { recursive: true, force: true });
  }
  assert.match(message, /No setup at/);
});

test('run installs through the injected setup and checks the installed exe', () => {
  const fs = require('node:fs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-silent-run-'));
  const version = '9.9.9';
  const installer = path.join(root, 'dist', `Ezuryseth-Setup-${version}.exe`);
  fs.mkdirSync(path.dirname(installer), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version }));
  fs.writeFileSync(installer, 'stub');
  const calls = [];
  const spawn = (command, args) => {
    calls.push({ command, args });
    return { status: 0 };
  };
  const local = ['C:', 'Users', 'me', 'AppData', 'Local'].join(path.sep);
  const installedExe = path.join(local, 'Programs', 'Ezuryseth', 'Ezuryseth.exe');
  const env = { LOCALAPPDATA: local };
  const originalLog = console.log;
  const lines = [];
  console.log = (line) => { lines.push(line); };
  try {
    const status = run([], {
      platform: 'win32', root, env, spawn, exists: (file) => file === installer || file === installedExe,
    });
    assert.equal(status, 0);
    assert.deepEqual(calls, [{ command: installer, args: ['/S'] }]);
    assert.match(lines.join('\n'), /Installed: .*Ezuryseth\.exe/);

    // A custom folder passes /D= last and checks only that folder.
    const dir = path.join(root, 'apps');
    const customExe = path.join(dir, 'Ezuryseth.exe');
    const customStatus = run(['--dir', dir], {
      platform: 'win32', root, env, spawn, exists: (file) => file === installer || file === customExe,
    });
    assert.equal(customStatus, 0);
    assert.deepEqual(calls[1], { command: installer, args: ['/S', `/D=${dir}`] });

    // Spawn error, non-zero exit and a missing installed exe each fail cleanly.
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version }));
    let message = '';
    const originalError = console.error;
    console.error = (line) => { message += `${line}\n`; };
    try {
      assert.equal(run(['--no-build'], {
        platform: 'win32', root, env, spawn: () => ({ error: new Error('blocked') }), exists: () => true,
      }), 1);
      assert.match(message, /The setup did not run: blocked/);
      assert.equal(run(['--no-build'], {
        platform: 'win32', root, env, spawn: () => ({ status: 2 }), exists: () => true,
      }), 2);
      assert.match(message, /The setup exited 2\./);
      assert.equal(run(['--no-build'], {
        platform: 'win32', root, env, spawn: () => ({ status: 0 }), exists: (file) => file === installer,
      }), 1);
      assert.match(message, /no installed exe was found/);
      assert.equal(run(['--no-build'], {
        platform: 'win32', root, env, spawn: () => null, exists: () => true,
      }), 1);
      assert.match(message, /The setup did not run: no result/);
    } finally {
      console.error = originalError;
    }
  } finally {
    console.log = originalLog;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('buildInstaller reports a failed icon step and a missing electron-builder', () => {
  const root = path.join(os.tmpdir(), `ezuryseth-silent-build-${process.pid}`);
  const originalError = console.error;
  const messages = [];
  console.error = (line) => { messages.push(line); };
  try {
    assert.equal(buildInstaller(root, { spawn: () => ({ status: 3 }) }), 3);
    assert.equal(buildInstaller(root, { spawn: () => ({ status: 0 }), exists: () => false }), 1);
    assert.match(messages.join('\n'), /electron-builder is missing/);
    let builtArgs = [];
    const status = buildInstaller(root, {
      spawn: (command, args) => { builtArgs = args; return { status: 0 }; },
      exists: () => true,
    });
    assert.equal(status, 0);
    assert.equal(builtArgs.includes('nsis'), true);
  } finally {
    console.error = originalError;
  }
});
