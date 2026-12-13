'use strict';

const api = window.fps || null;
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const GB = 1024 * 1024 * 1024;

const MARK_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h13.8l-2.2 3.2H8.3v2.7h6.9l-1.8 3.1H8.3v3.7h8.7L14.8 20H5V4Z" fill="currentColor"/></svg>';

const TWEAK_AUDIT_PURPOSE_FILTERS = Object.freeze([
  { id: 'all', label: 'All' },
  { id: 'performance', label: 'Performance' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'ui', label: 'UI/UX' },
]);

const TWEAK_AUDIT_EVIDENCE_FILTERS = Object.freeze([
  { id: 'all', label: 'All' },
  { id: 'DF', label: 'Documented' },
  { id: 'RC', label: 'Conditional' },
  { id: 'CU', label: 'Cosmetic' },
  { id: 'SO', label: 'No effect' },
  { id: 'SD', label: 'No docs' },
]);

const els = {};
const MAX_LOG_LINES = 200;
let liveTimer = null;
let livePollingActive = false;
let livePollingBusy = false;
let advancedDataPromise = null;
let toastTimer = null;
const LIVE_POLL_MS = 5000;
const BOOT_STARTED_AT = performance.now();
const bootMarks = {};

function markBoot(name) {
  if (bootMarks[name] !== undefined) return;
  bootMarks[name] = Math.round(performance.now() - BOOT_STARTED_AT);
  window.__ezurysethBoot = { ...bootMarks };
}

const state = {
  info: null,
  busy: false,
  history: [],
  lastReportText: '',
  update: null,
  releaseHistory: null,
  releaseError: null,
  doctorError: null,
  doctor: null,
  doctorCopyTimer: null,
  batteryReport: null,
  batteryReportBusy: false,
  quick: null,
  ramBusy: false,
  auto: null,
  autoBusy: false,
  networkBusy: false,
  latencyBusy: false,
  latency: null,
  audit: null,
  auditBusy: false,
  auditError: null,
  performance: null,
  performanceBusy: false,
  performanceError: null,
  scoreBaseline: null,
  live: null,
  bottleneck: null,
  scoreHistory: [],
  scoreHistoryLoaded: false,
  rollback: null,
  rollbackBusy: false,
  shaderBusy: false,
  startupApps: [],
  startupBusy: false,
  taskbar: null,
  taskbarBusy: false,
  services: null,
  serviceBusy: false,
  processes: [],
  processBusy: false,
  networkAudit: null,
  networkAuditBusy: false,
  tcpBusy: false,
  dnsResult: null,
  dnsBackup: null,
  dnsBusy: false,
  storageVolumes: [],
  storageBusy: false,
  storageError: null,
  storageCheckedAt: null,
  power: null,
  powerBusy: false,
  powerThrottling: null,
  powerThrottlingBusy: false,
  ultimatePerformance: null,
  ultimatePerformanceBusy: false,
  tweakAudit: null,
  tweakAuditBusy: false,
  tweakAuditError: null,
  tweakAuditPurpose: 'all',
  tweakAuditVerdict: 'all',
  buildHash: '',
  buildHashCopyTimer: null,
  unsubscribeUpdates: null,
  unsubscribeAuto: null,
};

function cacheElements() {
  els.adminPill = $('#adminPill');
  els.adminLabel = $('#adminLabel');
  els.adminState = $('#adminState');
  els.elevateBtn = $('#elevateBtn');
  els.elevationHistoryRows = $('#elevationHistoryRows');
  els.elevationHistoryEmpty = $('#elevationHistoryEmpty');
  els.elevationHistoryCount = $('#elevationHistoryCount');
  els.exportElevationHistory = $('#exportElevationHistory');
  els.batteryCard = $('#batteryCard');
  els.batteryState = $('#batteryState');
  els.batteryDetail = $('#batteryDetail');
  els.batteryCharge = $('#batteryCharge');
  els.batteryHealth = $('#batteryHealth');
  els.batteryCycles = $('#batteryCycles');
  els.batteryTime = $('#batteryTime');
  els.wearCard = $('#wearCard');
  els.wearState = $('#wearState');
  els.wearDetail = $('#wearDetail');
  els.wearEstimate = $('#wearEstimate');
  els.wearFill = $('#wearFill');
  els.wearMark = $('#wearMark');
  els.wearMeter = $('#wearMeter');
  els.batteryHistoryCard = $('#batteryHistoryCard');
  els.batteryHistoryState = $('#batteryHistoryState');
  els.batteryHistoryDetail = $('#batteryHistoryDetail');
  els.batteryHistoryLoad = $('#batteryHistoryLoad');
  els.batteryHistoryChart = $('#batteryHistoryChart');
  els.batteryHistoryLine = $('#batteryHistoryLine');
  els.batteryHistoryFirst = $('#batteryHistoryFirst');
  els.batteryHistoryLast = $('#batteryHistoryLast');
  els.batteryHistoryStart = $('#batteryHistoryStart');
  els.batteryHistoryEnd = $('#batteryHistoryEnd');
  els.signatureCard = $('#signatureCard');
  els.signatureState = $('#signatureState');
  els.signatureDetail = $('#signatureDetail');
  els.signatureStatus = $('#signatureStatus');
  els.signatureTrust = $('#signatureTrust');
  els.signatureHash = $('#signatureHash');
  els.copySignatureHash = $('#copySignatureHash');
  els.releaseCard = $('#releaseCard');
  els.releaseState = $('#releaseState');
  els.releaseDetail = $('#releaseDetail');
  els.releaseList = $('#releaseList');
  els.releaseRetry = $('#releaseRetry');
  els.releaseSizes = $('#releaseSizes');
  els.releaseSizeBars = $('#releaseSizeBars');
  els.releaseSizeSummary = $('#releaseSizeSummary');
  els.doctorPanel = $('#doctorPanel');
  els.doctorRows = $('#doctorRows');
  els.doctorSub = $('#doctorSub');
  els.doctorClose = $('#doctorClose');
  els.doctorCopy = $('#doctorCopy');
  els.liveStamp = $('#liveStamp');
  els.cpuModel = $('#cpuModel');
  els.cpuCoresTag = $('#cpuCoresTag');
  els.cpuLoad = $('#cpuLoad');
  els.cpuBar = $('#cpuBar');
  els.cpuDetail = $('#cpuDetail');
  els.cpuSpeed = $('#cpuSpeed');
  els.gpuModel = $('#gpuModel');
  els.gpuVram = $('#gpuVram');
  els.gpuVendor = $('#gpuVendor');
  els.gpuDisplay = $('#gpuDisplay');
  els.ramTag = $('#ramTag');
  els.ramUsed = $('#ramUsed');
  els.ramTotal = $('#ramTotal');
  els.ramBar = $('#ramBar');
  els.ramPercent = $('#ramPercent');
  els.ramFree = $('#ramFree');
  els.ramOptimizeBtn = $('#ramOptimizeBtn');
  els.autoOptimizeBtn = $('#autoOptimizeBtn');
  els.autoOptimizeStatus = $('#autoOptimizeStatus');
  els.networkOptimizeBtn = $('#networkOptimizeBtn');
  els.networkStatus = $('#networkStatus');
  els.latencyProbe = $('#latencyProbe');
  els.latencyTestBtn = $('#latencyTestBtn');
  els.latencyResult = $('#latencyResult');
  els.latencyQuality = $('#latencyQuality');
  els.latencyHint = $('#latencyHint');
  els.optimizeBtn = $('#optimizeBtn');
  els.quickCard = $('#quickCard');
  els.quickStatus = $('#quickStatus');
  els.quickSystemState = $('#quickSystemState');
  els.quickOptimizeBtn = $('#quickOptimizeBtn');
  els.optimizePcBtn = $('#optimizePcBtn');
  els.primarySectionTitleText = $('#primarySectionTitleText');
  els.primarySectionNote = $('#primarySectionNote');
  els.quickKickerText = $('#quickKickerText');
  els.quickRamFact = $('#quickRamFact');
  els.quickNetworkFact = $('#quickNetworkFact');
  els.quickNote = $('#quickNote');
  els.quickActionTitle = $('#quickActionTitle');
  els.quickActionDetail = $('#quickActionDetail');
  els.scoreSectionNote = $('#scoreSectionNote');
  els.quickDialog = $('#quickDialog');
  els.quickDialogTitle = $('#quickDialogTitle');
  els.quickDialogLeadText = $('#quickDialogLeadText');
  els.quickDialogProfileValue = $('#quickDialogProfileValue');
  els.quickDialogRamRow = $('#quickDialogRamRow');
  els.quickDialogRam = $('#quickDialogRam');
  els.quickDialogDevice = $('#quickDialogDevice');
  els.quickDialogSystem = $('#quickDialogSystem');
  els.quickDialogScore = $('#quickDialogScore');
  els.quickDialogWarning = $('#quickDialogWarning');
  els.quickDialogConfirm = $('#quickDialogConfirm');
  els.standardOptimizeBtn = $('#standardOptimizeBtn');
  els.quickDialogCancel = $('#quickDialogCancel');
  els.quickDialogClose = $('#quickDialogClose');
  els.auditCard = $('#auditCard');
  els.auditSummary = $('#auditSummary');
  els.auditGrid = $('#auditGrid');
  els.auditRefresh = $('#auditRefresh');
  els.advancedPanel = $('#advancedPanel');
  els.startupBadge = $('#startupBadge');
  els.startupStatus = $('#startupStatus');
  els.startupRefresh = $('#startupRefresh');
  els.startupList = $('#startupList');
  els.taskbarTool = $('#taskbarTool');
  els.taskbarBadge = $('#taskbarBadge');
  els.taskbarStatus = $('#taskbarStatus');
  els.taskbarSummary = $('#taskbarSummary');
  els.taskbarBackup = $('#taskbarBackup');
  els.taskbarRestore = $('#taskbarRestore');
  els.serviceBadge = $('#serviceBadge');
  els.serviceStatus = $('#serviceStatus');
  els.serviceApply = $('#serviceApply');
  els.serviceRestore = $('#serviceRestore');
  els.serviceList = $('#serviceList');
  els.processBadge = $('#processBadge');
  els.processStatus = $('#processStatus');
  els.processRefresh = $('#processRefresh');
  els.processList = $('#processList');
  els.networkAudit = $('#networkAudit');
  els.networkAuditTitle = $('#networkAuditTitle');
  els.networkAuditGrid = $('#networkAuditGrid');
  els.networkAuditRefresh = $('#networkAuditRefresh');
  els.networkAuditHint = $('#networkAuditHint');
  els.tcpApply = $('#tcpApply');
  els.tcpRestore = $('#tcpRestore');
  els.tcpToolStatus = $('#tcpToolStatus');
  els.tcpBadge = $('#tcpBadge');
  els.dnsTool = $('#dnsTool');
  els.dnsResults = $('#dnsResults');
  els.dnsBadge = $('#dnsBadge');
  els.dnsStatus = $('#dnsStatus');
  els.dnsBenchmark = $('#dnsBenchmark');
  els.dnsApply = $('#dnsApply');
  els.dnsRestore = $('#dnsRestore');
  els.storageTool = $('#storageTool');
  els.storageResults = $('#storageResults');
  els.storageBadge = $('#storageBadge');
  els.storageStatus = $('#storageStatus');
  els.storageRefresh = $('#storageRefresh');
  els.storageTrim = $('#storageTrim');
  els.powerTool = $('#powerTool');
  els.powerValues = $('#powerValues');
  els.powerApply = $('#powerApply');
  els.powerRestore = $('#powerRestore');
  els.powerStatus = $('#powerStatus');
  els.powerBadge = $('#powerBadge');
  els.powerThrottlingTool = $('#powerThrottlingTool');
  els.powerThrottlingValues = $('#powerThrottlingValues');
  els.powerThrottlingApply = $('#powerThrottlingApply');
  els.powerThrottlingRestore = $('#powerThrottlingRestore');
  els.powerThrottlingStatus = $('#powerThrottlingStatus');
  els.powerThrottlingBadge = $('#powerThrottlingBadge');
  els.ultimatePerformanceTool = $('#ultimatePerformanceTool');
  els.ultimatePerformanceValues = $('#ultimatePerformanceValues');
  els.ultimatePerformanceApply = $('#ultimatePerformanceApply');
  els.ultimatePerformanceRestore = $('#ultimatePerformanceRestore');
  els.ultimatePerformanceStatus = $('#ultimatePerformanceStatus');
  els.ultimatePerformanceBadge = $('#ultimatePerformanceBadge');
  els.tweakAuditTool = $('#tweakAuditTool');
  els.tweakAuditBadge = $('#tweakAuditBadge');
  els.tweakAuditStatus = $('#tweakAuditStatus');
  els.openTweakAudit = $('#openTweakAudit');
  els.tweakAuditDialog = $('#tweakAuditDialog');
  els.tweakAuditTitle = $('#tweakAuditTitle');
  els.tweakAuditClose = $('#tweakAuditClose');
  els.tweakAuditSummary = $('#tweakAuditSummary');
  els.tweakAuditPurposeFilters = $('#tweakAuditPurposeFilters');
  els.tweakAuditEvidenceFilters = $('#tweakAuditEvidenceFilters');
  els.tweakAuditList = $('#tweakAuditList');
  els.auditMeta = $('#auditMeta');
  els.performanceCard = $('#performanceCard');
  els.scoreGauge = $('#scoreGauge');
  els.scoreArc = $('#scoreArc');
  els.scoreValue = $('#scoreValue');
  els.scoreGrade = $('#scoreGrade');
  els.scoreSummary = $('#scoreSummary');
  els.scoreDelta = $('#scoreDelta');
  els.scoreCategories = $('#scoreCategories');
  els.scoreNote = $('#scoreNote');
  els.bottleneckStrip = $('#bottleneckStrip');
  els.bottleneckTitle = $('#bottleneckTitle');
  els.bottleneckDetail = $('#bottleneckDetail');
  els.bottleneckGpu = $('#bottleneckGpu');
  els.bottleneckCpu = $('#bottleneckCpu');
  els.bottleneckAdvice = $('#bottleneckAdvice');
  els.scoreRefresh = $('#scoreRefresh');
  els.scoreRecommendations = $('#scoreRecommendations');
  els.scoreTrend = $('#scoreTrend');
  els.scoreTrendLine = $('#scoreTrendLine');
  els.scoreTrendLabel = $('#scoreTrendLabel');
  els.scoreTrendRange = $('#scoreTrendRange');
  els.rollbackStatus = $('#rollbackStatus');
  els.rollbackTool = $('#rollbackTool');
  els.rollbackBadge = $('#rollbackBadge');
  els.restoreWindowsBtn = $('#restoreWindowsBtn');
  els.clearShaderCaches = $('#clearShaderCaches');
  els.ctaIcon = $('#ctaIcon');
  els.ctaTitle = $('#ctaTitle');
  els.ctaSub = $('#ctaSub');
  els.detectChips = $('#detectChips');
  els.advStatus = $('#advStatus');
  els.historyList = $('#historyList');
  els.historyEmpty = $('#historyEmpty');
  els.clearHistory = $('#clearHistory');
  els.copyReport = $('#copyReport');
  els.updateCard = $('#updateCard');
  els.updateVersion = $('#updateVersion');
  els.updateStatus = $('#updateStatus');
  els.updateProgress = $('#updateProgress');
  els.updateProgressBar = $('#updateProgressBar');
  els.updateAction = $('#updateAction');
  els.console = $('#console');
  els.consoleEmpty = $('#consoleEmpty');
  els.logState = $('#logState');
  els.clearLog = $('#clearLog');
  els.appVersion = $('#appVersion');
  els.toast = $('#toast');
  els.titlebar = $('#titlebar');
}

function unwrap(result) {
  if (!result || typeof result !== 'object') throw new Error('Invalid response from the main process.');
  if (result.ok === false) throw new Error(result.error || 'Unknown error.');
  return result.data;
}

async function invoke(method, ...args) {
  return unwrap(await method(...args));
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let scaled = value / 1024;
  let index = 0;
  while (scaled >= 1024 && index < units.length - 1) {
    scaled /= 1024;
    index += 1;
  }
  return `${scaled.toLocaleString('en-US', { maximumFractionDigits: 0 })} ${units[index]}`;
}

function formatMemory(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value === 0) return '0 MB';
  if (value < GB) return `${Math.max(1, Math.round(value / (1024 * 1024)))} MB`;
  const gb = Math.round((value / GB) * 10) / 10;
  return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
}

// Round the memory share for the tile. A rounded 100 next to free memory
// reads as a full PC, so the text stays at 99 while any memory is free.
function memoryUsedPercent(used, total) {
  if (!(Number(total) > 0)) return 0;
  const percent = Math.max(0, Math.min(100, (Number(used) / Number(total)) * 100));
  return Number(total) - Number(used) > 0 ? Math.min(99, Math.round(percent)) : Math.round(percent);
}

/* ---------------- Rendering ---------------- */

function renderQuickMode() {
  if (!els.quickCard) return;
  let dataState = 'detecting';
  let status = 'Scanning Windows, memory and network…';
  let ready = false;

  if (state.auditError) {
    const nonWindows = state.info?.isWindows === false;
    dataState = nonWindows ? 'idle' : 'error';
    status = nonWindows
      ? 'Windows settings are read on Windows. The rest of the app works here.'
      : 'Windows settings could not be read. Check the app log.';
  } else if (state.info) {
    dataState = 'ready';
    status = 'Ready to optimize Windows, privacy, memory and network.';
    ready = true;
  }

  if (state.busy) status = 'Applying changes… keep the app open.';

  const auditWarnings = Array.isArray(state.audit?.items)
    ? state.audit.items.filter((item) => item.state === 'warn').length
    : null;
  if (els.quickSystemState) {
    els.quickSystemState.textContent = state.auditError
      ? 'Check app log'
      : auditWarnings === null
        ? 'Checking…'
        : auditWarnings
          ? `${auditWarnings} to review`
          : 'Ready';
  }

  els.quickCard.dataset.state = dataState;
  els.quickStatus.textContent = status;
  if (els.quickKickerText) els.quickKickerText.textContent = 'Local · reversible';
  if (els.quickRamFact) els.quickRamFact.textContent = 'Smart trim';
  if (els.quickNetworkFact) els.quickNetworkFact.textContent = 'DNS + TCP';
  if (els.quickNote) {
    els.quickNote.textContent =
      'Windows 10/11 desktop or laptop. Reversible Windows and privacy tuning, memory care, network and power. Nothing runs until you confirm.';
  }
  if (els.quickActionTitle) els.quickActionTitle.textContent = state.busy ? 'WORKING…' : 'OPTIMIZE PC';
  if (els.optimizePcBtn) {
    els.optimizePcBtn.disabled = state.busy || !ready;
    els.optimizePcBtn.title = state.busy
      ? 'Optimization in progress.'
      : ready
        ? 'Apply reversible Windows, privacy, memory, network and power changes. Requires confirmation.'
        : status;
  }
}

let adminRelaunchPending = false;
let lastAdminInfo = { isAdmin: false };
const ELEVATION_HISTORY_KEY = 'ezuryseth.elevationHistory.v1';
const ELEVATION_HISTORY_LIMIT = 5;

function readElevationHistory() {
  try {
    const raw = window.localStorage.getItem(ELEVATION_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, ELEVATION_HISTORY_LIMIT) : [];
  } catch {
    return [];
  }
}

function addElevationEntry(history, result, reason, at = Date.now()) {
  const entry = {
    at: Number(at) || Date.now(),
    result: String(result || 'unknown'),
    reason: String(reason || 'No reason recorded').slice(0, 120),
  };
  return [entry, ...(Array.isArray(history) ? history : [])].slice(0, ELEVATION_HISTORY_LIMIT);
}

function storeElevationEntry(result, reason) {
  try {
    const history = addElevationEntry(readElevationHistory(), result, reason);
    window.localStorage.setItem(ELEVATION_HISTORY_KEY, JSON.stringify(history));
    renderElevationHistory();
  } catch {
    // Storage can be full or disabled. The live status still shows the result.
  }
}

function elevationHistoryCsv(history) {
  const cell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const rows = [['when', 'result', 'reason']];
  for (const entry of history) {
    rows.push([new Date(entry.at).toISOString(), entry.result, entry.reason]);
  }
  return rows.map((row) => row.map(cell).join(',')).join('\r\n');
}

function downloadElevationHistory() {
  const text = elevationHistoryCsv(readElevationHistory());
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ezuryseth-elevation-history.csv';
  link.click();
  URL.revokeObjectURL(url);
}

function renderElevationHistory() {
  if (!els.elevationHistoryRows) return;
  const history = readElevationHistory();
  els.elevationHistoryRows.textContent = '';
  if (els.elevationHistoryEmpty) els.elevationHistoryEmpty.hidden = history.length > 0;
  if (els.elevationHistoryCount) {
    els.elevationHistoryCount.textContent = history.length
      ? `${history.length} recorded` : 'No attempts';
  }
  if (els.exportElevationHistory) els.exportElevationHistory.disabled = history.length === 0;
  if (typeof document.createElement !== 'function') return;
  for (const entry of history) {
    const row = document.createElement('li');
    row.className = 'elevation-history-row';
    row.dataset.result = entry.result;
    const when = new Date(entry.at).toLocaleString();
    row.textContent = `${when} · ${entry.result} · ${entry.reason}`;
    els.elevationHistoryRows.appendChild(row);
  }
}

function renderAdmin(info) {
  renderElevationHistory();
  lastAdminInfo = info;
  const pending = adminRelaunchPending;
  els.adminPill.dataset.state = pending ? 'pending' : info.isAdmin ? 'admin' : 'standard';
  els.adminLabel.textContent = pending
    ? 'UAC pending'
    : info.isAdmin ? 'Administrator' : 'Standard mode';
  if (els.adminState) {
    els.adminState.textContent = pending
      ? 'Accept the Windows prompt'
      : info.isAdmin ? 'Full access' : 'Limited: some cleanups need approval';
  }
  els.adminPill.title = pending
    ? 'Waiting for the Windows elevation prompt'
    : info.isAdmin
      ? 'Administrator rights are active'
      : 'Run as administrator to clean C:\\Windows\\Temp';
  els.elevateBtn.hidden = Boolean(info.isAdmin);
  els.elevateBtn.disabled = pending;
}

function formatDisplay(display) {
  if (!display || !display.width || !display.height) return '—';
  const size = `${display.width} × ${display.height}`;
  return display.refreshRate ? `${size} · ${display.refreshRate} Hz` : size;
}

async function loadStaticInfo() {
  try {
    const data = await invoke(api.getStaticInfo);
    els.cpuModel.textContent = data.cpu.brand || 'CPU not detected';
    els.cpuModel.title = data.cpu.brand || '';
    els.cpuCoresTag.textContent = data.cpu.cores ? `${data.cpu.cores} threads` : '—';
    els.cpuDetail.textContent = data.cpu.physicalCores ? `${data.cpu.physicalCores} cores` : 'Processor';
    els.cpuSpeed.textContent = data.cpu.speed ? `${Math.round(data.cpu.speed)} GHz` : '';

    if (data.ram.total) {
      els.ramTag.textContent = formatMemory(data.ram.total);
      els.ramTotal.textContent = `/ ${formatMemory(data.ram.total)}`;
      els.ramFree.textContent = '— free';
    }
    if (els.quickActionDetail) {
      const system = data.os.name || 'Windows 10/11';
      const ram = data.ram.total ? `${formatMemory(data.ram.total)} RAM` : 'RAM check';
      els.quickActionDetail.textContent = `${system} · ${ram}`;
    }
  } catch (error) {
    console.warn('Could not read hardware:', error);
    els.cpuModel.textContent = 'CPU unavailable';
    if (els.quickActionDetail) els.quickActionDetail.textContent = 'Windows 10/11 · RAM check unavailable';
  } finally {
    markBoot('staticReady');
  }
}

