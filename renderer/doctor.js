'use strict';

/* exported downloadDoctorJson, downloadDoctorHtml, clearSetupHistory, followNextStep, closeDoctor, copyDoctorReport, copyDoctorLine */

// Setup check: read-only report, history, HTML/JSON export and the next step
// strip. Split from app.js to keep the launch script smaller. This file loads
// after app.js and shares its global scope.

// Read-only setup check history. Local only, capped, no paths or machine names.
const SETUP_HISTORY_KEY = 'ezuryseth.setup.history.v1';
const SETUP_HISTORY_KEEP = 14;
const SETUP_HISTORY_BARS = 8;

function doctorReport(input) {
  const data = input || {};
  const version = data.version || 'Unknown';
  const releases = Array.isArray(data.releases) ? data.releases : [];
  const latest = releases.length ? String(releases[0].version || 'Unknown') : null;
  const newer = latest && compareVersions(latest, version) === 1;
  const missing = [];
  if (!data.version) missing.push('The app version is missing.');
  if (!latest) missing.push('The release list did not load. Click retry in Build history.');
  return {
    version,
    latest: latest || 'Unknown',
    update: newer ? `Build ${latest} is newer.` : latest ? 'This build is current.' : 'Could not check for a newer build.',
    browser: 'Connected. This window is open.',
    account: 'Not needed. This check reads local data.',
    missing: missing.length ? missing.join(' ') : 'No required data is missing.',
    error: data.error || 'No error recorded.',
    cause: data.errorCause || (data.error ? 'Read the error above, then retry the card it names.' : 'None.'),
    battery: data.battery || 'Not read yet. Open Capacity history and press Read report.',
    storageTrend: (() => {
      const trend = data.storageTrend;
      if (!trend || !trend.value) return 'Not read yet. Open Storage headroom.';
      return trend.detail ? `${trend.value}. ${trend.detail}` : String(trend.value);
    })(),
    lastPass: (() => {
      const receipt = data.lastPass;
      if (!receipt || !receipt.title || ['idle', 'running'].includes(receipt.state)) return 'No pass yet. Run Optimize PC.';
      return `${receipt.title}. ${receipt.big}. ${receipt.detail}`;
    })(),
    passWeek: (() => {
      const week = data.passWeek;
      if (!week || !week.passes) return 'No passes in the last 7 days.';
      return String(week.doctor || week.value || 'No passes in the last 7 days.');
    })(),
    reboot: (() => {
      const info = data.reboot;
      if (!info || typeof info !== 'object') return 'Not read yet. Open check my setup.';
      if (info.available === false) return 'Not available on this system.';
      const reasons = Array.isArray(info.reasons)
        ? info.reasons.filter((item) => typeof item === 'string' && item).slice(0, 4)
        : [];
      if (info.pending === true || reasons.length) {
        return `Restart pending: ${reasons.length ? reasons.join(', ') : 'Windows asked for a restart'}. Restart to apply.`;
      }
      return 'No restart pending.';
    })(),
    powerPlan: (() => {
      const info = data.powerPlan;
      if (!info || typeof info !== 'object') return 'Not read yet. Open check my setup.';
      if (info.available === false) return 'Not available on this system.';
      if (info.readable === false) return 'Could not read the active power plan.';
      return String(info.detail || 'Could not read the active power plan.');
    })(),
    startupApps: startupAppsSummary(data.startupApps),
    memory: (() => {
      const info = data.facts && data.facts.memory;
      if (!info || typeof info !== 'object') return 'Not read yet. Open check my setup.';
      if (info.available === false) return 'Not available on this system.';
      return String(info.detail || 'Could not read the memory headroom.');
    })(),
    uptime: (() => {
      const info = data.facts && data.facts.uptime;
      if (!info || typeof info !== 'object') return 'Not read yet. Open check my setup.';
      if (info.available === false) return 'Not available on this system.';
      return String(info.detail || 'Could not read the uptime.');
    })(),
    windows: (() => {
      const info = data.windowsVersion;
      if (!info || typeof info !== 'object') return 'Not read yet. Open check my setup.';
      if (info.available === false) return 'Not available on this system.';
      if (info.readable === false) return 'Could not read the Windows version.';
      return String(info.detail || 'Could not read the Windows version.');
    })(),
    driveHealth: (() => {
      const info = data.driveHealth;
      if (!info || typeof info !== 'object') return 'Not read yet. Open check my setup.';
      if (info.available === false) return 'Not available on this system.';
      if (info.readable === false) return 'Could not read the drive health.';
      return String(info.detail || 'Could not read the drive health.');
    })(),
  };
}

