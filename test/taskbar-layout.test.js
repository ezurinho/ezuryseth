'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  BACKUP_DIR_NAME,
  MANIFEST_FILE_NAME,
  REGISTRY_FILE_NAME,
  SHORTCUTS_DIR_NAME,
  UNDO_DIR_NAME,
  backupTaskbarLayout,
  readTaskbarLayout,
  restoreTaskbarLayout,
  taskbarLayoutPaths,
} = require('../src/taskbar-layout');

const sandboxes = [];

function sandbox(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ezuryseth-taskbar-${name}-`));
  sandboxes.push(dir);
  return dir;
}

function fixture(name = 'layout') {
  const root = sandbox(name);
  const appData = path.join(root, 'Roaming');
  const paths = taskbarLayoutPaths({ userDataPath: root, appDataPath: appData });
  fs.mkdirSync(paths.pinnedDir, { recursive: true });
  fs.writeFileSync(path.join(paths.pinnedDir, 'Brave.lnk'), 'brave-shortcut');
  fs.writeFileSync(path.join(paths.pinnedDir, 'Steam.lnk'), 'steam-shortcut');
  fs.writeFileSync(path.join(paths.pinnedDir, 'notes.txt'), 'not a shortcut');
  const commands = [];

  const runner = async (command, args) => {
    commands.push([command, ...args]);
    if (command === 'reg' && args[0] === 'export') {
      fs.writeFileSync(
        args[2],
        'Windows Registry Editor Version 5.00\r\n\r\n[HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Taskband]\r\n"Favorites"=hex:01,02,03\r\n'
      );
      return { ok: true, stdout: '', stderr: '' };
    }
    if (command === 'reg' && args[0] === 'import') {
      return { ok: true, stdout: '', stderr: '' };
    }
    if (command === 'powershell.exe') {
      return { ok: true, stdout: '', stderr: '' };
    }
    return { ok: false, stdout: '', stderr: `unexpected command: ${command}` };
  };

  return { root, appData, paths, runner, commands };
}

test.after(() => {
  for (const directory of sandboxes) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('saves pinned shortcuts and the Taskband blob, and restores them', async () => {
  const { root, appData, paths, runner, commands } = fixture('roundtrip');
  const createdAt = new Date('2026-11-29T12:00:00.000Z');
  const backedUp = await backupTaskbarLayout({
    userDataPath: root,
    appDataPath: appData,
    runner,
    now: () => createdAt,
  });

  assert.equal(backedUp.available, true);
  assert.equal(backedUp.createdAt, createdAt.toISOString());
  assert.equal(backedUp.shortcutCount, 2);
  assert.deepEqual(backedUp.shortcuts, ['Brave.lnk', 'Steam.lnk']);
  assert.equal(backedUp.undoAvailable, false);
  assert.ok(fs.existsSync(path.join(paths.backupDir, REGISTRY_FILE_NAME)));
  assert.ok(fs.existsSync(path.join(paths.backupDir, SHORTCUTS_DIR_NAME, 'Brave.lnk')));
  assert.ok(!fs.existsSync(path.join(paths.backupDir, SHORTCUTS_DIR_NAME, 'notes.txt')));
  assert.ok(
    commands.some(
      ([command, ...args]) =>
        command === 'reg' && args[0] === 'export' && args[1] === 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Taskband'
    )
  );

  fs.rmSync(path.join(paths.pinnedDir, 'Brave.lnk'));
  fs.writeFileSync(path.join(paths.pinnedDir, 'Extra.lnk'), 'extra-shortcut');

  const restored = await restoreTaskbarLayout({
    userDataPath: root,
    appDataPath: appData,
    runner,
    restartExplorer: false,
    now: () => new Date('2026-11-29T12:01:00.000Z'),
  });

  assert.equal(restored.restoredShortcuts, 2);
  assert.equal(restored.explorerRestarted, false);
  assert.equal(restored.undoAvailable, true);
  assert.equal(fs.readFileSync(path.join(paths.pinnedDir, 'Brave.lnk'), 'utf8'), 'brave-shortcut');
  assert.equal(fs.readFileSync(path.join(paths.pinnedDir, 'Steam.lnk'), 'utf8'), 'steam-shortcut');
  assert.ok(fs.existsSync(path.join(paths.pinnedDir, 'Extra.lnk')));
  assert.ok(fs.existsSync(path.join(paths.undoDir, MANIFEST_FILE_NAME)));
  assert.ok(
    commands.some(([command, ...args]) => command === 'reg' && args[0] === 'import')
  );
});

test('restarts explorer only when requested', async () => {
  const { root, appData, runner, commands } = fixture('explorer');
  await backupTaskbarLayout({ userDataPath: root, appDataPath: appData, runner });

  const restored = await restoreTaskbarLayout({
    userDataPath: root,
    appDataPath: appData,
    runner,
    restartExplorer: true,
  });

  assert.equal(restored.explorerRestarted, true);
  const powershell = commands.find(([command]) => command === 'powershell.exe');
  assert.ok(powershell);
  assert.match(powershell.join(' '), /Stop-Process -Name explorer/);
  assert.match(powershell.join(' '), /Start-Process explorer\.exe/);
});

test('names why explorer did not restart without failing the restore', async () => {
  const { root, appData, runner } = fixture('explorer-error');
  await backupTaskbarLayout({ userDataPath: root, appDataPath: appData, runner });
  const failingShell = async (command, args) => (command === 'powershell.exe'
    ? { ok: false, stdout: '', stderr: 'Access is denied.' }
    : runner(command, args));

  const restored = await restoreTaskbarLayout({
    userDataPath: root,
    appDataPath: appData,
    runner: failingShell,
    restartExplorer: true,
  });

  // The shortcuts and the registry were restored; only the shell restart failed.
  assert.equal(restored.restoredShortcuts, 2);
  assert.equal(restored.explorerRestarted, false);
  assert.match(restored.explorerRestartError, /Access is denied/);
});

test('a failed registry import does not restart explorer', async () => {
  const { root, appData, paths, runner } = fixture('restore-failure');
  await backupTaskbarLayout({ userDataPath: root, appDataPath: appData, runner });
  // The restore used to copy the pinned files before the import, so a refused
  // import changed the pins even though it reported failure.
  fs.rmSync(path.join(paths.pinnedDir, 'Brave.lnk'));
  const commands = [];
  const failingImport = async (command, args) => {
    if (command === 'reg' && args[0] === 'import') {
      return { ok: false, stdout: '', stderr: 'access denied' };
    }
    commands.push([command, ...args]);
    return runner(command, args);
  };

  await assert.rejects(
    () => restoreTaskbarLayout({
      userDataPath: root,
      appDataPath: appData,
      runner: failingImport,
      restartExplorer: true,
    }),
    /access denied/
  );
  assert.equal(
    commands.some(([command]) => command === 'powershell.exe'),
    false,
    'the desktop must not restart when the layout was not restored'
  );
  assert.equal(
    fs.existsSync(path.join(paths.pinnedDir, 'Brave.lnk')),
    false,
    'a failed import must not touch the pinned files'
  );
});

test('does not restore if the backup is missing and keeps the previous one if a new one fails', async () => {
  const { root, appData, paths, runner } = fixture('failure');
  await assert.rejects(
    () =>
      restoreTaskbarLayout({
        userDataPath: root,
        appDataPath: appData,
        runner,
        restartExplorer: false,
      }),
    /No taskbar layout backup/
  );

  const first = await backupTaskbarLayout({ userDataPath: root, appDataPath: appData, runner });
  const failingRunner = async () => ({ ok: false, stdout: '', stderr: 'access denied' });
  await assert.rejects(
    () => backupTaskbarLayout({ userDataPath: root, appDataPath: appData, runner: failingRunner }),
    /could not read the windows taskbar layout/i
  );

  const after = readTaskbarLayout({ userDataPath: root, appDataPath: appData });
  assert.equal(after.available, true);
  assert.equal(after.createdAt, first.createdAt);
  assert.ok(fs.existsSync(path.join(paths.backupDir, REGISTRY_FILE_NAME)));
});

test('marks an unreadable manifest as corrupt', async () => {
  const { root, appData, paths } = fixture('corrupt');
  fs.mkdirSync(paths.backupDir, { recursive: true });
  fs.writeFileSync(path.join(paths.backupDir, MANIFEST_FILE_NAME), '{not json');
  const state = readTaskbarLayout({ userDataPath: root, appDataPath: appData });
  assert.equal(state.available, false);
  assert.equal(state.corrupt, true);
  assert.match(state.reason, /unreadable/i);
  assert.equal(state.undoAvailable, false);
});

test('the copy name and public status do not expose other user files', async () => {
  const { root, appData, paths } = fixture('names');
  assert.equal(paths.backupDir, path.join(root, BACKUP_DIR_NAME));
  assert.equal(paths.undoDir, path.join(root, UNDO_DIR_NAME));
  assert.ok(fs.existsSync(path.join(paths.pinnedDir, 'notes.txt')));
  const state = readTaskbarLayout({ userDataPath: root, appDataPath: appData });
  assert.equal(state.available, false);
  assert.equal(state.shortcutCount, undefined);
});
