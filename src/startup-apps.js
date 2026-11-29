'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');

const STATE_VERSION = 1;
const STATE_FILE_NAME = 'startup-apps.json';
const STARTUP_FILE_EXTENSIONS = Object.freeze(['.lnk', '.url', '.exe', '.bat', '.cmd', '.vbs']);

const RUN_KEYS = Object.freeze([
  {
    scope: 'user',
    label: 'User',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    requiresAdmin: false,
  },
  {
    scope: 'system',
    label: 'System',
    key: 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    requiresAdmin: true,
  },
  {
    scope: 'system32',
    label: 'System 32-bit',
    key: 'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run',
    requiresAdmin: true,
  },
]);

const BLOCKED_NAME_PATTERNS = [
  /securityhealth/i,
  /windowsdefender/i,
  /msmpeng/i,
  /ezuryseth/i,
  // Text input and audio must keep working even if a user clicks too fast.
  /^ctfmon$/i,
  /rtkauduservice/i,
  /syntpenh/i,
];

const BLOCKED_COMMAND_PATTERNS = [/ezuryseth/i, /securityhealth/i, /msmpeng/i];

const ALLOWED_TYPES = new Set(['REG_SZ', 'REG_EXPAND_SZ']);

/**
 * The Startup folders are not a registry mirror: a shortcut can be enabled
 * only because its file is there. The backup folder is therefore the source
 * of truth for a disabled folder entry, just like the saved registry value is
 * the source of truth for a disabled Run entry.
 */
function defaultStartupFolders() {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const programData = process.env.PROGRAMDATA || 'C:\\ProgramData';
  return [
    {
      scope: 'startup-user',
      label: 'Startup folder · user',
      dir: path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'),
      requiresAdmin: false,
    },
    {
      scope: 'startup-common',
      label: 'Startup folder · all users',
      dir: path.join(programData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'),
      requiresAdmin: true,
    },
  ];
}

function runProcess(command, args) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { windowsHide: true, timeout: 12000, maxBuffer: 2 * 1024 * 1024 },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          stdout: String(stdout || ''),
          stderr: String(stderr || '').trim(),
        });
      }
    );
  });
}

function runKeyFor(scope) {
  return RUN_KEYS.find((entry) => entry.scope === scope) || null;
}

function isSafeName(name) {
  if (typeof name !== 'string') return false;
  const trimmed = name.trim();
  if (!trimmed || trimmed !== name) return false;
  if (trimmed.length > 200) return false;
  if (/[\u0000-\u001f]/.test(trimmed)) return false;
  if (trimmed.startsWith('(')) return false;
  return true;
}

function isSafeStartupFileName(name) {
  if (!isSafeName(name)) return false;
  if (/[\\/:*?"<>|]/.test(name)) return false;
  if (name === '.' || name === '..') return false;
  if (path.win32.basename(name) !== name) return false;
  return true;
}

function isAllowedStartupFile(name) {
  return STARTUP_FILE_EXTENSIONS.includes(path.extname(name).toLowerCase());
}

function startupFolderFor(scope, startupFolders) {
  return startupFolders.find((entry) => entry.scope === scope) || null;
}

function startupBackupDirectory(statePath, scope) {
  return path.join(path.dirname(statePath), 'startup-disabled', scope);
}

function isBlockedName(name) {
  return BLOCKED_NAME_PATTERNS.some((pattern) => pattern.test(String(name || '')));
}

function isBlockedCommand(command) {
  return BLOCKED_COMMAND_PATTERNS.some((pattern) => pattern.test(String(command || '')));
}

/**
 * `reg query` prints three columns separated by runs of spaces. Names can
 * contain spaces, so match the type column from the right instead of
 * splitting on the first blank.
 */
function parseRunOutput(stdout) {
  const entries = [];
  const pattern = /^\s+(.+?)\s{2,}(REG_[A-Z0-9_]+)\s{2,}(.*)$/;
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const match = line.match(pattern);
    if (!match) continue;
    const name = match[1].trim();
    const type = match[2].toUpperCase();
    const data = match[3].trim();
    if (!name || name.startsWith('(')) continue;
    entries.push({ name, type, data });
  }
  return entries;
}

function stateFilePath(userDataDirectory, fileName = STATE_FILE_NAME) {
  return path.join(userDataDirectory, fileName);
}

function isValidEntry(entry) {
  return Boolean(
    entry &&
      typeof entry.scope === 'string' &&
      runKeyFor(entry.scope) &&
      isSafeName(entry.name) &&
      ALLOWED_TYPES.has(entry.type) &&
      typeof entry.data === 'string' &&
      typeof entry.disabledAt === 'string'
  );
}

function isValidState(value) {
  return Boolean(
    value &&
      value.version === STATE_VERSION &&
      Array.isArray(value.entries) &&
      value.entries.every(isValidEntry)
  );
}

function readStartupState(filePath) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return { version: STATE_VERSION, entries: [] };
    throw error;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('The saved startup backup is unreadable. Remove startup-apps.json and try again.');
  }
  if (!isValidState(parsed)) {
    throw new Error('The saved startup backup is invalid. Remove startup-apps.json and try again.');
  }
  return parsed;
}