// Read-only digest of the existing startup entry list for the setup check.
// The list comes from the same probe Advanced uses; this never changes an entry.
function startupAppsSummary(list) {
  if (!Array.isArray(list)) return 'Not read yet. Open Advanced and press check startup apps.';
  if (!list.length) return 'No startup apps found.';
  const enabled = list.filter((entry) => entry && entry.disabled !== true).length;
  const disabled = list.length - enabled;
  if (enabled >= 12) {
    return `Many apps start with Windows: ${enabled} enabled, ${disabled} disabled. Review them in Advanced.`;
  }
  return `${enabled} enabled, ${disabled} disabled. Review them in Advanced.`;
}

function doctorRows(report) {
  const data = report || {};
  const update = String(data.update || 'Could not check for a newer build.');
  const battery = String(data.battery || 'Unknown');
  const storageTrend = String(data.storageTrend || 'Not read yet. Open Storage headroom.');
  const lastPass = String(data.lastPass || 'No pass yet. Run Optimize PC.');
  const passWeek = String(data.passWeek || 'No passes in the last 7 days.');
  const reboot = String(data.reboot || 'Not read yet. Open check my setup.');
  const powerPlan = String(data.powerPlan || 'Not read yet. Open check my setup.');
  const startupApps = String(data.startupApps || 'Not read yet. Open Advanced and press check startup apps.');
  const memory = String(data.memory || 'Not read yet. Open check my setup.');
  const uptime = String(data.uptime || 'Not read yet. Open check my setup.');
  const windows = String(data.windows || 'Not read yet. Open check my setup.');
  const driveHealth = String(data.driveHealth || 'Not read yet. Open check my setup.');
  const missing = String(data.missing || 'Unknown');
  const rawError = String(data.error || 'Unknown');
  const error = /^No error recorded\.?$/i.test(rawError)
    ? 'No error recorded.'
    : `${rawError} ${data.cause || ''}`.trim();
  return [
    { term: 'Installed build', value: data.version || 'Unknown', state: data.version && data.version !== 'Unknown' ? 'pass' : 'fail' },
    { term: 'Latest build', value: update, state: /is current/i.test(update) ? 'pass' : /is newer/i.test(update) ? 'warn' : 'fail' },
    { term: 'This window', value: data.browser || 'Unknown', state: /connected/i.test(String(data.browser || '')) ? 'pass' : 'fail' },
    { term: 'Account', value: data.account || 'Unknown', state: /not needed/i.test(String(data.account || '')) ? 'pass' : 'warn' },
    { term: 'Battery chart', value: battery, state: /daily readings/i.test(battery) ? 'pass' : /not read yet|one capacity reading/i.test(battery) ? 'warn' : 'fail' },
    { term: 'Storage trend', value: storageTrend, state: /full in about|trend is old/i.test(storageTrend) ? 'warn' : /need two|not read yet/i.test(storageTrend) ? 'info' : 'pass' },
    { term: 'Last pass', value: lastPass, state: /clean pass/i.test(lastPass) ? 'pass' : /no pass yet|running/i.test(lastPass) ? 'info' : 'warn' },
    { term: 'Pass week', value: passWeek, state: /freed in/i.test(passWeek) ? 'pass' : 'info' },
    { term: 'Pending restart', value: reboot, state: /^no restart pending/i.test(reboot) ? 'pass' : /^restart pending/i.test(reboot) ? 'warn' : 'info' },
    { term: 'Power plan', value: powerPlan, state: /^not read yet|^not available|^could not read/i.test(powerPlan) ? 'info' : /^power saver is/i.test(powerPlan) ? 'warn' : 'pass' },
    { term: 'Startup apps', value: startupApps, state: /^not read yet|^not available|^could not read/i.test(startupApps) ? 'info' : /^many apps/i.test(startupApps) ? 'warn' : 'pass' },
    { term: 'Memory', value: memory, state: /^not read yet|^not available|^could not read/i.test(memory) ? 'info' : /^low memory/i.test(memory) ? 'warn' : 'pass' },
    { term: 'Uptime', value: uptime, state: /^not read yet|^not available|^could not read/i.test(uptime) ? 'info' : /^windows has been up/i.test(uptime) ? 'warn' : 'pass' },
    { term: 'Windows build', value: windows, state: /^not read yet|^not available|^could not read|not in the release table/i.test(windows) ? 'info' : /reached end of|support ended/i.test(windows) ? 'warn' : /^windows 11/i.test(windows) ? 'pass' : 'info' },
    { term: 'Drive health', value: driveHealth, state: /^not read yet|^not available|^could not read|did not report/i.test(driveHealth) ? 'info' : /^healthy:/i.test(driveHealth) ? 'pass' : 'warn' },
    { term: 'Missing data', value: missing, state: /no required data/i.test(missing) ? 'pass' : 'fail' },
    { term: 'Last error', value: error, state: /no error recorded/i.test(error) ? 'pass' : 'fail' },
  ];
}