async function loadDeviceInfo() {
  try {
    const device = await invoke(api.getDeviceInfo);
    if (els.quickDialogDevice) {
      els.quickDialogDevice.textContent = device?.label || 'Unknown device';
    }
  } catch {
    if (els.quickDialogDevice) els.quickDialogDevice.textContent = 'Unknown device';
  }
}

function formatBatteryMinutes(minutes) {
  const value = Number(minutes);
  if (!Number.isFinite(value) || value <= 0) return '—';
  const whole = Math.round(value);
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  return hours > 0 ? `${hours} h ${rest} min` : `${rest} min`;
}

function renderBatteryHealth(battery) {
  if (!els.batteryCard) return;
  const data = battery && typeof battery === 'object' ? battery : {};
  const available = data.available === true;
  const readNumber = (value) => (value === null || value === undefined ? NaN : Number(value));
  const percent = readNumber(data.percent);
  const health = readNumber(data.health);
  const cycles = readNumber(data.cycles);

  els.batteryCard.dataset.state = available ? 'ready' : 'unavailable';
  els.batteryState.textContent = data.state || (available ? 'Battery present' : 'AC power');
  els.batteryDetail.textContent =
    data.detail || (available ? 'Battery data is ready.' : 'No battery data is available.');
  els.batteryCharge.textContent = Number.isFinite(percent) ? `${percent}%` : '—';
  els.batteryHealth.textContent = Number.isFinite(health) ? `${health}%` : '—';
  els.batteryCycles.textContent = Number.isFinite(cycles) ? String(cycles) : '—';
  els.batteryTime.textContent = formatBatteryMinutes(data.minutes);

  if (els.batteryHealth) {
    const worn = Number.isFinite(health) && health < 80;
    els.batteryHealth.dataset.tone = worn ? 'warn' : 'ok';
    els.batteryHealth.title = Number.isFinite(health)
      ? 'Full charge capacity divided by design capacity.'
      : '';
  }
  els.batteryCard.setAttribute(
    'aria-label',
    `${els.batteryState.textContent}. ${els.batteryDetail.textContent}`
  );
  renderBatteryWear(data);
}

function batteryRunway(health, cycles) {
  const h = Number(health);
  const c = Number(cycles);
  if (!Number.isFinite(h) || h <= 0) return { state: 'none' };
  const current = Math.min(100, Math.max(0, h));
  if (!Number.isFinite(c) || c <= 0) return { state: 'unknown', health: current };
  const wear = 100 - current;
  if (wear <= 0.5) return { state: 'fresh', health: current, cycles: c, wear: 0 };
  const perCycle = wear / c;
  if (!(perCycle > 0)) return { state: 'unknown', health: current, cycles: c };
  if (current <= 80) return { state: 'replace', health: current, cycles: c, wear: Math.round(wear * 10) / 10 };
  return {
    state: 'ready',
    health: current,
    cycles: c,
    wear: Math.round(wear * 10) / 10,
    left: Math.ceil((current - 80) / perCycle),
  };
}

function renderBatteryWear(data) {
  if (!els.wearCard) return;
  const available = data.available === true;
  const runway = available ? batteryRunway(data.health, data.cycles) : { state: 'none' };
  const health = Number.isFinite(runway.health) ? runway.health : 0;
  const fill = Math.min(100, Math.max(0, health));
  els.wearFill.style.width = `${fill}%`;
  els.wearMark.style.left = '80%';
  els.wearCard.dataset.state = runway.state === 'ready' || runway.state === 'fresh' ? 'ready' : 'unavailable';
  els.wearFill.dataset.tone = runway.state === 'replace' ? 'warn' : 'ok';
  const meterLabel = Number.isFinite(runway.health)
    ? `${runway.health}% battery health. The replacement line is at 80%.`
    : 'Battery health is not available. The replacement line is at 80%.';
  els.wearMeter.setAttribute('aria-label', meterLabel);
  if (Number.isFinite(runway.health)) {
    els.wearMeter.setAttribute('aria-valuenow', String(runway.health));
    els.wearMeter.setAttribute(
      'aria-valuetext',
      `${runway.health} percent battery health; the replacement line is 80 percent`
    );
  } else {
    els.wearMeter.removeAttribute('aria-valuenow');
    els.wearMeter.removeAttribute('aria-valuetext');
  }
  if (runway.state === 'ready') {
    els.wearState.textContent = `About ${runway.left} cycles to 80%`;
    els.wearDetail.textContent = `Linear estimate from ${runway.health}% health and ${runway.cycles} cycles. ${runway.wear}% wear so far. Not a guarantee.`;
    els.wearEstimate.textContent = `${runway.left} left`;
  } else if (runway.state === 'fresh') {
    els.wearState.textContent = 'No wear measured yet';
    els.wearDetail.textContent = 'Windows reports 100% health. Run another check after more cycles for an estimate.';
    els.wearEstimate.textContent = 'fresh';
  } else if (runway.state === 'replace') {
    els.wearState.textContent = 'At the 80% line';
    els.wearDetail.textContent = `Health is ${runway.health}%. Plan a replacement battery if runtime is too short.`;
    els.wearEstimate.textContent = 'plan';
  } else if (runway.state === 'unknown') {
    els.wearState.textContent = 'Cycle count not reported';
    els.wearDetail.textContent = `Health is ${runway.health}%. Windows did not return a cycle count, so the runway is unknown.`;
    els.wearEstimate.textContent = '—';
  } else {
    els.wearState.textContent = 'No battery to project';
    els.wearDetail.textContent = 'This desktop runs on AC power. The wear runway needs a laptop battery.';
    els.wearEstimate.textContent = '—';
  }
}

async function loadBatteryHealth() {
  if (!els.batteryCard) return;
  if (!api?.getBattery) {
    renderBatteryHealth(null);
    return;
  }
  try {
    renderBatteryHealth(await invoke(api.getBattery));
  } catch {
    renderBatteryHealth({
      available: false,
      error: true,
      state: 'Battery unavailable',
      detail: 'Could not read the battery state.',
    });
  }
}

function shortDate(value) {
  const text = String(value || '');
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(5, 10) : '—';
}

function batteryHistoryModel(history) {
  const entries = (Array.isArray(history) ? history : [])
    .filter((entry) => entry && Number.isFinite(Number(entry.health)) && Number(entry.health) > 0)
    .slice(-8);
  if (entries.length < 2) {
    return { ready: false, count: entries.length, points: '', first: null, last: null };
  }
  const min = 70;
  const max = 100;
  const xStep = 224 / (entries.length - 1);
  const yFor = (health) => {
    const value = Math.max(min, Math.min(max, Number(health)));
    return Math.round((8 + ((max - value) / (max - min)) * 64) * 10) / 10;
  };
  const points = entries.map((entry, index) => {
    const x = Math.round((8 + index * xStep) * 10) / 10;
    return `${x},${yFor(entry.health)}`;
  }).join(' ');
  const first = entries[0];
  const last = entries[entries.length - 1];
  return {
    ready: true,
    count: entries.length,
    points,
    first,
    last,
    delta: Math.round((Number(last.health) - Number(first.health)) * 10) / 10,
  };
}

function batteryReportSummary(report) {
  if (!report || typeof report !== 'object') {
    return 'Not read yet. Open Capacity history and press Read report.';
  }
  if (report.available !== true) {
    return report.detail || report.state || 'The battery report is not available.';
  }
  const model = batteryHistoryModel(report.history);
  if (model.ready) {
    const direction = model.delta < 0 ? 'down' : model.delta > 0 ? 'up' : 'steady';
    const change = model.delta === 0 ? 'steady' : `${direction} ${Math.abs(model.delta)} points`;
    return `${model.count} daily readings. Full charge capacity ${change}, from ${model.first.health}% to ${model.last.health}% health.`;
  }
  if (Number.isFinite(Number(report.health))) {
    return `One capacity reading at ${report.health}% health. A second daily reading draws the line.`;
  }
  return 'The report is ready, but Windows returned no capacity history.';
}

function renderBatteryReport(report) {
  if (!els.batteryHistoryCard) return;
  const data = report && typeof report === 'object' ? report : {};
  const available = data.available === true;
  const model = batteryHistoryModel(data.history);
  state.batteryReport = data;
  els.batteryHistoryCard.dataset.state = available ? 'ready' : data.error ? 'unavailable' : 'idle';
  els.batteryHistoryLoad.disabled = false;
  els.batteryHistoryLoad.textContent = available ? 'Read again' : 'Try again';
  els.batteryHistoryLine.setAttribute('points', model.ready ? model.points : '');
  if (model.ready) {
    els.batteryHistoryFirst.removeAttribute('hidden');
    els.batteryHistoryLast.removeAttribute('hidden');
  } else {
    els.batteryHistoryFirst.setAttribute('hidden', '');
    els.batteryHistoryLast.setAttribute('hidden', '');
  }
  if (model.ready) {
    const firstPoint = model.points.split(' ')[0].split(',');
    const lastPoint = model.points.split(' ').pop().split(',');
    els.batteryHistoryFirst.setAttribute('cx', firstPoint[0]);
    els.batteryHistoryFirst.setAttribute('cy', firstPoint[1]);
    els.batteryHistoryLast.setAttribute('cx', lastPoint[0]);
    els.batteryHistoryLast.setAttribute('cy', lastPoint[1]);
    els.batteryHistoryStart.textContent = shortDate(model.first.date);
    els.batteryHistoryEnd.textContent = shortDate(model.last.date);
  } else {
    els.batteryHistoryStart.textContent = '—';
    els.batteryHistoryEnd.textContent = '—';
  }

  if (!available) {
    els.batteryHistoryState.textContent = data.state || 'Battery report unavailable';
    els.batteryHistoryDetail.textContent = data.detail || 'Windows did not return a battery report.';
    els.batteryHistoryChart.setAttribute(
      'aria-label',
      `Battery capacity history is not available. ${els.batteryHistoryDetail.textContent}`
    );
    return;
  }

  if (model.ready) {
    const change = model.delta === 0
      ? 'steady'
      : `${model.delta < 0 ? 'down' : 'up'} ${Math.abs(model.delta)} points`;
    els.batteryHistoryState.textContent = `Capacity ${change}`;
    els.batteryHistoryDetail.textContent =
      `${model.count} daily readings. The line is full charge capacity as a share of design capacity. The 80% line is the replacement guide.`;
    els.batteryHistoryChart.setAttribute(
      'aria-label',
      `Battery capacity history: ${model.count} readings from ${model.first.date} to ${model.last.date}. `
        + `Health ${model.first.health}% to ${model.last.health}%. The 80% line is shown.`
    );
    return;
  }

  if (Number.isFinite(Number(data.health))) {
    els.batteryHistoryState.textContent = 'One reading';
    els.batteryHistoryDetail.textContent =
      `Full charge is ${data.health}% of design capacity. Another daily reading draws the line.`;
    els.batteryHistoryChart.setAttribute(
      'aria-label',
      `Battery capacity history has one reading at ${data.health}% health. The 80% line is shown.`
    );
    return;
  }

  els.batteryHistoryState.textContent = 'No daily history';
  els.batteryHistoryDetail.textContent = 'Windows returned the battery, but no capacity history.';
  els.batteryHistoryChart.setAttribute('aria-label', 'Battery capacity history has no readings.');
}

async function loadBatteryReport() {
  if (!els.batteryHistoryCard || state.batteryReportBusy) return;
  if (!api || typeof api.getBatteryReport !== 'function') {
    renderBatteryReport({
      available: false,
      state: 'Battery report unavailable',
      detail: 'This build cannot read the Windows battery report.',
    });
    return;
  }
  state.batteryReportBusy = true;
  els.batteryHistoryLoad.disabled = true;
  els.batteryHistoryLoad.textContent = 'Reading…';
  els.batteryHistoryState.textContent = 'Reading Windows report…';
  els.batteryHistoryDetail.textContent = 'This can take a few seconds. It does not change any setting.';
  try {
    renderBatteryReport(await invoke(api.getBatteryReport));
  } catch (error) {
    renderBatteryReport({
      available: false,
      error: true,
      state: 'Battery report unavailable',
      detail: error.message || 'Windows did not return a battery report.',
    });
  } finally {
    state.batteryReportBusy = false;
    els.batteryHistoryLoad.disabled = false;
  }
}

function renderBuildSignature(signature) {
  if (!els.signatureCard) return;
  const data = signature && typeof signature === 'object' ? signature : {};
  const status = data.signed === true ? 'SIGNED' : data.available === true ? 'UNSIGNED' : 'UNKNOWN';
  els.signatureCard.dataset.state = data.available === true ? 'ready' : 'unavailable';
  els.signatureState.textContent = data.state || 'Signature unavailable';
  els.signatureDetail.textContent =
    data.detail || 'Windows did not return the build signature.';
  els.signatureStatus.textContent = status;
  els.signatureStatus.dataset.tone = data.signed === true ? '' : 'warn';
  els.signatureTrust.textContent = data.trusted === true ? 'Trusted' : data.signed === true ? 'Check' : 'No';
  state.buildHash = typeof data.hash === 'string' ? data.hash : '';
  if (els.signatureHash) {
    els.signatureHash.textContent = state.buildHash ? `${state.buildHash.slice(0, 12)}…` : '—';
    els.signatureHash.title = state.buildHash;
  }
  if (els.copySignatureHash) {
    els.copySignatureHash.disabled = !state.buildHash;
    els.copySignatureHash.textContent = 'copy hash';
  }
  els.signatureCard.setAttribute(
    'aria-label',
    `${els.signatureState.textContent}. ${els.signatureDetail.textContent}`
  );
}

async function copyBuildHash() {
  if (!state.buildHash) return;
  if (state.buildHashCopyTimer) clearTimeout(state.buildHashCopyTimer);
  try {
    await invoke(api.copyText, state.buildHash);
    els.copySignatureHash.textContent = 'copied';
  } catch {
    els.copySignatureHash.textContent = 'copy failed';
    showToast('Could not copy the build hash.', 'error');
  }
  state.buildHashCopyTimer = setTimeout(() => {
    els.copySignatureHash.textContent = 'copy hash';
  }, 1500);
}

async function loadBuildSignature() {
  if (!els.signatureCard) return;
  if (!api?.getBuildSignature) {
    renderBuildSignature(null);
    return;
  }
  try {
    renderBuildSignature(await invoke(api.getBuildSignature));
  } catch {
    renderBuildSignature({
      available: false,
      state: 'Signature unavailable',
      detail: 'Could not read the build signature.',
    });
  }
}

function buildAgeDays(value, now = Date.now()) {
  const at = Date.parse(value);
  if (!Number.isFinite(at)) return null;
  return Math.max(0, Math.floor((now - at) / 86400000));
}

function buildDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'date unknown';
  return date.toISOString().slice(0, 10);
}

function sizeText(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '';
  if (value >= 1024 * 1024 * 1024) return `${Math.round(value / (1024 * 1024 * 1024))} GB`;
  if (value >= 1024 * 1024) return `${Math.round(value / (1024 * 1024))} MB`;
  if (value >= 1024) return `${Math.round(value / 1024)} KB`;
  return `${Math.round(value)} B`;
}

function versionParts(value) {
  const match = String(value || '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  return match ? match.slice(1).map(Number) : null;
}

function compareVersions(left, right) {
  const a = versionParts(left);
  const b = versionParts(right);
  if (!a || !b) return null;
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
  }
  return 0;
}

function releaseSizeRows(payload) {
  const releases = Array.isArray(payload && payload.releases) ? payload.releases : [];
  const rows = releases.slice(0, 4).map((release) => {
    const bytes = Number(release.setup && release.setup.bytes);
    return { version: String(release.version || '?'), bytes: Number.isFinite(bytes) && bytes > 0 ? bytes : null };
  }).filter((row) => row.bytes !== null);
  const max = Math.max(0, ...rows.map((row) => row.bytes));
  return rows.map((row) => ({ ...row, pct: max ? Math.round((row.bytes / max) * 100) : 0 }));
}

function releaseSizeSummary(rows) {
  const list = Array.isArray(rows) ? rows.filter((row) => Number.isFinite(row.bytes) && row.bytes > 0) : [];
  if (!list.length) return null;
  const average = Math.round(list.reduce((sum, row) => sum + row.bytes, 0) / list.length);
  const delta = list.length > 1 ? list[0].bytes - list[1].bytes : null;
  return { average, delta };
}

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
  };
}

function doctorText(report) {
  const data = report || {};
  return [
    'Ezuryseth setup check',
    `Installed build: ${data.version || 'Unknown'}`,
    `Latest build: ${data.update || 'Unknown'}`,
    `This window: ${data.browser || 'Unknown'}`,
    `Account: ${data.account || 'Unknown'}`,
    `Battery chart: ${data.battery || 'Unknown'}`,
    `Missing data: ${data.missing || 'Unknown'}`,
    `Last error: ${`${data.error || 'Unknown'} ${data.cause || ''}`.trim()}`,
  ].join('\n');
}

function renderDoctor(report) {
  if (!els.doctorRows) return;
  els.doctorRows.replaceChildren();
  const rows = [
    ['Installed build', report.version],
    ['Latest build', report.update],
    ['This window', report.browser],
    ['Account', report.account],
    ['Battery chart', report.battery],
    ['Missing data', report.missing],
    ['Last error', `${report.error} ${report.cause}`.trim()],
  ];
  if (els.doctorCopy) els.doctorCopy.disabled = false;
  for (const [term, value] of rows) {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = term;
    dd.textContent = value;
    els.doctorRows.append(dt, dd);
  }
}

function renderReleaseSizes(payload) {
  if (!els.releaseSizes || !els.releaseSizeBars) return;
  const rows = releaseSizeRows(payload);
  els.releaseSizes.hidden = rows.length === 0;
  els.releaseSizeBars.replaceChildren();
  const summary = releaseSizeSummary(rows);
  if (els.releaseSizeSummary) {
    if (!summary) {
      els.releaseSizeSummary.textContent = '';
    } else {
      const delta = summary.delta === null
        ? 'no previous size'
        : summary.delta === 0
          ? 'same as previous'
          : `${summary.delta > 0 ? '+' : '-'}${formatBytes(Math.abs(summary.delta))} vs previous`;
      els.releaseSizeSummary.textContent = `Average ${formatBytes(summary.average)} · ${delta}`;
    }
  }
  for (const row of rows) {
    const bar = document.createElement('div');
    bar.className = 'release-size-row';
    bar.dataset.version = row.version;
    bar.dataset.pct = String(row.pct);
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', `v${row.version} setup size ${formatBytes(row.bytes)}`);
    const label = document.createElement('span');
    label.textContent = `v${row.version}`;
    const track = document.createElement('i');
    const fill = document.createElement('em');
    fill.style.width = `${row.pct}%`;
    track.append(fill);
    const size = document.createElement('b');
    size.textContent = formatBytes(row.bytes);
    bar.append(label, track, size);
    els.releaseSizeBars.append(bar);
  }
}

function renderReleaseHistory(payload) {
  state.releaseHistory = payload;
  if (!els.releaseCard) return;
  const releases = Array.isArray(payload && payload.releases) ? payload.releases : [];
  const shown = releases.slice(0, 4);
  const current = state.info && state.info.version;
  const newer = shown.filter((release) => compareVersions(release.version, current) === 1);
  els.releaseCard.dataset.state = shown.length ? 'ready' : 'unavailable';
  if (!shown.length) {
    els.releaseState.textContent = 'Build history unavailable';
  } else if (newer.length) {
    els.releaseState.textContent = `${newer.length} newer ${newer.length === 1 ? 'build' : 'builds'}`;
  } else if (shown.some((release) => compareVersions(release.version, current) === 0)) {
    els.releaseState.textContent = 'This build is current';
  } else {
    els.releaseState.textContent = `${shown.length} recent builds`;
  }
  els.releaseDetail.textContent = shown.length
    ? 'From GitHub releases. The hash is the setup asset.'
    : 'The GitHub release feed did not return a build.';
  if (!els.releaseList) return;
  if (els.releaseRetry) els.releaseRetry.hidden = shown.length > 0;
  els.releaseList.replaceChildren();
  for (const release of shown) {
    const row = document.createElement('li');
    const same = compareVersions(release.version, current) === 0;
    if (same) row.dataset.current = 'true';
    const label = document.createElement('strong');
    label.textContent = `v${String(release.version || '?')}`;
    if (same) {
      const flag = document.createElement('em');
      flag.className = 'release-flag';
      flag.textContent = 'installed';
      label.append(flag);
    } else if (compareVersions(release.version, current) === 1) {
      const flag = document.createElement('em');
      flag.className = 'release-flag release-flag-new';
      flag.textContent = 'newer';
      label.append(flag);
    }
    const detail = document.createElement('small');
    const digest = release.setup && release.setup.digest
      ? `${release.setup.digest.slice(0, 12)}…`
      : 'no setup hash';
    const downloads = release.setup && Number(release.setup.downloads) > 0
      ? ` · ${Number(release.setup.downloads)} ${Number(release.setup.downloads) === 1 ? 'download' : 'downloads'}`
      : '';
    const size = release.setup && Number(release.setup.bytes) > 0
      ? ` · ${sizeText(release.setup.bytes)}`
      : '';
    const age = buildAgeDays(release.publishedAt);
    const ageText = age === null ? '' : ` · ${age} ${age === 1 ? 'day' : 'days'} old`;
    detail.textContent = `${buildDate(release.publishedAt)}${ageText} · ${digest}${size}${downloads}`;
    row.append(label, detail);
    els.releaseList.append(row);
  }
  renderReleaseSizes(payload);
}

async function loadReleaseHistory() {
  if (!els.releaseCard) return;
  if (els.releaseRetry) els.releaseRetry.disabled = true;
  if (!api || typeof api.getReleaseHistory !== 'function') {
    renderReleaseHistory(null);
    if (els.releaseRetry) els.releaseRetry.disabled = false;
    return;
  }
  try {
    state.releaseError = null;
    renderReleaseHistory(await invoke(api.getReleaseHistory));
  } catch (error) {
    state.releaseError = error.message || 'The GitHub release feed did not answer.';
    renderReleaseHistory(null);
  } finally {
    if (els.releaseRetry) els.releaseRetry.disabled = false;
  }
}