function writeStartupState(filePath, state) {
  if (!isValidState(state)) throw new Error('Invalid startup backup state.');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(state, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(temporary, filePath);
}

async function queryRunValue(definition, name, runner) {
  const result = await runner('reg', ['query', definition.key, '/v', name]);
  if (!result.ok) return null;
  const parsed = parseRunOutput(result.stdout).find((entry) => entry.name === name);
  return parsed || null;
}

function publicEntry(definition, entry, disabled) {
  return {
    id: `registry:${definition.scope}:${entry.name}`,
    source: 'registry',
    scope: definition.scope,
    scopeLabel: definition.label,
    name: entry.name,
    command: entry.data,
    type: entry.type,
    disabled,
    requiresAdmin: definition.requiresAdmin,
  };
}

function publicFolderEntry(definition, name, disabled) {
  return {
    id: `folder:${definition.scope}:${name}`,
    source: 'folder',
    scope: definition.scope,
    scopeLabel: definition.label,
    name,
    command: path.join(definition.dir, name),
    type: 'FILE',
    disabled,
    requiresAdmin: definition.requiresAdmin,
  };
}

function readFolderEntries(definition, directory, disabled) {
  let entries;
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EACCES' || error.code === 'EPERM') return [];
    throw error;
  }

  return entries
    .filter((entry) => entry.isFile() || entry.isSymbolicLink())
    .map((entry) => entry.name)
    .filter(
      (name) =>
        isSafeStartupFileName(name) &&
        isAllowedStartupFile(name) &&
        !isBlockedName(name)
    )
    .map((name) => publicFolderEntry(definition, name, disabled));
}

function moveFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try {
    fs.renameSync(from, to);
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
    fs.copyFileSync(from, to);
    fs.unlinkSync(from);
  }
}

function isFileLike(file) {
  try {
    const stat = fs.lstatSync(file);
    return stat.isFile() || stat.isSymbolicLink();
  } catch {
    return false;
  }
}

async function listStartupApps({
  statePath,
  runner = runProcess,
  startupFolders = defaultStartupFolders(),
} = {}) {
  if (!statePath) throw new Error('Startup apps need a state path.');
  const state = readStartupState(statePath);
  const entries = [];

  for (const definition of RUN_KEYS) {
    const result = await runner('reg', ['query', definition.key]);
    if (!result.ok) continue;
    for (const item of parseRunOutput(result.stdout)) {
      if (!isSafeName(item.name)) continue;
      if (isBlockedName(item.name) || isBlockedCommand(item.data)) continue;
      if (entries.some((entry) => entry.scope === definition.scope && entry.name === item.name)) {
        continue;
      }
      entries.push(publicEntry(definition, item, false));
    }
  }

  for (const definition of startupFolders) {
    const active = readFolderEntries(definition, definition.dir, false);
    entries.push(...active);

    const activeNames = new Set(active.map((entry) => entry.name));
    const saved = readFolderEntries(
      definition,
      startupBackupDirectory(statePath, definition.scope),
      true
    );
    for (const entry of saved) {
      if (!activeNames.has(entry.name)) entries.push(entry);
    }
  }

  for (const saved of state.entries) {
    const definition = runKeyFor(saved.scope);
    if (!definition) continue;
    if (isBlockedName(saved.name) || isBlockedCommand(saved.data)) continue;
    if (entries.some((entry) => entry.scope === saved.scope && entry.name === saved.name)) {
      continue;
    }
    entries.push(publicEntry(definition, saved, true));
  }

  return entries.sort(
    (left, right) =>
      Number(left.disabled) - Number(right.disabled) ||
      left.scope.localeCompare(right.scope) ||
      left.name.localeCompare(right.name)
  );
}