function doctorOverall(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const failed = list.filter((row) => row.state === 'fail').length;
  const warned = list.filter((row) => row.state === 'warn').length;
  const passed = list.filter((row) => row.state === 'pass').length;
  if (failed) {
    return { state: 'problem', text: `${failed} check${failed === 1 ? '' : 's'} failed. ${passed} of ${list.length} pass. Read the rows below.` };
  }
  if (warned) {
    return { state: 'attention', text: `${warned} check${warned === 1 ? '' : 's'} ${warned === 1 ? 'needs' : 'need'} attention. ${passed} of ${list.length} pass. The app still runs.` };
  }
  return { state: 'ready', text: `Setup is ready. All ${list.length} checks passed.` };
}

function doctorText(report) {
  const rows = doctorRows(report);
  return [
    'Ezuryseth setup check',
    ...rows.map((row) => `[${row.state.toUpperCase()}] ${row.term}: ${row.value}`),
  ].join('\n');
}

// One flat line with the same read-only result for pasting into a chat or a
// note. No paths, user names or machine names go into it.
function doctorSummaryLine(report) {
  const rows = doctorRows(report);
  const overall = doctorOverall(rows);
  const count = (name) => rows.filter((row) => row.state === name).length;
  const pass = count('pass');
  const warn = count('warn');
  const fail = count('fail');
  const scored = pass + warn + fail;
  const score = scored ? Math.round((pass * 100) / scored) : 0;
  const issues = rows
    .filter((row) => row.state === 'warn' || row.state === 'fail')
    .map((row) => row.term.toLowerCase());
  const fix = issues.length
    ? `needs: ${issues.slice(0, 3).join(', ')}${issues.length > 3 ? ` +${issues.length - 3}` : ''}`
    : 'no action needed';
  return `ezuryseth setup · ${overall.state} · ${pass}/${rows.length} pass · ${score}% · ${warn} warn · ${fail} fail · ${fix}`;
}

// Machine-readable copy of the same read-only setup check. It keeps the same
// rows and states the panel shows, without file paths or machine names.
function doctorJsonText(report, meta) {
  const data = report || {};
  const rows = doctorRows(data);
  const overall = doctorOverall(rows);
  const history = meta && Array.isArray(meta.setupHistory) ? meta.setupHistory : [];
  return `${JSON.stringify({
    product: 'Ezuryseth',
    kind: 'setup-check',
    version: String((meta && meta.version) || data.version || 'Unknown'),
    generatedAt: String((meta && meta.generatedAt) || ''),
    overall: { state: overall.state, summary: overall.text },
    summaryLine: doctorSummaryLine(data),
    comparison: setupHistoryChanges(history),
    checks: rows.map((row, index) => ({
      index: index + 1,
      term: row.term,
      state: row.state,
      value: row.value,
    })),
    history: history.map((entry) => ({
      at: entry.at,
      overall: entry.overall,
      pass: entry.pass,
      warn: entry.warn,
      fail: entry.fail,
      info: entry.info,
      score: entry.score,
      rows: Array.isArray(entry.rows) ? entry.rows : [],
    })),
  }, null, 2)}
`;
}

