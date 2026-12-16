'use strict';

// One command for the Windows setup: build the NSIS installer when the dist
// folder does not have it yet, run it headless with /S (no wizard, no console
// window, no popups) and check that the installed exe exists afterwards.
//
//   node scripts/silent-install.js
//   node scripts/silent-install.js --dir "C:\\Apps\\Ezuryseth"
//   node scripts/silent-install.js --no-build
//
// A per-user install (`%LOCALAPPDATA%\\Programs\\Ezuryseth`) needs no admin
// rights. When a per-machine copy of the same app is already installed, the
// NSIS script elevates once for a silent upgrade, which can show one UAC
// prompt; nothing else is interactive.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

function installerName(version) {
  return `Ezuryseth-Setup-${version}.exe`;
}

function installerPath(version, root = ROOT) {
  return path.join(root, 'dist', installerName(version));
}

// NSIS reads /D= as the last argument and without quotes; a quoted path with
// spaces breaks the parser. /S turns the assisted installer silent.
function silentArgs(dir) {
  const args = ['/S'];
  if (dir) args.push(`/D=${path.resolve(dir)}`);
  return args;
}

function installedExeCandidates({ env = process.env, dir = '', homedir = os.homedir() } = {}) {
  if (dir) return [path.join(path.resolve(dir), 'Ezuryseth.exe')];
  const local = env.LOCALAPPDATA || path.join(homedir, 'AppData', 'Local');
  const programFiles = env.ProgramFiles || 'C:\\Program Files';
  return [
    path.join(local, 'Programs', 'Ezuryseth', 'Ezuryseth.exe'),
    path.join(programFiles, 'Ezuryseth', 'Ezuryseth.exe'),
  ];
}

function findInstalledExe(options = {}) {
  const exists = options.exists || fs.existsSync;
  return installedExeCandidates(options).find((candidate) => exists(candidate)) || '';
}

function parseArgs(argv) {
  const parsed = { build: true, dir: '' };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--no-build') parsed.build = false;
    else if (arg === '--dir' && argv[index + 1]) {
      parsed.dir = argv[index + 1];
      index += 1;
    }
  }
  return parsed;
}

function buildInstaller(root = ROOT, options = {}) {
  const spawn = options.spawn || spawnSync;
  const exists = options.exists || fs.existsSync;
  const icon = spawn(process.execPath, [path.join(root, 'scripts', 'make-icon.js')], {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (icon.status !== 0) return icon.status ?? 1;
  const cli = path.join(root, 'node_modules', 'electron-builder', 'out', 'cli', 'cli.js');
  if (!exists(cli)) {
    console.error('[install:silent] electron-builder is missing. Run "npm install".');
    return 1;
  }
  const built = spawn(process.execPath, [cli, '--win', 'nsis', '--publish', 'never'], {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true,
  });
  return built.status ?? 1;
}

function run(argv = process.argv.slice(2), options = {}) {
  const root = options.root || ROOT;
  const platform = options.platform || process.platform;
  const env = options.env || process.env;
  if (platform !== 'win32') {
    console.log('[install:silent] The setup is a Windows executable. Nothing to do here.');
    return 0;
  }
  const args = parseArgs(argv);
  const spawn = options.spawn || spawnSync;
  const exists = options.exists || fs.existsSync;
  const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  const installer = installerPath(version, root);
  if (!exists(installer) && args.build) {
    console.log(`[install:silent] Building ${installerName(version)}`);
    const status = buildInstaller(root, { spawn, exists });
    if (status !== 0) {
      console.error('[install:silent] The setup build failed.');
      return status;
    }
  }
  if (!exists(installer)) {
    console.error(`[install:silent] No setup at ${installer}. Run once without --no-build.`);
    return 1;
  }
  console.log(`[install:silent] Installing ${path.basename(installer)} with /S`);
  const result = spawn(installer, silentArgs(args.dir), {
    stdio: 'ignore',
    windowsHide: true,
    timeout: 300000,
  });
  if (!result || result.error) {
    console.error(`[install:silent] The setup did not run: ${result && result.error ? result.error.message : 'no result'}`);
    return 1;
  }
  if (result.status !== 0) {
    console.error(`[install:silent] The setup exited ${result.status}.`);
    return result.status ?? 1;
  }
  const installed = findInstalledExe({ env, dir: args.dir, exists });
  if (!installed) {
    console.error('[install:silent] The setup finished but no installed exe was found. Looked in:');
    for (const candidate of installedExeCandidates({ env, dir: args.dir })) {
      console.error(`  ${candidate}`);
    }
    return 1;
  }
  console.log(`[install:silent] Installed: ${installed}`);
  return 0;
}

if (require.main === module) {
  process.exit(run());
}

module.exports = {
  installerName,
  installerPath,
  silentArgs,
  installedExeCandidates,
  findInstalledExe,
  buildInstaller,
  parseArgs,
  run,
};
