'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  REAGENT_PATH,
  ZERO_GUID,
  REPAIR_STEPS,
  RECOVERY_STEP,
  tagAttrs,
  parseReagentXml,
  buildRepairReport,
  repairText,
  readRecoveryRepair,
} = require('../src/recovery-repair');

const ENABLED_XML = `<?xml version='1.0' encoding='utf-8'?>
<WindowsRE version="2.0">
  <WinreBCD id="{b9d40dde-90ca-11f1-b93c-9ddae634a166}"/>
  <WinreLocation path="\\Recovery\\WindowsRE" id="0" offset="999209041920" guid="{224f4ca9-f6bb-4e6e-b3cc-31c02dcbebec}"/>
  <ImageLocation path="" id="0" offset="0" guid="{00000000-0000-0000-0000-000000000000}"/>
  <InstallState state="1"/>
  <WinREStaged state="0"/>
  <ScheduledOperation state="5"/>
</WindowsRE>`;

const DISABLED_XML = `<?xml version='1.0' encoding='utf-8'?>
<WindowsRE version="2.0">
  <WinreBCD id="{00000000-0000-0000-0000-000000000000}"/>
  <WinreLocation path="" id="0" offset="0" guid="{00000000-0000-0000-0000-000000000000}"/>
  <ImageLocation path="" id="0" offset="0" guid="{00000000-0000-0000-0000-000000000000}"/>
  <InstallState state="0"/>
  <WinREStaged state="0"/>
  <ScheduledOperation state="4"/>
</WindowsRE>`;

test('tagAttrs reads the attributes of a tag in any order', () => {
  const attrs = tagAttrs('<WinreLocation id="0" path="\\Recovery\\WindowsRE"/>', 'WinreLocation');
  assert.equal(attrs.id, '0');
  assert.equal(attrs.path, '\\Recovery\\WindowsRE');
  assert.equal(tagAttrs('<WindowsRE version="2.0">', 'WinreBCD'), null);
});

test('parseReagentXml reads the enabled and disabled ReAgent.xml states', () => {
  const on = parseReagentXml(ENABLED_XML);
  assert.equal(on.state, 'on');
  assert.equal(on.installState, 1);
  assert.equal(on.bcdId, '{b9d40dde-90ca-11f1-b93c-9ddae634a166}');
  assert.equal(on.locationPath, '\\Recovery\\WindowsRE');

  const off = parseReagentXml(DISABLED_XML);
  assert.equal(off.state, 'off');
  assert.equal(off.installState, 0);
  assert.equal(off.bcdId, ZERO_GUID);
  assert.equal(off.locationPath, '');

  const bom = parseReagentXml(`\uFEFF${ENABLED_XML}`);
  assert.equal(bom.state, 'on');
});

test('parseReagentXml returns null for text that is not a ReAgent file', () => {
  assert.equal(parseReagentXml(''), null);
  assert.equal(parseReagentXml('not xml at all'), null);
  assert.equal(parseReagentXml('<WindowsRE version="2.0"></WindowsRE>'), null);
  assert.equal(parseReagentXml(null), null);
});

test('parseReagentXml keeps a zero bcd or an empty path as off', () => {
  const zeroBcd = ENABLED_XML.replace('{b9d40dde-90ca-11f1-b93c-9ddae634a166}', ZERO_GUID);
  assert.equal(parseReagentXml(zeroBcd).state, 'off');
  const emptyPath = ENABLED_XML.replace('path="\\Recovery\\WindowsRE"', 'path=""');
  assert.equal(parseReagentXml(emptyPath).state, 'off');
  const noInstall = ENABLED_XML.replace('  <InstallState state="1"/>\n', '');
  assert.equal(parseReagentXml(noInstall).state, 'on');
});

test('the on report lists the four repair steps in order with plain copy text', () => {
  const report = buildRepairReport('on');
  assert.equal(report.state, 'on');
  assert.equal(report.stateText, 'on');
  assert.equal(report.tone, 'ok');
  assert.equal(report.recoveryStep, false);
  assert.equal(report.stepCount, 4);
  assert.deepEqual(report.rows.map((row) => row.id), ['dism', 'sfc', 'chkdsk-scan', 'chkdsk-full']);
  assert.deepEqual(report.rows.map((row) => row.command), [
    'DISM /Online /Cleanup-Image /RestoreHealth',
    'sfc /scannow',
    'chkdsk C: /scan',
    'chkdsk C: /f /r',
  ]);
  assert.ok(report.rows.every((row) => row.recovery === false));
  assert.equal(report.summary, 'recovery environment is on · windows reset and repair tools are ready.');
  assert.equal(report.detail, 'read from ReAgent.xml · read-only. nothing is changed.');
  assert.equal(report.text, [
    'Ezuryseth recovery and repair',
    'recovery environment is on · windows reset and repair tools are ready.',
    'read from ReAgent.xml · read-only. nothing is changed.',
    'run these in an admin command prompt:',
    '1. rebuild the windows repair source',
    '   DISM /Online /Cleanup-Image /RestoreHealth',
    '   open an admin command prompt, then run this first. needs internet. takes 5 to 15 minutes.',
    '2. scan and fix windows files',
    '   sfc /scannow',
    '   run this after DISM. takes 5 to 10 minutes.',
    '3. check the disk while windows runs',
    '   chkdsk C: /scan',
    '   a quick disk check while windows runs. no restart needed.',
    '4. fix disk errors on the next start',
    '   chkdsk C: /f /r',
    '   use it if the disk check finds errors. windows asks to run it at the next start.',
  ].join('\n'));
});