function downloadDoctorJson() {
  if (!state.doctor) return;
  const now = new Date();
  const text = doctorJsonText(state.doctor, {
    version: state.info?.version || '',
    generatedAt: now.toISOString(),
    setupHistory: readSetupHistory(),
  });
  saveTextFile(`ezuryseth-setup-${now.toISOString().slice(0, 10)}.json`, text, 'application/json;charset=utf-8');
  showToast('Setup saved to Downloads.');
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

// Standalone, print-friendly HTML copy of the same read-only setup check. No
// scripts, no external requests, no file paths or machine names.
function doctorHtmlText(report, meta) {
  const data = report || {};
  const rows = doctorRows(data);
  const overall = doctorOverall(rows);
  const history = meta && Array.isArray(meta.setupHistory) ? meta.setupHistory : [];
  const changes = setupHistoryChanges(history);
  const version = String((meta && meta.version) || data.version || 'Unknown');
  const generatedAt = String((meta && meta.generatedAt) || '');
  const startup = meta && Array.isArray(meta.startupApps)
    ? meta.startupApps.filter((item) => item && typeof item.name === 'string' && item.name.trim()).slice(0, 12)
    : [];
  const changeItems = [
    ...changes.improved.map((item) => ({ ...item, direction: 'improved' })),
    ...changes.regressed.map((item) => ({ ...item, direction: 'regressed' })),
    ...changes.changed.map((item) => ({ ...item, direction: 'changed' })),
  ];
  const checks = rows.map((row) => `        <tr data-state="${escapeHtml(row.state)}"><th scope="row">${escapeHtml(row.term)}</th><td><span class="badge">${escapeHtml(row.state.toUpperCase())}</span></td><td>${escapeHtml(row.value)}</td></tr>`).join('\n');
  const compareList = changes.available
    ? (changeItems.length
      ? `      <ul>\n${changeItems.map((item) => `        <li><strong>${escapeHtml(item.term)}</strong> <span class="move">${escapeHtml(item.from)} → ${escapeHtml(item.to)}</span> <span class="dir">${escapeHtml(item.direction)}</span></li>`).join('\n')}\n      </ul>`
      : '      <p>No row changed since the previous check.</p>')
    : '';
  const compare = changes.available
    ? `  <section class="compare">\n    <h2>vs previous check</h2>\n    <p class="summary">${escapeHtml(changes.summary)}</p>\n${compareList}\n  </section>\n`
    : '';
  const startupRows = startup.length
    ? `  <section class="startup">\n    <h2>startup apps</h2>\n    <ul>\n${startup.map((item) => `      <li><strong>${escapeHtml(item.name)}</strong> <span class="dir">${item.disabled === true ? 'disabled' : 'enabled'}</span></li>`).join('\n')}\n    </ul>\n  </section>\n`
    : '';
  const lines = [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    '  <meta name="generator" content="Ezuryseth">',
    `  <title>ezuryseth setup check · ${escapeHtml(version)}</title>`,
    '  <style>',
    '    :root { color-scheme: dark; }',
    '    * { box-sizing: border-box; }',
    '    body { margin: 0; padding: 24px; background: #0d1014; color: #e6ebf2; font: 14px/1.5 system-ui, sans-serif; }',
    '    main { max-width: 920px; margin: 0 auto; display: grid; gap: 16px; }',
    '    h1, h2 { margin: 0; font-size: 18px; letter-spacing: -0.01em; }',
    '    h2 { font-size: 14px; color: #9fb0c7; text-transform: lowercase; }',
    '    p { margin: 0; }',
    '    .state { display: inline-block; padding: 4px 8px; border: 1px solid #3b4757; border-radius: 4px; font: 700 12px/1.3 ui-monospace, monospace; text-transform: lowercase; }',
    '    .state[data-state="ready"] { border-color: #5fd39a; color: #5fd39a; }',
    '    .state[data-state="attention"] { border-color: #e2b451; color: #e2b451; }',
    '    .state[data-state="problem"] { border-color: #ef7b7b; color: #ef7b7b; }',
    '    .line { padding: 10px 12px; border: 1px solid #2b3441; border-radius: 6px; font: 12px/1.5 ui-monospace, monospace; overflow-wrap: anywhere; }',
    '    .meta { color: #8b9bb2; font: 12px/1.5 ui-monospace, monospace; }',
    '    table { width: 100%; border-collapse: collapse; }',
    '    th, td { padding: 8px 10px; border-bottom: 1px solid #26303c; text-align: left; vertical-align: top; }',
    '    thead th { color: #8b9bb2; font: 600 11px/1.3 ui-monospace, monospace; text-transform: lowercase; }',
    '    tbody th { width: 26%; font-weight: 600; }',
    '    td .badge { display: inline-block; padding: 1px 6px; border: 1px solid #3b4757; border-radius: 3px; font: 700 11px/1.5 ui-monospace, monospace; }',
    '    tr[data-state="pass"] .badge { border-color: #5fd39a; color: #5fd39a; }',
    '    tr[data-state="warn"] .badge { border-color: #e2b451; color: #e2b451; }',
    '    tr[data-state="fail"] .badge { border-color: #ef7b7b; color: #ef7b7b; }',
    '    section { padding: 14px; border: 1px solid #2b3441; border-radius: 8px; display: grid; gap: 8px; }',
    '    ul { margin: 0; padding-left: 18px; display: grid; gap: 4px; }',
    '    .move, .dir { color: #9fb0c7; font: 12px/1.4 ui-monospace, monospace; }',
    '    .summary { font: 12px/1.5 ui-monospace, monospace; color: #c5d0df; }',
    '    @media (max-width: 560px) { body { padding: 12px; } tbody th { width: 36%; } }',
    '    @media print { :root { color-scheme: light; } body { background: #fff; color: #111; } section, .line, th, td { border-color: #bbb; } .meta, .move, .dir, .summary, thead th { color: #444; } }',
    '  </style>',
    '</head>',
    '<body>',
    '  <main>',
    '    <header>',
    '      <h1>ezuryseth setup check</h1>',
    `      <p class="meta">version ${escapeHtml(version)}${generatedAt ? ` · generated ${escapeHtml(generatedAt)}` : ''}</p>`,
    '    </header>',
    `    <p class="state" data-state="${escapeHtml(overall.state)}">${escapeHtml(overall.state)}</p>`,
    `    <p>${escapeHtml(overall.text)}</p>`,
    `    <p class="line">${escapeHtml(doctorSummaryLine(data))}</p>`,
    '    <section>',
    '      <h2>checks</h2>',
    '      <table>',
    '        <thead><tr><th scope="col">check</th><th scope="col">state</th><th scope="col">detail</th></tr></thead>',
    '        <tbody>',
    checks,
    '        </tbody>',
    '      </table>',
    '    </section>',
    compare.replace(/\n$/, ''),
    startupRows.replace(/\n$/, ''),
    '  </main>',
    '</body>',
    '</html>',
    '',
  ].filter((line) => line !== '' || false);
  return `${lines.join('\n')}\n`;
}

function downloadDoctorHtml() {
  if (!state.doctor) return;
  const now = new Date();
  const text = doctorHtmlText(state.doctor, {
    version: state.info?.version || '',
    generatedAt: now.toISOString(),
    setupHistory: readSetupHistory(),
    startupApps: state.startupApps,
  });
  saveTextFile(`ezuryseth-setup-${now.toISOString().slice(0, 10)}.html`, text, 'text/html;charset=utf-8');
  showToast('Setup report saved to Downloads.');
}

// Counts and a 0-100 pass share for one setup check. INFO rows are advice,
// not failures, so they stay out of the denominator like doctorOverall does.
function setupHistoryEntry(rows, overall, at) {
  const list = Array.isArray(rows) ? rows : [];
  const count = (name) => list.filter((row) => row && row.state === name).length;
  const pass = count('pass');
  const warn = count('warn');
  const fail = count('fail');
  const info = count('info');
  const scored = pass + warn + fail;
  const score = scored ? Math.round((pass * 100) / scored) : 0;
  return {
    at: String(at || ''),
    overall: String((overall && overall.state) || 'attention'),
    pass,
    warn,
    fail,
    info,
    checks: list.length,
    score,
    rows: list.map((row) => ({
      term: String((row && row.term) || ''),
      state: String((row && row.state) || 'info'),
    })),
  };
}

function setupHistoryScore(entry) {
  const n = Number(entry && entry.score);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function setupHistorySummary(history) {
  const list = Array.isArray(history) ? history : [];
  if (!list.length) return '';
  if (list.length === 1) {
    return `first check · ${setupHistoryScore(list[0])}% pass · ${list[0].overall}`;
  }
  const last = list[list.length - 1];
  const prev = setupHistoryScore(list[list.length - 2]);
  const delta = setupHistoryScore(last) - prev;
  const ready = list.filter((item) => item && item.overall === 'ready').length;
  const attention = list.filter((item) => item && item.overall === 'attention').length;
  const problem = list.filter((item) => item && item.overall === 'problem').length;
  const parts = [`last ${list.length} checks`];
  if (ready) parts.push(`ready ${ready}`);
  if (attention) parts.push(`attention ${attention}`);
  if (problem) parts.push(`problem ${problem}`);
  parts.push(`${setupHistoryScore(last)}% pass`);
  parts.push(`${delta >= 0 ? '+' : ''}${delta} pts vs previous`);
  return parts.join(' · ');
}

// Compares the last two saved checks row by row. Entries saved before the row
// detail existed still report the points delta but cannot show row changes.
function setupHistoryChanges(history) {
  const list = Array.isArray(history) ? history : [];
  const rank = { fail: 0, warn: 1, info: 1, pass: 2 };
  const empty = { available: false, improved: [], regressed: [], changed: [], same: [], scoreDelta: 0, summary: 'run the check again to compare' };
  if (list.length < 2) return empty;
  const last = list[list.length - 1];
  const prev = list[list.length - 2];
  const scoreDelta = setupHistoryScore(last) - setupHistoryScore(prev);
  if (!Array.isArray(last.rows) || !Array.isArray(prev.rows) || !last.rows.length || !prev.rows.length) {
    return { ...empty, scoreDelta, summary: 'previous check has no row detail; run again to compare' };
  }
  const before = new Map(prev.rows.map((row) => [row.term, row.state]));
  const improved = [];
  const regressed = [];
  const changed = [];
  const same = [];
  for (const row of last.rows) {
    if (!row || !row.term || !before.has(row.term)) continue;
    const from = before.get(row.term);
    const to = row.state;
    if (from === to) {
      same.push(row.term);
      continue;
    }
    const item = { term: row.term, from, to };
    const delta = (rank[to] ?? 0) - (rank[from] ?? 0);
    if (delta > 0) improved.push(item);
    else if (delta < 0) regressed.push(item);
    else changed.push(item);
  }
  const parts = [];
  if (improved.length) parts.push(`${improved.length} improved`);
  if (regressed.length) parts.push(`${regressed.length} regressed`);
  if (changed.length) parts.push(`${changed.length} changed`);
  if (!improved.length && !regressed.length && !changed.length) parts.push('no row changes');
  parts.push(`${same.length} unchanged`);
  parts.push(`${scoreDelta >= 0 ? '+' : ''}${scoreDelta} pts`);
  return { available: true, improved, regressed, changed, same, scoreDelta, summary: parts.join(' · ') };
}

function readSetupHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETUP_HISTORY_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((entry) => entry && typeof entry.at === 'string'
      && ['ready', 'attention', 'problem'].includes(entry.overall)
      && Number.isFinite(Number(entry.score))).slice(-SETUP_HISTORY_KEEP);
  } catch {
    return [];
  }
}

