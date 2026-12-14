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
let liveFailures = 0;
let lastLiveAt = 0;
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
  startupFilter: '',
  startupBusy: false,
  taskbar: null,
  taskbarBusy: false,
  taskbarRestoredAt: 0,
  services: null,
  serviceBusy: false,
  processes: [],
  processesAt: 0,
  processesError: '',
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
  els.startupFilter = $('#startupFilter');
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
  els.historyTotal = $('#historyTotal');
  els.historyFilter = $('#historyFilter');
  els.historyFilterCount = $('#historyFilterCount');
  els.clearHistory = $('#clearHistory');
  els.exportHistory = $('#exportHistory');
  els.copyReport = $('#copyReport');
  els.updatePill = $('#updatePill');
  els.updatePillLabel = $('#updatePillLabel');
  els.updateNotes = $('#updateNotes');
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
  // Rounding can reach 1024 at one unit: 1,048,575 bytes must read 1 MB,
  // not "1,024 KB". The backend `formatBytes` steps up at the same point.
  while (scaled >= 1023.5 && index < units.length - 1) {
    scaled /= 1024;
    index += 1;
  }
  return `${scaled.toLocaleString('en-US', { maximumFractionDigits: 0 })} ${units[index]}`;
}

function formatDuration(milliseconds) {
  const seconds = Math.round((Number(milliseconds) || 0) / 1000);
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes > 0 ? `${minutes} min ${rest} s` : `${rest} s`;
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
function memoryUsedShare(used, total) {
  const capacity = Number(total);
  if (!(capacity > 0)) return 0;
  // A corrupt or half-read sample can say more memory is used than the PC
  // has. Clamp it here too: the old rule only capped the free-memory case and
  // printed "200% in use" for used > total.
  const usedBytes = Math.max(0, Math.min(capacity, Number(used) || 0));
  if (usedBytes >= capacity) return 100;
  return Math.min(99, Math.round((usedBytes / capacity) * 100));
}