test('the off report adds the reagentc step first and turns amber', () => {
  const report = buildRepairReport('off');
  assert.equal(report.state, 'off');
  assert.equal(report.stateText, 'off');
  assert.equal(report.tone, 'warn');
  assert.equal(report.recoveryStep, true);
  assert.equal(report.rows.length, 5);
  assert.equal(report.rows[0].id, 'reagentc');
  assert.equal(report.rows[0].recovery, true);
  assert.equal(report.rows[0].command, RECOVERY_STEP.command);
  assert.equal(report.rows[0].command, 'reagentc /enable');
  assert.equal(report.summary, 'recovery environment is off · windows reset and repair tools may not work.');
  assert.equal(report.detail, 'read from ReAgent.xml · read-only. nothing is changed.');
  const lines = report.text.split('\n');
  assert.equal(lines[0], 'Ezuryseth recovery and repair');
  assert.equal(lines[1], 'recovery environment is off · windows reset and repair tools may not work.');
  assert.equal(lines[3], 'turn the recovery environment back on first: reagentc /enable');
  assert.equal(lines[4], 'run it in an admin command prompt. if it fails, the recovery image may be missing.');
  assert.equal(lines[5], 'run these in an admin command prompt:');
  assert.equal(lines[6], '1. rebuild the windows repair source');
  assert.equal(lines.at(-1), '   use it if the disk check finds errors. windows asks to run it at the next start.');
});

test('a missing or unreadable recovery file keeps the steps and stays honest', () => {
  const missing = buildRepairReport('missing');
  assert.equal(missing.state, 'missing');
  assert.equal(missing.stateText, 'not found');
  assert.equal(missing.tone, 'warn');
  assert.equal(missing.recoveryStep, true);
  assert.equal(missing.rows.length, 5);
  assert.equal(missing.summary, 'recovery environment was not found on this PC.');
  assert.equal(missing.detail, 'ReAgent.xml was not found · read-only. nothing is changed.');

  const unknown = buildRepairReport('unknown');
  assert.equal(unknown.state, 'unknown');
  assert.equal(unknown.stateText, 'unknown');
  assert.equal(unknown.tone, 'ok');
  assert.equal(unknown.recoveryStep, false);
  assert.equal(unknown.rows.length, 4);
  assert.equal(unknown.summary, 'the recovery environment state could not be read.');
  assert.equal(unknown.detail, 'ReAgent.xml could not be read · read-only. nothing is changed.');
  assert.equal(unknown.text, repairText(unknown));
});

test('every repair step has a title, a command and a plain note', () => {
  assert.equal(REPAIR_STEPS.length, 4);
  for (const step of REPAIR_STEPS) {
    assert.ok(step.id);
    assert.ok(step.title.length > 5);
    assert.ok(step.command.length > 5);
    assert.ok(step.note.length > 5);
  }
});

test('readRecoveryRepair reads ReAgent.xml, handles a missing file and a read error, and is off Windows', async () => {
  const on = await readRecoveryRepair({
    platform: 'win32',
    readFile: async (file) => {
      assert.equal(file, REAGENT_PATH);
      return ENABLED_XML;
    },
  });
  assert.equal(on.available, true);
  assert.equal(on.readable, true);
  assert.equal(on.state, 'on');
  assert.equal(on.rows.length, 4);
  assert.equal(on.summary, 'recovery environment is on · windows reset and repair tools are ready.');

  const off = await readRecoveryRepair({ platform: 'win32', readFile: async () => DISABLED_XML });
  assert.equal(off.state, 'off');
  assert.equal(off.tone, 'warn');
  assert.equal(off.rows.length, 5);

  const missing = await readRecoveryRepair({
    platform: 'win32',
    readFile: async () => {
      const error = new Error('not found');
      error.code = 'ENOENT';
      throw error;
    },
  });
  assert.equal(missing.state, 'missing');
  assert.equal(missing.rows.length, 5);

  const denied = await readRecoveryRepair({
    platform: 'win32',
    readFile: async () => {
      const error = new Error('access denied');
      error.code = 'EACCES';
      throw error;
    },
  });
  assert.equal(denied.state, 'unknown');
  assert.equal(denied.rows.length, 4);

  const garbled = await readRecoveryRepair({ platform: 'win32', readFile: async () => '<html>not xml</html>' });
  assert.equal(garbled.state, 'unknown');

  const other = await readRecoveryRepair({ platform: 'linux', readFile: async () => ENABLED_XML });
  assert.equal(other.available, false);
  assert.equal(other.readable, false);
  assert.equal(other.summary, 'Not available on this system.');
  assert.equal(other.text, '');
  assert.deepEqual(other.rows, []);
});
