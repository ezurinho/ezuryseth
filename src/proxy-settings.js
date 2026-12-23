'use strict';

// Read-only proxy check. It reads the Windows internet settings for the
// current user: the proxy switch, the proxy server, the setup script and the
// bypass list. Nothing is written, no admin rights are needed and no network
// call is made.

const { execFile } = require('node:child_process');
const { parseRegValue, REG_TIMEOUT_MS } = require('./pending-restart');

const PROXY_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
const VALUE_LIMIT = 120;
const SCRIPT_LIMIT = 200;
const TILE_LIMIT = 16;

function runReg(args = ['query', PROXY_KEY], timeoutMs = REG_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      'reg',
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 128 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'reg query failed.'));
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function parseProxyValues(stdout) {
  const enableRaw = cleanText(parseRegValue(stdout, 'ProxyEnable'));
  const enable = /^0x0*1$/i.test(enableRaw) || /^1$/.test(enableRaw) || /^true$/i.test(enableRaw);
  const server = cleanText(parseRegValue(stdout, 'ProxyServer')).slice(0, VALUE_LIMIT);
  const override = cleanText(parseRegValue(stdout, 'ProxyOverride')).slice(0, VALUE_LIMIT);
  const autoConfig = cleanText(parseRegValue(stdout, 'AutoConfigURL')).slice(0, SCRIPT_LIMIT);
  return { enable, server, override, autoConfig };
}

function proxySummary(report) {
  const parts = [];
  if (report.proxyOn) parts.push(report.server ? `a proxy is set: ${report.server}` : 'a proxy is turned on but no server is named');
  if (report.scriptSet) parts.push(`a setup script is set: ${report.autoConfig}`);
  if (!parts.length) return 'no proxy is set on this PC.';
  return `${parts.join(' · ')}.`;
}

function proxyDetail() {
  return 'read from the Windows internet settings · read-only. nothing is changed.';
}

function proxyText(report) {
  const lines = ['Ezuryseth proxy', report.summary, report.detail];
  for (const row of report.rows) lines.push(`${row.label} · ${row.detail} · ${row.state}`);
  return lines.join('\n');
}

function buildProxyReport(stdout) {
  const values = parseProxyValues(stdout);
  const proxyOn = values.enable;
  const scriptSet = Boolean(values.autoConfig);
  const bypass = values.override;
  const rows = [
    {
      id: 'proxy',
      label: 'proxy',
      detail: proxyOn
        ? (values.server ? `a proxy is set: ${values.server}.` : 'a proxy is turned on but no server is named.')
        : (values.server ? `no proxy is set (a server is saved: ${values.server}).` : 'no proxy is set.'),
      state: proxyOn ? 'on' : 'off',
      warn: proxyOn,
    },
    {
      id: 'script',
      label: 'setup script',
      detail: scriptSet ? `a setup script is set: ${values.autoConfig}.` : 'no setup script is set.',
      state: scriptSet ? 'set' : 'none',
      warn: scriptSet,
    },
    {
      id: 'bypass',
      label: 'bypass list',
      detail: bypass ? `names that skip the proxy: ${bypass}.` : 'no bypass list is set.',
      state: bypass || 'none',
      warn: false,
    },
  ];
  const warn = proxyOn || scriptSet;
  const report = {
    rows,
    proxyOn,
    server: values.server,
    scriptSet,
    autoConfig: values.autoConfig,
    bypass,
    tone: warn ? 'warn' : 'ok',
    stats: {
      proxy: proxyOn ? 'on' : 'off',
      script: scriptSet ? 'set' : 'none',
      bypass: bypass ? (bypass.length <= TILE_LIMIT ? bypass : 'set') : 'none',
      status: warn ? 'check' : 'clean',
    },
  };
  report.summary = proxySummary(report);
  report.detail = proxyDetail(report);
  report.text = proxyText(report);
  return report;
}

async function readProxySettings({ platform = process.platform, runner = runReg } = {}) {
  if (platform !== 'win32') {
    return {
      available: false,
      readable: false,
      rows: [],
      proxyOn: false,
      server: '',
      scriptSet: false,
      autoConfig: '',
      bypass: '',
      tone: 'ok',
      summary: 'Not available on this system.',
      detail: 'Not available on this system.',
      text: '',
      stats: { proxy: '—', script: '—', bypass: '—', status: '—' },
    };
  }
  const stdout = await runner();
  return { available: true, readable: true, ...buildProxyReport(stdout) };
}

module.exports = {
  PROXY_KEY,
  VALUE_LIMIT,
  SCRIPT_LIMIT,
  TILE_LIMIT,
  parseProxyValues,
  buildProxyReport,
  proxyText,
  readProxySettings,
};
