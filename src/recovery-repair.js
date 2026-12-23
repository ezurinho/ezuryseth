'use strict';

// Read-only recovery and repair check. It reads the Windows Recovery
// Environment state from ReAgent.xml and lists the standard Windows repair
// steps so they can be copied. Nothing is run, changed or installed, and no
// admin rights are needed.

const fs = require('node:fs');

const REAGENT_PATH = 'C:\\Windows\\System32\\Recovery\\ReAgent.xml';
const ZERO_GUID = '{00000000-0000-0000-0000-000000000000}';

const REPAIR_STEPS = Object.freeze([
  Object.freeze({
    id: 'dism',
    title: 'rebuild the windows repair source',
    command: 'DISM /Online /Cleanup-Image /RestoreHealth',
    note: 'open an admin command prompt, then run this first. needs internet. takes 5 to 15 minutes.',
  }),
  Object.freeze({
    id: 'sfc',
    title: 'scan and fix windows files',
    command: 'sfc /scannow',
    note: 'run this after DISM. takes 5 to 10 minutes.',
  }),
  Object.freeze({
    id: 'chkdsk-scan',
    title: 'check the disk while windows runs',
    command: 'chkdsk C: /scan',
    note: 'a quick disk check while windows runs. no restart needed.',
  }),
  Object.freeze({
    id: 'chkdsk-full',
    title: 'fix disk errors on the next start',
    command: 'chkdsk C: /f /r',
    note: 'use it if the disk check finds errors. windows asks to run it at the next start.',
  }),
]);

const RECOVERY_STEP = Object.freeze({
  id: 'reagentc',
  title: 'turn the recovery environment back on',
  command: 'reagentc /enable',
  note: 'run it in an admin command prompt. if it fails, the recovery image may be missing.',
});

function tagAttrs(xml, tag) {
  const match = String(xml || '').match(new RegExp(`<${tag}\\b([^>]*)>`, 'i'));
  if (!match) return null;
  const attrs = {};
  for (const pair of match[1].matchAll(/([A-Za-z0-9_]+)="([^"]*)"/g)) attrs[pair[1]] = pair[2];
  return attrs;
}

function parseReagentXml(text) {
  const xml = String(text || '').replace(/^\uFEFF/, '');
  if (!/<WindowsRE\b/i.test(xml)) return null;
  const install = tagAttrs(xml, 'InstallState');
  const bcd = tagAttrs(xml, 'WinreBCD');
  const location = tagAttrs(xml, 'WinreLocation');
  if (!install && !bcd && !location) return null;
  const installState = install && /^\d+$/.test(String(install.state || '')) ? Number(install.state) : null;
  const bcdId = bcd && typeof bcd.id === 'string' ? bcd.id.trim() : '';
  const locationPath = location && typeof location.path === 'string' ? location.path.trim() : '';
  const hasBcd = Boolean(bcdId) && bcdId.toLowerCase() !== ZERO_GUID;
  const hasPath = Boolean(locationPath);
  const enabled = hasBcd && hasPath && (installState === 1 || installState === null);
  return {
    state: enabled ? 'on' : 'off',
    installState,
    bcdId,
    locationPath,
  };
}

function repairStateInfo(state) {
  if (state === 'on') {
    return {
      state: 'on',
      stateText: 'on',
      summary: 'recovery environment is on · windows reset and repair tools are ready.',
      detail: 'read from ReAgent.xml · read-only. nothing is changed.',
      tone: 'ok',
    };
  }
  if (state === 'off') {
    return {
      state: 'off',
      stateText: 'off',
      summary: 'recovery environment is off · windows reset and repair tools may not work.',
      detail: 'read from ReAgent.xml · read-only. nothing is changed.',
      tone: 'warn',
    };
  }
  if (state === 'missing') {
    return {
      state: 'missing',
      stateText: 'not found',
      summary: 'recovery environment was not found on this PC.',
      detail: 'ReAgent.xml was not found · read-only. nothing is changed.',
      tone: 'warn',
    };
  }
  return {
    state: 'unknown',
    stateText: 'unknown',
    summary: 'the recovery environment state could not be read.',
    detail: 'ReAgent.xml could not be read · read-only. nothing is changed.',
    tone: 'ok',
  };
}

function repairText(report) {
  const lines = ['Ezuryseth recovery and repair', report.summary, report.detail];
  if (report.recoveryStep) {
    lines.push(`turn the recovery environment back on first: ${RECOVERY_STEP.command}`);
    lines.push(RECOVERY_STEP.note);
  }
  lines.push('run these in an admin command prompt:');
  let step = 0;
  for (const row of report.rows) {
    if (row.recovery) continue;
    step += 1;
    lines.push(`${step}. ${row.title}`);
    lines.push(`   ${row.command}`);
    lines.push(`   ${row.note}`);
  }
  return lines.join('\n');
}

function buildRepairReport(state) {
  const info = repairStateInfo(state);
  const recoveryStep = info.state === 'off' || info.state === 'missing';
  const rows = [];
  if (recoveryStep) rows.push({ ...RECOVERY_STEP, recovery: true });
  for (const step of REPAIR_STEPS) rows.push({ ...step, recovery: false });
  const report = {
    state: info.state,
    stateText: info.stateText,
    tone: info.tone,
    rows,
    stepCount: REPAIR_STEPS.length,
    recoveryStep,
    summary: info.summary,
    detail: info.detail,
  };
  report.text = repairText(report);
  return report;
}

async function readRecoveryRepair({
  platform = process.platform,
  readFile = (file) => fs.promises.readFile(file, 'utf8'),
} = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      state: 'unknown',
      stateText: 'unknown',
      tone: 'ok',
      rows: [],
      stepCount: REPAIR_STEPS.length,
      recoveryStep: false,
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
    };
  }
  let xml;
  try {
    xml = await readFile(REAGENT_PATH);
  } catch (error) {
    const code = error && error.code;
    const nextState = code === 'ENOENT' || code === 'ENOTDIR' ? 'missing' : 'unknown';
    return { available: true, readable: true, ...buildRepairReport(nextState) };
  }
  const parsed = parseReagentXml(xml);
  return { available: true, readable: true, ...buildRepairReport(parsed ? parsed.state : 'unknown') };
}

module.exports = {
  REAGENT_PATH,
  ZERO_GUID,
  REPAIR_STEPS,
  RECOVERY_STEP,
  tagAttrs,
  parseReagentXml,
  buildRepairReport,
  repairText,
  readRecoveryRepair,
};
