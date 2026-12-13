'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');

const STATE_VERSION = 1;
const BACKUP_DIR_NAME = 'taskbar-layout-backup';
const UNDO_DIR_NAME = 'taskbar-layout-undo';
const MANIFEST_FILE_NAME = 'manifest.json';
const REGISTRY_FILE_NAME = 'Taskband.reg';
const SHORTCUTS_DIR_NAME = 'shortcuts';
const TASKBAND_KEY =
  'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Taskband';

const SHORTCUT_DIR_PARTS = [
  'Microsoft',
  'Internet Explorer',
  'Quick Launch',
  'User Pinned',
  'TaskBar',
];

function runProcess(command, args) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { windowsHide: true, timeout: 20000, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          stdout: String(stdout || ''),
          stderr: String(stderr || '').trim(),
          code: error?.code ?? 0,
        });
      }
    );
  });
}

function firstLine(value) {
  return String(value || '').split(/\r?\n/)[0].trim();
}

function defaultAppDataPath(env = process.env) {
  return env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
}

function taskbarLayoutPaths({ userDataPath, appDataPath = defaultAppDataPath() } = {}) {
  if (!userDataPath) throw new Error('The taskbar backup needs an app data path.');
  if (!appDataPath) throw new Error('The taskbar backup needs a Windows app data folder.');

  const backupDir = path.join(userDataPath, BACKUP_DIR_NAME);
  const undoDir = path.join(userDataPath, UNDO_DIR_NAME);
  return {
    backupDir,
    undoDir,
    manifestPath: path.join(backupDir, MANIFEST_FILE_NAME),
    registryPath: path.join(backupDir, REGISTRY_FILE_NAME),
    shortcutsDir: path.join(backupDir, SHORTCUTS_DIR_NAME),
    undoManifestPath: path.join(undoDir, MANIFEST_FILE_NAME),
    undoRegistryPath: path.join(undoDir, REGISTRY_FILE_NAME),
    undoShortcutsDir: path.join(undoDir, SHORTCUTS_DIR_NAME),
    pinnedDir: path.join(appDataPath, ...SHORTCUT_DIR_PARTS),
  };
}

function isSafeShortcutName(name) {
  if (typeof name !== 'string') return false;
  if (!/\.lnk$/i.test(name)) return false;
  if (name !== path.basename(name)) return false;
  if (name === '.' || name === '..') return false;
  if (name.length > 200) return false;
  return !/[\u0000-\u001f]/.test(name);
}

function listShortcutFiles(directory, fsModule = fs) {
  let entries;
  try {
    entries = fsModule.readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }

  return entries
    .filter((entry) => entry.isFile() && isSafeShortcutName(entry.name))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
}

function isValidManifest(value) {
  return Boolean(
    value &&
      value.version === STATE_VERSION &&
      typeof value.createdAt === 'string' &&
      Number.isInteger(value.shortcutCount) &&
      value.shortcutCount >= 0 &&
      Array.isArray(value.shortcuts) &&
      value.shortcuts.length === value.shortcutCount &&
      value.shortcuts.every(isSafeShortcutName) &&
      Number.isFinite(value.registryBytes) &&
      value.registryBytes > 0
  );
}