async function loadGpuInfo() {
  try {
    const data = await invoke(api.getGpuInfo);
    els.gpuModel.textContent = data.gpu.model || 'GPU not detected';
    els.gpuModel.title = (data.gpu.allModels || []).join(' / ') || data.gpu.model || '';
    els.gpuVram.textContent = data.gpu.vramGB ? String(data.gpu.vramGB) : '—';
    els.gpuVendor.textContent = data.gpu.vendor || '—';
    els.gpuDisplay.textContent = formatDisplay(data.display);
    els.gpuDisplay.title = formatDisplay(data.display);
  } catch (error) {
    console.warn('Could not read graphics hardware:', error);
    els.gpuModel.textContent = 'GPU unavailable';
    els.gpuModel.title = '';
    els.gpuVram.textContent = '—';
    els.gpuVendor.textContent = '—';
    els.gpuDisplay.textContent = '—';
  } finally {
    markBoot('gpuReady');
  }
}

function renderLive(live) {
  state.live = live;
  const cpu = Math.max(0, Math.min(100, Number(live.cpuLoad) || 0));
  els.cpuLoad.textContent = String(Math.round(cpu));
  els.cpuBar.style.width = `${cpu}%`;
  els.cpuBar.classList.toggle('is-hot', cpu >= 85);

  const total = Number(live.memTotal) || 0;
  const used = Math.max(0, Number(live.memUsed) || 0);
  const percent = total ? (used / total) * 100 : 0;
  els.ramUsed.textContent = formatMemory(used);
  els.ramTotal.textContent = `/ ${formatMemory(total)}`;
  els.ramBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  els.ramBar.classList.toggle('is-hot', percent >= 88);
  els.ramPercent.textContent = `${memoryUsedPercent(used, total)}% in use`;
  els.ramFree.textContent = `${formatMemory(Math.max(0, total - used))} free`;
  els.liveStamp.title = `Updated at ${new Date().toLocaleTimeString('en-US', { hour12: false })}`;
  renderBottleneck();
}

function renderBottleneck() {
  if (!els.bottleneckStrip) return;
  const sample = state.bottleneck;
  const verdict = sample?.verdict || {
    state: 'loading',
    label: 'Reading GPU and CPU…',
    detail: 'A utilization sample, not a benchmark.',
    advice: '',
  };
  const gpuValue = Number(sample?.gpu?.utilization);
  const gpuPercent =
    sample?.gpu?.available && Number.isFinite(gpuValue)
      ? Math.max(0, Math.min(100, Math.round(gpuValue)))
      : null;
  const cpuValue = Number((sample?.live || state.live)?.cpuLoad);
  const cpuPercent = Number.isFinite(cpuValue)
    ? Math.max(0, Math.min(100, Math.round(cpuValue)))
    : null;

  els.bottleneckStrip.dataset.state = verdict.state || 'loading';
  els.bottleneckTitle.textContent = verdict.label || 'Reading GPU and CPU…';
  els.bottleneckDetail.textContent = verdict.detail || '';
  els.bottleneckAdvice.textContent = verdict.advice || '';
  els.bottleneckGpu.textContent = gpuPercent === null ? '—' : `${gpuPercent}%`;
  els.bottleneckCpu.textContent = cpuPercent === null ? '—' : `${cpuPercent}%`;
  els.bottleneckStrip.title = sample?.gpu?.source
    ? `GPU sample: ${sample.gpu.source}`
    : sample?.gpu?.reason || '';
}

function scoreTone(score) {
  const value = Number(score);
  if (!Number.isFinite(value)) return 'fair';
  if (value >= 85) return 'good';
  if (value >= 70) return 'fair';
  return 'weak';
}

const SCORE_HISTORY_KEY = 'ezuryseth.performanceHistory.v1';
const SCORE_HISTORY_LIMIT = 24;

function readScoreHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SCORE_HISTORY_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => ({
        score: Math.max(0, Math.min(100, Math.round(Number(entry?.score)))),
        at: typeof entry?.at === 'string' ? entry.at : new Date().toISOString(),
      }))
      .filter((entry) => Number.isFinite(entry.score));
  } catch {
    return [];
  }
}

function recordScoreHistory(score) {
  if (!state.scoreHistoryLoaded) {
    state.scoreHistory = readScoreHistory();
    state.scoreHistoryLoaded = true;
  }
  const value = Math.round(Number(score?.score));
  if (!Number.isFinite(value)) return;

  const at = new Date(score?.checkedAt || Date.now());
  const timestamp = Number.isNaN(at.getTime()) ? new Date() : at;
  const last = state.scoreHistory[state.scoreHistory.length - 1];
  const lastAt = last ? new Date(last.at).getTime() : NaN;
  if (last && last.score === value && Math.abs(timestamp.getTime() - lastAt) < 15000) {
    renderScoreTrend();
    return;
  }

  state.scoreHistory.push({ score: value, at: timestamp.toISOString() });
  if (state.scoreHistory.length > SCORE_HISTORY_LIMIT) {
    state.scoreHistory.splice(0, state.scoreHistory.length - SCORE_HISTORY_LIMIT);
  }
  try {
    localStorage.setItem(SCORE_HISTORY_KEY, JSON.stringify(state.scoreHistory));
  } catch {
    // The trend is optional; blocked storage must not break the score card.
  }
  renderScoreTrend();
}