async function setStartupFileEnabled({
  statePath,
  startupFolders,
  scope,
  name,
  enabled,
  isAdmin,
}) {
  const definition = startupFolderFor(scope, startupFolders);
  if (!definition) throw new Error('Unknown startup folder scope.');
  if (!isSafeStartupFileName(name)) throw new Error('That startup file name is not valid.');
  if (!isAllowedStartupFile(name)) throw new Error('That file type is not managed from the Startup folder.');
  if (isBlockedName(name)) {
    throw new Error('Windows security, text-input and audio entries cannot be changed here.');
  }
  if (definition.requiresAdmin && !isAdmin) {
    throw new Error(
      'Administrator rights are required to change all-users startup entries. Click Elevate and try again.'
    );
  }

  const active = path.join(definition.dir, name);
  const backup = path.join(startupBackupDirectory(statePath, scope), name);

  if (enabled) {
    if (!isFileLike(backup)) {
      throw new Error(`${name} is no longer in the Ezuryseth startup backup.`);
    }
    if (fs.existsSync(active)) {
      throw new Error(`${name} is already in the Startup folder.`);
    }
    moveFile(backup, active);
  } else {
    if (!isFileLike(active)) {
      throw new Error(`${name} is no longer in the Startup folder.`);
    }
    if (fs.existsSync(backup)) {
      throw new Error(`A saved copy of ${name} already exists.`);
    }
    moveFile(active, backup);
  }

  return listStartupApps({ statePath, startupFolders });
}

async function setStartupAppEnabled({
  statePath,
  startupFolders = defaultStartupFolders(),
  scope,
  name,
  enabled,
  isAdmin = false,
  runner = runProcess,
  now = () => new Date(),
} = {}) {
  if (!statePath) throw new Error('Startup apps need a state path.');
  if (startupFolderFor(scope, startupFolders)) {
    return setStartupFileEnabled({
      statePath,
      startupFolders,
      scope,
      name,
      enabled,
      isAdmin,
    });
  }
  const definition = runKeyFor(scope);
  if (!definition) throw new Error('Unknown startup scope.');
  if (!isSafeName(name)) throw new Error('That startup entry name is not valid.');
  if (isBlockedName(name)) {
    throw new Error('Windows security, text-input and audio entries cannot be changed here.');
  }
  if (definition.requiresAdmin && !isAdmin) {
    throw new Error(
      'Administrator rights are required to change system-wide startup entries. Click Elevate and try again.'
    );
  }

  const state = readStartupState(statePath);
  const index = state.entries.findIndex(
    (entry) => entry.scope === scope && entry.name === name
  );

  if (enabled) {
    if (index === -1) throw new Error('That app is not disabled by Ezuryseth.');
    const saved = state.entries[index];
    const restored = await runner('reg', [
      'add',
      definition.key,
      '/v',
      saved.name,
      '/t',
      saved.type,
      '/d',
      saved.data,
      '/f',
    ]);
    if (!restored.ok) {
      throw new Error(
        `Could not restore ${saved.name}. ${String(restored.stderr || '').split(/\r?\n/)[0]}`.trim()
      );
    }

    const next = {
      version: STATE_VERSION,
      entries: state.entries.filter((_, position) => position !== index),
    };
    try {
      writeStartupState(statePath, next);
    } catch (error) {
      await runner('reg', ['delete', definition.key, '/v', saved.name, '/f']).catch(() => {});
      throw error;
    }
    return listStartupApps({ statePath, runner, startupFolders });
  }

  const current = await queryRunValue(definition, name, runner);
  if (!current) throw new Error(`${name} is no longer in the startup list.`);
  if (!ALLOWED_TYPES.has(current.type)) {
    throw new Error(`${name} uses an unsupported registry type (${current.type}).`);
  }

  const savedEntry = {
    scope,
    name,
    type: current.type,
    data: current.data,
    disabledAt: now().toISOString(),
  };
  const next = {
    version: STATE_VERSION,
    entries: [
      ...state.entries.filter((entry) => !(entry.scope === scope && entry.name === name)),
      savedEntry,
    ],
  };
  writeStartupState(statePath, next);

  const removed = await runner('reg', ['delete', definition.key, '/v', name, '/f']);
  if (!removed.ok) {
    try {
      writeStartupState(statePath, state);
    } catch {
      // Keep the backup in place: a stale entry is safer than losing it.
    }
    throw new Error(`Could not disable ${name}. Windows returned ${removed.stderr || 'an error'}.`);
  }

  return listStartupApps({ statePath, runner, startupFolders });
}

module.exports = {
  STARTUP_FILE_EXTENSIONS,
  RUN_KEYS,
  STATE_FILE_NAME,
  STATE_VERSION,
  defaultStartupFolders,
  isAllowedStartupFile,
  isSafeName,
  isSafeStartupFileName,
  listStartupApps,
  parseRunOutput,
  readStartupState,
  setStartupFileEnabled,
  setStartupAppEnabled,
  stateFilePath,
  writeStartupState,
};