function readManifest(directory, fsModule = fs) {
  const manifestPath = path.join(directory, MANIFEST_FILE_NAME);
  let raw;
  try {
    raw = fsModule.readFileSync(manifestPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { corrupt: true, reason: 'The saved taskbar backup is unreadable.' };
  }
  if (!isValidManifest(parsed)) {
    return { corrupt: true, reason: 'The saved taskbar backup is incomplete.' };
  }
  return parsed;
}

function isFile(filePath, fsModule = fs) {
  try {
    return fsModule.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function inspectLayoutDirectory(directory, fsModule = fs) {
  const manifest = readManifest(directory, fsModule);
  if (!manifest) {
    return {
      available: false,
      reason: 'No taskbar layout has been saved yet.',
    };
  }
  if (manifest.corrupt) {
    return {
      available: false,
      corrupt: true,
      reason: manifest.reason,
    };
  }

  const registryPath = path.join(directory, REGISTRY_FILE_NAME);
  if (!isFile(registryPath, fsModule)) {
    return {
      available: false,
      corrupt: true,
      reason: 'The saved taskbar registry file is missing.',
    };
  }

  const shortcutsDir = path.join(directory, SHORTCUTS_DIR_NAME);
  let shortcuts;
  try {
    shortcuts = listShortcutFiles(shortcutsDir, fsModule);
  } catch {
    return {
      available: false,
      corrupt: true,
      reason: 'The saved taskbar shortcuts could not be read.',
    };
  }

  const missing = manifest.shortcuts.filter((name) => !shortcuts.includes(name));
  if (shortcuts.length !== manifest.shortcutCount || missing.length > 0) {
    return {
      available: false,
      corrupt: true,
      reason: 'The saved taskbar shortcuts do not match the backup.',
    };
  }

  return {
    available: true,
    manifest,
    registryPath,
    shortcutsDir,
  };
}

function publicState(directory, fsModule = fs) {
  const inspection = inspectLayoutDirectory(directory, fsModule);
  if (!inspection.available) return inspection;
  return {
    available: true,
    createdAt: inspection.manifest.createdAt,
    shortcutCount: inspection.manifest.shortcutCount,
    shortcuts: inspection.manifest.shortcuts,
    registryBytes: inspection.manifest.registryBytes,
  };
}

function readTaskbarLayout({ userDataPath, appDataPath, fsModule = fs } = {}) {
  const paths = taskbarLayoutPaths({ userDataPath, appDataPath });
  const backup = publicState(paths.backupDir, fsModule);
  const undo = publicState(paths.undoDir, fsModule);
  return {
    ...backup,
    supported: process.platform === 'win32',
    undoAvailable: Boolean(undo.available),
    undoCreatedAt: undo.available ? undo.createdAt : null,
  };
}

function writeManifest(directory, manifest, fsModule = fs) {
  const manifestPath = path.join(directory, MANIFEST_FILE_NAME);
  const temporary = `${manifestPath}.tmp`;
  fsModule.writeFileSync(temporary, JSON.stringify(manifest, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  fsModule.renameSync(temporary, manifestPath);
}

async function captureLayout({
  destinationDir,
  pinnedDir,
  runner,
  fsModule = fs,
  now = () => new Date(),
}) {
  fsModule.mkdirSync(destinationDir, { recursive: true });
  const shortcutsDir = path.join(destinationDir, SHORTCUTS_DIR_NAME);
  fsModule.mkdirSync(shortcutsDir, { recursive: true });

  const shortcuts = listShortcutFiles(pinnedDir, fsModule);
  for (const name of shortcuts) {
    fsModule.copyFileSync(path.join(pinnedDir, name), path.join(shortcutsDir, name));
  }

  const registryPath = path.join(destinationDir, REGISTRY_FILE_NAME);
  const exported = await runner('reg', ['export', TASKBAND_KEY, registryPath, '/y']);
  if (!exported.ok) {
    throw new Error(
      `Could not read the Windows taskbar layout. ${firstLine(exported.stderr) || 'Registry export failed.'}`
    );
  }

  let registryBytes = 0;
  try {
    registryBytes = fsModule.statSync(registryPath).size;
  } catch {
    registryBytes = 0;
  }
  if (!registryBytes) {
    throw new Error('Windows returned an empty taskbar layout.');
  }

  const manifest = {
    version: STATE_VERSION,
    createdAt: now().toISOString(),
    shortcutCount: shortcuts.length,
    shortcuts,
    registryBytes,
  };
  writeManifest(destinationDir, manifest, fsModule);
  return manifest;
}

function replaceDirectory(stagingDir, destinationDir, fsModule = fs) {
  const parent = path.dirname(destinationDir);
  fsModule.mkdirSync(parent, { recursive: true });

  const previousDir = `${destinationDir}.previous`;
  fsModule.rmSync(previousDir, { recursive: true, force: true });

  let movedPrevious = false;
  if (fsModule.existsSync(destinationDir)) {
    fsModule.renameSync(destinationDir, previousDir);
    movedPrevious = true;
  }

  try {
    fsModule.renameSync(stagingDir, destinationDir);
  } catch (error) {
    if (movedPrevious) {
      try {
        fsModule.renameSync(previousDir, destinationDir);
      } catch {
        // Keep the previous backup where it is rather than losing it.
      }
    }
    throw error;
  }

  fsModule.rmSync(previousDir, { recursive: true, force: true });
}

async function backupTaskbarLayout({
  userDataPath,
  appDataPath,
  runner = runProcess,
  fsModule = fs,
  now = () => new Date(),
} = {}) {
  const paths = taskbarLayoutPaths({ userDataPath, appDataPath });
  fsModule.mkdirSync(path.dirname(paths.backupDir), { recursive: true });

  const stagingDir = fsModule.mkdtempSync(
    path.join(path.dirname(paths.backupDir), '.taskbar-backup-')
  );
  try {
    await captureLayout({
      destinationDir: stagingDir,
      pinnedDir: paths.pinnedDir,
      runner,
      fsModule,
      now,
    });
    replaceDirectory(stagingDir, paths.backupDir, fsModule);
  } finally {
    fsModule.rmSync(stagingDir, { recursive: true, force: true });
  }

  return readTaskbarLayout({ userDataPath, appDataPath, fsModule });
}

// A restore that fails after the registry import must not leave the pin list
// changed: copy the undo files back and drop only the names this attempt added.
function putPinnedShortcutsBack(undoShortcutsDir, pinnedDir, attempted, fsModule = fs) {
  const previous = new Set(listShortcutFiles(undoShortcutsDir, fsModule));
  for (const name of attempted) {
    if (!previous.has(name)) fsModule.rmSync(path.join(pinnedDir, name), { force: true });
  }
  for (const name of previous) {
    fsModule.copyFileSync(path.join(undoShortcutsDir, name), path.join(pinnedDir, name));
  }
}

function explorerRestartScript() {
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    'Stop-Process -Name explorer -Force',
    'Start-Sleep -Milliseconds 800',
    "if (-not (Get-Process -Name explorer -ErrorAction SilentlyContinue)) { Start-Process explorer.exe }",
  ].join('; ');
}

async function restartExplorer(runner) {
  try {
    const result = await runner('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      explorerRestartScript(),
    ]);
    const reason = String(result.stderr || '').split(/\r?\n/)[0].trim();
    return {
      ok: Boolean(result.ok),
      reason: result.ok ? '' : reason || 'powershell did not restart explorer',
    };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

async function restoreTaskbarLayout({
  userDataPath,
  appDataPath,
  runner = runProcess,
  fsModule = fs,
  restartExplorer: restartShell = true,
  now = () => new Date(),
} = {}) {
  const paths = taskbarLayoutPaths({ userDataPath, appDataPath });
  const inspection = inspectLayoutDirectory(paths.backupDir, fsModule);
  if (!inspection.available) {
    throw new Error(
      inspection.corrupt
        ? `${inspection.reason} Make a new backup before restoring.`
        : 'No taskbar layout backup is available.'
    );
  }

  // Keep the current layout so a mistaken restore does not leave the user with
  // no way back. The restore is aborted if this safety capture fails.
  const undoStaging = fsModule.mkdtempSync(
    path.join(path.dirname(paths.undoDir), '.taskbar-undo-')
  );
  try {
    await captureLayout({
      destinationDir: undoStaging,
      pinnedDir: paths.pinnedDir,
      runner,
      fsModule,
      now,
    });
    replaceDirectory(undoStaging, paths.undoDir, fsModule);
  } catch (error) {
    throw new Error(
      `The taskbar was not changed because the current layout could not be saved first: ${error.message}`
    );
  } finally {
    fsModule.rmSync(undoStaging, { recursive: true, force: true });
  }

  const shortcuts = listShortcutFiles(inspection.shortcutsDir, fsModule);
  let failure = null;
  let registryApplied = false;
  let explorerRestarted = false;
  let explorerRestartError = '';

  try {
    // The registry import comes first: it is the step Windows refuses most,
    // and the old order copied the pinned files before it, so a refused import
    // left the pins changed while the function reported failure.
    const imported = await runner('reg', ['import', inspection.registryPath]);
    if (!imported.ok) {
      throw new Error(
        `Windows could not restore the taskbar layout. ${firstLine(imported.stderr) || 'Registry import failed.'}`
      );
    }
    registryApplied = true;
    fsModule.mkdirSync(paths.pinnedDir, { recursive: true });
    for (const name of shortcuts) {
      fsModule.copyFileSync(
        path.join(inspection.shortcutsDir, name),
        path.join(paths.pinnedDir, name)
      );
    }
  } catch (error) {
    failure = error;
    if (registryApplied) {
      try {
        const undone = await runner('reg', ['import', paths.undoRegistryPath]);
        if (!undone.ok) throw new Error('the registry did not take the old file back');
        putPinnedShortcutsBack(paths.undoShortcutsDir, paths.pinnedDir, shortcuts, fsModule);
      } catch (undoError) {
        failure = new Error(
          `${error.message} The previous layout could not be put back: ${undoError.message}`,
          { cause: error }
        );
      }
    }
  }

  // A failed import left the taskbar as it was. Restarting Explorer then tears
  // the desktop down for nothing and makes the failure look like a success.
  if (failure) throw failure;
  if (restartShell) {
    const restarted = await restartExplorer(runner);
    explorerRestarted = restarted.ok;
    explorerRestartError = restarted.reason;
  }

  return {
    ...readTaskbarLayout({ userDataPath, appDataPath, fsModule }),
    restoredShortcuts: shortcuts.length,
    explorerRestarted,
    explorerRestartError,
    undoAvailable: true,
  };
}

module.exports = {
  BACKUP_DIR_NAME,
  MANIFEST_FILE_NAME,
  REGISTRY_FILE_NAME,
  SHORTCUTS_DIR_NAME,
  STATE_VERSION,
  TASKBAND_KEY,
  UNDO_DIR_NAME,
  backupTaskbarLayout,
  captureLayout,
  inspectLayoutDirectory,
  isSafeShortcutName,
  listShortcutFiles,
  readTaskbarLayout,
  restoreTaskbarLayout,
  taskbarLayoutPaths,
};