function writeSetupHistory(history) {
  try {
    localStorage.setItem(SETUP_HISTORY_KEY, JSON.stringify(history.slice(-SETUP_HISTORY_KEEP)));
  } catch {
    // A blocked store only drops the trend; the check still renders.
  }
}

function recordSetupHistory(rows, overall) {
  const history = readSetupHistory();
  history.push(setupHistoryEntry(rows, overall, new Date().toISOString()));
  const trimmed = history.slice(-SETUP_HISTORY_KEEP);
  writeSetupHistory(trimmed);
  return trimmed;
}

function renderSetupHistory(history) {
  if (!els.doctorHistory || !els.doctorHistoryBars) return;
  const list = Array.isArray(history) ? history : [];
  els.doctorHistory.hidden = list.length === 0;
  els.doctorHistoryBars.replaceChildren();
  if (els.doctorHistorySummary) els.doctorHistorySummary.textContent = setupHistorySummary(list);
  els.doctorHistoryBars.setAttribute('aria-label', list.length
    ? `setup history, last ${Math.min(list.length, SETUP_HISTORY_BARS)} checks`
    : 'setup history trend');
  renderSetupComparison(list);
  for (const entry of list.slice(-SETUP_HISTORY_BARS)) {
    const score = setupHistoryScore(entry);
    const bar = document.createElement('span');
    bar.className = 'doctor-history-bar';
    bar.dataset.state = entry.overall;
    bar.dataset.score = String(score);
    bar.style.setProperty('--bar', String(score / 100));
    const when = new Date(entry.at);
    const stamp = Number.isNaN(when.getTime()) ? entry.at : when.toLocaleString();
    const total = Number(entry.pass || 0) + Number(entry.warn || 0) + Number(entry.fail || 0) + Number(entry.info || 0);
    bar.title = `${stamp} · ${entry.overall} · ${entry.pass || 0} of ${total} pass · ${score}% pass`;
    bar.setAttribute('aria-label', bar.title);
    const fill = document.createElement('span');
    fill.className = 'doctor-history-fill';
    bar.append(fill);
    els.doctorHistoryBars.append(bar);
  }
}

