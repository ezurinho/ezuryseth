'use strict';

// Read-only logon task check. It reads the scheduled task files in
// Windows\System32\Tasks and lists the non-Microsoft tasks that run at logon
// or boot. Task Manager startup apps do not show these tasks. Nothing is
// written, no shell is opened and no network call is made.

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_TIME_BUDGET_MS = 2500;
const DEFAULT_MAX_FILES = 1200;
const MAX_DEPTH = 6;
const MAX_ROWS = 80;
const MAX_COMMAND_LINE = 160;

function defaultTasksDir() {
  const root = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
  return path.join(root, 'System32', 'Tasks');
}

function decodeTaskXml(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || '');
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.slice(2).toString('utf16le');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.slice(2));
    swapped.swap16();
    return swapped.toString('utf16le');
  }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.slice(3).toString('utf8');
  return buf.toString('utf8');
}

function decodeXml(value) {
  return String(value || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function blockText(xml, tag) {
  const match = String(xml || '').match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? match[1] : '';
}

function tagText(xml, tag) {
  return cleanText(decodeXml(blockText(xml, tag)));
}

function triggerBlocks(xml, tag) {
  const blocks = [];
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'gi');
  let match;
  while ((match = re.exec(xml))) blocks.push(match[1]);
  return blocks;
}

function triggerEnabled(block) {
  const enabled = tagText(block, 'Enabled');
  return !/^false$/i.test(enabled);
}

function triggerState(xml, tag) {
  const blocks = triggerBlocks(xml, tag);
  if (blocks.length) return blocks.some(triggerEnabled);
  return new RegExp(`<${tag}(?:\\s[^>]*)?\\/>`, 'i').test(xml);
}

function taskEnabled(xml) {
  const settings = blockText(xml, 'Settings');
  return !/^false$/i.test(tagText(settings, 'Enabled'));
}

function taskHidden(xml) {
  const settings = blockText(xml, 'Settings');
  return /^true$/i.test(tagText(settings, 'Hidden'));
}

function truncate(value, limit) {
  const text = cleanText(value);
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 1).trimEnd()}…`;
}

function actionInfo(xml) {
  const actions = blockText(xml, 'Actions');
  const commands = [];
  const execRe = /<Exec(?:\s[^>]*)?>([\s\S]*?)<\/Exec>/gi;
  let match;
  while ((match = execRe.exec(actions))) {
    const command = tagText(match[1], 'Command');
    const args = tagText(match[1], 'Arguments');
    const line = cleanText(`${command}${args ? ` ${args}` : ''}`);
    if (line) commands.push(line);
  }
  if (commands.length) {
    const extra = commands.length > 1 ? ` (+${commands.length - 1} more)` : '';
    return { action: 'exec', commandLine: truncate(`${commands[0]}${extra}`, MAX_COMMAND_LINE) };
  }
  if (/<ComHandler(?:\s[^>]*)?>/i.test(actions)) return { action: 'com', commandLine: 'COM handler' };
  return { action: 'none', commandLine: 'no command' };
}

function parseTaskXml(xml, relativePath = '') {
  const text = String(xml || '');
  if (!/<Task(?:\s|>)/i.test(text)) return null;
  const logon = triggerState(text, 'LogonTrigger');
  const boot = triggerState(text, 'BootTrigger');
  if (!logon && !boot) return null;
  const registration = blockText(text, 'RegistrationInfo');
  const uri = tagText(registration, 'URI');
  const rel = String(relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const fallback = rel ? `\\${rel.split('/').join('\\')}` : '';
  const taskPath = uri || fallback;
  if (!taskPath) return null;
  const builtIn = /^\\?microsoft(\\|\/)/i.test(taskPath) || /^microsoft(\\|\/)/i.test(rel);
  const trigger = logon && boot ? 'both' : logon ? 'logon' : 'boot';
  const action = actionInfo(text);
  return {
    path: taskPath,
    builtIn,
    trigger,
    triggerLabel: trigger === 'both' ? 'at logon and boot' : trigger === 'logon' ? 'at logon' : 'at boot',
    enabled: taskEnabled(text),
    hidden: taskHidden(text),
    action: action.action,
    commandLine: action.commandLine,
  };
}

function logonSummary(model) {
  const total = model.rows.length;
  if (!total) return 'no third-party logon tasks found.';
  const parts = [`${total} logon ${total === 1 ? 'task' : 'tasks'}`, `${model.enabled} enabled`];
  if (model.disabled) parts.push(`${model.disabled} disabled`);
  if (model.hidden) parts.push(`${model.hidden} hidden`);
  return `${parts.join(' · ')}.`;
}

function logonDetail(model) {
  if (!model.scanned && !model.truncated) return 'no task files found.';
  const parts = [`read ${model.scanned} task ${model.scanned === 1 ? 'file' : 'files'}`];
  if (model.builtIn) parts.push(`${model.builtIn} built-in ${model.builtIn === 1 ? 'task' : 'tasks'} left out`);
  if (model.skipped) parts.push(`${model.skipped} could not be read`);
  if (model.truncated) parts.push('stopped at the scan limit');
  return `${parts.join(' · ')}.`;
}

function logonTasksText(model) {
  const lines = ['Ezuryseth logon tasks', logonSummary(model), logonDetail(model)];
  for (const row of model.rows) {
    const state = !row.enabled ? 'disabled' : row.hidden ? 'hidden' : 'enabled';
    lines.push(`${row.path} · ${row.triggerLabel} · ${state} · ${row.commandLine}`);
  }
  return lines.join('\n');
}

function emptyModel() {
  return {
    rows: [],
    total: 0,
    enabled: 0,
    disabled: 0,
    logon: 0,
    boot: 0,
    hidden: 0,
    builtIn: 0,
    scanned: 0,
    skipped: 0,
    truncated: false,
  };
}

function unreadableReport(startedAt) {
  const model = emptyModel();
  return {
    available: true,
    readable: false,
    ...model,
    durationMs: Date.now() - startedAt,
    summary: 'the task list could not be read.',
    detail: 'the Windows task folder could not be read.',
    text: 'Ezuryseth logon tasks\nthe task list could not be read.',
    tone: 'ok',
  };
}

async function readLogonTasks({
  tasksDir = defaultTasksDir(),
  timeBudgetMs = DEFAULT_TIME_BUDGET_MS,
  maxFiles = DEFAULT_MAX_FILES,
  fsImpl = fs,
} = {}) {
  const startedAt = Date.now();
  const deadline = startedAt + Math.max(100, Number(timeBudgetMs) || DEFAULT_TIME_BUDGET_MS);
  const fileCap = Math.max(1, Number(maxFiles) || DEFAULT_MAX_FILES);
  const rows = [];
  let builtIn = 0;
  let scanned = 0;
  let skipped = 0;
  let truncated = false;
  const stack = [{ dir: tasksDir, depth: 0 }];

  while (stack.length) {
    if (Date.now() >= deadline || scanned >= fileCap) {
      truncated = true;
      break;
    }
    const current = stack.pop();
    let entries;
    try {
      entries = await fsImpl.promises.readdir(current.dir, { withFileTypes: true });
    } catch {
      if (current.depth === 0) return unreadableReport(startedAt);
      skipped += 1;
      continue;
    }
    for (const entry of entries) {
      if (Date.now() >= deadline || scanned >= fileCap) {
        truncated = true;
        break;
      }
      if (entry.isSymbolicLink()) continue;
      const full = path.join(current.dir, entry.name);
      if (entry.isDirectory()) {
        if (current.depth < MAX_DEPTH) stack.push({ dir: full, depth: current.depth + 1 });
        continue;
      }
      if (!entry.isFile()) continue;
      scanned += 1;
      let buffer;
      try {
        buffer = await fsImpl.promises.readFile(full);
      } catch {
        skipped += 1;
        continue;
      }
      let parsed;
      try {
        parsed = parseTaskXml(decodeTaskXml(buffer), path.relative(tasksDir, full));
      } catch {
        skipped += 1;
        continue;
      }
      if (!parsed) continue;
      if (parsed.builtIn) {
        builtIn += 1;
        continue;
      }
      rows.push(parsed);
    }
  }

  rows.sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.path.localeCompare(b.path));
  if (rows.length > MAX_ROWS) {
    rows.length = MAX_ROWS;
    truncated = true;
  }
  const total = rows.length;
  const enabled = rows.filter((row) => row.enabled).length;
  const disabled = total - enabled;
  const logon = rows.filter((row) => row.trigger === 'logon' || row.trigger === 'both').length;
  const boot = rows.filter((row) => row.trigger === 'boot' || row.trigger === 'both').length;
  const hidden = rows.filter((row) => row.hidden && row.enabled).length;
  const model = {
    rows,
    total,
    enabled,
    disabled,
    logon,
    boot,
    hidden,
    builtIn,
    scanned,
    skipped,
    truncated,
  };
  return {
    available: true,
    readable: true,
    ...model,
    durationMs: Date.now() - startedAt,
    summary: logonSummary(model),
    detail: logonDetail(model),
    text: logonTasksText(model),
    tone: hidden > 0 ? 'warn' : 'ok',
  };
}

module.exports = {
  DEFAULT_TIME_BUDGET_MS,
  DEFAULT_MAX_FILES,
  MAX_DEPTH,
  MAX_ROWS,
  MAX_COMMAND_LINE,
  defaultTasksDir,
  decodeTaskXml,
  parseTaskXml,
  logonSummary,
  logonDetail,
  logonTasksText,
  readLogonTasks,
};