function renderScoreTrend() {
  if (!els.scoreTrend || !els.scoreTrendLine) return;
  const points = state.scoreHistory.slice(-12);
  if (points.length < 2) {
    els.scoreTrend.hidden = true;
    return;
  }

  const width = 160;
  const height = 30;
  const pad = 4;
  const values = points.map((point) => point.score);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const coords = points
    .map((point, index) => {
      const x = pad + (index / (points.length - 1)) * (width - pad * 2);
      const y =
        span === 0
          ? height / 2
          : height - pad - ((point.score - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  els.scoreTrendLine.setAttribute('points', coords);
  els.scoreTrend.hidden = false;
  if (els.scoreTrendLabel) {
    els.scoreTrendLabel.textContent = `Recent checks · ${points.length}`;
  }
  if (els.scoreTrendRange) {
    els.scoreTrendRange.textContent = `${points[0].score} → ${points[points.length - 1].score}`;
  }
  els.scoreTrend.title = points
    .map((point) => {
      const date = new Date(point.at);
      const label = Number.isNaN(date.getTime())
        ? ''
        : `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${date.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}`;
      return `${point.score}${label ? ` · ${label}` : ''}`;
    })
    .join('\n');
}

function renderPerformanceScore(score, { before = null, record = true } = {}) {
  if (!els.performanceCard || !score) return;
  const value = Math.max(0, Math.min(100, Math.round(Number(score.score) || 0)));
  const tone = scoreTone(value);

  els.performanceCard.dataset.state = 'ready';
  els.performanceCard.dataset.tone = tone;
  els.scoreGauge.style.setProperty('--score-angle', `${value * 3.6}deg`);
  if (els.scoreArc) els.scoreArc.style.strokeDashoffset = String(100 - value);
  els.scoreGauge.setAttribute(
    'aria-label',
    `PC health score ${value} out of 100, ${score.grade || 'checked'}`
  );
  els.scoreValue.textContent = String(value);
  els.scoreGrade.textContent = score.grade || 'Checked';
  els.scoreSummary.textContent = score.summary || 'PC score ready.';
  if (els.scoreRefresh) {
    els.scoreRefresh.disabled = false;
    els.scoreRefresh.textContent = 'Recheck';
  }

  const previous = Number(before?.score);
  if (before && Number.isFinite(previous)) {
    const previousValue = Math.max(0, Math.min(100, Math.round(previous)));
    const delta = value - previousValue;
    const noise = Math.abs(delta) <= 2;
    els.scoreDelta.hidden = false;
    els.scoreDelta.dataset.tone = noise ? 'flat' : delta > 0 ? 'up' : 'down';
    els.scoreDelta.textContent = `Before ${previousValue} → now ${value} (${delta > 0 ? '+' : ''}${delta})${
      noise ? ' · within normal variation' : ''
    }`;
  } else if (els.scoreDelta) {
    els.scoreDelta.hidden = true;
    els.scoreDelta.textContent = '';
  }

  const previousById = new Map(
    (Array.isArray(before?.categories) ? before.categories : []).map((category) => [category.id, category])
  );

  if (els.scoreCategories) {
    els.scoreCategories.textContent = '';
    const categories = Array.isArray(score.categories) ? score.categories : [];
    for (const category of categories) {
      const available = category.available === true && Number.isFinite(Number(category.score));
      const categoryScore = available ? Math.max(0, Math.min(100, Math.round(Number(category.score)))) : null;
      const item = document.createElement('div');
      item.className = 'score-category';
      item.dataset.tone = available ? scoreTone(categoryScore) : 'unknown';

      const head = document.createElement('div');
      head.className = 'score-category-head';
      const label = document.createElement('span');
      label.textContent = category.label || category.id || 'Check';

      const metrics = document.createElement('span');
      metrics.className = 'score-category-metrics';
      const valueElement = document.createElement('strong');
      valueElement.textContent = available ? `${categoryScore}` : '—';

      const previousCategory = previousById.get(category.id);
      const previousScore =
        previousCategory?.available === true ? Number(previousCategory.score) : null;
      const deltaElement = document.createElement('em');
      deltaElement.className = 'score-category-delta';
      if (available && Number.isFinite(previousScore)) {
        const delta = categoryScore - Math.round(previousScore);
        deltaElement.textContent = delta === 0 ? '=' : `${delta > 0 ? '+' : ''}${delta}`;
        deltaElement.dataset.tone = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
        deltaElement.title = `Before ${Math.round(previousScore)} · now ${categoryScore}`;
      } else {
        deltaElement.hidden = true;
      }

      metrics.append(valueElement, deltaElement);
      head.append(label, metrics);

      const bar = document.createElement('div');
      bar.className = 'score-category-bar';
      const fill = document.createElement('span');
      fill.style.width = available ? `${categoryScore}%` : '0%';
      bar.append(fill);

      const detail = document.createElement('small');
      detail.textContent = category.detail || (available ? 'Checked' : 'Not available in this check');
      detail.title = detail.textContent;

      item.append(head, bar, detail);
      els.scoreCategories.append(item);
    }
  }

  if (els.scoreRecommendations) {
    const recommendations = (Array.isArray(score.recommendations) ? score.recommendations : [])
      .filter((recommendation) => recommendation && !/No obvious bottleneck/i.test(recommendation))
      .slice(0, 3);
    els.scoreRecommendations.textContent = '';
    els.scoreRecommendations.hidden = recommendations.length === 0;
    for (const recommendation of recommendations) {
      const item = document.createElement('li');
      item.textContent = recommendation;
      els.scoreRecommendations.append(item);
    }
  }

  if (els.scoreNote) {
    const confidence =
      score.confidence === 'high'
        ? 'Complete check'
        : score.confidence === 'medium'
          ? 'Partial check'
          : 'Limited check';
    const checkedAt = new Date(score.checkedAt || Date.now());
    const checked = Number.isNaN(checkedAt.getTime())
      ? ''
      : ` · Checked ${checkedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    els.scoreNote.textContent = `${confidence}${checked} · A readiness check, not a benchmark.`;
  }

  if (record) recordScoreHistory(score);
}

async function loadPerformanceScore({ measureNetwork = false, before = null, audit = null, record = true } = {}) {
  if (!api?.getPerformanceScore || !els.performanceCard || state.performanceBusy) return;
  state.performanceBusy = true;
  state.performanceError = null;
  if (els.scoreRefresh) {
    els.scoreRefresh.disabled = true;
    els.scoreRefresh.textContent = 'Checking…';
  }
  if (!state.performance) {
    els.performanceCard.dataset.state = 'loading';
    els.scoreGrade.textContent = 'Checking…';
    els.scoreSummary.textContent = 'Reading CPU, memory, storage and Windows settings.';
  }

  try {
    const score = await invoke(api.getPerformanceScore, {
      measureNetwork,
      audit,
    });
    state.performance = score;
    renderPerformanceScore(score, { before: before || state.scoreBaseline, record });
    markBoot('scoreReady');
  } catch (error) {
    state.performanceError = error.message;
    els.performanceCard.dataset.state = 'error';
    els.scoreGrade.textContent = 'Check unavailable';
    els.scoreSummary.textContent = 'The PC score could not be read. Try Recheck.';
    if (els.scoreNote) els.scoreNote.textContent = error.message;
  } finally {
    state.performanceBusy = false;
    if (els.scoreRefresh) {
      els.scoreRefresh.disabled = false;
      els.scoreRefresh.textContent = 'Recheck';
    }
  }
}

async function capturePerformanceScore({ measureNetwork = false, latency = null } = {}) {
  if (!api?.getPerformanceScore) return null;
  try {
    return await invoke(api.getPerformanceScore, { measureNetwork, latency });
  } catch (error) {
    console.warn('PC score:', error.message);
    return null;
  }
}

function renderTweakAuditCard() {
  if (!els.tweakAuditTool || !state.tweakAudit) return;
  const { total, purposeCounts, skippedForOs, windowsName } = state.tweakAudit;
  const skipped = Array.isArray(skippedForOs) ? skippedForOs.length : 0;
  const osNote = skipped
    ? ` ${skipped} Windows 11-only value${skipped === 1 ? ' is' : 's are'} skipped on ${windowsName || 'this Windows version'}.`
    : '';
  els.tweakAuditTool.dataset.state = 'ready';
  if (els.tweakAuditTitle) {
    els.tweakAuditTitle.textContent = `${total} tweaks on this PC, by purpose`;
  }
  if (els.tweakAuditBadge) {
    els.tweakAuditBadge.dataset.state = 'ready';
    els.tweakAuditBadge.textContent = `${total} classified`;
  }
  if (els.tweakAuditStatus) {
    els.tweakAuditStatus.textContent = `${purposeCounts.performance} performance · ${purposeCounts.privacy} privacy · ${purposeCounts.ui} UI/UX.${osNote} Only Performance targets performance mechanisms; no specific performance guarantee.`;
  }
  if (els.openTweakAudit) {
    els.openTweakAudit.disabled = false;
    els.openTweakAudit.textContent = 'Open audit';
  }
}

function renderTweakAuditError() {
  if (els.tweakAuditTool) els.tweakAuditTool.dataset.state = 'error';
  if (els.tweakAuditBadge) {
    els.tweakAuditBadge.dataset.state = 'error';
    els.tweakAuditBadge.textContent = 'Unavailable';
  }
  if (els.tweakAuditStatus) {
    els.tweakAuditStatus.textContent = 'The audit could not be loaded. Open audit to retry.';
  }
  if (els.openTweakAudit) {
    els.openTweakAudit.disabled = false;
    els.openTweakAudit.textContent = 'Retry';
  }
}

function renderTweakAuditSummary() {
  if (!els.tweakAuditSummary || !state.tweakAudit) return;
  els.tweakAuditSummary.replaceChildren();
  for (const purpose of state.tweakAudit.purposes) {
    const card = document.createElement('div');
    card.className = 'tweak-audit-summary-card';
    card.dataset.purpose = purpose.id;

    const count = document.createElement('strong');
    count.textContent = String(purpose.count);
    const label = document.createElement('span');
    label.textContent = purpose.label;
    const detail = document.createElement('small');
    detail.textContent = purpose.description;
    const evidence = document.createElement('small');
    evidence.className = 'tweak-audit-summary-evidence';
    evidence.textContent = state.tweakAudit.groups
      .filter((group) => purpose.verdictCounts[group.id])
      .map((group) => `${purpose.verdictCounts[group.id]} ${group.short.toLowerCase()}`)
      .join(' · ');

    card.append(count, label, detail, evidence);
    els.tweakAuditSummary.append(card);
  }
}

function countTweakAuditItems(purpose, verdict) {
  return state.tweakAudit.items.filter(
    (item) =>
      (purpose === 'all' || item.purpose === purpose) &&
      (verdict === 'all' || item.verdict === verdict)
  ).length;
}

function renderTweakAuditFilters() {
  if (!state.tweakAudit) return;
  const purposeCounts = Object.fromEntries(
    TWEAK_AUDIT_PURPOSE_FILTERS.map((filter) => [
      filter.id,
      countTweakAuditItems(filter.id, state.tweakAuditVerdict),
    ])
  );
  const evidenceCounts = Object.fromEntries(
    TWEAK_AUDIT_EVIDENCE_FILTERS.map((filter) => [
      filter.id,
      countTweakAuditItems(state.tweakAuditPurpose, filter.id),
    ])
  );

  renderTweakAuditFilterSet(
    els.tweakAuditPurposeFilters,
    'purpose',
    TWEAK_AUDIT_PURPOSE_FILTERS,
    purposeCounts,
    state.tweakAuditPurpose
  );
  const visibleEvidenceFilters = TWEAK_AUDIT_EVIDENCE_FILTERS.filter(
    (filter) => filter.id === 'all' || evidenceCounts[filter.id] > 0
  );
  renderTweakAuditFilterSet(
    els.tweakAuditEvidenceFilters,
    'verdict',
    visibleEvidenceFilters,
    evidenceCounts,
    state.tweakAuditVerdict
  );
}

function renderTweakAuditFilterSet(container, kind, filters, counts, selected) {
  if (!container) return;
  container.replaceChildren();
  const className = kind === 'purpose' ? 'tweak-audit-purpose-filter' : 'tweak-audit-evidence-filter';

  for (const filter of filters) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `tweak-audit-filter ${className}`;
    button.dataset[kind] = filter.id;
    button.setAttribute('aria-pressed', String(selected === filter.id));

    const label = document.createElement('span');
    label.textContent = filter.label;
    const count = document.createElement('strong');
    count.textContent = String(counts[filter.id] || 0);
    button.append(label, count);
    container.append(button);
  }
}

function renderTweakAuditList() {
  if (!els.tweakAuditList || !state.tweakAudit) return;
  const groups = state.tweakAudit.purposes
    .filter(
      (purpose) => state.tweakAuditPurpose === 'all' || purpose.id === state.tweakAuditPurpose
    )
    .map((purpose) => ({
      purpose,
      items: state.tweakAudit.items.filter(
        (item) =>
          item.purpose === purpose.id &&
          (state.tweakAuditVerdict === 'all' || item.verdict === state.tweakAuditVerdict)
      ),
    }))
    .filter((group) => group.items.length > 0);

  els.tweakAuditList.replaceChildren();

  if (!groups.length) {
    const empty = document.createElement('p');
    empty.className = 'tweak-audit-empty';
    empty.textContent = 'No values match these filters.';
    els.tweakAuditList.append(empty);
    return;
  }

  for (const { purpose, items } of groups) {
    const intro = document.createElement('div');
    intro.className = 'tweak-audit-intro';
    intro.dataset.purpose = purpose.id;
    const title = document.createElement('strong');
    title.textContent = `${purpose.label} · ${items.length}${
      items.length === purpose.count ? '' : ` of ${purpose.count}`
    }`;
    const detail = document.createElement('span');
    detail.textContent = purpose.description;
    intro.append(title, detail);
    els.tweakAuditList.append(intro);

    for (const item of items) {
      const row = document.createElement('article');
      row.className = 'tweak-audit-row';
      row.dataset.verdict = item.verdict;
      row.dataset.purpose = item.purpose;

      const head = document.createElement('div');
      head.className = 'tweak-audit-row-head';
      const label = document.createElement('strong');
      label.textContent = item.label;
      const badge = document.createElement('span');
      badge.className = 'tweak-audit-badge';
      badge.dataset.verdict = item.verdict;
      badge.textContent = item.verdictLabel;
      head.append(label, badge);

      if (item.requiresAdmin) {
        const admin = document.createElement('span');
        admin.className = 'tweak-audit-admin';
        admin.textContent = 'Admin';
        head.append(admin);
      }

      const value = document.createElement('code');
      value.className = 'tweak-audit-value';
      value.textContent = `${item.name} = ${item.data}`;
      const path = document.createElement('small');
      path.className = 'tweak-audit-key';
      path.textContent = item.key;
      row.append(head, value, path);
      els.tweakAuditList.append(row);
    }
  }
}

function renderTweakAudit() {
  renderTweakAuditCard();
  renderTweakAuditSummary();
  renderTweakAuditFilters();
  renderTweakAuditList();
}

async function loadTweakAudit() {
  if (state.tweakAuditBusy) return;
  if (!api?.getTweakAudit) {
    renderTweakAuditError();
    return;
  }

  state.tweakAuditBusy = true;
  state.tweakAuditError = null;
  if (els.openTweakAudit) {
    els.openTweakAudit.disabled = true;
    els.openTweakAudit.textContent = 'Loading…';
  }

  try {
    const audit = await invoke(api.getTweakAudit);
    if (
      !audit ||
      !Array.isArray(audit.items) ||
      audit.items.length !== audit.total ||
      !Array.isArray(audit.purposes) ||
      audit.purposes.length !== 3
    ) {
      throw new Error('The tweak audit returned incomplete data.');
    }
    state.tweakAudit = audit;
    renderTweakAudit();
  } catch (error) {
    state.tweakAuditError = error.message;
    renderTweakAuditError();
    console.warn('Tweak audit:', error.message);
  } finally {
    state.tweakAuditBusy = false;
    if (els.openTweakAudit && !state.tweakAudit) els.openTweakAudit.disabled = false;
  }
}

async function openTweakAudit() {
  if (!els.tweakAuditDialog) return;
  if (!state.tweakAudit && !state.tweakAuditBusy) await loadTweakAudit();
  if (!state.tweakAudit) {
    showToast(state.tweakAuditError || 'The tweak audit is not available.', 'warn');
    return;
  }

  state.tweakAuditPurpose = 'all';
  state.tweakAuditVerdict = 'all';
  renderTweakAudit();
  if (!els.tweakAuditDialog.open) els.tweakAuditDialog.showModal();
  els.tweakAuditClose.focus();
}

function closeTweakAudit() {
  if (els.tweakAuditDialog?.open) els.tweakAuditDialog.close();
}

function setTweakAuditPurpose(purpose) {
  if (!state.tweakAudit) return;
  state.tweakAuditPurpose = TWEAK_AUDIT_PURPOSE_FILTERS.some((entry) => entry.id === purpose)
    ? purpose
    : 'all';
  renderTweakAuditFilters();
  renderTweakAuditList();
  els.tweakAuditPurposeFilters
    ?.querySelector(`button[data-purpose="${state.tweakAuditPurpose}"]`)
    ?.focus();
}

function setTweakAuditVerdict(verdict) {
  if (!state.tweakAudit) return;
  state.tweakAuditVerdict = TWEAK_AUDIT_EVIDENCE_FILTERS.some((entry) => entry.id === verdict)
    ? verdict
    : 'all';
  renderTweakAuditFilters();
  renderTweakAuditList();
  els.tweakAuditEvidenceFilters
    ?.querySelector(`button[data-verdict="${state.tweakAuditVerdict}"]`)
    ?.focus();
}

async function optimizeNetwork() {
  if (!api || !els.networkOptimizeBtn || state.networkBusy) return;

  state.networkBusy = true;
  const label = els.networkOptimizeBtn.querySelector('strong');
  const previousLabel = label ? label.textContent : '';
  els.networkOptimizeBtn.disabled = true;
  els.networkOptimizeBtn.classList.add('is-busy');
  if (label) label.textContent = 'Optimizing…';
  els.networkStatus.textContent = 'Applying DNS, TCP and adapter settings…';

  try {
    const result = await invoke(api.optimizeNetwork);

    if (result.simulated) {
      addLog({
        status: 'info',
        title: 'Network tuning simulated',
        detail: 'Test mode enabled: no network settings were changed.',
      });
      showToast('Network tuning simulated (test mode).', 'warn');
      els.networkStatus.textContent = 'Test mode: no network settings were changed.';
      return;
    }

    const steps = Array.isArray(result.steps) ? result.steps : [];
    for (const step of steps) {
      addLog({
        status: step.status || 'info',
        title: step.title || 'Network',
        detail: step.detail || '',
      });
    }

    const dnsFlushed = steps.some((step) => step.id === 'network-dns' && step.status === 'ok');
    const warnings = steps.filter((step) => step.status === 'warn' || step.status === 'error').length;
    els.networkStatus.textContent = result.limited
      ? dnsFlushed
        ? 'DNS flushed. Elevate to apply the TCP and adapter tweaks.'
        : 'Network tuning needs attention. Elevate and try again.'
      : warnings
        ? 'Network tuning finished with warnings. Check the log for details.'
        : 'DNS flushed, TCP autotuning verified and active adapters kept awake.';
    showToast(
      result.limited
        ? 'Network tuned partially. Elevate for all tweaks.'
        : warnings
          ? 'Network tuning finished with warnings.'
          : 'Network optimized.',
      result.limited || warnings ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not optimize the network', detail: error.message });
    showToast(error.message, 'error');
    els.networkStatus.textContent = 'Network optimization did not finish.';
  } finally {
    state.networkBusy = false;
    els.networkOptimizeBtn.disabled = false;
    els.networkOptimizeBtn.classList.remove('is-busy');
    if (label) label.textContent = previousLabel;
  }
}

function latencyDeltaText(previous, current) {
  const previousInternet = previous?.targets?.find((target) => target.id === 'internet');
  const currentInternet = current?.targets?.find((target) => target.id === 'internet');
  if (!previousInternet?.received || !currentInternet?.received) return '';

  const signed = (value) => `${value > 0 ? '+' : ''}${Math.round(value)}`;
  const parts = [];
  if (Number.isFinite(previousInternet.avg) && Number.isFinite(currentInternet.avg)) {
    parts.push(`${signed(currentInternet.avg - previousInternet.avg)} ms internet`);
  }
  if (Number.isFinite(previousInternet.jitter) && Number.isFinite(currentInternet.jitter)) {
    parts.push(`${signed(currentInternet.jitter - previousInternet.jitter)} ms jitter`);
  }
  if (
    Number.isFinite(previousInternet.lossPercent) &&
    Number.isFinite(currentInternet.lossPercent)
  ) {
    parts.push(`${signed(currentInternet.lossPercent - previousInternet.lossPercent)}% loss`);
  }
  return parts.join(' · ');
}

function renderNetworkAudit(result) {
  if (!els.networkAudit || !els.networkAuditGrid) return;

  if (!result) {
    els.networkAudit.dataset.state = 'error';
    if (els.networkAuditTitle) els.networkAuditTitle.textContent = 'Network audit unavailable';
    if (els.networkAuditHint) els.networkAuditHint.textContent = 'The audit did not return any data.';
    return;
  }

  const items = Array.isArray(result.items) ? result.items : [];
  const backup = result.backup || { available: false };
  const admin = state.info?.isAdmin === true;

  els.networkAudit.dataset.state = result.available ? 'ready' : 'empty';
  if (els.networkAuditTitle) {
    els.networkAuditTitle.textContent = result.available
      ? `${result.adapter?.name || 'Active adapter'} · ${result.adapter?.linkSpeed || 'link speed unknown'}`
      : 'No active adapter detected';
  }

  els.networkAuditGrid.textContent = '';
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'latency-empty';
    empty.textContent = result.available
      ? 'Windows did not expose adapter details.'
      : 'No default IPv4 route was found. Connect to a network and refresh.';
    els.networkAuditGrid.append(empty);
  } else {
    for (const item of items) {
      const tile = document.createElement('div');
      tile.className = 'network-tile';
      if (item.state) tile.dataset.state = item.state;
      const label = document.createElement('span');
      label.textContent = item.title || 'Network';
      const value = document.createElement('strong');
      value.textContent = item.value || '—';
      const detail = document.createElement('small');
      detail.textContent = item.detail || '';
      tile.append(label, value, detail);
      els.networkAuditGrid.append(tile);
    }
  }

  if (els.tcpApply) {
    els.tcpApply.disabled = state.tcpBusy || !admin || backup.available || !result.available;
    els.tcpApply.title = admin
      ? 'Set Nagle off and Initial RTO 300 ms on the active adapter. A backup is saved first.'
      : 'Click Elevate to change TCP settings.';
  }
  if (els.tcpRestore) {
    els.tcpRestore.disabled = state.tcpBusy || !admin || !backup.available;
    els.tcpRestore.title = backup.available
      ? 'Write the saved TCP values back.'
      : 'No TCP backup is saved.';
  }
  if (els.tcpToolStatus) {
    els.tcpToolStatus.textContent = !admin
      ? 'Requires administrator rights. The one-click mode applies the safe steps and skips TCP.'
      : backup.available
        ? 'A TCP backup is ready. Restore writes the previous Windows values back.'
        : 'The one-click mode applies this automatically. Apply lets you run it alone.';
  }
  if (els.tcpBadge) {
    els.tcpBadge.textContent = backup.available ? 'Backup ready' : admin ? 'Optional' : 'Admin';
    els.tcpBadge.dataset.state = backup.available ? 'ready' : admin ? 'empty' : 'warn';
  }
  if (els.networkAuditHint) {
    if (!result.available) {
      els.networkAuditHint.textContent = 'No active adapter was found. The audit is read-only.';
    } else if (!admin) {
      els.networkAuditHint.textContent =
        'The audit is read-only. Administrator rights are required to apply the TCP profile.';
    } else if (backup.available) {
      els.networkAuditHint.textContent =
        'A TCP backup is saved. Restore it to return to the saved Windows values.';
    } else {
      els.networkAuditHint.textContent =
        'Apply sets Nagle off and Initial RTO 300 ms on the active adapter. It affects TCP only; most real-time apps use UDP. Restart the app after applying. NIC driver features stay untouched.';
    }
  }
}

async function loadNetworkAudit() {
  if (!api?.getNetworkAudit || !els.networkAudit || state.networkAuditBusy) return;
  state.networkAuditBusy = true;
  els.networkAudit.dataset.state = 'loading';
  if (els.networkAuditTitle) els.networkAuditTitle.textContent = 'Reading the active adapter…';
  if (els.networkAuditGrid) {
    els.networkAuditGrid.innerHTML =
      '<div class="latency-empty"><span class="spinner" aria-hidden="true"></span> Reading adapter, driver and TCP values…</div>';
  }
  if (els.networkAuditHint) {
    els.networkAuditHint.textContent = 'Read-only audit. Nothing is changed.';
  }

  try {
    const result = await invoke(api.getNetworkAudit);
    state.networkAudit = result;
    renderNetworkAudit(result);
  } catch (error) {
    state.networkAudit = null;
    els.networkAudit.dataset.state = 'error';
    if (els.networkAuditTitle) els.networkAuditTitle.textContent = 'Network audit unavailable';
    if (els.networkAuditGrid) {
      els.networkAuditGrid.innerHTML = '';
      const empty = document.createElement('div');
      empty.className = 'latency-empty';
      empty.textContent = error.message;
      els.networkAuditGrid.append(empty);
    }
    if (els.networkAuditHint) els.networkAuditHint.textContent = error.message;
    if (els.tcpApply) els.tcpApply.disabled = true;
    if (els.tcpRestore) els.tcpRestore.disabled = true;
  } finally {
    state.networkAuditBusy = false;
    if (state.networkAudit) renderNetworkAudit(state.networkAudit);
  }
}

async function applyTcpLatencyProfile() {
  if (!api?.applyTcpProfile || state.tcpBusy) return;
  const confirmed = window.confirm(
    'Apply the TCP low-latency profile?\n\nNagle is disabled and Initial RTO is set to 300 ms on the active adapter. The previous values are saved first. This affects TCP only; most real-time apps use UDP. Restart the app after applying.'
  );
  if (!confirmed) return;

  state.tcpBusy = true;
  renderNetworkAudit(state.networkAudit);
  try {
    const result = await invoke(api.applyTcpProfile);
    const changed = Array.isArray(result.changed) ? result.changed.length : 0;
    const failed = Array.isArray(result.failed) ? result.failed.length : 0;
    addLog({
      status: failed ? 'warn' : 'ok',
      title: 'TCP low-latency profile',
      detail: changed
        ? `${changed} TCP value${changed === 1 ? '' : 's'} applied.${failed ? ` ${failed} failed.` : ''}`
        : 'No TCP values changed.',
      meta: result.interfaceGuid ? `Adapter ${result.interfaceGuid}` : '',
    });
    showToast(
      failed ? 'TCP profile applied with warnings.' : 'TCP profile applied.',
      failed ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not apply the TCP profile', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.tcpBusy = false;
    await loadNetworkAudit();
  }
}

async function restoreTcpLatencyProfile() {
  if (!api?.restoreTcpProfile || state.tcpBusy) return;
  const confirmed = window.confirm(
    'Restore the saved TCP values?\n\nThe Nagle and Initial RTO values saved before the first application will be written back.'
  );
  if (!confirmed) return;

  state.tcpBusy = true;
  renderNetworkAudit(state.networkAudit);
  try {
    const result = await invoke(api.restoreTcpProfile);
    const failed = Array.isArray(result.failed) ? result.failed.length : 0;
    addLog({
      status: failed ? 'warn' : 'ok',
      title: 'TCP profile restored',
      detail: `${result.restored} TCP value${result.restored === 1 ? '' : 's'} restored.${
        failed ? ` ${failed} could not be restored.` : ''
      }`,
    });
    showToast(
      failed ? 'Some TCP values could not be restored.' : 'TCP values restored.',
      failed ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore TCP settings', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.tcpBusy = false;
    await loadNetworkAudit();
  }
}

function renderDnsResults() {
  if (!els.dnsResults) return;
  const result = state.dnsResult;
  const backup = state.dnsBackup;
  const admin = state.info?.isAdmin === true;
  const providers = Array.isArray(result?.providers) ? result.providers : [];
  const recommended = result?.recommended || null;

  if (els.dnsTool) els.dnsTool.dataset.state = state.dnsBusy ? 'loading' : 'ready';
  els.dnsResults.textContent = '';
  if (!providers.length && !backup?.available) {
    const empty = document.createElement('div');
    empty.className = 'latency-empty';
    empty.textContent =
      'Run a benchmark to compare resolvers. DNS affects name resolution, not real-time UDP latency.';
    els.dnsResults.append(empty);
  } else {
    if (backup?.available) {
      const tile = document.createElement('div');
      tile.className = 'network-tile';
      tile.dataset.state = 'info';
      const label = document.createElement('span');
      label.textContent = 'Saved DNS';
      const value = document.createElement('strong');
      value.textContent = backup.servers?.length ? backup.servers.join(', ') : 'Automatic';
      const detail = document.createElement('small');
      detail.textContent = `Adapter ${backup.adapter || 'active'} · restore available`;
      tile.append(label, value, detail);
      els.dnsResults.append(tile);
    }

    for (const provider of providers) {
      const tile = document.createElement('div');
      tile.className = 'network-tile';
      const fastest = recommended?.id === provider.id;
      tile.dataset.state = fastest ? 'ok' : 'info';
      const label = document.createElement('span');
      label.textContent = fastest ? `${provider.name} · fastest` : provider.name;
      const value = document.createElement('strong');
      value.textContent = provider.ok ? `${provider.averageMs} ms` : 'Unavailable';
      const detail = document.createElement('small');
      detail.textContent = `${provider.servers.join(', ')} · ${provider.samples} sample${
        provider.samples === 1 ? '' : 's'
      }`;
      tile.append(label, value, detail);
      els.dnsResults.append(tile);
    }
  }

  if (els.dnsBenchmark) {
    els.dnsBenchmark.disabled = state.dnsBusy;
    els.dnsBenchmark.textContent = state.dnsBusy ? 'Benchmarking…' : 'Benchmark';
  }
  if (els.dnsApply) {
    els.dnsApply.disabled = state.dnsBusy || !admin || !recommended || Boolean(backup?.available);
    els.dnsApply.title = !admin
      ? 'Click Elevate to apply a DNS resolver.'
      : backup?.available
        ? 'Restore the saved DNS before applying another resolver.'
        : recommended
          ? `Apply ${recommended.name} and save the current DNS first.`
          : 'Run the benchmark first.';
  }
  if (els.dnsRestore) {
    els.dnsRestore.disabled = state.dnsBusy || !admin || !backup?.available;
    els.dnsRestore.title = backup?.available
      ? 'Restore the DNS addresses saved before applying a resolver.'
      : 'No DNS backup is saved.';
  }
  if (els.dnsBadge) {
    els.dnsBadge.textContent = backup?.available ? 'Backup ready' : result ? 'Benchmarked' : 'New';
    els.dnsBadge.dataset.state = backup?.available || result ? 'ready' : 'empty';
  }
  if (els.dnsStatus) {
    els.dnsStatus.textContent = state.dnsBusy
      ? 'Measuring resolver response times…'
      : !admin
        ? 'Benchmark works without admin. Applying or restoring DNS requires administrator rights.'
        : backup?.available
          ? 'A DNS backup is ready. Restore it before applying another resolver.'
          : recommended
            ? `Fastest: ${recommended.name} · ${recommended.averageMs} ms. DNS affects name resolution, not real-time UDP latency.`
            : 'Benchmark Cloudflare, Google, Quad9, OpenDNS and AdGuard. Applying saves the current DNS first.';
  }
}

async function loadDnsState() {
  if (!api?.getDnsState) return;
  try {
    const result = await invoke(api.getDnsState);
    state.dnsBackup = result?.backup?.available ? result.backup : null;
  } catch (error) {
    console.warn('Could not read the DNS backup:', error);
    state.dnsBackup = null;
  }
  renderDnsResults();
}

async function benchmarkDnsResolvers() {
  if (!api?.benchmarkDns || state.dnsBusy) return;
  state.dnsBusy = true;
  renderDnsResults();
  try {
    const result = await invoke(api.benchmarkDns);
    state.dnsResult = result;
    const fastest = result?.recommended;
    addLog({
      status: fastest ? 'ok' : 'warn',
      title: 'DNS resolver benchmark',
      detail: fastest
        ? `${fastest.name} answered fastest at ${fastest.averageMs} ms. No DNS change was made.`
        : 'No resolver returned a usable sample. No DNS change was made.',
    });
    showToast(
      fastest ? `${fastest.name} is the fastest resolver.` : 'No DNS sample was usable.',
      fastest ? 'ok' : 'warn'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'DNS benchmark failed', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.dnsBusy = false;
    renderDnsResults();
  }
}

async function applyFastestDns() {
  if (!api?.applyDns || state.dnsBusy) return;
  const provider = state.dnsResult?.recommended;
  if (!provider) {
    showToast('Run the DNS benchmark first.', 'warn');
    return;
  }

  const confirmed = window.confirm(
    `Apply ${provider.name} DNS?\n\nServers: ${provider.servers.join(', ')}\n\nThe current DNS addresses are saved first and can be restored from this card.`
  );
  if (!confirmed) return;

  state.dnsBusy = true;
  renderDnsResults();
  try {
    const result = await invoke(api.applyDns, provider.id);
    state.dnsBackup = result?.backup?.available ? result.backup : null;
    addLog({
      status: 'ok',
      title: 'DNS resolver applied',
      detail: `${provider.name} is now set on ${result?.adapter || 'the active adapter'}.`,
    });
    showToast(`${provider.name} DNS applied.`, 'ok');
    await loadNetworkAudit();
  } catch (error) {
    addLog({ status: 'error', title: 'Could not apply DNS', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.dnsBusy = false;
    renderDnsResults();
  }
}

async function restoreDnsSettings() {
  if (!api?.restoreDns || state.dnsBusy || !state.dnsBackup?.available) return;
  const confirmed = window.confirm('Restore the DNS addresses saved before applying a resolver?');
  if (!confirmed) return;

  state.dnsBusy = true;
  renderDnsResults();
  try {
    const result = await invoke(api.restoreDns);
    state.dnsBackup = null;
    addLog({
      status: 'ok',
      title: 'DNS restored',
      detail: `Previous DNS restored on ${result?.adapter || 'the active adapter'}.`,
    });
    showToast('Previous DNS restored.', 'ok');
    await loadNetworkAudit();
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore DNS', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.dnsBusy = false;
    renderDnsResults();
  }
}

function renderStorage() {
  if (!els.storageResults) return;
  const volumes = Array.isArray(state.storageVolumes) ? state.storageVolumes : [];
  const admin = state.info?.isAdmin === true;
  const ssds = volumes.filter((volume) => volume.ssd);
  const healthWarnings = volumes.filter((volume) =>
    /warning|unhealthy|degraded|failed/i.test(`${volume.health} ${volume.operationalStatus}`)
  );
  const error = typeof state.storageError === 'string' ? state.storageError : '';
  const checkedAt = state.storageCheckedAt ? new Date(state.storageCheckedAt) : null;
  const checkedLabel =
    checkedAt && !Number.isNaN(checkedAt.getTime())
      ? `Last scan ${checkedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
      : '';

  if (els.storageTool) {
    els.storageTool.dataset.state = state.storageBusy ? 'loading' : error ? 'error' : 'ready';
  }
  els.storageResults.setAttribute('aria-busy', String(state.storageBusy));
  els.storageResults.textContent = '';
  if (!volumes.length) {
    const empty = document.createElement('div');
    empty.className = 'latency-empty';
    empty.textContent = state.storageBusy
      ? 'Scanning fixed volumes…'
      : error || 'No fixed volumes were returned.';
    els.storageResults.append(empty);
  } else {
    for (const volume of volumes) {
      const tile = document.createElement('div');
      tile.className = 'network-tile';
      const unhealthy = /warning|unhealthy|degraded|failed/i.test(
        `${volume.health} ${volume.operationalStatus}`
      );
      tile.dataset.state = unhealthy ? 'warn' : volume.ssd ? 'ok' : 'info';
      const label = document.createElement('span');
      label.textContent = `${volume.letter}: ${volume.label}`;
      const value = document.createElement('strong');
      value.textContent = `${volume.media || 'Unknown'} · ${formatBytes(volume.free)} free`;
      const detail = document.createElement('small');
      const ioErrors = (Number(volume.readErrors) || 0) + (Number(volume.writeErrors) || 0);
      const health = [
        volume.health || 'Health not reported',
        volume.operationalStatus && volume.operationalStatus !== 'OK'
          ? volume.operationalStatus
          : '',
        volume.temperatureC !== null && volume.temperatureC !== undefined
          ? `${volume.temperatureC}°C`
          : '',
        volume.wearPercent !== null && volume.wearPercent !== undefined
          ? `wear ${volume.wearPercent}%`
          : '',
        ioErrors ? `${ioErrors} I/O errors` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      detail.textContent = `${volume.fileSystem || 'Unknown FS'} · ${formatBytes(
        volume.size
      )} total${volume.bus ? ` · ${volume.bus}` : ''}${volume.ssd ? ' · ReTrim supported' : ''} · ${health}`;
      detail.title = `${health}${
        volume.powerOnHours !== null && volume.powerOnHours !== undefined
          ? ` · ${volume.powerOnHours} power-on hours`
          : ''
      }`;
      tile.append(label, value, detail);
      els.storageResults.append(tile);
    }
  }

  if (els.storageRefresh) {
    els.storageRefresh.disabled = state.storageBusy;
    els.storageRefresh.textContent = state.storageBusy
      ? 'Scanning…'
      : error
        ? 'Retry scan'
        : 'Scan drives';
  }
  if (els.storageTrim) {
    els.storageTrim.disabled = state.storageBusy || Boolean(error) || !admin || !ssds.length;
    els.storageTrim.title = error
      ? 'Retry the storage scan before running TRIM.'
      : !admin
        ? 'Click Elevate to run SSD TRIM.'
        : ssds.length
          ? `Run Windows ReTrim on ${ssds.map((volume) => `${volume.letter}:`).join(', ')}.`
          : 'No SSD was detected. HDDs are left untouched.';
  }
  if (els.storageBadge) {
    els.storageBadge.textContent = state.storageBusy
      ? 'Scanning'
      : error
        ? 'Unavailable'
        : healthWarnings.length
          ? `${healthWarnings.length} health warn`
          : ssds.length
            ? `${ssds.length} SSD`
            : 'No SSD';
    els.storageBadge.dataset.state = state.storageBusy
      ? 'empty'
      : error
        ? 'error'
        : healthWarnings.length
          ? 'warn'
          : ssds.length
            ? 'ready'
            : 'info';
  }
  if (els.storageStatus) {
    let status;
    if (state.storageBusy) {
      status = 'Reading fixed volumes, media type and health counters…';
    } else if (error) {
      status = `Could not read storage: ${error}`;
    } else if (healthWarnings.length) {
      status =
        'Windows reports a storage health warning. Back up important files and check the drive before running maintenance.';
    } else if (!admin) {
      status = 'Scan works without admin. Running TRIM requires administrator rights.';
    } else if (!ssds.length) {
      status = 'No SSD detected. HDDs are left untouched.';
    } else {
      status =
        'Windows ReTrim is storage maintenance, not a speed boost. Close heavy apps before running it.';
    }
    els.storageStatus.textContent = checkedLabel && !state.storageBusy && !error
      ? `${status} ${checkedLabel}`
      : status;
  }
}

async function loadStorageState() {
  if (!api?.getStorageState) return;
  state.storageBusy = true;
  state.storageError = null;
  renderStorage();
  try {
    const result = await invoke(api.getStorageState);
    state.storageVolumes = Array.isArray(result?.volumes) ? result.volumes : [];
    state.storageCheckedAt = typeof result?.checkedAt === 'string' ? result.checkedAt : null;
  } catch (error) {
    console.warn('Could not read storage volumes:', error);
    state.storageVolumes = [];
    state.storageCheckedAt = null;
    state.storageError = error.message || 'Windows did not return the storage list.';
  } finally {
    state.storageBusy = false;
    renderStorage();
  }
}

async function trimSsdVolumes() {
  if (!api?.trimStorage || state.storageBusy) return;
  const ssds = state.storageVolumes.filter((volume) => volume.ssd);
  if (!ssds.length) return;

  const confirmed = window.confirm(
    `Run Windows ReTrim on ${ssds.map((volume) => `${volume.letter}:`).join(', ')}?\n\nThis is storage maintenance, not a speed boost. It can take a few minutes and needs administrator rights.`
  );
  if (!confirmed) return;

  state.storageBusy = true;
  renderStorage();
  try {
    const result = await invoke(api.trimStorage);
    const trimmed = Array.isArray(result?.trimmed) ? result.trimmed : [];
    const failed = Array.isArray(result?.failed) ? result.failed : [];
    addLog({
      status: failed.length ? 'warn' : 'ok',
      title: 'SSD TRIM',
      detail: trimmed.length
        ? `ReTrim completed on ${trimmed.map((letter) => `${letter}:`).join(', ')}.${
            failed.length ? ` ${failed.length} failed.` : ''
          }`
        : 'No SSD was trimmed.',
    });
    showToast(
      trimmed.length ? 'SSD TRIM completed.' : 'No SSD was trimmed.',
      failed.length ? 'warn' : 'ok'
    );
    await loadStorageState();
  } catch (error) {
    addLog({ status: 'error', title: 'Could not run SSD TRIM', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.storageBusy = false;
    renderStorage();
  }
}

function renderPowerThrottlingState(result) {
  if (!els.powerThrottlingValues) return;
  const available = result?.available === true;
  const admin = state.info?.isAdmin === true;
  const current = result?.current || { exists: false, data: null, active: false };
  const backup = result?.backup || { available: false };
  const active = current.active === true;
  const unmanagedActive = active && !backup.available;
  const key = result?.target?.key || 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling';

  els.powerThrottlingValues.textContent = '';
  if (!available) {
    const empty = document.createElement('div');
    empty.className = 'latency-empty';
    empty.textContent = 'The power-throttling state could not be read.';
    els.powerThrottlingValues.append(empty);
  } else {
    const currentTile = document.createElement('div');
    currentTile.className = 'network-tile';
    currentTile.dataset.state = active ? 'info' : 'ok';
    const currentLabel = document.createElement('span');
    currentLabel.textContent = 'PowerThrottlingOff';
    const currentValue = document.createElement('strong');
    currentValue.textContent = !current.exists
      ? 'Not configured'
      : `${current.data} · ${active ? 'power throttling off' : 'Windows managed'}`;
    const currentDetail = document.createElement('small');
    currentDetail.textContent = key;
    currentTile.append(currentLabel, currentValue, currentDetail);

    const backupTile = document.createElement('div');
    backupTile.className = 'network-tile';
    backupTile.dataset.state = backup.available ? 'ok' : 'info';
    const backupLabel = document.createElement('span');
    backupLabel.textContent = 'Backup';
    const backupValue = document.createElement('strong');
    backupValue.textContent = backup.available ? 'Restore available' : 'No backup';
    const backupDetail = document.createElement('small');
    backupDetail.textContent = backup.available
      ? `Previous: ${backup.exists ? backup.data : 'not set'}`
      : unmanagedActive
        ? 'No backup from this card; the value was already set.'
        : 'The current value is saved before enabling.';
    backupTile.append(backupLabel, backupValue, backupDetail);

    els.powerThrottlingValues.append(currentTile, backupTile);
  }

  if (els.powerThrottlingApply) {
    els.powerThrottlingApply.disabled =
      state.powerThrottlingBusy || !admin || !available || backup.available || active;
    els.powerThrottlingApply.title = !admin
      ? 'Click Elevate to enable the experimental power-throttling policy.'
      : active
        ? 'Power throttling is already disabled system-wide.'
        : backup.available
          ? 'Restore the saved value before enabling again.'
          : 'Enable PowerThrottlingOff=1. The current value is saved first.';
  }
  if (els.powerThrottlingRestore) {
    els.powerThrottlingRestore.disabled = state.powerThrottlingBusy || !admin || !backup.available;
    els.powerThrottlingRestore.title = backup.available
      ? 'Restore the registry value saved before enabling.'
      : 'No experimental power-throttling backup is saved.';
  }
  if (els.powerThrottlingBadge) {
    els.powerThrottlingBadge.textContent = !available
      ? 'Unavailable'
      : backup.available
        ? 'Backup ready'
        : unmanagedActive
          ? 'Already active'
          : active
            ? 'Active'
            : admin
              ? 'Experimental'
              : 'Admin';
    els.powerThrottlingBadge.dataset.state = !available
      ? 'warn'
      : backup.available
        ? 'ready'
        : unmanagedActive
          ? 'warn'
          : active
            ? 'ready'
            : admin
              ? 'empty'
              : 'warn';
  }
  if (els.powerThrottlingStatus) {
    els.powerThrottlingStatus.textContent = !available
      ? 'The experimental power-throttling state could not be read.'
      : !admin
        ? 'Requires administrator rights. Read-only until you elevate.'
        : backup.available
          ? 'A backup is ready. Restore writes the previous value back.'
          : unmanagedActive
            ? 'Power throttling is already disabled system-wide, but Ezuryseth has no backup from this card. It was not changed by this card; no restore is available.'
            : active
              ? 'Power throttling is disabled system-wide. Restore to return to the saved value.'
              : 'Off by default. Opt-in only. This documented policy can increase power use and heat; it is not a performance guarantee.';
  }
  if (els.powerThrottlingTool) {
    els.powerThrottlingTool.dataset.state = available ? 'ready' : 'error';
  }
}

async function loadPowerThrottlingState() {
  if (!api?.getPowerThrottlingState || !els.powerThrottlingValues || state.powerThrottlingBusy) {
    return;
  }
  state.powerThrottlingBusy = true;
  if (els.powerThrottlingTool) els.powerThrottlingTool.dataset.state = 'loading';
  if (els.powerThrottlingBadge) {
    els.powerThrottlingBadge.textContent = 'Loading';
    els.powerThrottlingBadge.dataset.state = 'empty';
  }
  if (els.powerThrottlingStatus) {
    els.powerThrottlingStatus.textContent = 'Reading the experimental power-throttling state…';
  }
  if (els.powerThrottlingApply) els.powerThrottlingApply.disabled = true;
  if (els.powerThrottlingRestore) els.powerThrottlingRestore.disabled = true;
  if (els.powerThrottlingValues) {
    els.powerThrottlingValues.innerHTML =
      '<div class="latency-empty"><span class="spinner" aria-hidden="true"></span> Reading the experimental power-throttling state…</div>';
  }

  try {
    state.powerThrottling = await invoke(api.getPowerThrottlingState);
    renderPowerThrottlingState(state.powerThrottling);
  } catch (error) {
    state.powerThrottling = null;
    if (els.powerThrottlingTool) els.powerThrottlingTool.dataset.state = 'error';
    if (els.powerThrottlingBadge) {
      els.powerThrottlingBadge.textContent = 'Unavailable';
      els.powerThrottlingBadge.dataset.state = 'warn';
    }
    if (els.powerThrottlingStatus) els.powerThrottlingStatus.textContent = error.message;
    if (els.powerThrottlingValues) {
      els.powerThrottlingValues.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'latency-empty';
      empty.textContent = error.message;
      els.powerThrottlingValues.append(empty);
    }
  } finally {
    state.powerThrottlingBusy = false;
    if (state.powerThrottling) renderPowerThrottlingState(state.powerThrottling);
  }
}

async function applyPowerThrottlingProfile() {
  if (!api?.applyPowerThrottling || state.powerThrottlingBusy) return;
  const confirmed = window.confirm(
    'Enable the experimental power-throttling policy?\n\nIt writes PowerThrottlingOff=1 to the documented machine key and saves the current value first. This is global, may increase power use and heat, and is not part of Optimize. No performance guarantee.'
  );
  if (!confirmed) return;

  state.powerThrottlingBusy = true;
  renderPowerThrottlingState(state.powerThrottling);
  try {
    await invoke(api.applyPowerThrottling);
    addLog({
      status: 'ok',
      title: 'Experimental power throttling enabled',
      detail: 'PowerThrottlingOff=1 was written to the documented policy key. A backup is ready for restore.',
      meta: 'Advanced · experimental',
    });
    showToast('Experimental power throttling enabled.', 'ok');
  } catch (error) {
    addLog({ status: 'error', title: 'Could not enable power throttling', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.powerThrottlingBusy = false;
    await loadPowerThrottlingState();
  }
}

async function restorePowerThrottlingProfile() {
  if (!api?.restorePowerThrottling || state.powerThrottlingBusy) return;
  const confirmed = window.confirm(
    'Restore the saved power-throttling value?\n\nThe registry value captured before enabling will be written back.'
  );
  if (!confirmed) return;

  state.powerThrottlingBusy = true;
  renderPowerThrottlingState(state.powerThrottling);
  try {
    const result = await invoke(api.restorePowerThrottling);
    addLog({
      status: 'ok',
      title: 'Experimental power throttling restored',
      detail: result.removed
        ? 'The value was absent before enabling and has been removed again.'
        : 'The previous registry value was restored.',
      meta: 'Advanced · experimental',
    });
    showToast('Experimental power throttling restored.', 'ok');
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore power throttling', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.powerThrottlingBusy = false;
    await loadPowerThrottlingState();
  }
}

function renderUltimatePerformanceState(result) {
  if (!els.ultimatePerformanceValues) return;
  const available = result?.available === true;
  const admin = state.info?.isAdmin === true;
  const active = result?.active || null;
  const ultimate = result?.ultimate || null;
  const backup = result?.backup || { available: false };
  const isActive = result?.isActive === true;
  const unmanagedActive = isActive && !backup.available;

  els.ultimatePerformanceValues.textContent = '';
  if (!available) {
    const empty = document.createElement('div');
    empty.className = 'latency-empty';
    empty.textContent = 'The Ultimate Performance state could not be read.';
    els.ultimatePerformanceValues.append(empty);
  } else {
    const activeTile = document.createElement('div');
    activeTile.className = 'network-tile';
    activeTile.dataset.state = isActive ? 'ready' : 'info';
    const activeLabel = document.createElement('span');
    activeLabel.textContent = 'Active plan';
    const activeValue = document.createElement('strong');
    activeValue.textContent = active ? active.name || 'Unnamed plan' : 'Unknown';
    const activeDetail = document.createElement('small');
    activeDetail.textContent = active
      ? `${active.guid}${isActive ? ' · Ultimate Performance is active' : ''}`
      : 'Windows did not return a plan.';
    activeTile.append(activeLabel, activeValue, activeDetail);

    const ultimateTile = document.createElement('div');
    ultimateTile.className = 'network-tile';
    ultimateTile.dataset.state = ultimate ? 'ok' : 'info';
    const ultimateLabel = document.createElement('span');
    ultimateLabel.textContent = 'Ultimate Performance';
    const ultimateValue = document.createElement('strong');
    ultimateValue.textContent = ultimate ? ultimate.name || 'Detected' : 'Not detected';
    const ultimateDetail = document.createElement('small');
    ultimateDetail.textContent = ultimate
      ? ultimate.guid
      : 'Enable to add it from the Windows template.';
    ultimateTile.append(ultimateLabel, ultimateValue, ultimateDetail);

    const backupTile = document.createElement('div');
    backupTile.className = 'network-tile';
    backupTile.dataset.state = backup.available ? 'ok' : 'info';
    const backupLabel = document.createElement('span');
    backupLabel.textContent = 'Backup';
    const backupValue = document.createElement('strong');
    backupValue.textContent = backup.available ? 'Restore available' : 'No backup';
    const backupDetail = document.createElement('small');
    backupDetail.textContent = backup.available
      ? `Previous: ${backup.previous.name || backup.previous.guid}`
      : unmanagedActive
        ? 'No backup from this card; the plan was already active.'
        : 'The active plan is saved before switching.';
    backupTile.append(backupLabel, backupValue, backupDetail);

    els.ultimatePerformanceValues.append(activeTile, ultimateTile, backupTile);
  }

  if (els.ultimatePerformanceApply) {
    els.ultimatePerformanceApply.disabled =
      state.ultimatePerformanceBusy || !admin || !available || backup.available || isActive;
    els.ultimatePerformanceApply.title = !admin
      ? 'Click Elevate to change the Windows power plan.'
      : isActive
        ? 'Ultimate Performance is already active.'
        : backup.available
          ? 'Restore the saved plan before enabling again.'
          : 'Add and activate the Windows Ultimate Performance plan. The current plan is saved first.';
  }
  if (els.ultimatePerformanceRestore) {
    els.ultimatePerformanceRestore.disabled =
      state.ultimatePerformanceBusy || !admin || !backup.available;
    els.ultimatePerformanceRestore.title = backup.available
      ? 'Return to the saved power plan and delete the plan Ezuryseth created.'
      : 'No Ultimate Performance backup is saved.';
  }
  if (els.ultimatePerformanceBadge) {
    els.ultimatePerformanceBadge.textContent = !available
      ? 'Unavailable'
      : backup.available
        ? 'Backup ready'
        : unmanagedActive
          ? 'Already active'
          : isActive
            ? 'Active'
            : admin
              ? 'Experimental'
              : 'Admin';
    els.ultimatePerformanceBadge.dataset.state = !available
      ? 'warn'
      : backup.available
        ? 'ready'
        : unmanagedActive
          ? 'warn'
          : isActive
            ? 'ready'
            : admin
              ? 'empty'
              : 'warn';
  }
  if (els.ultimatePerformanceStatus) {
    els.ultimatePerformanceStatus.textContent = !available
      ? 'The Ultimate Performance state could not be read.'
      : !admin
        ? 'Requires administrator rights. Read-only until you elevate.'
        : backup.available
          ? 'A backup is ready. Restore returns to the saved plan and removes the plan Ezuryseth created.'
          : unmanagedActive
            ? 'Ultimate Performance is already active, but Ezuryseth has no backup from this card. It was not changed by this card; no restore is available.'
            : isActive
              ? 'Ultimate Performance is active. Restore to return to the saved plan.'
              : 'Off by default. Adds and activates the Windows Ultimate Performance plan. This can increase power use and heat, especially on a laptop. No performance guarantee.';
  }
  if (els.ultimatePerformanceTool) {
    els.ultimatePerformanceTool.dataset.state = available ? 'ready' : 'error';
  }
}

async function loadUltimatePerformanceState() {
  if (!api?.getUltimatePerformanceState || !els.ultimatePerformanceValues || state.ultimatePerformanceBusy) {
    return;
  }
  state.ultimatePerformanceBusy = true;
  if (els.ultimatePerformanceTool) els.ultimatePerformanceTool.dataset.state = 'loading';
  if (els.ultimatePerformanceBadge) {
    els.ultimatePerformanceBadge.textContent = 'Loading';
    els.ultimatePerformanceBadge.dataset.state = 'empty';
  }
  if (els.ultimatePerformanceStatus) {
    els.ultimatePerformanceStatus.textContent = 'Reading the Ultimate Performance state…';
  }
  if (els.ultimatePerformanceApply) els.ultimatePerformanceApply.disabled = true;
  if (els.ultimatePerformanceRestore) els.ultimatePerformanceRestore.disabled = true;
  if (els.ultimatePerformanceValues) {
    els.ultimatePerformanceValues.innerHTML =
      '<div class="latency-empty"><span class="spinner" aria-hidden="true"></span> Reading the Ultimate Performance state…</div>';
  }

  try {
    state.ultimatePerformance = await invoke(api.getUltimatePerformanceState);
    renderUltimatePerformanceState(state.ultimatePerformance);
  } catch (error) {
    state.ultimatePerformance = null;
    if (els.ultimatePerformanceTool) els.ultimatePerformanceTool.dataset.state = 'error';
    if (els.ultimatePerformanceBadge) {
      els.ultimatePerformanceBadge.textContent = 'Unavailable';
      els.ultimatePerformanceBadge.dataset.state = 'warn';
    }
    if (els.ultimatePerformanceStatus) els.ultimatePerformanceStatus.textContent = error.message;
    if (els.ultimatePerformanceValues) {
      els.ultimatePerformanceValues.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'latency-empty';
      empty.textContent = error.message;
      els.ultimatePerformanceValues.append(empty);
    }
  } finally {
    state.ultimatePerformanceBusy = false;
    if (state.ultimatePerformance) renderUltimatePerformanceState(state.ultimatePerformance);
  }
}

async function applyUltimatePerformanceProfile() {
  if (!api?.applyUltimatePerformance || state.ultimatePerformanceBusy) return;
  const confirmed = window.confirm(
    'Enable the Windows Ultimate Performance plan?\n\nEzuryseth saves the current active plan first, then adds and activates the built-in Ultimate Performance template. This can increase power use and heat, especially on a laptop. It is not part of Optimize and is not a performance guarantee.'
  );
  if (!confirmed) return;

  state.ultimatePerformanceBusy = true;
  renderUltimatePerformanceState(state.ultimatePerformance);
  try {
    const result = await invoke(api.applyUltimatePerformance);
    addLog({
      status: 'ok',
      title: 'Ultimate Performance enabled',
      detail: result.created
        ? 'The plan was created from the Windows template and activated. The previous plan is saved for restore.'
        : 'The existing Ultimate Performance plan was activated. The previous plan is saved for restore.',
      meta: 'Advanced · experimental',
    });
    showToast('Ultimate Performance enabled.', 'ok');
  } catch (error) {
    addLog({ status: 'error', title: 'Could not enable Ultimate Performance', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.ultimatePerformanceBusy = false;
    await loadUltimatePerformanceState();
  }
}

async function restoreUltimatePerformanceProfile() {
  if (!api?.restoreUltimatePerformance || state.ultimatePerformanceBusy) return;
  const confirmed = window.confirm(
    'Restore the saved power plan?\n\nThe plan that was active before enabling will be restored. If Ezuryseth created an Ultimate Performance plan, it will be deleted; a plan that already existed is kept.'
  );
  if (!confirmed) return;

  state.ultimatePerformanceBusy = true;
  renderUltimatePerformanceState(state.ultimatePerformance);
  try {
    const result = await invoke(api.restoreUltimatePerformance);
    addLog({
      status: result.deleteError ? 'warn' : 'ok',
      title: 'Ultimate Performance restored',
      detail: result.deleteError || (result.deleted
        ? 'The previous plan was restored and the plan created by Ezuryseth was deleted.'
        : 'The previous plan was restored. The existing Ultimate Performance plan was kept.'),
      meta: 'Advanced · experimental',
    });
    showToast(
      result.deleteError ? 'Plan restored; the created plan could not be deleted.' : 'Ultimate Performance restored.',
      result.deleteError ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore Ultimate Performance', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.ultimatePerformanceBusy = false;
    await loadUltimatePerformanceState();
  }
}

function renderPowerState(result) {
  if (!els.powerValues) return;
  const available = result?.available === true;
  const admin = state.info?.isAdmin === true;
  const backup = result?.backup || { available: false };
  const items = Array.isArray(result?.items) ? result.items : [];

  els.powerValues.textContent = '';
  if (!available) {
    const empty = document.createElement('div');
    empty.className = 'latency-empty';
    empty.textContent = 'USB and PCIe power settings are unavailable.';
    els.powerValues.append(empty);
  } else if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'latency-empty';
    empty.textContent = 'Windows did not expose USB/PCIe power controls.';
    els.powerValues.append(empty);
  } else {
    for (const item of items) {
      const tile = document.createElement('div');
      tile.className = 'network-tile';
      if (item.state) tile.dataset.state = item.state;
      const label = document.createElement('span');
      label.textContent = item.title || 'Power setting';
      const value = document.createElement('strong');
      value.textContent = item.value || '—';
      const detail = document.createElement('small');
      detail.textContent = item.detail || '';
      tile.append(label, value, detail);
      els.powerValues.append(tile);
    }
  }

  if (els.powerApply) {
    els.powerApply.disabled =
      state.powerBusy || !admin || !available || backup.available;
    els.powerApply.title = !admin
      ? 'Click Elevate to change USB/PCIe power settings.'
      : backup.available
        ? 'Restore the saved power values before applying again.'
        : 'Disable USB selective suspend and PCIe link-state power saving. A backup is saved first.';
  }
  if (els.powerRestore) {
    els.powerRestore.disabled = state.powerBusy || !admin || !backup.available;
    els.powerRestore.title = backup.available
      ? 'Write the saved AC/DC indices back to the active power plan.'
      : 'No USB/PCIe power backup is saved.';
  }
  if (els.powerBadge) {
    els.powerBadge.textContent = backup.available
      ? 'Backup ready'
      : admin
        ? 'Advanced only'
        : 'Admin';
    els.powerBadge.dataset.state = backup.available ? 'ready' : admin ? 'empty' : 'warn';
  }
  if (els.powerStatus) {
    els.powerStatus.textContent = !available
      ? 'The USB/PCIe power controls could not be read.'
      : !admin
        ? 'Requires administrator rights. The values are read-only until you elevate.'
        : backup.available
          ? 'A power backup is ready. Restore writes the saved AC/DC indices back to the active plan.'
          : 'Advanced only. Disables USB selective suspend and PCIe link-state power saving. A backup is saved first.';
  }
  if (els.powerTool) {
    els.powerTool.dataset.state = available ? 'ready' : 'error';
  }
}

async function loadPowerState() {
  if (!api?.getPowerState || !els.powerValues || state.powerBusy) return;
  state.powerBusy = true;
  if (els.powerTool) els.powerTool.dataset.state = 'loading';
  if (els.powerValues) {
    els.powerValues.innerHTML =
      '<div class="latency-empty"><span class="spinner" aria-hidden="true"></span> Reading USB and PCIe power settings…</div>';
  }
  if (els.powerStatus) els.powerStatus.textContent = 'Reading USB and PCIe power settings…';
  if (els.powerApply) els.powerApply.disabled = true;
  if (els.powerRestore) els.powerRestore.disabled = true;

  try {
    state.power = await invoke(api.getPowerState);
    renderPowerState(state.power);
  } catch (error) {
    state.power = null;
    if (els.powerTool) els.powerTool.dataset.state = 'error';
    if (els.powerBadge) {
      els.powerBadge.textContent = 'Unavailable';
      els.powerBadge.dataset.state = 'warn';
    }
    if (els.powerStatus) els.powerStatus.textContent = error.message;
    if (els.powerValues) {
      els.powerValues.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'latency-empty';
      empty.textContent = error.message;
      els.powerValues.append(empty);
    }
  } finally {
    state.powerBusy = false;
    if (state.power) renderPowerState(state.power);
  }
}

async function applyPowerProfile() {
  if (!api?.applyPowerTweaks || state.powerBusy) return;
  const confirmed = window.confirm(
    'Disable USB selective suspend and PCIe link-state power saving?\n\nThe current AC/DC values are saved in a backup first. This is Advanced-only and may increase idle power or heat. Close heavy apps before applying.'
  );
  if (!confirmed) return;

  state.powerBusy = true;
  renderPowerState(state.power);
  try {
    const result = await invoke(api.applyPowerTweaks);
    const changed = Array.isArray(result.changed) ? result.changed.length : 0;
    const failed = Array.isArray(result.failed) ? result.failed.length : 0;
    addLog({
      status: failed ? 'warn' : 'ok',
      title: 'USB/PCIe power profile',
      detail: `${changed} setting${changed === 1 ? '' : 's'} applied.${failed ? ` ${failed} could not be applied.` : ''}`,
      meta: result.scheme?.name ? `Plan ${result.scheme.name}` : '',
    });
    showToast(
      failed ? 'USB/PCIe power applied with warnings.' : 'USB/PCIe power applied.',
      failed ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not apply USB/PCIe power', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.powerBusy = false;
    await loadPowerState();
  }
}

async function restorePowerProfile() {
  if (!api?.restorePowerTweaks || state.powerBusy) return;
  const confirmed = window.confirm(
    'Restore the saved USB/PCIe power values?\n\nThe AC/DC indices captured before the first application are written back to the active power plan.'
  );
  if (!confirmed) return;

  state.powerBusy = true;
  renderPowerState(state.power);
  try {
    const result = await invoke(api.restorePowerTweaks);
    const failed = Array.isArray(result.failed) ? result.failed.length : 0;
    const schemeNote = result.schemeChanged
      ? ' The active plan changed since the backup, so the saved values were applied to the current plan.'
      : '';
    addLog({
      status: failed ? 'warn' : 'ok',
      title: 'USB/PCIe power restored',
      detail: `${result.restored} setting${result.restored === 1 ? '' : 's'} restored.${failed ? ` ${failed} could not be restored.` : ''}${schemeNote}`,
    });
    showToast(
      failed ? 'Power restore completed with warnings.' : 'USB/PCIe power restored.',
      failed ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore USB/PCIe power', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.powerBusy = false;
    await loadPowerState();
  }
}

function formatLatencyValue(target) {
  if (!target || !target.ok || target.avg === null || target.avg === undefined) return '—';
  return `${Math.round(Number(target.avg))} ms`;
}

function formatLatencyMetric(value, suffix = '') {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return `${Math.round(Number(value))}${suffix}`;
}

function latencyLinkLabel(connection) {
  if (!connection || (!connection.adapter && !connection.linkSpeed)) return 'Link unknown';
  const kind = connection.wireless ? 'Wi-Fi' : 'Wired';
  return `${kind}${connection.linkSpeed ? ` · ${connection.linkSpeed}` : ''}`;
}

function renderLatency(result) {
  if (!els.latencyResult) return;
  const targets = Array.isArray(result?.targets) ? result.targets : [];
  const gateway = targets.find((target) => target.id === 'gateway');
  const internet = targets.find((target) => target.id === 'internet');
  const quality = result?.quality || 'unknown';
  const qualityLabels = {
    good: 'Stable path',
    fair: internet?.lossCount > 0 ? 'Some packet loss' : 'Some jitter',
    poor: 'Unstable path',
    unknown: 'No ICMP replies',
  };

  if (els.latencyProbe) els.latencyProbe.dataset.state = quality;
  els.latencyResult.dataset.state = quality;
  if (els.latencyQuality) {
    els.latencyQuality.textContent = qualityLabels[quality] || 'Unknown';
    els.latencyQuality.dataset.state = quality;
  }

  const tiles = [
    {
      label: 'Gateway',
      value: formatLatencyValue(gateway),
      detail: gateway ? `${formatLatencyMetric(gateway.jitter, ' ms')} jitter` : 'No gateway route',
      state: gateway?.quality,
    },
    {
      label: 'Internet',
      value: formatLatencyValue(internet),
      detail: internet ? `${formatLatencyMetric(internet.lossPercent, '%')} loss` : 'No replies',
      state: internet?.quality,
    },
    {
      label: 'Jitter',
      value: internet ? formatLatencyMetric(internet.jitter, ' ms') : '—',
      detail: 'lower is better',
      state: internet?.quality,
    },
    {
      label: 'Packet loss',
      value: internet ? formatLatencyMetric(internet.lossPercent, '%') : '—',
      detail: internet
        ? internet.lossCount
          ? `${internet.lossCount} of ${internet.sent} replies lost`
          : 'No replies lost'
        : 'No replies',
      state: quality,
    },
  ];

  els.latencyResult.innerHTML = '';
  for (const tile of tiles) {
    const element = document.createElement('div');
    element.className = 'latency-tile';
    if (tile.state) element.dataset.state = tile.state;
    const label = document.createElement('span');
    label.textContent = tile.label;
    const value = document.createElement('strong');
    value.textContent = tile.value;
    const detail = document.createElement('small');
    detail.textContent = tile.detail;
    element.append(label, value, detail);
    els.latencyResult.append(element);
  }

  let hint = `Link: ${latencyLinkLabel(result?.connection)}. ICMP to your gateway and 1.1.1.1; end-to-end latency depends on the server and ISP.`;
  if (result?.connection?.wireless) {
    hint += ' Wi-Fi adds jitter; Ethernet is the best fix for a stable ping.';
  }
  if (internet && !internet.received) {
    hint += ' ICMP may be blocked on this network; this does not prove the connection is bad.';
  } else if (internet?.lossCount >= 2) {
    hint += ' Multiple ICMP replies were lost; retest and check the link before playing.';
  } else if (internet?.lossCount === 1) {
    hint += ' One ICMP reply was lost; this can be transient. Retest during a match.';
  } else if (quality === 'good') {
    hint += ' Run it again during a match for a real-world sample.';
  }
  els.latencyHint.textContent = hint;
}

async function measureLatency() {
  if (!api?.measureLatency || !els.latencyTestBtn || state.latencyBusy) return;

  state.latencyBusy = true;
  const previousLabel = els.latencyTestBtn.textContent;
  els.latencyTestBtn.disabled = true;
  els.latencyTestBtn.textContent = 'Testing…';
  if (els.latencyQuality) {
    els.latencyQuality.textContent = 'Testing';
    els.latencyQuality.dataset.state = 'loading';
  }
  els.latencyResult.innerHTML =
    '<div class="latency-empty"><span class="spinner" aria-hidden="true"></span> Testing gateway and internet…</div>';

  const previous = state.latency;
  try {
    const result = await invoke(api.measureLatency);
    state.latency = result;
    renderLatency(result);
    const delta = latencyDeltaText(previous, result);
    if (delta && els.latencyHint) {
      els.latencyHint.textContent = `${els.latencyHint.textContent} Previous test: ${delta}.`;
    }

    const internet = result.targets?.find((target) => target.id === 'internet');
    const detail = internet?.received
      ? `Gateway ${formatLatencyValue(result.targets?.find((target) => target.id === 'gateway'))} · Internet ${formatLatencyValue(internet)} · jitter ${formatLatencyMetric(internet.jitter, ' ms')} · loss ${formatLatencyMetric(internet.lossPercent, '%')}.`
      : 'No ICMP replies. The network may block ping; check the link and try again.';
    addLog({
      status: result.quality === 'good' ? 'ok' : result.quality === 'unknown' ? 'info' : 'warn',
      title: 'Latency test',
      detail,
      meta: latencyLinkLabel(result.connection),
    });
    showToast(
      result.quality === 'good'
        ? 'Local connection looks stable.'
        : result.quality === 'unknown'
          ? 'Latency test finished without ICMP replies.'
          : 'Latency test found jitter or packet loss.',
      result.quality === 'good' ? 'ok' : 'warn'
    );
  } catch (error) {
    state.latency = null;
    if (els.latencyProbe) els.latencyProbe.dataset.state = 'error';
    if (els.latencyQuality) {
      els.latencyQuality.textContent = 'Error';
      els.latencyQuality.dataset.state = 'error';
    }
    els.latencyResult.innerHTML = '';
    const message = document.createElement('div');
    message.className = 'latency-empty';
    message.textContent = `Latency test failed: ${error.message}`;
    els.latencyResult.append(message);
    els.latencyHint.textContent = 'Could not measure the local path. Check the connection and try again.';
    addLog({ status: 'error', title: 'Latency test failed', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.latencyBusy = false;
    els.latencyTestBtn.disabled = false;
    els.latencyTestBtn.textContent = previousLabel;
  }
}

function autoStatusText(auto) {
  if (!auto?.enabled) return 'Off · RAM care';
  const percent = Number.isFinite(Number(auto.memoryPercent))
    ? `${Math.round(Number(auto.memoryPercent))}% used`
    : 'Watching';
  if (auto.phase === 'optimizing') return 'High pressure · trimming RAM…';
  if (auto.phase === 'warning') return auto.message || 'Needs attention';
  const trimmedAt = Date.parse(auto.lastTrimAt || '');
  if (auto.lastFreedBytes > 0 && Number.isFinite(trimmedAt) && Date.now() - trimmedAt < 120000) {
    return `Freed ${formatBytes(auto.lastFreedBytes)} · ${percent}`;
  }
  return `Watching · ${percent}`;
}

function applyAutoStatus(status) {
  if (!status) return;
  const previous = state.auto;
  state.auto = status;

  if (els.autoOptimizeBtn) {
    const enabled = Boolean(status.enabled);
    els.autoOptimizeBtn.setAttribute('aria-checked', String(enabled));
    els.autoOptimizeBtn.dataset.phase = status.phase || (enabled ? 'watching' : 'off');
    els.autoOptimizeBtn.title =
      status.message || 'Watch RAM pressure and trim background memory under sustained pressure. It never closes apps.';
  }
  if (els.autoOptimizeStatus) els.autoOptimizeStatus.textContent = autoStatusText(status);

  if (previous?.lastTrimAt && previous.lastTrimAt !== status.lastTrimAt && status.lastFreedBytes > 0) {
    addLog({
      status: 'ok',
      title: 'Auto optimize trimmed memory',
      detail: `${formatBytes(status.lastFreedBytes)} of background working set released.`,
      meta: `${Math.round(Number(status.memoryPercent) || 0)}% RAM used`,
    });
  }
}

async function toggleAutoOptimize() {
  if (!api?.setAutoEnabled || !els.autoOptimizeBtn || state.autoBusy) return;

  const next = !state.auto?.enabled;
  state.autoBusy = true;
  els.autoOptimizeBtn.disabled = true;

  try {
    applyAutoStatus(await invoke(api.setAutoEnabled, next));
    addLog({
      status: 'info',
      title: 'Auto optimize',
      detail: next
        ? 'Enabled. Watching RAM pressure and trimming background memory when it stays high.'
        : 'Disabled. No automatic RAM trims will run.',
    });
    showToast(next ? 'Auto optimize is on.' : 'Auto optimize is off.', next ? 'ok' : 'info');
  } catch (error) {
    showToast(`Could not change auto optimize: ${error.message}`, 'error');
  } finally {
    state.autoBusy = false;
    els.autoOptimizeBtn.disabled = false;
  }
}

async function loadAutoState() {
  if (!api?.getAutoState) return;
  try {
    applyAutoStatus(await invoke(api.getAutoState));
  } catch (error) {
    console.warn('Could not read auto optimize state:', error);
  }
}

async function freeMemory() {
  if (!api || !els.ramOptimizeBtn || state.ramBusy) return;

  state.ramBusy = true;
  const label = els.ramOptimizeBtn.querySelector('strong');
  const previousLabel = label ? label.textContent : '';
  els.ramOptimizeBtn.disabled = true;
  els.ramOptimizeBtn.classList.add('is-busy');
  if (label) label.textContent = 'Freeing…';

  try {
    const result = await invoke(api.optimizeMemory);

    if (result.simulated) {
      addLog({
        status: 'info',
        title: 'RAM trim simulated',
        detail: 'Test mode enabled: no background processes were trimmed.',
      });
      showToast('RAM trim simulated (test mode).', 'warn');
      return;
    }

    if (result.trimmed > 0) {
      const freed = formatBytes(result.workingSetFreedBytes);
      addLog({
        status: 'ok',
        title: 'Background memory trimmed',
        detail: `${freed} of working set released from ${result.trimmed} app${result.trimmed === 1 ? '' : 's'}.`,
        meta: `${formatBytes(result.beforeFree)} → ${formatBytes(result.afterFree)} free${
          result.limited ? ' · run as administrator for more' : ''
        }`,
      });
      showToast(`Freed ${freed} from background apps.`);
    } else {
      addLog({
        status: 'info',
        title: 'No background memory to trim',
        detail: 'Apps are already lean, or Windows denied access to their working sets.',
      });
      showToast('No background memory needed trimming.', 'warn');
    }

    renderLive(await invoke(api.getLiveInfo));
  } catch (error) {
    addLog({ status: 'error', title: 'Could not free RAM', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.ramBusy = false;
    els.ramOptimizeBtn.disabled = false;
    els.ramOptimizeBtn.classList.remove('is-busy');
    if (label) label.textContent = previousLabel;
  }
}

function renderAuditError(message) {
  if (!els.auditGrid) return;
  const nonWindows = state.info?.isWindows === false;
  els.auditGrid.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'audit-loading';
  if (!nonWindows) box.classList.add('audit-error');
  const title = document.createElement('strong');
  title.textContent = nonWindows ? 'Windows settings' : 'Windows audit unavailable';
  const detail = document.createElement('span');
  detail.textContent = nonWindows
    ? 'These settings are read on Windows. The rest of the app works here.'
    : message;
  box.append(title, detail);
  els.auditGrid.append(box);
  if (els.auditSummary) {
    els.auditSummary.textContent = nonWindows
      ? 'Available on Windows.'
      : 'Could not read Windows settings.';
    els.auditSummary.dataset.state = nonWindows ? 'idle' : 'error';
  }
  if (els.auditCard) els.auditCard.dataset.state = nonWindows ? 'idle' : 'error';
  if (els.auditMeta) {
    els.auditMeta.textContent = nonWindows
      ? 'This page reads Windows settings. Nothing is changed on this system.'
      : 'The rest of the app still works. Run as administrator if the audit keeps failing.';
  }
  renderQuickMode();
}

function renderAudit(audit) {
  const staleNote = audit?.stale ? ' Showing a cached result while refreshing.' : '';
  if (!els.auditGrid) return;
  const items = Array.isArray(audit?.items) ? audit.items : [];
  if (!items.length) {
    renderAuditError('No audit items were returned.');
    return;
  }

  const warnings = items.filter((item) => item.state === 'warn').length;
  els.auditGrid.innerHTML = '';

  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'audit-item';
    card.dataset.state = ['ok', 'warn', 'error', 'info'].includes(item.state) ? item.state : 'info';

    const head = document.createElement('div');
    head.className = 'audit-item-head';
    const dot = document.createElement('span');
    dot.className = 'audit-item-dot';
    dot.setAttribute('aria-hidden', 'true');
    const title = document.createElement('h4');
    title.textContent = item.title || 'Windows setting';
    const value = document.createElement('span');
    value.className = 'audit-value';
    value.textContent = item.value || '—';
    value.title = value.textContent;
    head.append(dot, title, value);

    const detail = document.createElement('p');
    detail.className = 'audit-detail';
    detail.textContent = item.detail || '';

    card.append(head, detail);
    els.auditGrid.append(card);
  }

  if (els.auditSummary) {
    els.auditSummary.textContent = warnings
      ? `${warnings} check${warnings === 1 ? ' needs' : 's need'} attention.`
      : 'Windows looks ready.';
    els.auditSummary.dataset.state = warnings ? 'warn' : 'ok';
  }
  if (els.auditCard) els.auditCard.dataset.state = warnings ? 'warn' : 'ready';
  if (els.auditMeta) {
    const checkedAt = new Date(audit.checkedAt || Date.now());
    const time = Number.isNaN(checkedAt.getTime())
      ? 'just now'
      : checkedAt.toLocaleTimeString('en-US', { hour12: false });
    els.auditMeta.textContent = `Checked at ${time}.${staleNote} Read-only: Ezuryseth never disables security features.`;
  }

  renderQuickMode();
}

function refreshPerformanceAfterAudit(attempt = 0) {
  if (!state.performance) return;
  if (state.performanceBusy) {
    if (attempt >= 40) return;
    window.setTimeout(() => refreshPerformanceAfterAudit(attempt + 1), 250);
    return;
  }
  void loadPerformanceScore({ audit: state.audit, record: false });
}

async function loadAudit({ refresh = false } = {}) {
  if (!api?.getSystemAudit || !els.auditGrid || state.auditBusy) return;
  state.auditBusy = true;
  state.auditError = null;
  if (els.auditRefresh) {
    els.auditRefresh.disabled = true;
    els.auditRefresh.textContent = 'Checking…';
  }

  try {
    const audit = await invoke(api.getSystemAudit, { refresh });
    if (!Array.isArray(audit?.items) || !audit.items.length) {
      throw new Error('Windows returned an incomplete audit.');
    }
    state.audit = audit;
    renderAudit(audit);

    if (audit.stale === true && !refresh) {
      window.setTimeout(() => {
        if (!state.auditBusy) void loadAudit({ refresh: true });
      }, 80);
    } else if (refresh && state.performance) {
      refreshPerformanceAfterAudit();
    }
  } catch (error) {
    state.audit = null;
    state.auditError = error.message;
    renderAuditError(error.message);
  } finally {
    state.auditBusy = false;
    markBoot('auditReady');
    if (els.auditRefresh) {
      els.auditRefresh.disabled = false;
      els.auditRefresh.textContent = 'Check again';
    }
  }
}

function setRollbackVisual(stateName, label) {
  if (els.rollbackBadge) {
    els.rollbackBadge.textContent = label;
    els.rollbackBadge.dataset.state = stateName;
  }
  if (els.rollbackTool) {
    els.rollbackTool.dataset.state = stateName;
    els.rollbackTool.dataset.loaded = 'true';
  }
}

function renderServices() {
  if (!els.serviceList) return;
  els.serviceList.textContent = '';
  const data = state.services;
  const services = Array.isArray(data?.services) ? data.services : [];
  const installed = services.filter((service) => service.installed);
  const pending = installed.filter((service) => service.changed).length;

  if (els.serviceBadge) {
    els.serviceBadge.textContent = data?.backup?.available
      ? 'Backup saved'
      : pending
        ? `${pending} pending`
        : 'Default';
    els.serviceBadge.dataset.state = data?.backup?.available
      ? 'ready'
      : pending
        ? 'warn'
        : 'empty';
  }
  if (els.serviceStatus) {
    els.serviceStatus.textContent = state.info?.isAdmin
      ? 'Optional telemetry, delivery and demo services only. Restore writes the saved start types back.'
      : 'Requires administrator rights. Windows Update, printing, Bluetooth, audio and search are never touched.';
  }
  if (els.serviceApply) {
    els.serviceApply.disabled = state.serviceBusy || !state.info?.isAdmin || !installed.length;
    els.serviceApply.title = state.info?.isAdmin
      ? 'Set the optional services to their quieter start type. Original values are saved first.'
      : 'Click Elevate to change Windows services.';
  }
  if (els.serviceRestore) {
    els.serviceRestore.disabled =
      state.serviceBusy || !state.info?.isAdmin || !data?.backup?.available;
  }

  if (!services.length) {
    const empty = document.createElement('div');
    empty.className = 'startup-empty';
    empty.textContent = 'Reading Windows services…';
    els.serviceList.append(empty);
    return;
  }

  for (const service of services) {
    const item = document.createElement('div');
    item.className = 'startup-item';
    if (!service.installed) item.dataset.disabled = 'true';

    const copy = document.createElement('div');
    copy.className = 'startup-copy';
    const label = document.createElement('strong');
    label.textContent = service.label;
    const detail = document.createElement('small');
    detail.textContent = service.installed
      ? `${service.name} · ${service.note}`
      : `${service.name} · not installed`;
    detail.title = detail.textContent;
    copy.append(label, detail);

    const status = document.createElement('span');
    status.className = 'service-state';
    if (service.installed) {
      status.textContent = `${service.startLabel} → ${service.target}`;
      status.dataset.changed = String(Boolean(service.changed));
    } else {
      status.textContent = 'N/A';
    }

    item.append(copy, status);
    els.serviceList.append(item);
  }
}

async function loadServiceState() {
  if (!api?.getServices) return;
  try {
    state.services = await invoke(api.getServices);
    renderServices();
  } catch (error) {
    if (els.serviceBadge) {
      els.serviceBadge.textContent = 'Unavailable';
      els.serviceBadge.dataset.state = 'error';
    }
    if (els.serviceStatus) els.serviceStatus.textContent = error.message;
  }
}

async function applyServiceProfile() {
  if (!api?.applyServices || state.serviceBusy) return;
  const confirmed = window.confirm(
    'Apply the optional service profile?\n\nEzuryseth saves the original start type of each service first. Windows Update, printing, Bluetooth, audio, networking and search are not touched.'
  );
  if (!confirmed) return;

  state.serviceBusy = true;
  renderServices();
  try {
    const result = await invoke(api.applyServices);
    state.services = result;
    const changed = Array.isArray(result.changed) ? result.changed.length : 0;
    const failed = Array.isArray(result.failed) ? result.failed.length : 0;
    addLog({
      status: failed ? 'warn' : 'ok',
      title: 'Background services',
      detail: changed
        ? `${changed} optional service${changed === 1 ? '' : 's'} moved to a quieter start type.${
            failed ? ` ${failed} failed; Restore can retry.` : ''
          }`
        : 'Optional services already matched the profile.',
      meta: result.backup?.available ? 'Original start types saved' : '',
    });
    showToast(
      failed ? 'Service profile applied with warnings.' : 'Service profile applied.',
      failed ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Service profile failed', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.serviceBusy = false;
    renderServices();
  }
}

async function restoreServiceProfile() {
  if (!api?.restoreServices || state.serviceBusy) return;
  const confirmed = window.confirm(
    'Restore the original start types for the optional services?\n\nThis uses the backup saved before the first service change.'
  );
  if (!confirmed) return;

  state.serviceBusy = true;
  renderServices();
  try {
    const result = await invoke(api.restoreServices);
    state.services = result;
    const restored = Number(result.restored) || 0;
    const failed = Array.isArray(result.failed) ? result.failed.length : 0;
    addLog({
      status: failed ? 'warn' : 'ok',
      title: 'Background services restored',
      detail: `${restored} service${restored === 1 ? '' : 's'} restored to the saved start type.${
        failed ? ` ${failed} could not be restored.` : ''
      }`,
    });
    showToast(
      failed ? 'Some services could not be restored.' : 'Service start types restored.',
      failed ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore services', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.serviceBusy = false;
    renderServices();
  }
}

function renderProcesses() {
  if (!els.processList) return;
  els.processList.textContent = '';
  const items = Array.isArray(state.processes) ? state.processes : [];

  if (els.processBadge) {
    els.processBadge.textContent = items.length ? `${items.length} shown` : '—';
    els.processBadge.dataset.state = items.length ? 'ready' : 'empty';
  }

  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'startup-empty';
    empty.textContent = 'No process data yet.';
    els.processList.append(empty);
    return;
  }

  for (const process of items) {
    const item = document.createElement('div');
    item.className = 'startup-item';

    const copy = document.createElement('div');
    copy.className = 'startup-copy';
    const name = document.createElement('strong');
    name.textContent = process.name;
    const detail = document.createElement('small');
    detail.textContent = `PID ${process.pid}`;
    copy.append(name, detail);

    const memory = document.createElement('span');
    memory.className = 'process-mem';
    memory.textContent = formatBytes(process.workingSet);

    item.append(copy, memory);
    els.processList.append(item);
  }
}

async function loadProcesses() {
  if (!api?.getProcesses || state.processBusy) return;
  state.processBusy = true;
  try {
    state.processes = await invoke(api.getProcesses);
    renderProcesses();
  } catch (error) {
    if (els.processStatus) els.processStatus.textContent = error.message;
    showToast(`Could not read processes: ${error.message}`, 'error');
  } finally {
    state.processBusy = false;
  }
}

function renderStartupApps() {
  if (!els.startupList) return;
  els.startupList.textContent = '';
  const entries = state.startupApps;
  const enabled = entries.filter((entry) => !entry.disabled).length;
  const disabled = entries.length - enabled;

  if (els.startupBadge) {
    els.startupBadge.textContent = entries.length ? `${enabled} on · ${disabled} off` : 'None';
    els.startupBadge.dataset.state = entries.length ? 'ready' : 'empty';
  }
  if (els.startupStatus) {
    els.startupStatus.textContent = entries.length
      ? 'Run keys and Startup folder files are listed together. Disable keeps an exact copy; Enable restores it.'
      : 'No removable startup entries were found.';
  }

  if (!entries.length) {
    const empty = document.createElement('div');
    empty.className = 'startup-empty';
    empty.textContent = 'Nothing to manage here.';
    els.startupList.append(empty);
    return;
  }

  for (const entry of entries) {
    const item = document.createElement('div');
    item.className = 'startup-item';
    item.dataset.disabled = String(Boolean(entry.disabled));

    const copy = document.createElement('div');
    copy.className = 'startup-copy';
    const name = document.createElement('strong');
    name.textContent = entry.name;
    const detail = document.createElement('small');
    detail.textContent = `${entry.scopeLabel}${entry.disabled ? ' · disabled by Ezuryseth' : ''} · ${entry.command}`;
    detail.title = entry.command;
    copy.append(name, detail);

    const needsAdmin = Boolean(entry.requiresAdmin && !state.info?.isAdmin);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mini-btn startup-toggle';
    button.textContent = entry.disabled ? 'Enable' : 'Disable';
    button.disabled = state.startupBusy || needsAdmin;
    button.title = needsAdmin
      ? 'Click Elevate to change all-users startup entries.'
      : `${entry.disabled ? 'Restore' : 'Remove'} ${entry.name} ${entry.disabled ? 'to' : 'from'} Windows startup.`;
    button.addEventListener('click', () => toggleStartupApp(entry));

    item.append(copy, button);
    els.startupList.append(item);
  }
}

async function loadStartupApps() {
  if (!api?.getStartupApps) return;
  try {
    const entries = await invoke(api.getStartupApps);
    state.startupApps = Array.isArray(entries) ? entries : [];
    renderStartupApps();
  } catch (error) {
    if (els.startupBadge) {
      els.startupBadge.textContent = 'Unavailable';
      els.startupBadge.dataset.state = 'error';
    }
    if (els.startupStatus) els.startupStatus.textContent = error.message;
  }
}

async function toggleStartupApp(entry) {
  if (!api?.setStartupApp || state.startupBusy) return;
  state.startupBusy = true;
  renderStartupApps();

  try {
    state.startupApps = await invoke(api.setStartupApp, {
      scope: entry.scope,
      name: entry.name,
      enabled: Boolean(entry.disabled),
    });
    addLog({
      status: 'ok',
      title: entry.disabled ? 'Startup app restored' : 'Startup app disabled',
      detail: entry.disabled
        ? `${entry.name} will open with Windows again.`
        : `${entry.name} was removed from Windows startup. An exact copy is saved for restoring it.`,
      meta: entry.scopeLabel,
    });
    showToast(entry.disabled ? `${entry.name} restored.` : `${entry.name} disabled at startup.`);
  } catch (error) {
    addLog({ status: 'error', title: 'Startup change failed', detail: error.message });
    showToast(error.message, 'error');
    await loadStartupApps();
  } finally {
    state.startupBusy = false;
    renderStartupApps();
  }
}

function renderTaskbarLayout() {
  if (!els.taskbarBadge) return;
  const data = state.taskbar;
  const available = Boolean(data?.available);
  const corrupt = Boolean(data?.corrupt);
  const busy = state.taskbarBusy;

  if (els.taskbarTool) {
    els.taskbarTool.dataset.state = busy
      ? 'busy'
      : corrupt
        ? 'error'
        : available
          ? 'ready'
          : 'empty';
  }
  els.taskbarBadge.textContent = busy
    ? 'Working…'
    : corrupt
      ? 'Unreadable'
      : available
        ? 'Saved'
        : 'No backup';
  els.taskbarBadge.dataset.state = corrupt ? 'error' : available ? 'ready' : 'empty';

  if (available) {
    const count = Number(data.shortcutCount) || 0;
    const label = count === 1 ? 'shortcut file' : 'shortcut files';
    els.taskbarStatus.textContent = `Saved ${count} ${label} and the taskbar pin order.`;
    els.taskbarSummary.textContent = `Backup from ${formatBackupDate(
      data.createdAt
    )}. Restore rewrites the pinned apps and restarts Explorer for a moment.`;
  } else if (corrupt) {
    els.taskbarStatus.textContent = 'The saved taskbar backup is unreadable.';
    els.taskbarSummary.textContent = `${data.reason} Make a new backup to replace it.`;
  } else if (data?.supported === false) {
    els.taskbarStatus.textContent = 'Taskbar backup is only available on Windows.';
    els.taskbarSummary.textContent = 'This PC does not expose a Windows taskbar to back up.';
  } else {
    els.taskbarStatus.textContent =
      'Save the pinned apps and their order. Restore puts them back if Windows resets the bar.';
    els.taskbarSummary.textContent =
      'No taskbar backup yet. Back up once to keep the current icons and their order.';
  }

  if (els.taskbarBackup) {
    els.taskbarBackup.disabled = busy || !data?.supported;
    els.taskbarBackup.textContent = available ? 'Update backup' : 'Back up';
  }
  if (els.taskbarRestore) {
    els.taskbarRestore.disabled = busy || !available;
    els.taskbarRestore.title = available
      ? 'Restore the saved pinned apps and taskbar order. Explorer will restart.'
      : 'Back up the taskbar layout first.';
  }
}

async function loadTaskbarLayout() {
  if (!api?.getTaskbarLayout) return;
  try {
    state.taskbar = await invoke(api.getTaskbarLayout);
    renderTaskbarLayout();
  } catch (error) {
    state.taskbar = { available: false, supported: true, corrupt: true, reason: error.message };
    renderTaskbarLayout();
    if (els.taskbarBadge) {
      els.taskbarBadge.textContent = 'Unavailable';
      els.taskbarBadge.dataset.state = 'error';
    }
  }
}

async function backupTaskbarLayout() {
  if (!api?.backupTaskbarLayout || state.taskbarBusy) return;
  state.taskbarBusy = true;
  renderTaskbarLayout();
  try {
    state.taskbar = await invoke(api.backupTaskbarLayout);
    const count = Number(state.taskbar?.shortcutCount) || 0;
    const label = count === 1 ? 'shortcut file' : 'shortcut files';
    addLog({
      status: 'ok',
      title: 'Taskbar layout saved',
      detail: `${count} ${label} and the taskbar pin order were saved.`,
      meta: 'Taskbar layout',
    });
    showToast('Taskbar layout saved.');
  } catch (error) {
    addLog({ status: 'error', title: 'Could not save the taskbar layout', detail: error.message });
    showToast(error.message, 'error');
    await loadTaskbarLayout();
  } finally {
    state.taskbarBusy = false;
    renderTaskbarLayout();
  }
}

async function restoreTaskbarLayout() {
  if (!api?.restoreTaskbarLayout || state.taskbarBusy || !state.taskbar?.available) return;
  const savedAt = formatBackupDate(state.taskbar.createdAt);
  const confirmed = window.confirm(
    `Restore the taskbar layout saved on ${savedAt}?\n\nEzuryseth will rewrite the pinned apps and taskbar order. Explorer will restart for a moment, so open File Explorer windows may close.`
  );
  if (!confirmed) return;

  state.taskbarBusy = true;
  renderTaskbarLayout();
  try {
    const result = await invoke(api.restoreTaskbarLayout);
    state.taskbar = result;
    addLog({
      status: 'ok',
      title: 'Taskbar layout restored',
      detail: `${Number(result.restoredShortcuts) || 0} shortcut files and the taskbar order were restored.${
        result.explorerRestarted
          ? ' Explorer restarted.'
          : ' Restart Explorer or sign out to see the bar.'
      }`,
      meta: 'Taskbar layout',
    });
    showToast(result.explorerRestarted ? 'Taskbar layout restored.' : 'Taskbar layout restored. Restart Explorer.');
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore the taskbar layout', detail: error.message });
    showToast(error.message, 'error');
  } finally {
    state.taskbarBusy = false;
    renderTaskbarLayout();
  }
}

async function loadRollbackState() {
  if (!api?.getRollbackState || !els.restoreWindowsBtn) return;
  try {
    const rollback = await invoke(api.getRollbackState);
    state.rollback = rollback;
    if (rollback.available) {
      const plan = rollback.powerPlan ? ' + power plan' : '';
      els.rollbackStatus.textContent = `Snapshot from ${formatBackupDate(
        rollback.createdAt
      )} · ${rollback.registryCount} Windows values${plan}.`;
      setRollbackVisual('ready', 'Snapshot ready');
      els.restoreWindowsBtn.textContent = 'Restore settings';
      els.restoreWindowsBtn.disabled = state.busy || state.rollbackBusy;
      els.restoreWindowsBtn.title =
        'Restore the HKCU values and power plan captured before optimization';
    } else if (rollback.corrupt) {
      els.rollbackStatus.textContent = `${rollback.reason} The file was preserved; archive it to allow a new snapshot on the next optimization.`;
      setRollbackVisual('error', 'Unreadable snapshot');
      els.restoreWindowsBtn.textContent = 'Archive snapshot';
      els.restoreWindowsBtn.disabled = state.busy || state.rollbackBusy;
      els.restoreWindowsBtn.title =
        'Preserve the unreadable file and allow the next optimization to capture a new snapshot';
    } else {
      els.rollbackStatus.textContent =
        'No snapshot yet. It is saved automatically before your first Windows optimization.';
      setRollbackVisual('empty', 'No snapshot');
      els.restoreWindowsBtn.textContent = 'Restore settings';
      els.restoreWindowsBtn.disabled = true;
      els.restoreWindowsBtn.title = 'Available after your first Windows optimization';
    }
  } catch (error) {
    state.rollback = null;
    els.rollbackStatus.textContent = `Could not read rollback state: ${error.message}`;
    setRollbackVisual('error', 'Unavailable');
    els.restoreWindowsBtn.textContent = 'Restore settings';
    els.restoreWindowsBtn.disabled = true;
    els.restoreWindowsBtn.title = 'Rollback state could not be read';
  }
}

async function archiveCorruptSnapshot() {
  if (!api?.archiveRollbackSnapshot || !els.restoreWindowsBtn || state.busy || state.rollbackBusy) return;

  const confirmed = window.confirm(
    'Archive the unreadable rollback snapshot?\n\nThe damaged file is kept in the app data folder, but it cannot restore settings. The next optimization will capture a new snapshot.'
  );
  if (!confirmed) return;

  state.rollbackBusy = true;
  const previous = els.restoreWindowsBtn.textContent;
  els.restoreWindowsBtn.disabled = true;
  els.restoreWindowsBtn.textContent = 'Archiving…';

  try {
    const result = await invoke(api.archiveRollbackSnapshot);
    addLog({
      status: 'ok',
      title: 'Rollback snapshot archived',
      detail: `The unreadable file was preserved as ${result.fileName}. The next optimization will capture a new snapshot.`,
    });
    setAdvStatus('Unreadable snapshot archived. The next optimization will capture a new one.', 'ok');
    showToast('Unreadable snapshot archived.', 'ok');
  } catch (error) {
    addLog({
      status: 'error',
      title: 'Could not archive rollback snapshot',
      detail: error.message,
    });
    showToast(error.message, 'error');
  } finally {
    state.rollbackBusy = false;
    els.restoreWindowsBtn.textContent = previous;
    await loadRollbackState();
  }
}

async function restoreWindowsSettings() {
  if (!api?.restoreWindowsSettings || !els.restoreWindowsBtn || state.busy || state.rollbackBusy) return;
  if (state.rollback?.corrupt) {
    await archiveCorruptSnapshot();
    return;
  }
  if (!state.rollback?.available) return;

  const confirmed = window.confirm(
    'Restore the Windows settings from the saved rollback snapshot?\n\nThis changes HKCU values and the active power plan. Sign out and back in if some changes do not appear.'
  );
  if (!confirmed) return;

  state.rollbackBusy = true;
  const previous = els.restoreWindowsBtn.textContent;
  els.restoreWindowsBtn.disabled = true;
  els.restoreWindowsBtn.textContent = 'Restoring…';

  try {
    const result = await invoke(api.restoreWindowsSettings);
    const errors = Array.isArray(result.errors) ? result.errors : [];
    const parts = [];
    if (result.registryRestored) {
      parts.push(`${result.registryRestored} value${result.registryRestored === 1 ? '' : 's'} restored`);
    }
    if (result.registryRemoved) {
      parts.push(`${result.registryRemoved} value${result.registryRemoved === 1 ? '' : 's'} removed`);
    }
    if (result.powerPlanRestored) parts.push('power plan restored');
    if (result.registrySkipped && !errors.length) parts.push(`${result.registrySkipped} already matched`);
    const detail = parts.length ? `${parts.join(' · ')}.` : 'No Windows settings needed to change.';
    const warning = errors.length ? ` ${errors.join(' ')}` : '';

    addLog({
      status: errors.length ? 'warn' : 'ok',
      title: 'Windows rollback',
      detail: `${detail}${warning}`,
    });
    setAdvStatus(`${detail}${warning}`, errors.length ? 'warn' : 'ok');
    showToast(
      errors.length ? 'Windows settings restored with warnings.' : 'Windows settings restored.',
      errors.length ? 'warn' : 'ok'
    );
    await loadAudit();
  } catch (error) {
    addLog({ status: 'error', title: 'Could not restore Windows settings', detail: error.message });
    setAdvStatus(error.message, 'error');
    showToast(error.message, 'error');
  } finally {
    state.rollbackBusy = false;
    els.restoreWindowsBtn.textContent = previous;
    await loadRollbackState();
  }
}

async function repairGraphicsCaches() {
  if (!api?.clearShaderCaches || !els.clearShaderCaches || state.shaderBusy) return;
  const confirmed = window.confirm(
    'Clear DirectX, NVIDIA and AMD shader caches?\n\nThis is only for shader errors or a corrupted cache. Apps rebuild them, so the next launch may stutter.'
  );
  if (!confirmed) return;

  state.shaderBusy = true;
  const previous = els.clearShaderCaches.textContent;
  els.clearShaderCaches.disabled = true;
  els.clearShaderCaches.textContent = 'Clearing…';

  try {
    const result = await invoke(api.clearShaderCaches);
    const detail = result.deletedFiles
      ? `${result.deletedFiles.toLocaleString('en-US')} cache files cleared · ${formatBytes(
          result.freedBytes
        )} freed. The next app launch may rebuild them.`
      : result.scannedTargets
        ? 'Cache folders were already empty.'
        : 'No DirectX, NVIDIA or AMD cache folders were found.';
    const stateLabel = result.failedFiles || result.timedOut ? 'warn' : result.deletedFiles ? 'ok' : 'info';
    addLog({
      status: stateLabel === 'info' ? 'info' : stateLabel,
      title: 'Graphics caches',
      detail,
      meta: result.timedOut ? 'Time limit reached' : '',
    });
    setAdvStatus(detail, stateLabel);
    showToast(
      result.deletedFiles ? 'Graphics caches cleared.' : 'No graphics caches needed clearing.',
      stateLabel === 'warn' ? 'warn' : 'ok'
    );
  } catch (error) {
    addLog({ status: 'error', title: 'Could not clear graphics caches', detail: error.message });
    setAdvStatus(error.message, 'error');
    showToast(error.message, 'error');
  } finally {
    state.shaderBusy = false;
    els.clearShaderCaches.disabled = false;
    els.clearShaderCaches.textContent = previous;
  }
}

/* ---------------- Log ---------------- */

function addLog({ status = 'info', title = '', detail = '', meta = '' }) {
  if (!els.console) return;
  if (els.consoleEmpty) els.consoleEmpty.hidden = true;

  const line = document.createElement('div');
  line.className = 'log-line';
  line.dataset.status = status;

  const time = document.createElement('span');
  time.className = 'log-time';
  time.textContent = new Date().toLocaleTimeString('en-US', { hour12: false });

  const bullet = document.createElement('span');
  bullet.className = 'log-bullet';

  const content = document.createElement('div');
  content.className = 'log-content';

  const heading = document.createElement('strong');
  heading.textContent = title;
  content.append(heading);

  if (detail) {
    const paragraph = document.createElement('span');
    paragraph.className = 'log-detail';
    paragraph.textContent = detail;
    content.append(paragraph);
  }

  if (meta) {
    const metaLine = document.createElement('span');
    metaLine.className = 'log-meta';
    metaLine.textContent = meta;
    content.append(metaLine);
  }

  line.append(time, bullet, content);
  els.console.append(line);
  const lines = els.console.querySelectorAll('.log-line');
  if (lines.length > MAX_LOG_LINES) {
    for (let index = 0; index < lines.length - MAX_LOG_LINES; index += 1) {
      lines[index].remove();
    }
  }
  els.console.scrollTop = els.console.scrollHeight;
}

function setLogState(label, status) {
  els.logState.textContent = label;
  if (status) els.logState.dataset.state = status;
  else delete els.logState.dataset.state;
}

function showToast(message, type = 'ok') {
  els.toast.textContent = message;
  els.toast.dataset.type = type;
  els.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('is-visible'), 4200);
}

function setAdvStatus(message, type = 'info') {
  els.advStatus.textContent = message;
  els.advStatus.dataset.type = type;
}

/* ---------------- Actions ---------------- */

function setBusy(busy) {
  state.busy = busy;
  els.optimizeBtn.disabled = busy;
  els.optimizeBtn.classList.toggle('is-busy', busy);
  els.ctaIcon.innerHTML = busy ? '<span class="spinner"></span>' : MARK_SVG;
  els.ctaTitle.textContent = busy ? 'Optimizing…' : 'Optimize PC';
  els.ctaSub.textContent = busy ? 'Do not close the app' : '';
  if (els.quickOptimizeBtn) els.quickOptimizeBtn.disabled = busy;
  if (els.optimizePcBtn) {
    els.optimizePcBtn.disabled = busy;
    els.optimizePcBtn.classList.toggle('is-busy', busy);
  }
  if (els.restoreWindowsBtn) {
    if (busy) {
      els.restoreWindowsBtn.disabled = true;
      els.restoreWindowsBtn.title = 'Wait for the optimization to finish.';
    } else {
      void loadRollbackState();
    }
  }
  if (busy) renderQuickMode();
  if (!busy) renderQuickMode();
}

async function runOptimization({ quick = false } = {}) {
  if (state.busy) return;
  if (state.rollbackBusy) {
    showToast('Wait for Windows rollback to finish.', 'warn');
    return;
  }

  setBusy(true);
  setLogState('Running', 'busy');
  addLog({
    status: 'info',
    title: quick ? 'Standard optimization started' : 'Optimization started',
    detail: 'Windows, privacy, cleanup and network.',
  });

  try {
    const report = await invoke(api.optimize, {});
    addLog({
      status: 'info',
      title: 'Optimization finished',
      detail: `${report.profile.name} · ${Math.round(report.durationMs / 1000)} s.`,
    });
    for (const step of report.steps) {
      addLog({ status: step.status, title: step.title, detail: step.detail, meta: step.meta });
    }

    const summary = report.summary || {};
    const parts = [];
    if (summary.deletedFiles) parts.push(`${summary.deletedFiles.toLocaleString('en-US')} files deleted`);
    parts.push(`${formatBytes(summary.freedBytes)} freed`);
    if (summary.systemTweaks && summary.systemTweaks.count) {
      parts.push(`${summary.systemTweaks.count} Windows values`);
    }
    if (summary.failedFiles) parts.push(`${summary.failedFiles} files in use`);
    addLog({ status: 'ok', title: 'Summary', detail: `${parts.join(' · ')}.` });

    state.lastReportText = buildReportText(report);
    els.copyReport.disabled = false;

    const statuses = report.steps.map((step) => step.status);
    const hasError = statuses.includes('error');
    const hasWarn = statuses.includes('warn');
    setLogState(hasError ? 'With errors' : hasWarn ? 'With warnings' : 'Completed', hasError ? 'error' : hasWarn ? 'warn' : 'ok');
    showToast(
      hasError
        ? 'Optimization finished with errors.'
        : quick
          ? 'Standard optimization complete.'
          : 'Optimization completed successfully.',
      hasError ? 'error' : hasWarn ? 'warn' : 'ok'
    );

    await Promise.all([loadHistory(), loadAudit(), loadRollbackState()]);
  } catch (error) {
    addLog({ status: 'error', title: 'Optimization not completed', detail: error.message });
    setLogState('Error', 'error');
    showToast(error.message, 'error');
  } finally {
    setBusy(false);
  }
}

async function runFullOptimization() {
  if (state.busy) return;

  setBusy(true);
  setLogState('Running', 'busy');
  addLog({
    status: 'info',
    title: 'Full PC optimization started',
    detail: 'Windows, privacy, memory, network, optional services and TCP.',
  });

  let beforeScore = null;
  try {
    beforeScore = await capturePerformanceScore({ measureNetwork: true });
    if (beforeScore) {
      state.performance = beforeScore;
      state.scoreBaseline = beforeScore;
      renderPerformanceScore(beforeScore);
      addLog({
        status: 'info',
        title: 'PC score before optimization',
        detail: `${beforeScore.score}/100 · ${beforeScore.grade} · ${beforeScore.summary}`,
      });
    }

    const report = await invoke(api.optimizeFull);
    addLog({
      status: 'info',
      title: 'Full PC optimization finished',
      detail: `${report.steps.length} steps · ${Math.round(report.durationMs / 1000)} s.`,
    });
    for (const step of report.steps) {
      addLog({ status: step.status, title: step.title, detail: step.detail, meta: step.meta });
    }

    const summary = report.summary || {};
    const parts = [];
    if (summary.windows) parts.push(`${summary.windows} Windows tweaks`);
    if (summary.network) parts.push(`${summary.network} network steps`);
    if (summary.services) parts.push(`${summary.services} services`);
    if (summary.tcp) parts.push(`${summary.tcp} TCP values`);
    if (summary.ram?.workingSetFreedBytes) parts.push(`${formatBytes(summary.ram.workingSetFreedBytes)} RAM`);
    if (summary.latency?.quality) parts.push(`latency ${summary.latency.quality}`);
    addLog({
      status: 'ok',
      title: 'Optimization summary',
      detail: `${parts.join(' · ') || 'No changes were needed'}.`,
    });

    const afterScore = await capturePerformanceScore({
      latency: summary.latency || null,
      measureNetwork: !summary.latency,
    });
    if (afterScore) {
      state.performance = afterScore;
      renderPerformanceScore(afterScore, { before: beforeScore });
      if (beforeScore) {
        const delta = afterScore.score - beforeScore.score;
        addLog({
          status: delta > 0 ? 'ok' : delta < 0 ? 'warn' : 'info',
          title: 'PC score after optimization',
          detail: `${beforeScore.score} → ${afterScore.score} (${delta >= 0 ? '+' : ''}${delta}) · ${afterScore.grade}`,
          meta: afterScore.summary,
        });
      }
    } else if (beforeScore) {
      addLog({
        status: 'warn',
        title: 'PC score after optimization unavailable',
        detail: 'The optimization finished, but the score could not be recalculated.',
      });
    }

    state.lastReportText = buildReportText(report);
    if (beforeScore && afterScore) {
      const delta = afterScore.score - beforeScore.score;
      state.lastReportText += `\nPC health score: ${beforeScore.score} → ${afterScore.score} (${delta >= 0 ? '+' : ''}${delta})`;
    }
    els.copyReport.disabled = false;

    const statuses = report.steps.map((step) => step.status);
    const hasError = statuses.includes('error');
    const hasWarn = statuses.includes('warn');
    setLogState(hasError ? 'With errors' : hasWarn ? 'With warnings' : 'Completed', hasError ? 'error' : hasWarn ? 'warn' : 'ok');
    showToast(
      hasError
        ? 'Full PC optimization finished with errors.'
        : hasWarn
          ? 'Full PC optimization applied with warnings.'
          : 'PC optimized.',
      hasError ? 'error' : hasWarn ? 'warn' : 'ok'
    );

    await Promise.all([
      loadHistory(),
      loadNetworkAudit(),
      loadPowerState(),
      loadUltimatePerformanceState(),
      loadAudit(),
      loadRollbackState(),
    ]);
    if (typeof loadServiceState === 'function') await loadServiceState();
  } catch (error) {
    addLog({ status: 'error', title: 'Full PC optimization not completed', detail: error.message });
    setLogState('Error', 'error');
    showToast(error.message, 'error');
  } finally {
    setBusy(false);
  }
}

function closeQuickDialog() {
  if (els.quickDialog && els.quickDialog.open) els.quickDialog.close();
}

async function openModeDialog(mode = 'full') {
  if (state.busy) return;

  const full = mode === 'full';
  state.quick = { mode: full ? 'full' : 'standard' };
  if (els.optimizePcBtn) els.optimizePcBtn.disabled = true;

  try {
    if (els.quickDialogTitle) {
      els.quickDialogTitle.textContent = full ? 'Full PC optimization' : 'Standard PC optimization';
    }
    if (els.quickDialogLeadText) {
      els.quickDialogLeadText.textContent = full
        ? 'A reversible Windows and privacy pass with memory care, network tuning and optional services. A rollback snapshot is saved first.'
        : 'A reversible Windows, privacy and cleanup pass with network tuning. It does not include RAM, services or the TCP profile.';
    }
    if (els.quickDialogProfileValue) {
      els.quickDialogProfileValue.textContent = full ? 'PC care · full' : 'PC care · standard';
    }
    if (els.quickDialogSystem) {
      els.quickDialogSystem.textContent = full
        ? 'Windows + privacy + RAM + network + optional services + TCP'
        : 'Windows + privacy + cleanup + network';
    }
    if (els.quickDialogDevice) {
      els.quickDialogDevice.textContent = 'Detecting…';
      void loadDeviceInfo();
    }
    if (els.quickDialogRamRow) els.quickDialogRamRow.hidden = !full;
    if (els.quickDialogRam) els.quickDialogRam.textContent = 'Smart trim above 80%';
    if (els.quickDialogScore) {
      els.quickDialogScore.textContent = state.performance
        ? `${Math.round(state.performance.score)}/100 · ${state.performance.grade}`
        : 'Checking…';
      if (!state.performance) loadPerformanceScore();
    }

    const warnings = [];
    if (!state.info?.isAdmin) {
      warnings.push(
        full
          ? 'Without administrator rights, the High performance plan, optional services and TCP profile are skipped. The rest still applies.'
          : 'Some system-wide values need administrator rights; the rest still applies.'
      );
    }
    if (els.quickDialogWarning) {
      els.quickDialogWarning.hidden = warnings.length === 0;
      els.quickDialogWarning.textContent = warnings.join(' ');
    }
    els.quickDialogConfirm.disabled = false;
    els.quickDialogConfirm.textContent = full ? 'Apply full optimization' : 'Apply & optimize';
    els.quickDialogCancel.textContent = 'Cancel';

    if (!els.quickDialog.open) els.quickDialog.showModal();
    els.quickDialogConfirm.focus();
    window.requestAnimationFrame(() => {
      if (els.quickDialog.open) els.quickDialogConfirm.focus();
    });
  } catch (error) {
    state.quick = null;
    showToast(error.message, 'error');
  } finally {
    renderQuickMode();
  }
}

function openStandardOptimization() {
  return openModeDialog('standard');
}

function openFullOptimization() {
  return openModeDialog('full');
}

function confirmQuickOptimization() {
  const pending = state.quick;
  if (!pending || els.quickDialogConfirm.disabled) return;
  els.quickDialog.close();
  if (pending.mode === 'full') runFullOptimization();
  else runOptimization({ quick: true });
}

function formatBackupDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatHistoryDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function renderHistory() {
  if (!els.historyList) return;
  $$('.history-item', els.historyList).forEach((item) => item.remove());
  els.historyEmpty.hidden = state.history.length > 0;
  els.clearHistory.disabled = !state.history.length;

  for (const entry of state.history) {
    const item = document.createElement('article');
    item.className = 'history-item';
    item.style.setProperty('--accent', entry.accent || '#22d3ee');

    const bullet = document.createElement('span');
    bullet.className = 'history-bullet';

    const body = document.createElement('div');
    body.className = 'history-body';

    const line = document.createElement('div');
    line.className = 'history-line';
    const name = document.createElement('strong');
    name.textContent = entry.profileName || 'Optimization';
    line.append(name);

    if (entry.status === 'warn' || entry.status === 'error') {
      const badge = document.createElement('span');
      badge.className = 'history-status';
      badge.dataset.status = entry.status;
      badge.textContent = entry.status === 'error' ? 'Error' : 'Warning';
      line.append(badge);
    }

    const time = document.createElement('time');
    time.dateTime = entry.date || '';
    time.textContent = formatHistoryDate(entry.date);
    line.append(time);

    const metrics = document.createElement('div');
    metrics.className = 'history-metrics';
    metrics.textContent = `${formatBytes(entry.freedBytes)} freed · ${(
      Number(entry.deletedFiles) || 0
    ).toLocaleString('en-US')} files`;

    const tags = document.createElement('div');
    tags.className = 'history-tags';
    const tagList = [];
    if (entry.failedFiles) tagList.push(`${entry.failedFiles} in use`);
    tags.textContent = tagList.length ? tagList.join(' · ') : 'No changes recorded';

    body.append(line, metrics, tags);
    item.append(bullet, body);
    els.historyList.append(item);
  }
}

async function loadHistory() {
  try {
    state.history = await invoke(api.getHistory);
    renderHistory();
  } catch (error) {
    console.warn('Could not read history:', error);
  }
}

async function clearHistory() {
  if (!state.history.length) return;
  const confirmed = window.confirm(
    'Clear the entire optimization history? Backups will not be deleted.'
  );
  if (!confirmed) return;

  try {
    await invoke(api.clearHistory);
    state.history = [];
    renderHistory();
    showToast('History cleared.');
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function relaunchAdmin() {
  if (adminRelaunchPending) return;
  adminRelaunchPending = true;
  renderAdmin(lastAdminInfo);
  try {
    const result = await invoke(api.relaunchAsAdmin);
    if (result.alreadyAdmin) {
      lastAdminInfo = { isAdmin: true };
      renderAdmin(lastAdminInfo);
      storeElevationEntry('already', 'Already running as administrator');
      showToast('The app is already running as administrator.');
      return;
    }
    storeElevationEntry('requested', 'Restart requested');
    showToast('Accept the UAC prompt to restart with administrator rights.', 'warn');
  } catch (error) {
    storeElevationEntry('failed', error.message);
    showToast(error.message, 'error');
  } finally {
    adminRelaunchPending = false;
    renderAdmin(lastAdminInfo);
  }
}

function updateActionLabel(status) {
  if (!status) return 'Check now';
  switch (status.state) {
    case 'available':
      return 'Download';
    case 'downloaded':
      return 'Restart & install';
    case 'checking':
      return 'Checking…';
    case 'downloading':
      return 'Downloading…';
    case 'error':
      return 'Retry';
    case 'up-to-date':
      return 'Check again';
    default:
      return 'Check now';
  }
}

function renderUpdate(status) {
  if (!status || !els.updateCard) return;
  state.update = status;
  els.updateCard.dataset.state = status.state || 'idle';
  els.updateVersion.textContent = `v${status.currentVersion || state.info?.version || '—'}`;
  els.updateStatus.textContent = status.message || 'Check for a new version.';

  const percent = Math.max(0, Math.min(100, Number(status.percent) || 0));
  const showProgress = status.state === 'downloading' || status.state === 'downloaded';
  els.updateProgress.hidden = !showProgress;
  els.updateProgressBar.style.width = `${percent}%`;

  let disabled = !status.canCheck;
  if (status.state === 'available') disabled = !status.canDownload;
  else if (status.state === 'downloaded') disabled = !status.canInstall;
  else if (status.state === 'checking' || status.state === 'downloading') disabled = true;
  else if (['dev', 'portable', 'unconfigured', 'disabled', 'unsupported'].includes(status.state)) {
    disabled = true;
  }

  els.updateAction.textContent = updateActionLabel(status);
  els.updateAction.disabled = disabled;
}

function handleUpdateStatus(status) {
  const previous = state.update?.state;
  renderUpdate(status);
  if (status.state === 'available' && previous !== 'available') {
    showToast(`New version ${status.version || ''} available.`, 'warn');
  }
  if (status.state === 'downloaded' && previous !== 'downloaded') {
    showToast('Update downloaded. Restart to install it.');
  }
  if (status.state === 'error' && previous === 'checking') {
    showToast(status.message, 'error');
  }
}

async function loadUpdateState() {
  if (!api.getUpdateState) return;
  if (typeof api.onUpdateStatus === 'function') {
    state.unsubscribeUpdates = api.onUpdateStatus(handleUpdateStatus);
  }
  try {
    renderUpdate(await invoke(api.getUpdateState));
  } catch (error) {
    console.warn('Could not read the update state:', error);
  }
}

async function runUpdateAction() {
  const status = state.update;
  if (!status) return;

  if (status.state === 'downloaded') {
    const confirmed = window.confirm(
      `Ezuryseth will restart to install version ${status.version || 'new'}. Continue?`
    );
    if (!confirmed) return;
    els.updateAction.disabled = true;
    els.updateAction.textContent = 'Restarting…';
    try {
      await invoke(api.installUpdate);
    } catch (error) {
      showToast(error.message, 'error');
      renderUpdate(state.update);
    }
    return;
  }

  if (status.state === 'available') {
    els.updateAction.disabled = true;
    try {
      await invoke(api.downloadUpdate);
    } catch (error) {
      showToast(error.message, 'error');
    }
    return;
  }

  try {
    await invoke(api.checkForUpdates);
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function buildReportText(report) {
  const summary = report.summary || {};
  const lines = [
    'Ezuryseth — Optimization report',
    `Date: ${new Date(report.startedAt).toLocaleString('en-US')}`,
    `Plan: ${report.profile.name}`,
    `Duration: ${Math.round(report.durationMs / 1000)} s`,
    '',
    ...report.steps.map((step) => `[${String(step.status).toUpperCase()}] ${step.title}: ${step.detail}`),
    '',
    `Space freed: ${formatBytes(summary.freedBytes)}`,
    `Files deleted: ${summary.deletedFiles || 0}`,
  ];
  if (summary.systemTweaks && summary.systemTweaks.count) {
    lines.push(`Windows tweaks: ${summary.systemTweaks.count}`);
  }
  if (summary.services !== undefined) lines.push(`Optional services changed: ${summary.services}`);
  if (summary.tcp !== undefined) lines.push(`TCP values changed: ${summary.tcp}`);
  if (summary.latency?.quality) lines.push(`Network sample: ${summary.latency.quality}`);
  return lines.join('\n');
}

async function copyReport() {
  if (!state.lastReportText) {
    showToast('There is no report to copy yet.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, state.lastReportText);
    els.copyReport.textContent = 'Copied';
    setTimeout(() => {
      els.copyReport.textContent = 'Copy report';
    }, 1500);
  } catch {
    showToast('Could not copy the report.', 'error');
  }
}

/* ---------------- Wiring ---------------- */

function wireWindowControls() {
  if (!api) return;
  $('#winMin').addEventListener('click', () => api.window.minimize());
  $('#winMax').addEventListener('click', () => api.window.toggleMaximize());
  $('#winClose').addEventListener('click', () => api.window.close());
  els.titlebar.addEventListener('dblclick', (event) => {
    if (!event.target.closest('button')) api.window.toggleMaximize();
  });
  api.window.onState(({ maximized }) => {
    const button = $('#winMax');
    button.title = maximized ? 'Restore' : 'Maximize';
    button.setAttribute('aria-label', button.title);
  });
}

function wireStaticEvents() {
  els.optimizeBtn.addEventListener('click', () => runOptimization());
  els.copySignatureHash?.addEventListener('click', copyBuildHash);
  els.ramOptimizeBtn.addEventListener('click', freeMemory);
  els.autoOptimizeBtn.addEventListener('click', toggleAutoOptimize);
  els.networkOptimizeBtn.addEventListener('click', optimizeNetwork);
  els.latencyTestBtn.addEventListener('click', measureLatency);
  els.networkAuditRefresh.addEventListener('click', loadNetworkAudit);
  els.tcpApply.addEventListener('click', applyTcpLatencyProfile);
  els.tcpRestore.addEventListener('click', restoreTcpLatencyProfile);
  els.dnsBenchmark?.addEventListener('click', benchmarkDnsResolvers);
  els.dnsApply?.addEventListener('click', applyFastestDns);
  els.dnsRestore?.addEventListener('click', restoreDnsSettings);
  els.storageRefresh?.addEventListener('click', loadStorageState);
  els.storageTrim?.addEventListener('click', trimSsdVolumes);
  els.powerApply.addEventListener('click', applyPowerProfile);
  els.powerRestore.addEventListener('click', restorePowerProfile);
  els.powerThrottlingApply?.addEventListener('click', applyPowerThrottlingProfile);
  els.powerThrottlingRestore?.addEventListener('click', restorePowerThrottlingProfile);
  els.ultimatePerformanceApply?.addEventListener('click', applyUltimatePerformanceProfile);
  els.ultimatePerformanceRestore?.addEventListener('click', restoreUltimatePerformanceProfile);
  els.openTweakAudit.addEventListener('click', openTweakAudit);
  els.tweakAuditClose.addEventListener('click', closeTweakAudit);
  els.tweakAuditDialog.addEventListener('click', (event) => {
    if (event.target === els.tweakAuditDialog) closeTweakAudit();
  });
  els.tweakAuditPurposeFilters.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-purpose]');
    if (button) setTweakAuditPurpose(button.dataset.purpose);
  });
  els.tweakAuditEvidenceFilters.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-verdict]');
    if (button) setTweakAuditVerdict(button.dataset.verdict);
  });
  els.optimizePcBtn?.addEventListener('click', openFullOptimization);
  els.quickOptimizeBtn?.addEventListener('click', openStandardOptimization);
  els.standardOptimizeBtn?.addEventListener('click', openStandardOptimization);
  els.auditRefresh.addEventListener('click', () => loadAudit({ refresh: true }));
  els.startupRefresh.addEventListener('click', loadStartupApps);
  els.taskbarBackup?.addEventListener('click', backupTaskbarLayout);
  els.taskbarRestore?.addEventListener('click', restoreTaskbarLayout);
  els.serviceApply.addEventListener('click', applyServiceProfile);
  els.serviceRestore.addEventListener('click', restoreServiceProfile);
  els.processRefresh.addEventListener('click', loadProcesses);
  els.restoreWindowsBtn.addEventListener('click', restoreWindowsSettings);
  els.clearShaderCaches.addEventListener('click', repairGraphicsCaches);
  els.advancedPanel?.addEventListener('toggle', () => {
    if (els.advancedPanel.open) void loadAdvancedData();
  });
  els.quickDialogClose.addEventListener('click', closeQuickDialog);
  els.quickDialogCancel.addEventListener('click', closeQuickDialog);
  els.quickDialogConfirm.addEventListener('click', confirmQuickOptimization);
  els.quickDialog.addEventListener('click', (event) => {
    if (event.target === els.quickDialog) closeQuickDialog();
  });
  if (els.scoreRefresh) {
    els.scoreRefresh.addEventListener('click', () => loadPerformanceScore({ measureNetwork: true }));
  }
  els.quickDialog.addEventListener('close', () => {
    state.quick = null;
    els.quickDialogConfirm.disabled = false;
    els.quickDialogConfirm.textContent = 'Apply & optimize';
    els.quickDialogCancel.textContent = 'Cancel';
    els.quickDialogWarning.hidden = true;
    els.quickDialogRamRow.hidden = false;
    renderQuickMode();
  });
  els.elevateBtn.addEventListener('click', relaunchAdmin);
  els.exportElevationHistory?.addEventListener('click', downloadElevationHistory);
  els.releaseRetry?.addEventListener('click', loadReleaseHistory);
  $('#doctorOpen')?.addEventListener('click', openDoctor);
  $('#doctorClose')?.addEventListener('click', () => { if (els.doctorPanel) els.doctorPanel.hidden = true; });
  els.doctorCopy?.addEventListener('click', copyDoctorReport);
  els.batteryHistoryLoad?.addEventListener('click', loadBatteryReport);
  els.updateAction.addEventListener('click', runUpdateAction);
  els.copyReport.addEventListener('click', copyReport);
  els.clearHistory.addEventListener('click', clearHistory);
  els.clearLog.addEventListener('click', () => {
    $$('.log-line', els.console).forEach((line) => line.remove());
    if (els.consoleEmpty) els.consoleEmpty.hidden = false;
    setLogState('Idle', '');
  });
}

async function loadCore() {
  try {
    const info = await invoke(api.getInfo);
    state.info = info;
    renderAdmin(info);
    renderQuickMode();
    els.appVersion.textContent = `v${info.version}`;
    if (info.settingsWarning) {
      addLog({ status: 'warn', title: 'Settings reset', detail: info.settingsWarning });
      showToast(info.settingsWarning, 'warn');
    }
    markBoot('coreReady');
  } catch (error) {
    addLog({ status: 'error', title: 'Startup error', detail: error.message });
    setLogState('Error', 'error');
    showToast('Could not start the app engine.', 'error');
  }
}

function stopLivePolling() {
  livePollingActive = false;
  clearTimeout(liveTimer);
  liveTimer = null;
}

async function liveTick() {
  if (!livePollingActive || livePollingBusy || document.visibilityState === 'hidden') return;
  livePollingBusy = true;
  try {
    if (api.getBottleneck) {
      const sample = await invoke(api.getBottleneck);
      if (sample?.live && livePollingActive && document.visibilityState !== 'hidden') {
        state.bottleneck = sample;
        renderLive(sample.live);
      }
    } else {
      const live = await invoke(api.getLiveInfo);
      if (livePollingActive && document.visibilityState !== 'hidden') renderLive(live);
    }
    markBoot('liveReady');
  } catch {
    // Keep the last known values; the next tick may recover.
  } finally {
    livePollingBusy = false;
    if (livePollingActive && document.visibilityState !== 'hidden') {
      liveTimer = window.setTimeout(liveTick, LIVE_POLL_MS);
    } else {
      liveTimer = null;
    }
  }
}

function startLivePolling() {
  if (document.visibilityState === 'hidden' || livePollingActive) return;
  livePollingActive = true;
  void liveTick();
}

async function runLimited(tasks, limit = 3) {
  const queue = [...tasks];
  const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) {
      const task = queue.shift();
      try {
        await task();
      } catch {
        // Each loader owns its error state.
      }
    }
  });
  await Promise.all(workers);
}

// Advanced is a hidden details panel. Keep its registry, service, process and
// network scans out of the launch path; opening the panel starts them once.
function loadAdvancedData() {
  if (advancedDataPromise) return advancedDataPromise;
  advancedDataPromise = runLimited([
    // Fast local reads first: the taskbar and startup cards should never wait
    // behind several PowerShell scans.
    () => loadTaskbarLayout(),
    () => loadStartupApps(),
    () => loadRollbackState(),
    () => loadHistory(),
    () => loadTweakAudit(),
    // The storage card is a first-class health read. Start it with the second
    // local batch so it cannot sit behind every network and power scan.
    () => loadStorageState(),
    () => loadNetworkAudit(),
    () => loadDnsState(),
    () => loadServiceState(),
    () => loadProcesses(),
    () => loadPowerState(),
    () => loadPowerThrottlingState(),
    () => loadUltimatePerformanceState(),
    () => loadUpdateState(),
  ]).then(() => undefined);
  return advancedDataPromise;
}

function syncLivePolling() {
  if (document.visibilityState === 'hidden') stopLivePolling();
  else startLivePolling();
}

document.addEventListener('visibilitychange', syncLivePolling);

function start() {
  cacheElements();
  wireWindowControls();
  wireStaticEvents();

  if (!api) {
    addLog({ status: 'error', title: 'Critical error', detail: 'The secure Electron bridge is not available.' });
    setLogState('Error', 'error');
    return;
  }

  window.addEventListener('focus', () => {
    startLivePolling();
  });

  if (api.getSmokeTweak) {
    void api
      .getSmokeTweak()
      .then((result) => {
        const tweak = unwrap(result);
        const banner = $('#smokeTweak');
        const text = $('#smokeTweakText');
        if (tweak && tweak.active && banner && text) {
          text.textContent = `${tweak.label}: off. ${tweak.name} = ${tweak.value}. Restores after ${tweak.restoreSeconds} seconds.`;
          banner.hidden = false;
        }
      })
      .catch(() => {
        // The banner is only for the Windows smoke run.
      });
  }

  markBoot('rendererReady');
  // The read-only audit only needs the bridge. Start it alongside the core
  // data load instead of waiting for preferences; the score still waits for
  // the audit before it samples CPU.
  const auditLoad = loadAudit();
  loadCore().then(async () => {
    if (api.onAutoStatus) state.unsubscribeAuto = api.onAutoStatus(applyAutoStatus);
    loadAutoState();

    const staticLoad = loadStaticInfo();
    void loadBatteryHealth();
    void loadBuildSignature();
    void loadReleaseHistory();
    void loadGpuInfo();

    startLivePolling();
    if (els.advancedPanel?.open) void loadAdvancedData();

    void Promise.allSettled([staticLoad]);
    await auditLoad;
    await loadPerformanceScore({ audit: state.audit });
  });
}

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !els.doctorPanel || els.doctorPanel.hidden) return;
  els.doctorPanel.hidden = true;
  $('#doctorOpen')?.focus();
});

window.addEventListener('beforeunload', () => {
  stopLivePolling();
  clearTimeout(toastTimer);
  if (state.unsubscribeUpdates) state.unsubscribeUpdates();
  if (state.unsubscribeAuto) state.unsubscribeAuto();
});

async function openDoctor() {
  if (!els.doctorPanel) return;
  els.doctorPanel.hidden = false;
  els.doctorSub.textContent = 'Reading local data. No account needed.';
  if (!state.releaseHistory) await loadReleaseHistory();
  const buildError = state.releaseError ? `Build feed: ${state.releaseError}` : '';
  state.doctor = doctorReport({
    version: state.info && state.info.version,
    releases: state.releaseHistory && state.releaseHistory.releases,
    error: buildError || state.performanceError || state.auditError || state.doctorError,
    errorCause: buildError
      ? 'The GitHub build feed did not answer. Check the network and press retry in Build history.'
      : '',
    battery: batteryReportSummary(state.batteryReport),
  });
  renderDoctor(state.doctor);
  els.doctorClose?.focus();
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
    els.doctorCopy.textContent = 'Copy report';
  }, 1500);
}

document.addEventListener('DOMContentLoaded', start);