function renderSetupComparison(history) {
  if (!els.doctorCompare || !els.doctorCompareSummary || !els.doctorCompareList) return;
  const list = Array.isArray(history) ? history : [];
  const changes = setupHistoryChanges(list);
  els.doctorCompare.hidden = list.length < 2;
  els.doctorCompareSummary.textContent = changes.summary;
  els.doctorCompareList.replaceChildren();
  if (!changes.available) return;
  const rows = [
    ...changes.improved.map((item) => ({ ...item, direction: 'up', label: 'improved' })),
    ...changes.regressed.map((item) => ({ ...item, direction: 'down', label: 'regressed' })),
    ...changes.changed.map((item) => ({ ...item, direction: 'flat', label: 'changed' })),
  ];
  for (const item of rows) {
    const li = document.createElement('li');
    li.className = 'doctor-compare-item';
    li.dataset.direction = item.direction;
    const term = document.createElement('span');
    term.className = 'doctor-compare-term';
    term.textContent = item.term.toLowerCase();
    const move = document.createElement('span');
    move.className = 'doctor-compare-move';
    move.textContent = `${item.from} → ${item.to}`;
    const badge = document.createElement('span');
    badge.className = 'doctor-compare-badge';
    badge.textContent = item.label;
    li.append(term, move, badge);
    els.doctorCompareList.append(li);
  }
}

