'use strict';

// Saved passes at a glance: the summary line, the average compare and the
// per-pass detail facts. The functions run from the real app.js source in a VM,
// like the report export and reminder tests do.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { rendererSource } = require('../tools/renderer-source');

const source = rendererSource();
const root = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

function functionSource(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} exists`);
  const bodyStart = source.indexOf('{', start);
  let depth = 0;
  for (let end = bodyStart; end < source.length; end += 1) {
    if (source[end] === '{') depth += 1;
    if (source[end] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, end + 1);
    }
  }
  throw new Error(`could not read ${name}`);
}

function sandbox() {
  const box = { Intl, Date, Math, Number, String, Array, JSON };
  const names = ['formatBytes', 'formatHistoryDate', 'historySummary', 'historyDeltaText', 'historySummaryLine', 'historyDetailModel'];
  const code = names.map(functionSource).join('\n')
    + '\nthis.historySummary = historySummary; this.historyDeltaText = historyDeltaText;'
    + '\nthis.historySummaryLine = historySummaryLine; this.historyDetailModel = historyDetailModel;';
  vm.runInNewContext(code, box);
  return box;
}

const plain = (value) => JSON.parse(JSON.stringify(value));

test('historySummary totals measured passes, counts the rest and compares the newest pass', () => {
  const { historySummary } = sandbox();
  assert.equal(historySummary([]), null);
  assert.equal(historySummary(null), null);
  const rows = [
    { date: '2026-12-15T09:00:00Z', freedBytes: 734003200, deletedFiles: 1240, failedFiles: 2, durationMs: 8400, status: 'ok' },
    { date: '2026-12-14T09:00:00Z', freedBytes: 125829120, deletedFiles: 300, failedFiles: 0, durationMs: 5000, status: 'warn' },
    { date: '2026-12-10T09:00:00Z', deletedFiles: 10, status: 'ok' },
  ];
  const summary = plain(historySummary(rows));
  assert.equal(summary.count, 3);
  assert.equal(summary.measured, 2);
  assert.equal(summary.bytes, 859832320);
  assert.equal(summary.avgBytes, 429916160);
  assert.equal(summary.avgMs, 6700);
  assert.equal(summary.files, 1550);
  assert.equal(summary.failed, 2);
  assert.equal(summary.newestFreed, 734003200);
  assert.equal(summary.deltaPct, 71);
});

test('historySummary handles unmeasured rows and junk without inventing numbers', () => {
  const { historySummary } = sandbox();
  const onlyUnmeasured = plain(historySummary([{ date: '2026-12-15T09:00:00Z', deletedFiles: 4 }]));
  assert.equal(onlyUnmeasured.count, 1);
  assert.equal(onlyUnmeasured.measured, 0);
  assert.equal(onlyUnmeasured.avgBytes, null);
  assert.equal(onlyUnmeasured.avgMs, null);
  assert.equal(onlyUnmeasured.deltaPct, null);
  const junk = plain(historySummary([null, 'x', { date: 'bad', freedBytes: -5, deletedFiles: 'abc', durationMs: -1 }]));
  assert.equal(junk.count, 1);
  assert.equal(junk.measured, 0);
  assert.equal(junk.files, 0);
  assert.equal(junk.deltaPct, null);
  const below = plain(historySummary([
    { date: '2026-12-15T09:00:00Z', freedBytes: 100 },
    { date: '2026-12-14T09:00:00Z', freedBytes: 300 },
  ]));
  assert.equal(below.deltaPct, -50);
});

test('historyDeltaText names above, below and equal in lowercase words', () => {
  const { historyDeltaText } = sandbox();
  assert.equal(historyDeltaText(71), '71% above average');
  assert.equal(historyDeltaText(-50), '50% below average');
  assert.equal(historyDeltaText(0), 'same as average');
  assert.equal(historyDeltaText(null), 'no average yet');
  assert.equal(historyDeltaText(undefined), 'no average yet');
  assert.equal(historyDeltaText('junk'), 'no average yet');
});

test('historySummaryLine builds the report line and stays empty with no passes', () => {
  const { historySummaryLine } = sandbox();
  assert.equal(historySummaryLine([]), '');
  const rows = [
    { date: '2026-12-15T09:00:00Z', freedBytes: 734003200, deletedFiles: 1240, durationMs: 8400, status: 'ok' },
    { date: '2026-12-14T09:00:00Z', freedBytes: 125829120, deletedFiles: 300, durationMs: 5000, status: 'ok' },
  ];
  assert.equal(
    historySummaryLine(rows),
    '2 passes · 820 MB freed all-time · 410 MB average · 6.7 s average · last pass 71% above average'
  );
  assert.equal(
    historySummaryLine([{ date: '2026-12-15T09:00:00Z', deletedFiles: 2 }]),
    '1 pass · no freed number saved'
  );
});

test('historyDetailModel makes one title, seven facts and one copyable line per pass', () => {
  const { historyDetailModel } = sandbox();
  const clean = plain(historyDetailModel({
    date: '2026-12-15T09:00:00Z', profileName: 'Standard optimization', freedBytes: 734003200,
    deletedFiles: 1240, failedFiles: 2, durationMs: 8400, status: 'ok',
  }));
  assert.equal(clean.title, 'Clean pass');
  assert.equal(clean.status, 'ok');
  assert.equal(clean.freed, 734003200);
  assert.deepEqual(clean.facts.map((fact) => fact.label), [
    'when', 'profile', 'status', 'freed', 'files deleted', 'files in use', 'duration',
  ]);
  assert.equal(clean.facts[3].value, '700 MB');
  assert.equal(clean.facts[4].value, '1,240');
  assert.equal(clean.facts[5].value, '2');
  assert.match(clean.facts[6].value, /^8\.4 s$/);
  assert.match(clean.line, /^Saved pass .* · Standard optimization · 700 MB freed · 1,240 files · 2 in use · ok$/);
  assert.doesNotMatch(clean.line, /C:\\|Users\\/i);

  const warn = plain(historyDetailModel({ date: '2026-12-14T09:00:00Z', deletedFiles: 10, status: 'warn' }));
  assert.equal(warn.title, 'Finished with warnings');
  assert.equal(warn.facts[3].value, 'not saved');
  assert.equal(warn.facts[6].value, '—');
  assert.doesNotMatch(warn.line, /in use/);
  assert.match(warn.line, /not saved freed · 10 files · warn$/);

  const error = plain(historyDetailModel({ status: 'error' }));
  assert.equal(error.title, 'Finished with errors');
  assert.equal(plain(historyDetailModel(null)).title, 'Clean pass');
});

test('the page carries the summary cells, recent rows and the saved pass dialog', () => {
  const html = read('renderer', 'index.html');
  const app = read('renderer', 'app.js');
  const css = read('renderer', 'flat.css');
  for (const id of ['passAverages', 'passAvgCount', 'passAvgTotal', 'passAvgValue', 'passAvgDelta', 'passRecent', 'passRecentList']) {
    assert.ok(html.includes(`id="${id}"`), `index.html has ${id}`);
  }
  assert.ok(html.indexOf('id="passAverages"') > html.indexOf('id="passRemind"'), 'summary sits under the reminder line');
  assert.ok(html.indexOf('id="passDetail"') > html.indexOf('id="quickDialog"'), 'detail dialog is a real dialog');
  assert.match(html, /<dialog class="quick-dialog pass-detail-dialog" id="passDetail" aria-labelledby="passDetailTitle" aria-describedby="passDetailLine" aria-modal="true">/);
  assert.match(html, /id="passDetailFacts"/);
  assert.match(html, /id="passDetailCopy" type="button">copy line</);
  assert.match(app, /els\.passDetailClose\.addEventListener\('click', \(\) => closePassDetail\(true\)\)/);
  assert.match(app, /els\.passDetail\.addEventListener\('cancel'/);
  assert.match(app, /els\.passDetail\.addEventListener\('click', \(event\) => \{/);
  assert.match(app, /renderHistorySummary\(\);/);
  assert.match(app, /historySummary: historySummaryLine\(state\.history\)/);
  assert.match(css, /\.pass-recent-row \{[^}]*transition: border-color 160ms ease, transform 160ms ease, opacity 160ms ease;/s);
  assert.match(css, /\.pass-average-cell span \{[^}]*text-transform: lowercase;/s);
  assert.match(css, /\.pass-recent-row \{[^}]*font-variant-numeric: tabular-nums;/s);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.pass-recent-row \{ transition: none; \}/);
});
