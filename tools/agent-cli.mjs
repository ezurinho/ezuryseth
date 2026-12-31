#!/usr/bin/env node
// Command line for the repo agent. It imports the same core the app uses:
//   node tools/agent-cli.mjs run [--dry-run] [--json]
//   node tools/agent-cli.mjs status [--json]
//   node tools/agent-cli.mjs reset-memory
// Add --root <folder> to point the agent at another checkout (tests).
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';

const require = createRequire(import.meta.url);
const agent = require('../src/agent.js');

const argv = process.argv.slice(2);
const flags = new Set();
const options = {};
let command = '';
let badRoot = false;

for (let index = 0; index < argv.length; index += 1) {
  const arg = argv[index];
  if (arg === '--root') {
    const value = argv[index + 1];
    if (!value) badRoot = true;
    else options.root = path.resolve(value);
    index += 1;
  } else if (arg.startsWith('--')) {
    flags.add(arg);
  } else if (!command) {
    command = arg;
  }
}

const json = flags.has('--json');

function usage() {
  console.log('Repo agent commands:');
  console.log('  run [--dry-run] [--json]  observe, decide, act and learn one cycle');
  console.log('  status [--json]           show the memory summary and the one-line report');
  console.log('  reset-memory              archive the memory file and start fresh');
  console.log('  --root <folder>           use another checkout as the repo root');
}

if (flags.has('--help') || flags.has('-h')) {
  usage();
  process.exit(0);
}
if (badRoot) {
  console.error('agent-cli: --root needs a folder');
  process.exit(1);
}
if (!command) command = 'status';

function relativeToCwd(file) {
  return file ? path.relative(process.cwd(), file) || file : '';
}

function printRun(report) {
  console.log(report.report_line);
  if (Array.isArray(report.skipped) && report.skipped.length) {
    for (const entry of report.skipped) {
      console.log(`skipped: ${entry.kind} (${entry.context}) · blocked until ${entry.until || 'unknown'}`);
    }
  }
  if (report.chosen) {
    const retry = report.chosen.retrying ? ` · retry after cooldown (penalty ${report.chosen.retry_penalty})` : '';
    console.log(`chosen: ${report.chosen.kind} (${report.chosen.context}) · score ${report.chosen.score}${retry}`);
  }
  if (report.explored && report.chosen) {
    console.log(`explored: ${report.chosen.kind} (${report.chosen.context}) · the top action is blocked`);
  }
  if (report.result) {
    console.log(`result: ${report.result.ok ? 'ok' : 'failed'} · ${report.result.detail}`);
  }
  const checks = report.observation && Array.isArray(report.observation.checks) ? report.observation.checks : [];
  const failing = checks.filter((check) => !check.ok);
  if (failing.length) {
    for (const check of failing) console.log(`check failed: ${check.name} · ${check.detail}`);
  } else {
    console.log(`checks: ${checks.length} ok`);
  }
}

function printStatus(summary) {
  console.log(summary.report_line);
  const kinds = Object.entries(summary.per_kind || {});
  if (kinds.length) {
    for (const [kind, entry] of kinds) {
      const parts = [
        `confidence ${entry.confidence || 'low'}`,
        `streak ${entry.streak || 0}`,
        `recent ${Math.round((entry.recent_rate !== undefined ? entry.recent_rate : entry.rate) * 100)}%`,
      ];
      if (typeof entry.avg_ms === 'number' && Number.isFinite(entry.avg_ms)) parts.push(`avg ${entry.avg_ms} ms`);
      parts.push(`trend ${entry.trend || 'flat'}`);
      if (entry.last_failure) parts.push(`last failure ${entry.last_failure}`);
      const extra = parts.join(' · ');
      console.log(`kind: ${kind} · ${entry.wins}/${entry.tries} · rate ${Math.round(entry.rate * 100)}% · ${extra}`);
      const contexts = Object.entries(entry.contexts || {});
      for (const [context, contextEntry] of contexts) {
        const contextParts = [
          `context ${context} · ${contextEntry.wins}/${contextEntry.tries} · rate ${Math.round(contextEntry.rate * 100)}% · confidence ${contextEntry.confidence || 'low'} · trend ${contextEntry.trend || 'flat'}`,
        ];
        if (contextEntry.last_failure) contextParts.push(`last failure ${contextEntry.last_failure}`);
        console.log(`  ${contextParts.join(' · ')}`);
      }
    }
  } else {
    console.log('kinds: no decisions saved yet');
  }
  if (summary.blocked && summary.blocked.length) {
    for (const entry of summary.blocked) {
      const state = entry.active === false ? 'cooldown over' : 'blocked';
      console.log(`${state}: ${entry.kind} (${entry.context}) · ${entry.failures} failure(s) since ${entry.since || 'unknown'} · retry after ${entry.until || 'unknown'}`);
    }
  } else {
    console.log('blocked: none');
  }
  if (summary.last) {
    const last = summary.last;
    console.log(`last: ${last.ts} · ${last.kind} (${last.context}) · ${last.ok ? 'ok' : 'failed'} · ${last.detail}`);
  } else {
    console.log('last: no history yet');
  }
  const observed = summary.last_observation;
  if (observed) {
    const failed = Array.isArray(observed.failed) && observed.failed.length
      ? `failed: ${observed.failed.join(', ')}`
      : 'all checks ok';
    const timing = observed.slowest_check && typeof observed.slowest_ms === 'number'
      ? ` · slowest ${observed.slowest_check} ${observed.slowest_ms} ms`
      : '';
    console.log(`observed: ${observed.timestamp || 'unknown'} · ${observed.checks_ok}/${observed.checks_total} checks ok · ${failed}${timing}`);
  } else {
    console.log('observed: no cycle saved yet');
  }
  if (summary.valid === false) console.log('warning: the memory file is not valid; run reset-memory');
}

try {
  if (command === 'run') {
    const report = agent.run_cycle({ ...options, dryRun: flags.has('--dry-run') });
    if (json) console.log(JSON.stringify(report, null, 2));
    else printRun(report);
  } else if (command === 'status') {
    const summary = agent.status(options);
    if (json) console.log(JSON.stringify(summary, null, 2));
    else printStatus(summary);
  } else if (command === 'reset-memory') {
    const result = agent.resetMemory(options);
    if (json) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.archived) {
      console.log(`memory archived to ${relativeToCwd(result.archived)} and started fresh`);
    } else {
      console.log(`no memory file yet; started a fresh one at ${relativeToCwd(result.memory_path)}`);
    }
  } else {
    usage();
    process.exit(1);
  }
} catch (error) {
  console.error(`agent-cli: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