function clearSetupHistory() {
  try {
    localStorage.removeItem(SETUP_HISTORY_KEY);
  } catch {
    // Nothing to clear when the store is blocked.
  }
  renderSetupHistory([]);
}

function nextSetupStep(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const actionable = list.filter((item) => !['Last pass', 'Pass week'].includes(item.term));
  const row = actionable.find((item) => item.state === 'fail')
    || actionable.find((item) => item.state === 'warn');
  if (!row) {
    return {
      state: 'ready',
      title: 'Setup is ready',
      detail: 'All setup checks passed. No action is needed.',
      action: '',
      label: '',
    };
  }
  const state = row.state === 'fail' ? 'problem' : 'attention';
  if (row.term === 'Battery chart') {
    return {
      state,
      title: 'Read the battery report',
      detail: row.value,
      action: 'battery',
      label: 'Open battery report',
    };
  }
  if (row.term === 'Latest build') {
    return {
      state,
      title: 'A newer build is available',
      detail: row.value,
      action: 'release',
      label: 'Open build history',
    };
  }
  return {
    state,
    title: `${row.term} needs attention`,
    detail: row.value,
    action: 'doctor',
    label: 'review setup check',
  };
}

function renderNextStep(step) {
  const data = step || {
    state: 'idle',
    title: 'run check my setup',
    detail: 'The setup check finds the first thing worth fixing.',
    action: 'doctor',
    label: 'check setup',
  };
  state.nextStep = data;
  if (els.briefBar) els.briefBar.dataset.state = data.state;
  if (els.nextStep) els.nextStep.dataset.state = data.state;
  if (els.nextStepTitle) els.nextStepTitle.textContent = data.title;
  if (els.nextStepDetail) els.nextStepDetail.textContent = data.detail;
  if (els.nextStepAction) {
    els.nextStepAction.textContent = data.label || 'check setup';
    els.nextStepAction.hidden = !data.action;
  }
}

function followNextStep() {
  const step = state.nextStep;
  if (!step || !step.action) return;
  if (step.action === 'battery') {
    $('#batteryHistoryCard')?.scrollIntoView({ block: 'center' });
    $('#batteryHistoryLoad')?.focus();
    return;
  }
  if (step.action === 'release') {
    const card = $('#releaseCard');
    card?.setAttribute('tabindex', '-1');
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'center' });
    return;
  }
  void openDoctor();
}

function renderDoctorStartup(list) {
  if (!els.doctorStartup || !els.doctorStartupList) return;
  const entries = (Array.isArray(list) ? list : [])
    .filter((entry) => entry && typeof entry.name === 'string' && entry.name.trim())
    .map((entry) => ({ name: entry.name.trim(), disabled: entry.disabled === true }))
    .sort((a, b) => Number(a.disabled) - Number(b.disabled) || a.name.localeCompare(b.name));
  els.doctorStartupList.replaceChildren();
  if (!entries.length) {
    els.doctorStartup.hidden = true;
    if (els.doctorStartupSummary) els.doctorStartupSummary.textContent = 'startup apps';
    return;
  }
  const enabled = entries.filter((entry) => !entry.disabled).length;
  const disabled = entries.length - enabled;
  const shown = entries.slice(0, 12);
  els.doctorStartup.hidden = false;
  if (els.doctorStartupSummary) {
    els.doctorStartupSummary.textContent = `${enabled} enabled · ${disabled} disabled · read-only${entries.length > shown.length ? ` · showing ${shown.length} of ${entries.length}` : ''}`;
  }
  for (const entry of shown) {
    const li = document.createElement('li');
    li.dataset.state = entry.disabled ? 'disabled' : 'enabled';
    const name = document.createElement('strong');
    name.textContent = entry.name;
    const badge = document.createElement('span');
    badge.textContent = entry.disabled ? 'disabled' : 'enabled';
    li.append(name, badge);
    els.doctorStartupList.append(li);
  }
}

