'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  decodeTaskXml,
  parseTaskXml,
  readLogonTasks,
} = require('../src/logon-tasks');

function taskXml({
  uri = '',
  triggers = '<LogonTrigger><Enabled>true</Enabled></LogonTrigger>',
  enabled = true,
  hidden = false,
  actions = '<Exec><Command>C:\\App\\tool.exe</Command><Arguments>/run</Arguments></Exec>',
} = {}) {
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>${uri ? `<URI>${uri}</URI>` : ''}</RegistrationInfo>
  <Triggers>${triggers}</Triggers>
  <Settings><Enabled>${enabled}</Enabled><Hidden>${hidden}</Hidden></Settings>
  <Actions Context="Author">${actions}</Actions>
</Task>`;
}

function writeTask(root, rel, xml, encoding = 'utf8') {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  if (encoding === 'utf16le') {
    fs.writeFileSync(full, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml, 'utf16le')]));
  } else if (encoding === 'utf16be') {
    const body = Buffer.from(xml, 'utf16le');
    body.swap16();
    fs.writeFileSync(full, Buffer.concat([Buffer.from([0xfe, 0xff]), body]));
  } else if (encoding === 'utf8bom') {
    fs.writeFileSync(full, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(xml, 'utf8')]));
  } else {
    fs.writeFileSync(full, xml, 'utf8');
  }
}

function makeFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-logon-'));
  writeTask(root, 'Vendor/Updater', taskXml({
    uri: '\\Vendor\\Updater',
    actions: '<Exec><Command>C:\\Program Files\\Vendor\\updater.exe</Command><Arguments>/silent</Arguments></Exec>',
  }), 'utf16le');
  writeTask(root, 'Vendor/BootAgent', taskXml({
    uri: '\\Vendor\\BootAgent',
    triggers: '<BootTrigger><Enabled>true</Enabled></BootTrigger>',
    actions: '<Exec><Command>C:\\Program Files\\Vendor\\agent.exe</Command><Arguments>--boot</Arguments></Exec>',
  }));
  writeTask(root, 'Vendor/Both', taskXml({
    uri: '\\Vendor\\Both',
    triggers: '<LogonTrigger><Enabled>true</Enabled></LogonTrigger><BootTrigger><Enabled>true</Enabled></BootTrigger>',
    enabled: false,
    hidden: true,
    actions: '<ComHandler><ClassId>{00000000-0000-0000-0000-000000000000}</ClassId></ComHandler>',
  }));
  writeTask(root, 'Vendor/Hidden', taskXml({
    uri: '\\Vendor\\Hidden',
    hidden: true,
    actions: '<Exec><Command>wscript.exe</Command><Arguments>//B &quot;C:\\Vendor\\sync.vbs&quot;</Arguments></Exec>',
  }));
  writeTask(root, 'Vendor/NoUri', taskXml({
    actions: '<Exec><Command>C:\\Tools\\no-uri.exe</Command></Exec>',
  }));
  writeTask(root, 'Vendor/Quiet', taskXml({
    uri: '\\Vendor\\Quiet',
    triggers: '<LogonTrigger><Enabled>false</Enabled></LogonTrigger>',
  }));
  writeTask(root, 'Vendor/Daily', taskXml({
    uri: '\\Vendor\\Daily',
    triggers: '<CalendarTrigger><StartBoundary>2026-01-01T00:00:00</StartBoundary></CalendarTrigger>',
  }));
  writeTask(root, 'Vendor/Broken', 'not a task file');
  writeTask(root, 'Microsoft/Windows/UpdateOrchestrator/Reboot', taskXml({
    uri: '\\Microsoft\\Windows\\UpdateOrchestrator\\Reboot',
    triggers: '<BootTrigger><Enabled>true</Enabled></BootTrigger>',
  }));
  return root;
}

test('parseTaskXml reads the task path, trigger, state and command', () => {
  const xml = taskXml({
    uri: '\\Vendor\\Updater',
    actions: '<Exec><Command>C:\\Tools\\a&amp;b.exe</Command><Arguments>&quot;x y&quot; /q</Arguments></Exec>',
  });
  const row = parseTaskXml(xml, 'Vendor\\Updater');
  assert.equal(row.path, '\\Vendor\\Updater');
  assert.equal(row.builtIn, false);
  assert.equal(row.trigger, 'logon');
  assert.equal(row.triggerLabel, 'at logon');
  assert.equal(row.enabled, true);
  assert.equal(row.hidden, false);
  assert.equal(row.action, 'exec');
  assert.equal(row.commandLine, 'C:\\Tools\\a&b.exe "x y" /q');
});

test('parseTaskXml handles boot, both, disabled triggers, hidden tasks and COM handlers', () => {
  const boot = parseTaskXml(taskXml({ uri: '\\Vendor\\Boot', triggers: '<BootTrigger/>' }));
  assert.equal(boot.trigger, 'boot');
  assert.equal(boot.triggerLabel, 'at boot');

  const both = parseTaskXml(taskXml({
    uri: '\\Vendor\\Both',
    triggers: '<LogonTrigger/><BootTrigger><Enabled>true</Enabled></BootTrigger>',
    enabled: false,
    hidden: true,
    actions: '<ComHandler><ClassId>{1}</ClassId></ComHandler>',
  }));
  assert.equal(both.trigger, 'both');
  assert.equal(both.triggerLabel, 'at logon and boot');
  assert.equal(both.enabled, false);
  assert.equal(both.hidden, true);
  assert.equal(both.action, 'com');
  assert.equal(both.commandLine, 'COM handler');

  const quiet = parseTaskXml(taskXml({
    uri: '\\Vendor\\Quiet',
    triggers: '<LogonTrigger><Enabled>false</Enabled></LogonTrigger>',
  }));
  assert.equal(quiet, null);

  const daily = parseTaskXml(taskXml({
    uri: '\\Vendor\\Daily',
    triggers: '<CalendarTrigger><StartBoundary>2026-01-01T00:00:00</StartBoundary></CalendarTrigger>',
  }));
  assert.equal(daily, null);
});

test('parseTaskXml falls back to the file path, marks built-in tasks and keeps the first command', () => {
  const noUri = parseTaskXml(taskXml({
    actions: '<Exec><Command>C:\\Tools\\one.exe</Command></Exec><Exec><Command>C:\\Tools\\two.exe</Command></Exec>',
  }), 'Vendor\\NoUri');
  assert.equal(noUri.path, '\\Vendor\\NoUri');
  assert.equal(noUri.commandLine, 'C:\\Tools\\one.exe (+1 more)');

  const builtIn = parseTaskXml(taskXml({ uri: '\\Microsoft\\Windows\\UpdateOrchestrator\\Reboot' }), 'Microsoft\\Windows\\UpdateOrchestrator\\Reboot');
  assert.equal(builtIn.builtIn, true);

  const noCommand = parseTaskXml(taskXml({ uri: '\\Vendor\\Empty', actions: '' }));
  assert.equal(noCommand.action, 'none');
  assert.equal(noCommand.commandLine, 'no command');
});

test('decodeTaskXml reads UTF-16 LE, UTF-16 BE and UTF-8 with a BOM', () => {
  const xml = '<Task><RegistrationInfo><URI>\\Vendor\\X</URI></RegistrationInfo></Task>';
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml, 'utf16le')]);
  assert.match(decodeTaskXml(le), /\\Vendor\\X/);
  const body = Buffer.from(xml, 'utf16le');
  body.swap16();
  const be = Buffer.concat([Buffer.from([0xfe, 0xff]), body]);
  assert.match(decodeTaskXml(be), /\\Vendor\\X/);
  const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(xml, 'utf8')]);
  assert.match(decodeTaskXml(bom), /\\Vendor\\X/);
  assert.match(decodeTaskXml(Buffer.from(xml, 'utf8')), /\\Vendor\\X/);
});

test('the logon task scan lists third-party tasks, leaves out built-in tasks and sorts enabled first', async () => {
  const root = makeFixture();
  try {
    const result = await readLogonTasks({ tasksDir: root });
    assert.equal(result.available, true);
    assert.equal(result.readable, true);
    assert.equal(result.total, 5);
    assert.equal(result.enabled, 4);
    assert.equal(result.disabled, 1);
    assert.equal(result.logon, 4);
    assert.equal(result.boot, 2);
    assert.equal(result.hidden, 1);
    assert.equal(result.builtIn, 1);
    assert.equal(result.scanned, 9);
    assert.equal(result.skipped, 0);
    assert.equal(result.truncated, false);
    assert.equal(result.tone, 'warn');
    assert.equal(result.summary, '5 logon tasks · 4 enabled · 1 disabled · 1 hidden.');
    assert.equal(result.detail, 'read 9 task files · 1 built-in task left out.');
    assert.deepEqual(result.rows.map((row) => row.path), [
      '\\Vendor\\BootAgent',
      '\\Vendor\\Hidden',
      '\\Vendor\\NoUri',
      '\\Vendor\\Updater',
      '\\Vendor\\Both',
    ]);
    const hidden = result.rows.find((row) => row.path === '\\Vendor\\Hidden');
    assert.equal(hidden.commandLine, 'wscript.exe //B "C:\\Vendor\\sync.vbs"');
    const both = result.rows.find((row) => row.path === '\\Vendor\\Both');
    assert.equal(both.triggerLabel, 'at logon and boot');
    assert.equal(both.enabled, false);
    assert.equal(both.hidden, true);
    assert.equal(both.commandLine, 'COM handler');
    assert.match(result.text, /^Ezuryseth logon tasks\n5 logon tasks · 4 enabled · 1 disabled · 1 hidden\.\nread 9 task files · 1 built-in task left out\.\n/);
    assert.match(result.text, /\\Vendor\\Hidden · at logon · hidden · wscript\.exe \/\/B "C:\\Vendor\\sync\.vbs"/);
    assert.match(result.text, /\\Vendor\\Both · at logon and boot · disabled · COM handler/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a missing task folder reports that the list could not be read', async () => {
  const root = path.join(os.tmpdir(), `ezuryseth-logon-missing-${Date.now()}`);
  const result = await readLogonTasks({ tasksDir: root });
  assert.equal(result.readable, false);
  assert.equal(result.total, 0);
  assert.deepEqual(result.rows, []);
  assert.equal(result.summary, 'the task list could not be read.');
  assert.equal(result.detail, 'the Windows task folder could not be read.');
  assert.equal(result.text, 'Ezuryseth logon tasks\nthe task list could not be read.');
});

test('a task file that cannot be read is counted and named in the detail line', async () => {
  const root = makeFixture();
  try {
    const blocked = path.join(root, 'Vendor', 'Hidden');
    const fakeFs = {
      promises: {
        readdir: (...args) => fs.promises.readdir(...args),
        readFile: (file, ...rest) => {
          if (path.resolve(file) === path.resolve(blocked)) return Promise.reject(new Error('Access denied'));
          return fs.promises.readFile(file, ...rest);
        },
      },
    };
    const result = await readLogonTasks({ tasksDir: root, fsImpl: fakeFs });
    assert.equal(result.skipped, 1);
    assert.equal(result.total, 4);
    assert.match(result.detail, /1 could not be read/);
    assert.equal(result.rows.some((row) => row.path === '\\Vendor\\Hidden'), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the scan stops at the file cap and says so in the detail line', async () => {
  const root = makeFixture();
  try {
    const result = await readLogonTasks({ tasksDir: root, maxFiles: 1 });
    assert.equal(result.truncated, true);
    assert.equal(result.scanned, 1);
    assert.match(result.detail, /stopped at the scan limit/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
