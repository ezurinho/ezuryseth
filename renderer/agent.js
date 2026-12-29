'use strict';

/* exported cacheAgentElements, wireAgent */

// Repo agent row: one line with the last decision, the hit rate and the
// blocked count from .agent/memory.json, plus a run button for one cycle.
// This file loads after app.js and shares its global scope.

function cacheAgentElements() {
  els.agentRow = $('#agentRow');
  els.agentLine = $('#agentLine');
  els.agentRun = $('#agentRun');
}

const AGENT_IDLE_LINE = 'agent: nothing to do · hit rate 0% (0/0) · 0 blocked';
const agentUiState = { busy: false, status: null, error: '' };

function paintAgent() {
  const status = agentUiState.status;
  const blocked = status && Array.isArray(status.blocked) ? status.blocked.length : 0;
  if (els.agentRow) {
    els.agentRow.dataset.state = agentUiState.busy ? 'running' : status ? 'ready' : 'idle';
    els.agentRow.dataset.tone = blocked > 0 ? 'warn' : 'ok';
  }
  if (els.agentLine) {
    if (agentUiState.busy) els.agentLine.textContent = 'agent: running one cycle…';
    else if (agentUiState.error) els.agentLine.textContent = agentUiState.error;
    else if (status && status.report_line) els.agentLine.textContent = status.report_line;
    else els.agentLine.textContent = AGENT_IDLE_LINE;
  }
  if (els.agentRun) {
    els.agentRun.disabled = agentUiState.busy;
    els.agentRun.textContent = agentUiState.busy ? 'running…' : 'run';
  }
}

async function loadAgentStatus() {
  if (!api || typeof api.getAgentStatus !== 'function') {
    paintAgent();
    return;
  }
  try {
    const status = await invoke(api.getAgentStatus);
    agentUiState.status = status || null;
    agentUiState.error = '';
  } catch {
    agentUiState.status = null;
    agentUiState.error = 'agent: the repo memory could not be read.';
  }
  paintAgent();
}

async function runAgentUi() {
  if (agentUiState.busy) return;
  if (!api || typeof api.runAgent !== 'function') {
    showToast('The repo agent is not available in this build.', 'warn');
    return;
  }
  agentUiState.busy = true;
  agentUiState.error = '';
  paintAgent();
  try {
    const report = await invoke(api.runAgent);
    agentUiState.busy = false;
    if (report && report.report_line) {
      agentUiState.status = {
        ...(agentUiState.status || {}),
        report_line: report.report_line,
        blocked: report.memory && Array.isArray(report.memory.blocked) ? report.memory.blocked : [],
        hit_rate: report.memory ? report.memory.hit_rate : 0,
      };
    }
    paintAgent();
    showToast(report && report.result ? `Agent: ${report.result.detail}` : 'Agent cycle done.');
  } catch (error) {
    agentUiState.busy = false;
    agentUiState.error = 'agent: the cycle could not run.';
    paintAgent();
    showToast(error.message || 'The agent cycle failed.', 'error');
  }
}

function wireAgent() {
  if (!els.agentRow) return;
  els.agentRun?.addEventListener('click', runAgentUi);
  void loadAgentStatus();
}