function renderDoctor(report) {
  if (!els.doctorRows) return;
  els.doctorRows.replaceChildren();
  const rows = doctorRows(report);
  const overall = doctorOverall(rows);
  if (els.doctorState) {
    els.doctorState.dataset.state = overall.state;
    els.doctorState.textContent = overall.text;
  }
  if (els.doctorCopy) els.doctorCopy.disabled = false;
  if (els.doctorSaveJson) els.doctorSaveJson.disabled = false;
  if (els.doctorSaveHtml) els.doctorSaveHtml.disabled = false;
  renderDoctorStartup(state.startupApps);
  if (els.doctorLine) {
    els.doctorLine.textContent = doctorSummaryLine(report);
    if (els.doctorLineRow) els.doctorLineRow.hidden = false;
  }
  if (els.doctorCopyLine) els.doctorCopyLine.disabled = false;
  renderSetupHistory(recordSetupHistory(rows, overall));
  for (const row of rows) {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    const badge = document.createElement('span');
    const value = document.createElement('span');
    dt.textContent = row.term;
    badge.className = 'doctor-badge';
    badge.dataset.state = row.state;
    badge.textContent = row.state.toUpperCase();
    value.textContent = row.value;
    dd.append(badge, value);
    els.doctorRows.append(dt, dd);
  }
  renderNextStep(nextSetupStep(rows));
}

async function openDoctor({ refresh = false } = {}) {
  if (!els.doctorPanel) return;
  els.doctorPanel.hidden = false;
  $('#doctorOpen')?.setAttribute('aria-expanded', 'true');
  if (refresh) {
    state.releaseHistory = null;
    state.releaseError = null;
    state.doctor = null;
  }
  els.doctorSub.textContent = 'Reading local data. No account needed.';
  if (!state.releaseHistory) await loadReleaseHistory();
  // The read-only probes do not depend on each other; the drive health scan
  // runs PowerShell, so all of them go out together instead of one by one.
  const probe = async (name) => {
    if (!api || typeof api[name] !== 'function') return null;
    try {
      return unwrap(await api[name]());
    } catch {
      return null;
    }
  };
  const [reboot, powerPlan, facts, startupApps, windowsVersion, driveHealth] = await Promise.all([
    probe('getRebootPending'),
    probe('getPowerPlan'),
    probe('getSystemFacts'),
    probe('getStartupApps'),
    probe('getWindowsVersion'),
    probe('getDriveHealth'),
  ]);
  state.rebootPending = reboot;
  state.powerPlan = powerPlan;
  state.systemFacts = facts;
  state.startupApps = Array.isArray(startupApps) ? startupApps : [];
  state.windowsVersion = windowsVersion;
  state.driveHealth = driveHealth;
  const buildError = state.releaseError ? `Build feed: ${state.releaseError}` : '';
  state.doctor = doctorReport({
    version: state.info && state.info.version,
    releases: state.releaseHistory && state.releaseHistory.releases,
    error: buildError || state.performanceError || state.auditError || state.doctorError,
    errorCause: buildError
      ? 'The GitHub build feed did not answer. Check the network and press retry in Build history.'
      : '',
    battery: batteryReportSummary(state.batteryReport),
    storageTrend: state.storageTrend,
    lastPass: state.lastReceipt,
    passWeek: state.week,
    reboot: state.rebootPending,
    powerPlan: state.powerPlan,
    startupApps: state.startupApps,
    facts: state.systemFacts,
    windowsVersion: state.windowsVersion,
    driveHealth: state.driveHealth,
  });
  renderDoctor(state.doctor);
  els.doctorClose?.focus();
}

function closeDoctor() {
  if (!els.doctorPanel) return;
  els.doctorPanel.hidden = true;
  $('#doctorOpen')?.setAttribute('aria-expanded', 'false');
  $('#doctorOpen')?.focus();
}

async function copyDoctorReport() {
  if (!state.doctor || !api?.copyText) return;
  if (state.doctorCopyTimer) clearTimeout(state.doctorCopyTimer);
  try {
    await invoke(api.copyText, doctorText(state.doctor));
    els.doctorCopy.textContent = 'copied';
  } catch {
    els.doctorCopy.textContent = 'copy failed';
    showToast('Could not copy the setup report.', 'error');
  }
  state.doctorCopyTimer = setTimeout(() => {
    els.doctorCopy.textContent = 'copy report';
  }, 1500);
}

async function copyDoctorLine() {
  if (!state.doctor || !api?.copyText) return;
  if (state.doctorLineTimer) clearTimeout(state.doctorLineTimer);
  try {
    await invoke(api.copyText, doctorSummaryLine(state.doctor));
    if (els.doctorCopyLine) els.doctorCopyLine.textContent = 'copied';
  } catch {
    if (els.doctorCopyLine) els.doctorCopyLine.textContent = 'copy failed';
    showToast('Could not copy the setup line.', 'error');
  }
  state.doctorLineTimer = setTimeout(() => {
    if (els.doctorCopyLine) els.doctorCopyLine.textContent = 'copy line';
  }, 1500);
}
