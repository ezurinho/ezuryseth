'use strict';

const api = window.fps || null;
// Short changelog of this build for the update popover when GitHub has no
// release body yet. test/changelog.test.js keeps it in sync with CHANGELOG.md.
const CURRENT_CHANGELOG = [
  'stability card: the pc health section reads the windows system event log on demand and shows unexpected restarts (kernel-power 41 and eventlog 6008, last 30 days), blue screens with the stop code (bugcheck 1001 and the code inside kernel-power 41), and the top system error sources of the last 7 days. one crash logged by several events counts once. a copy summary button puts the plain lines on the clipboard. read-only, no admin rights, off the boot path.',
  'windows boot card: the startup budget section reads the last five windows starts from the diagnostics-performance log (event 100) and shows the total boot time, the average, the slowest start, how many starts windows flagged as slow, and one bar per start. a slow average adds a plain hint to review startup apps. read-only, no admin rights, off the boot path.',
  'new src/event-log.js, src/stability-report.js and src/boot-times.js: both cards read the event log through wevtutil.exe with no shell and no powershell, parse the xml field names that are the same on every windows language, and merge the 41, 6008 and 1001 records of one crash. ipc system:stability and system:boot-times through preload.js.',
];
window.ezurysethChangelog = { notes: CURRENT_CHANGELOG };
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const GB = 1024 * 1024 * 1024;

const MARK_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h13.8l-2.2 3.2H8.3v2.7h6.9l-1.8 3.1H8.3v3.7h8.7L14.8 20H5V4Z" fill="currentColor"/></svg>';

const els = {};
const MAX_LOG_LINES = 200;
// Read-only setup check history. Local only, capped, no paths or machine names.
const SETUP_HISTORY_KEY = 'ezuryseth.setup.history.v1';
const SETUP_HISTORY_KEEP = 14;
const SETUP_HISTORY_BARS = 8;
let liveTimer = null;
let livePollingActive = false;
let livePollingBusy = false;
let advancedModule = null;
let advancedLoad = null;
let storageLoad = null;
let toastTimer = null;
let bootHideTimer = null;
let passDetailReturn = null;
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
  remindDays: 7,
  lastReportText: '',
  lastReceipt: null,
  passDetail: null,
  week: null,
  update: null,
  releaseHistory: null,
  releaseError: null,
  doctorError: null,
  doctor: null,
  rebootPending: null,
  windowsVersion: null,
  driveHealth: null,
  systemFacts: null,
  powerPlan: null,
  nextStep: null,
  storageTrend: null,
  doctorCopyTimer: null,
  doctorLineTimer: null,
  briefCopyTimer: null,
  batteryReport: null,
  batteryReportBusy: false,
  battery: null,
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
  processBusy: false,
  processesAt: 0,
  processesError: '',
  ports: null,
  portsBusy: false,
  portsError: '',
  portsScope: 'all',
  portsSort: 'port',
  portsRepairBusy: false,
  portsRepairResult: '',
  portsRepairError: '',
  portWatch: [],
  portWatchPrev: null,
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
  els.batteryHistorySave = $('#batteryHistorySave');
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
  els.bootStatus = $('#bootStatus');
  els.bootStatusText = $('#bootStatusText');
  els.doctorPanel = $('#doctorPanel');
  els.doctorRows = $('#doctorRows');
  els.doctorSub = $('#doctorSub');
  els.doctorState = $('#doctorState');
  els.doctorRun = $('#doctorRun');
  els.doctorSaveJson = $('#doctorSaveJson');
  els.doctorSaveHtml = $('#doctorSaveHtml');
  els.doctorStartup = $('#doctorStartup');
  els.doctorStartupSummary = $('#doctorStartupSummary');
  els.doctorStartupList = $('#doctorStartupList');
  els.doctorClose = $('#doctorClose');
  els.doctorCopy = $('#doctorCopy');
  els.doctorLineRow = $('#doctorLineRow');
  els.doctorLine = $('#doctorLine');
  els.doctorCopyLine = $('#doctorCopyLine');
  els.doctorHistory = $('#doctorHistory');
  els.doctorCompare = $('#doctorCompare');
  els.doctorCompareSummary = $('#doctorCompareSummary');
  els.doctorCompareList = $('#doctorCompareList');
  els.doctorHistorySummary = $('#doctorHistorySummary');
  els.doctorHistoryBars = $('#doctorHistoryBars');
  els.doctorHistoryClear = $('#doctorHistoryClear');
  els.briefLine = $('#briefLine');
  els.briefScore = $('#briefScore');
  els.briefFree = $('#briefFree');
  els.briefBattery = $('#briefBattery');
  els.briefCopy = $('#briefCopy');
  els.briefBar = $('#briefBar');
  els.briefMeter = $('#briefMeter');
  els.briefMeterFill = $('#briefMeterFill');
  els.briefMeterValue = $('#briefMeterValue');
  els.nextStep = $('#nextStep');
  els.nextStepTitle = $('#nextStepTitle');
  els.nextStepDetail = $('#nextStepDetail');
  els.nextStepAction = $('#nextStepAction');
  els.storageCard = $('#storageCard');
  els.storageRoot = $('#storageRoot');
  els.storageState = $('#storageState');
  els.storageDetail = $('#storageDetail');
  els.storageFree = $('#storageFree');
  els.storageTotal = $('#storageTotal');
  els.storagePercent = $('#storagePercent');
  els.storageChartMeta = $('#storageChartMeta');
  els.storageBars = $('#storageBars');
  els.storageNote = $('#storageNote');
  els.largeFiles = $('#largeFiles');
  els.largeFilesNote = $('#largeFilesNote');
  els.storageRunway = $('#storageRunway');
  els.storageRunwayValue = $('#storageRunwayValue');
  els.storageRunwayDetail = $('#storageRunwayDetail');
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
  els.cachePicks = $('#cachePicks');
  els.cachePicksNote = $('#cachePicksNote');
  els.tempPick = $('#tempPick');
  els.tempPickNote = $('#tempPickNote');
  els.keepListChips = $('#keepListChips');
  els.keepListInput = $('#keepListInput');
  els.keepListAdd = $('#keepListAdd');
  els.keepListNote = $('#keepListNote');
  els.restorePointPick = $('#restorePointPick');
  els.restorePointNote = $('#restorePointNote');
  els.cleanupEstimateBtn = $('#cleanupEstimateBtn');
  els.cleanupPreviewBtn = $('#cleanupPreviewBtn');
  els.cleanupEstimateNote = $('#cleanupEstimateNote');
  els.cleanupEstimateGroups = $('#cleanupEstimateGroups');
  els.largeFilesScan = $('#largeFilesScan');
  els.largeFilesSave = $('#largeFilesSave');
  els.largeFilesTools = $('#largeFilesTools');
  els.largeFilesAreas = $('#largeFilesAreas');
  els.largeFilesSort = $('#largeFilesSort');
  els.largeFilesCount = $('#largeFilesCount');
  els.largeFilesList = $('#largeFilesList');
  els.largeFilesEmpty = $('#largeFilesEmpty');
  els.scanSkipChips = $('#scanSkipChips');
  els.scanSkipInput = $('#scanSkipInput');
  els.scanSkipAdd = $('#scanSkipAdd');
  els.scanSkipNote = $('#scanSkipNote');
  els.storageBreakdown = $('#storageBreakdown');
  els.storageBreakdownNote = $('#storageBreakdownNote');
  els.storageBreakdownScan = $('#storageBreakdownScan');
  els.storageBreakdownSave = $('#storageBreakdownSave');
  els.storageBreakdownBars = $('#storageBreakdownBars');
  els.storageBreakdownCount = $('#storageBreakdownCount');
  els.storageBreakdownDelta = $('#storageBreakdownDelta');
  els.storageBreakdownEmpty = $('#storageBreakdownEmpty');
  els.storageDuplicatesNote = $('#storageDuplicatesNote');
  els.storageDuplicatesScan = $('#storageDuplicatesScan');
  els.storageDuplicatesSave = $('#storageDuplicatesSave');
  els.storageDuplicatesCount = $('#storageDuplicatesCount');
  els.storageDuplicatesList = $('#storageDuplicatesList');
  els.storageDuplicatesEmpty = $('#storageDuplicatesEmpty');
  els.storageRecycleNote = $('#storageRecycleNote');
  els.storageRecycleScan = $('#storageRecycleScan');
  els.storageRecycleEmptyBtn = $('#storageRecycleEmptyBtn');
  els.storageRecycleCancel = $('#storageRecycleCancel');
  els.storageRecycleCount = $('#storageRecycleCount');
  els.stabilityCard = $('#stabilityCard');
  els.stabilityState = $('#stabilityState');
  els.stabilityDetail = $('#stabilityDetail');
  els.stabilityLoad = $('#stabilityLoad');
  els.stabilityCopy = $('#stabilityCopy');
  els.stabilityList = $('#stabilityList');
  els.bootCard = $('#bootCard');
  els.bootState = $('#bootState');
  els.bootDetail = $('#bootDetail');
  els.bootLoad = $('#bootLoad');
  els.bootLast = $('#bootLast');
  els.bootAverage = $('#bootAverage');
  els.bootSlowest = $('#bootSlowest');
  els.bootFlags = $('#bootFlags');
  els.bootChartMeta = $('#bootChartMeta');
  els.bootBars = $('#bootBars');
  els.bootNote = $('#bootNote');
  els.scoreWeek = $('#scoreWeek');
  els.networkOptimizeBtn = $('#networkOptimizeBtn');
  els.networkTweaksRestore = $('#networkTweaksRestore');
  els.networkStatus = $('#networkStatus');
  els.latencyProbe = $('#latencyProbe');
  els.latencyTestBtn = $('#latencyTestBtn');
  els.latencyResult = $('#latencyResult');
  els.latencyQuality = $('#latencyQuality');
  els.latencyHint = $('#latencyHint');
  els.optimizeBtn = $('#optimizeBtn');
  els.passReceipt = $('#passReceipt');
  els.passReceiptTitle = $('#passReceiptTitle');
  els.passReceiptBig = $('#passReceiptBig');
  els.passReceiptDetail = $('#passReceiptDetail');
  els.passWeek = $('#passWeek');
  els.passWeekValue = $('#passWeekValue');
  els.passWeekDetail = $('#passWeekDetail');
  els.passWeekDays = $('#passWeekDays');
  els.exportHistory = $('#exportHistory');
  els.passRemind = $('#passRemind');
  els.remindDays = $('#remindDays');
  els.passRemindNote = $('#passRemindNote');
  els.passAverages = $('#passAverages');
  els.passAvgCount = $('#passAvgCount');
  els.passAvgTotal = $('#passAvgTotal');
  els.passAvgValue = $('#passAvgValue');
  els.passAvgDelta = $('#passAvgDelta');
  els.passRecent = $('#passRecent');
  els.passRecentList = $('#passRecentList');
  els.passDetail = $('#passDetail');
  els.passDetailTitle = $('#passDetailTitle');
  els.passDetailFacts = $('#passDetailFacts');
  els.passDetailLine = $('#passDetailLine');
  els.passDetailClose = $('#passDetailClose');
  els.passDetailCopy = $('#passDetailCopy');
  els.passDetailDone = $('#passDetailDone');
  els.copyReceipt = $('#copyReceipt');
  els.copyDigest = $('#copyDigest');
  els.saveReport = $('#saveReport');
  els.copySettingsBackup = $('#copySettingsBackup');
  els.restoreSettingsBackup = $('#restoreSettingsBackup');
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
  els.startupFilter = $('#startupFilter');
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
  els.themePanel = $('#themePanel');
  els.themeBadge = $('#themeBadge');
  els.themeStatus = $('#themeStatus');
  els.themePicks = $('#themePicks');
  els.installedAppsTool = $('#installedAppsTool');
  els.installedAppsBadge = $('#installedAppsBadge');
  els.installedAppsStatus = $('#installedAppsStatus');
  els.installedAppsScan = $('#installedAppsScan');
  els.installedAppsCopy = $('#installedAppsCopy');
  els.installedAppsFilter = $('#installedAppsFilter');
  els.installedAppsList = $('#installedAppsList');
  els.portsTool = $('#portsTool');
  els.portsBadge = $('#portsBadge');
  els.portsStatus = $('#portsStatus');
  els.portsScan = $('#portsScan');
  els.portsCopy = $('#portsCopy');
  els.portsFilter = $('#portsFilter');
  els.portsScopes = $('#portsScopes');
  els.portsSort = $('#portsSort');
  els.portsCsv = $('#portsCsv');
  els.portsMarkdown = $('#portsMarkdown');
  els.portsProfile = $('#portsProfile');
  els.portsReport = $('#portsReport');
  els.portsRepair = $('#portsRepair');
  els.portsRepairCancel = $('#portsRepairCancel');
  els.portsRepairResult = $('#portsRepairResult');
  els.portsProfiles = $('#portsProfiles');
  els.portsWatch = $('#portsWatch');
  els.portsDetail = $('#portsDetail');
  els.portsDetailTitle = $('#portsDetailTitle');
  els.portsDetailStatus = $('#portsDetailStatus');
  els.portsDetailGrid = $('#portsDetailGrid');
  els.portsDetailCopyPath = $('#portsDetailCopyPath');
  els.portsDetailCopyCmd = $('#portsDetailCopyCmd');
  els.portsDetailClose = $('#portsDetailClose');
  els.portsList = $('#portsList');
  els.portsSummary = $('#portsSummary');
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
  els.updatePill = $('#updatePill');
  els.updatePillLabel = $('#updatePillLabel');
  els.updateNotes = $('#updateNotes');
  els.updateVersion = $('#updateVersion');
  els.updateStatus = $('#updateStatus');
  els.updateProgress = $('#updateProgress');
  els.updateProgressBar = $('#updateProgressBar');
  els.updateSteps = $('#updateSteps');
  els.updateAction = $('#updateAction');
  els.updatePop = $('#updatePop');
  els.updatePopStatus = $('#updatePopStatus');
  els.updatePopMeta = $('#updatePopMeta');
  els.updatePopNotes = $('#updatePopNotes');
  els.updatePopAction = $('#updatePopAction');
  els.updatePopClose = $('#updatePopClose');
  els.console = $('#console');
  els.consoleEmpty = $('#consoleEmpty');
  els.logState = $('#logState');
  els.clearLog = $('#clearLog');
  els.appVersion = $('#appVersion');
  els.toast = $('#toast');
  els.titlebar = $('#titlebar');
  els.startupBudget = $('#startupBudget');
  els.startupReady = $('#startupReady');
  els.startupDetail = $('#startupDetail');
  els.startupRenderer = $('#startupRenderer');
  els.startupCore = $('#startupCore');
  els.startupBytes = $('#startupBytes');
  els.startupLazy = $('#startupLazy');
  els.startupChartMeta = $('#startupChartMeta');
  els.startupBars = $('#startupBars');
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
  // not "1,024 KB". The backend formatBytes steps up at the same point.
  while (scaled >= 1023.5 && index < units.length - 1) {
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

const STARTUP_RUNS_KEY = 'ezuryseth.startupRuns';
const STARTUP_LAZY_KEY = 'ezuryseth.lazyChunkBytes';
const STARTUP_RUN_LIMIT = 5;
let startupRunRecorded = false;

function readStartupRuns() {
  try {
    const stored = JSON.parse(localStorage.getItem(STARTUP_RUNS_KEY) || '[]');
    if (!Array.isArray(stored)) return [];
    return stored
      .filter((run) => Number.isFinite(Number(run?.renderer)))
      .slice(-STARTUP_RUN_LIMIT);
  } catch {
    return [];
  }
}

function launchScriptBytes() {
  let total = 0;
  for (const entry of performance.getEntriesByType('resource')) {
    if (!/\.(js|css)(\?|$)/.test(entry.name)) continue;
    total += entry.decodedBodySize || entry.encodedBodySize || 0;
  }
  return total;
}

function lazyChunkBytes() {
  const entry = performance
    .getEntriesByType('resource')
    .find((item) => /advanced\.js(\?|$)/.test(item.name));
  const size = entry ? entry.decodedBodySize || entry.encodedBodySize || 0 : 0;
  if (size) {
    try {
      localStorage.setItem(STARTUP_LAZY_KEY, String(size));
    } catch {
      // A blocked store only hides the saved size.
    }
    return size;
  }
  try {
    return Number(localStorage.getItem(STARTUP_LAZY_KEY)) || 0;
  } catch {
    return 0;
  }
}

function medianOf(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

function recordStartupRun() {
  const marks = window.__ezurysethBoot || {};
  if (!Number.isFinite(marks.rendererReady)) return null;
  const runs = readStartupRuns();
  // One saved run per launch: a second call must not count the same window twice.
  if (startupRunRecorded) return runs[runs.length - 1] || null;
  startupRunRecorded = true;
  runs.push({
    at: Date.now(),
    renderer: marks.rendererReady,
    core: Number.isFinite(marks.coreReady) ? marks.coreReady : null,
    js: launchScriptBytes(),
  });
  try {
    localStorage.setItem(STARTUP_RUNS_KEY, JSON.stringify(runs.slice(-STARTUP_RUN_LIMIT)));
  } catch {
    // The card still shows this launch when storage is blocked.
  }
  return runs[runs.length - 1];
}

function renderStartupBudget() {
  if (!els.startupBudget) return;
  const marks = window.__ezurysethBoot || {};
  const runs = readStartupRuns();
  const values = runs.map((run) => run.renderer);
  const median = medianOf(values);
  const latest = runs[runs.length - 1] || null;
  const js = latest?.js || launchScriptBytes();
  const lazy = lazyChunkBytes();

  els.startupBudget.dataset.state = Number.isFinite(marks.rendererReady) ? 'ready' : 'empty';
  els.startupReady.textContent = Number.isFinite(marks.rendererReady)
    ? `Renderer ready in ${marks.rendererReady} ms`
    : 'No boot mark in this window';
  els.startupRenderer.textContent = Number.isFinite(marks.rendererReady) ? `${marks.rendererReady} ms` : '—';
  els.startupCore.textContent = Number.isFinite(marks.coreReady) ? `${marks.coreReady} ms` : '—';
  els.startupBytes.textContent = js ? formatBytes(js) : '—';
  els.startupLazy.textContent = lazy ? formatBytes(lazy) : 'on open';
  els.startupDetail.textContent = runs.length
    ? `${runs.length} saved launch${runs.length === 1 ? '' : 'es'} · median ${median} ms · ${js ? formatBytes(js) : 'script bytes unknown'} on the launch path.`
    : 'Open the app again to save a second launch.';
  els.startupChartMeta.textContent = runs.length ? `median ${median} ms · fastest ${Math.min(...values)} ms` : 'No saved launches';

  els.startupBars.replaceChildren();
  if (!runs.length) {
    const empty = document.createElement('span');
    empty.className = 'startup-empty';
    empty.textContent = 'No launch marks yet.';
    els.startupBars.append(empty);
    els.startupBars.setAttribute('aria-label', 'No launches saved');
    return;
  }

  const max = Math.max(...values, 1);
  for (const run of runs) {
    const column = document.createElement('span');
    column.className = 'startup-bar';
    const value = document.createElement('b');
    value.textContent = String(run.renderer);
    const bar = document.createElement('i');
    bar.style.setProperty('--bar', `${Math.max(6, Math.round((run.renderer / max) * 100))}%`);
    bar.setAttribute('aria-hidden', 'true');
    const day = document.createElement('small');
    day.textContent = new Date(run.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    column.title = `${new Date(run.at).toLocaleString('en-US')} · renderer ${run.renderer} ms`;
    column.append(value, bar, day);
    els.startupBars.append(column);
  }
  els.startupBars.setAttribute(
    'aria-label',
    `Renderer ready by launch: ${runs.map((run) => `${run.renderer} milliseconds`).join(', ')}. Median ${median} milliseconds.`
  );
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
  if (els.quickActionTitle) els.quickActionTitle.textContent = state.busy ? 'working…' : 'optimize pc';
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
    if (!Array.isArray(parsed)) return [];
    // A hand-edited or half-written store can hold nulls. Drop them here so
    // the list and the export never read a property of nothing.
    return parsed
      .filter((entry) => entry && typeof entry === 'object')
      .slice(0, ELEVATION_HISTORY_LIMIT);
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

// A saved timestamp is a real date or unknown. Number(null), Number('') and
// Number(' ') are 0, and new Date(null) is 1970, so a missing date used to
// show as an attempt half a century ago.
function historyTime(entry) {
  const raw = entry ? entry.at : null;
  if (raw === null || raw === undefined) return NaN;
  if (typeof raw === 'string' && !raw.trim()) return NaN;
  const time = Number(raw);
  return Number.isFinite(time) && time > 0 ? time : NaN;
}

// The absolute date alone does not tell whether an attempt is recent.
function relativeAge(at, now = Date.now()) {
  const time = Number(at);
  if (!Number.isFinite(time)) return '';
  const minutes = Math.floor(Math.max(0, now - time) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

function elevationHistoryCsv(history) {
  // A spreadsheet reads a cell that starts with =, +, -, @, a tab or a line
  // break as a formula. A leading apostrophe keeps the text as text.
  const cell = (value) => {
    const text = String(value ?? '');
    const plainNumber = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text);
    const safe = !plainNumber && /^[=+\-@\t\r\n＝＋－＠]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = [['when', 'result', 'reason']];
  for (const entry of history) {
    if (!entry || typeof entry !== 'object') continue;
    // An old or hand-edited record may carry no usable timestamp. Unknown is
    // not 1970 and it must not throw: the card and the csv both read it.
    const at = historyTime(entry);
    const when = Number.isFinite(at) ? new Date(at) : null;
    rows.push([when && !Number.isNaN(when.getTime()) ? when.toISOString() : '', entry.result, entry.reason]);
  }
  return rows.map((row) => row.map(cell).join(',')).join('\r\n');
}

function saveCsv(filename, text) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  // A detached link can drop the download, and revoking at once can cancel
  // the stream before the file is written. Keep both until the click is done.
  (document.body || document.documentElement).appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadElevationHistory() {
  const history = readElevationHistory();
  saveCsv('ezuryseth-elevation-history.csv', elevationHistoryCsv(history));
  // A download is silent. Say what was written, or the button looks dead.
  showToast(`elevation history saved · ${history.length} ${history.length === 1 ? 'attempt' : 'attempts'}`);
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
    if (!entry || typeof entry !== 'object') continue;
    const row = document.createElement('li');
    row.className = 'elevation-history-row';
    row.dataset.result = entry.result || 'unknown';
    const time = historyTime(entry);
    const at = Number.isFinite(time) ? new Date(time) : null;
    const when = at && !Number.isNaN(at.getTime()) ? at : null;
    const age = when ? relativeAge(time) : '';
    row.textContent = `${when ? when.toLocaleString() : 'unknown date'}${age ? ` (${age})` : ''} · ${entry.result || 'unknown'} · ${entry.reason || ''}`;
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
  // 0x7fffffff minutes is a Windows "no estimate" sentinel, and no laptop
  // lasts three days on one charge: both show no time instead of a fake one.
  const maxMinutes = 3 * 24 * 60;
  if (!Number.isFinite(value) || value <= 0 || value > maxMinutes) return '—';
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
  state.battery = data;
  if (els.batteryHistorySave) els.batteryHistorySave.disabled = !available;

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
  paintBrief();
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
  if (els.batteryHistorySave && available) els.batteryHistorySave.disabled = false;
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
  // Step up when rounding reaches 1024 at the smaller unit: 1,048,575 bytes
  // is 1 MB, not "1024 KB". The live formatter follows the same rule.
  if (value >= 1024 * 1024 * 1023.5) return `${Math.round(value / (1024 * 1024 * 1024))} GB`;
  if (value >= 1024 * 1023.5) return `${Math.round(value / (1024 * 1024))} MB`;
  if (value >= 1023.5) return `${Math.round(value / 1024)} KB`;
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

function receiptModel(report) {
  const data = report || {};
  if (data.error) {
    const reason = String(data.error);
    return {
      state: 'error',
      title: 'Pass did not finish',
      big: 'No receipt',
      detail: reason,
      text: ['Ezuryseth cleanup receipt', 'Result: did not finish', `Reason: ${reason}`].join('\n'),
    };
  }
  if (!data.summary) {
    return { state: 'idle', title: 'No pass yet', big: '—', detail: 'Run Optimize PC to see what it freed.', text: '' };
  }
  const summary = data.summary || {};
  const freed = Math.max(0, Number(summary.freedBytes) || 0);
  const files = Math.max(0, Number(summary.deletedFiles) || 0);
  const failed = Math.max(0, Number(summary.failedFiles) || 0);
  const kept = Math.max(0, Number(summary.keptFiles) || 0);
  const tweaks = Math.max(0, Number(summary.systemTweaks && summary.systemTweaks.count) || 0);
  const seconds = Math.max(0, Math.round((Number(data.durationMs) || 0) / 1000));
  const steps = Array.isArray(data.steps) ? data.steps : [];
  const statuses = steps.map((step) => String((step && step.status) || ''));
  const state = statuses.includes('error') ? 'error' : statuses.includes('warn') ? 'warn' : 'ok';
  const title = state === 'error' ? 'Finished with errors' : state === 'warn' ? 'Finished with warnings' : 'Clean pass';
  const big = freed > 0 ? formatBytes(freed) : 'Nothing to free';
  const facts = [files ? `${files.toLocaleString('en-US')} files deleted` : 'No files deleted'];
  if (tweaks) facts.push(`${tweaks} Windows values`);
  if (failed) facts.push(`${failed} files in use`);
  if (kept) facts.push(`${kept.toLocaleString('en-US')} kept by keep list`);
  if (seconds) facts.push(`${seconds} s`);
  const detail = `${facts.join(' · ')}.`;
  const text = [
    'Ezuryseth cleanup receipt',
    `Result: ${title}`,
    `Freed: ${big}`,
    `Files deleted: ${files}`,
    tweaks ? `Windows values: ${tweaks}` : '',
    failed ? `Files in use: ${failed}` : '',
    kept ? `Kept by keep list: ${kept}` : '',
    `Duration: ${seconds} s`,
  ].filter(Boolean).join('\n');
  return { state, title, big, detail, text };
}

function renderReceipt(model) {
  const data = model || receiptModel(null);
  state.lastReceipt = data;
  if (!els.passReceipt) return;
  els.passReceipt.dataset.state = data.state;
  if (els.passReceiptTitle) els.passReceiptTitle.textContent = data.title;
  if (els.passReceiptBig) els.passReceiptBig.textContent = data.big;
  if (els.passReceiptDetail) els.passReceiptDetail.textContent = data.detail;
  if (els.copyReceipt) els.copyReceipt.disabled = !data.text;
}

// One saved pass per line, newest first: the same numbers the cards show.
async function copyDigest() {
  const list = Array.isArray(state.history) ? state.history : [];
  if (!api?.passDigest || !api?.copyText || !list.length) {
    showToast('There is no saved pass to copy yet.', 'warn');
    return;
  }
  try {
    const text = await invoke(api.passDigest, list);
    if (!text) {
      showToast('There is no saved pass to copy yet.', 'warn');
      return;
    }
    await invoke(api.copyText, text);
    showToast('Pass digest copied.');
  } catch {
    showToast('Could not copy the pass digest.', 'error');
  }
}

// One cleanup result answers "what did this pass free?". The next question is
// "is that normal for this PC?", so the card adds the seven local days that
// end today. Old rows have no freed number; they count as passes but they are
// not added as zero, because a missing number is not a measurement.
function passDayKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function weeklyPasses(history, now = new Date()) {
  const WEEK_DAYS = 7;
  const list = Array.isArray(history) ? history : [];
  const today = now instanceof Date ? now : new Date(now);
  const base = Number.isNaN(today.getTime()) ? new Date() : today;
  const days = [];
  for (let back = WEEK_DAYS - 1; back >= 0; back -= 1) {
    const date = new Date(base.getFullYear(), base.getMonth(), base.getDate() - back);
    days.push({ date: passDayKey(date), passes: 0, measured: 0, bytes: null });
  }
  const byDate = new Map(days.map((day) => [day.date, day]));
  let passes = 0;
  let measured = 0;
  let unmeasured = 0;
  let bytes = 0;
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const key = passDayKey(entry.date);
    const day = key ? byDate.get(key) : null;
    if (!day) continue;
    passes += 1;
    day.passes += 1;
    const freed = entry.freedBytes;
    if (typeof freed === 'number' && Number.isFinite(freed) && freed >= 0) {
      measured += 1;
      bytes += freed;
      day.measured += 1;
      day.bytes = (day.bytes || 0) + freed;
    } else {
      unmeasured += 1;
    }
  }
  const activeDays = days.filter((day) => day.passes > 0).length;
  const noun = (count) => (count === 1 ? 'pass' : 'passes');
  const dayNoun = (count) => (count === 1 ? 'day' : 'days');
  if (!passes) {
    return {
      state: 'empty', days, passes, measured, unmeasured, bytes, activeDays,
      value: 'No passes in the last 7 days',
      detail: 'The next pass starts this line.',
      doctor: 'No passes in the last 7 days.',
      text: '',
    };
  }
  if (!measured) {
    return {
      state: 'unmeasured', days, passes, measured, unmeasured, bytes, activeDays,
      value: `${passes} ${noun(passes)} in the last 7 days`,
      detail: 'These saved passes have no freed number.',
      doctor: `${passes} ${noun(passes)} in the last 7 days, no freed number saved.`,
      text: `Last 7 days: ${passes} ${noun(passes)}, no freed number saved`,
    };
  }
  const size = formatBytes(bytes);
  const detail = `${activeDays} active ${dayNoun(activeDays)}${unmeasured ? ` · ${unmeasured} without a number` : ''}`;
  return {
    state: 'ok', days, passes, measured, unmeasured, bytes, activeDays,
    value: `${size} in ${passes} ${noun(passes)}`,
    detail,
    doctor: `${size} freed in ${passes} ${noun(passes)} over ${activeDays} ${dayNoun(activeDays)}${unmeasured ? `, ${unmeasured} without a number` : ''}.`,
    text: `Last 7 days: ${size} in ${passes} ${noun(passes)}`,
  };
}

function renderWeekly(model) {
  const data = model || weeklyPasses([]);
  state.week = data;
  if (!els.passWeek) return;
  els.passWeek.dataset.state = data.state;
  if (els.passWeekValue) els.passWeekValue.textContent = data.value;
  if (els.passWeekDetail) els.passWeekDetail.textContent = data.detail;
  if (!els.passWeekDays) return;
  els.passWeekDays.replaceChildren();
  els.passWeekDays.setAttribute('aria-label', data.passes
    ? `${data.value}. ${data.detail}.`
    : 'No passes in the last seven days.');
  for (const day of data.days) {
    const mark = document.createElement('span');
    mark.className = 'pass-week-day';
    mark.dataset.state = day.passes ? 'ran' : 'empty';
    mark.setAttribute('aria-hidden', 'true');
    const count = day.passes === 1 ? '1 pass' : `${day.passes} passes`;
    mark.title = day.passes ? `${day.date}: ${count}` : `${day.date}: no pass`;
    const label = document.createElement('b');
    label.textContent = day.date.slice(8);
    mark.append(label);
    els.passWeekDays.append(mark);
  }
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
  // A corrupt or half-read sample can say more memory is used than the PC
  // has. Clamp it here: the tile used to print "32 GB" of "16 GB".
  const used = Math.min(total, Math.max(0, Number(live.memUsed) || 0));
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
const HEALTH_DAYS_KEY = 'ezuryseth.healthDays.v1';
const HEALTH_DAYS_LIMIT = 30;

function healthDayKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function readHealthDays() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HEALTH_DAYS_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => ({
        day: typeof entry?.day === 'string' ? entry.day : '',
        score: Math.max(0, Math.min(100, Math.round(Number(entry?.score)))),
      }))
      .filter((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry.day) && Number.isFinite(entry.score))
      .sort((a, b) => a.day.localeCompare(b.day))
      .slice(-HEALTH_DAYS_LIMIT);
  } catch {
    return [];
  }
}

// One sample per local day: rechecking five times today must not flatten the
// week line into five copies of the same point.
function recordHealthDay(score, now = new Date()) {
  const day = healthDayKey(now);
  const value = Math.round(Number(score));
  if (!day || !Number.isFinite(value)) return;
  const list = readHealthDays().filter((entry) => entry.day !== day);
  list.push({ day, score: Math.max(0, Math.min(100, value)) });
  list.sort((a, b) => a.day.localeCompare(b.day));
  try {
    localStorage.setItem(HEALTH_DAYS_KEY, JSON.stringify(list.slice(-HEALTH_DAYS_LIMIT)));
  } catch {
    // The week line is optional; blocked storage must not break the score card.
  }
}

function renderScoreWeek(currentScore, now = new Date()) {
  if (!els.scoreWeek) return;
  const samples = readHealthDays();
  if (!samples.length) {
    els.scoreWeek.hidden = true;
    return;
  }
  const today = healthDayKey(now);
  const value = Number.isFinite(Number(currentScore))
    ? Math.max(0, Math.min(100, Math.round(Number(currentScore))))
    : samples.find((entry) => entry.day === today)?.score;
  const week = samples.filter((entry) => entry.day <= today).slice(-7);
  const weekAgo = healthDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7));
  const prior = samples.filter((entry) => entry.day <= weekAgo).slice(-1)[0];
  let compare = '';
  if (!prior) {
    compare = week.length > 1 ? `${week.length} days saved · week compare starts after 7 days` : 'first day saved · one score per day';
  } else if (value === undefined) {
    compare = 'no reading today';
  } else {
    const delta = value - prior.score;
    compare = delta === 0 ? 'same as last week' : `${delta > 0 ? '+' : ''}${delta} since last week`;
  }
  const line = week.map((entry) => entry.score).join(' → ');
  els.scoreWeek.dataset.prior = prior ? String(prior.score) : '';
  els.scoreWeek.dataset.today = value === undefined ? '' : String(value);
  els.scoreWeek.textContent = `week trend · ${compare}${week.length > 1 ? ` · ${line}` : ''}`;
  els.scoreWeek.hidden = false;
}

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

  if (record) {
    recordScoreHistory(score);
    recordHealthDay(value);
  }
  renderScoreWeek(value);
  paintBrief();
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
      els.auditRefresh.textContent = 'check again';
    }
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

function briefSentence(data) {
  const score = Number(data && data.score);
  const free = String((data && data.free) || '');
  if (!Number.isFinite(score) || score <= 0) {
    return free ? `${free} free on this PC.` : 'reading this PC…';
  }
  const grade = String((data && data.grade) || '').trim()
    || (score >= 85 ? 'Good' : score >= 70 ? 'Fair' : 'Weak');
  return `${grade} condition${free ? ` · ${free} free` : ''}.`;
}

function briefText(data) {
  const lines = ['Ezuryseth system brief'];
  const version = String((data && data.version) || '').trim();
  const score = Number(data && data.score);
  const free = String((data && data.free) || '').trim();
  const total = String((data && data.total) || '').trim();
  const percent = String((data && data.percent) || '').trim();
  const battery = String((data && data.battery) || '').trim();
  if (version) lines.push(`Version: ${version}`);
  if (Number.isFinite(score) && score > 0) {
    const grade = String((data && data.grade) || '').trim() || briefSentence(data).split(' ')[0];
    lines.push(`PC health: ${score}/100 (${grade})`);
  }
  if (free) {
    const size = total ? `${free} of ${total}` : free;
    lines.push(`Free space: ${size}${percent ? ` (${percent})` : ''}`);
  }
  if (battery) lines.push(`Battery: ${battery}`);
  return lines.join('\n');
}

function briefSnapshot() {
  const rawScore = Number.parseInt((els.scoreValue?.textContent || '').trim(), 10);
  const score = Number.isFinite(rawScore) && rawScore > 0 ? rawScore : null;
  const free = (els.storageFree?.textContent || '').trim();
  const total = (els.storageTotal?.textContent || '').trim();
  const percent = (els.storagePercent?.textContent || '').trim();
  const charge = (els.batteryCharge?.textContent || '').trim();
  const batteryState = (els.batteryState?.textContent || '').trim();
  const battery = charge && charge !== '—'
    ? charge
    : /ac power/i.test(batteryState)
      ? 'AC power'
      : '';
  return {
    version: state.info?.version || '',
    score,
    grade: (els.scoreGrade?.textContent || '').trim(),
    free: free && free !== '—' ? free : '',
    total: total && total !== '—' ? total : '',
    percent: percent && percent !== '—' ? percent : '',
    battery,
  };
}

function paintBrief() {
  if (!els.briefLine) return;
  const data = briefSnapshot();
  els.briefLine.textContent = briefSentence(data);
  if (els.briefScore) els.briefScore.textContent = data.score ? `${data.score}/100` : '—';
  if (els.briefFree) els.briefFree.textContent = data.free || '—';
  if (els.briefBattery) els.briefBattery.textContent = data.battery || '—';
  if (els.briefCopy) els.briefCopy.disabled = !data.version && !data.score && !data.free;
  if (els.briefMeter) {
    const tone = data.score >= 85 ? 'ready' : data.score >= 70 ? 'attention' : data.score ? 'problem' : 'idle';
    els.briefMeter.dataset.state = tone;
    els.briefMeter.setAttribute('aria-valuenow', data.score ? String(data.score) : '0');
    els.briefMeter.setAttribute('aria-valuetext', data.score
      ? `${data.score} out of 100`
      : 'Waiting for the health score');
    if (els.briefMeterFill) els.briefMeterFill.style.width = data.score ? `${Math.max(0, Math.min(100, data.score))}%` : '0';
    if (els.briefMeterValue) els.briefMeterValue.textContent = data.score ? `${data.score}/100` : '—';
  }
}

async function copyBrief() {
  if (!els.briefCopy || els.briefCopy.disabled || !api?.copyText) return;
  if (state.briefCopyTimer) clearTimeout(state.briefCopyTimer);
  try {
    await invoke(api.copyText, briefText(briefSnapshot()));
    els.briefCopy.textContent = 'Copied';
  } catch {
    els.briefCopy.textContent = 'copy failed';
    showToast('Could not copy the system brief.', 'error');
  }
  state.briefCopyTimer = setTimeout(() => {
    if (els.briefCopy) els.briefCopy.textContent = 'copy brief';
  }, 1500);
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
  els.ctaTitle.textContent = busy ? 'optimizing…' : 'optimize PC';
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
      void refreshAdvanced('rollback');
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
  renderReceipt({ state: 'running', title: 'Pass running', big: '…', detail: 'Windows, privacy, cleanup and network.', text: '' });
  addLog({
    status: 'info',
    title: quick ? 'Standard optimization started' : 'Optimization started',
    detail: 'Windows, privacy, cleanup and network.',
  });

  try {
    const report = await invoke(api.optimize, { restorePoint: readRestorePointPick() });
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
    if (summary.keptFiles) parts.push(`${summary.keptFiles} kept by keep list`);
    addLog({ status: 'ok', title: 'Summary', detail: `${parts.join(' · ')}.` });
    renderReceipt(receiptModel(report));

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

    await Promise.all([loadHistory(), loadAudit(), refreshAdvanced('rollback')]);
  } catch (error) {
    addLog({ status: 'error', title: 'Optimization not completed', detail: error.message });
    renderReceipt(receiptModel({ error: error.message }));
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

    await Promise.all([loadHistory(), loadAudit(), refreshAdvanced('all')]);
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
      els.quickDialogTitle.textContent = full ? 'full PC optimization' : 'standard PC optimization';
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
    els.quickDialogConfirm.textContent = full ? 'apply full optimization' : 'apply & optimize';
    els.quickDialogCancel.textContent = 'cancel';

    if (!els.quickDialog.open) els.quickDialog.showModal();
    els.quickDialog.scrollTop = 0;
    els.quickDialogClose.focus();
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

function formatHistoryDate(iso, now = Date.now()) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  // The card keeps every run forever. Without the year, last year's run read
  // as this month, so the year appears only when it differs from now.
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

// One CSV row per saved pass: raw numbers so a spreadsheet can sum them and
// no date is guessed. Quoting mirrors the elevation history export.
function historyCsv(history) {
  const cell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const rows = [['when', 'profile', 'status', 'freed_bytes', 'deleted_files', 'failed_files', 'duration_ms']];
  for (const entry of Array.isArray(history) ? history : []) {
    if (!entry || typeof entry !== 'object') continue;
    rows.push([
      entry.date || '',
      entry.profileName || 'Optimization',
      entry.status || 'ok',
      Number(entry.freedBytes) || 0,
      Number(entry.deletedFiles) || 0,
      Number(entry.failedFiles) || 0,
      Number(entry.durationMs) || 0,
    ]);
  }
  return rows.map((row) => row.map(cell).join(',')).join('\r\n');
}

// Settings backup: the whole set of choices goes to the clipboard as a small
// JSON envelope. Restore reads the clipboard back, validates it, and reloads
// the window so every switch shows the restored value.
async function copySettingsBackup() {
  if (!api?.exportSettings || !api?.copyText) return;
  try {
    const text = await invoke(api.exportSettings);
    await invoke(api.copyText, text);
    showToast('Settings backup copied.');
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function restoreSettingsBackup() {
  if (!api?.restoreSettings) return;
  const confirmed = window.confirm(
    'Restore settings from the clipboard? Saved runs and history stay as they are.'
  );
  if (!confirmed) return;
  try {
    await invoke(api.restoreSettings);
    showToast('Settings restored. Reloading…');
    setTimeout(() => location.reload(), 500);
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function downloadHistoryCsv() {
  if (!state.history.length) return;
  saveCsv(`ezuryseth-runs-${new Date().toISOString().slice(0, 10)}.csv`, historyCsv(state.history));
  showToast(`Exported ${state.history.length} saved run${state.history.length === 1 ? '' : 's'}.`);
}

// The reminder reads the newest saved pass and the saved interval. It never
// schedules a pass on its own: it only names when the next one is due.
const REMIND_CHOICES = [0, 3, 7, 14, 30];

function normalizeRemindDays(value) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return REMIND_CHOICES.includes(number) ? number : 7;
}

function reminderText(history, remindDays, now = new Date()) {
  const days = normalizeRemindDays(remindDays);
  if (!days) return { state: 'off', text: 'Reminder is off.' };
  const list = Array.isArray(history) ? history : [];
  let latest = null;
  for (const entry of list) {
    const time = Date.parse(entry && entry.date);
    if (Number.isFinite(time) && (latest === null || time > latest)) latest = time;
  }
  if (latest === null) return { state: 'never', text: 'Run one pass to start the reminder.' };
  const base = now instanceof Date ? now : new Date(now);
  const nowMs = Number.isNaN(base.getTime()) ? Date.now() : base.getTime();
  const since = Math.max(0, Math.floor((nowMs - latest) / 86400000));
  if (since >= days) {
    return {
      state: 'due',
      text: since === 1 ? 'Cleanup is due · last pass 1 day ago.' : `Cleanup is due · last pass ${since} days ago.`,
    };
  }
  const left = days - since;
  return { state: 'idle', text: `Next reminder in ${left} ${left === 1 ? 'day' : 'days'} · every ${days} days.` };
}

function renderReminder() {
  if (!els.passRemind) return;
  const model = reminderText(state.history, state.remindDays);
  els.passRemind.dataset.state = model.state;
  if (els.passRemindNote) els.passRemindNote.textContent = model.text;
}

function applyRemindUi(remindDays) {
  const value = normalizeRemindDays(remindDays);
  state.remindDays = value;
  if (els.remindDays) els.remindDays.value = String(value);
  renderReminder();
}

// Every saved run at a glance: the pass count, the all-time freed bytes, the
// average of the measured passes and how the newest pass compares with that
// average. A row without a freed number counts as a pass but is never added
// as zero.
function historySummary(history) {
  const list = (Array.isArray(history) ? history : []).filter((entry) => entry && typeof entry === 'object');
  const count = list.length;
  if (!count) return null;
  let measured = 0;
  let bytes = 0;
  let files = 0;
  let failed = 0;
  let timed = 0;
  let ms = 0;
  let newest = null;
  let newestTime = -Infinity;
  for (const entry of list) {
    const freed = entry.freedBytes;
    const hasFreed = typeof freed === 'number' && Number.isFinite(freed) && freed >= 0;
    if (hasFreed) {
      measured += 1;
      bytes += freed;
    }
    files += Math.max(0, Number(entry.deletedFiles) || 0);
    failed += Math.max(0, Number(entry.failedFiles) || 0);
    const duration = Number(entry.durationMs);
    if (Number.isFinite(duration) && duration > 0) {
      timed += 1;
      ms += duration;
    }
    const time = Date.parse(entry.date);
    if (Number.isFinite(time) && time > newestTime) {
      newestTime = time;
      newest = entry;
    }
  }
  const avgBytes = measured ? Math.round(bytes / measured) : null;
  const avgMs = timed ? Math.round(ms / timed) : null;
  const newestFreed = newest && typeof newest.freedBytes === 'number'
    && Number.isFinite(newest.freedBytes) && newest.freedBytes >= 0 ? newest.freedBytes : null;
  let deltaPct = null;
  if (newestFreed !== null && avgBytes && avgBytes > 0) {
    deltaPct = Math.round(((newestFreed - avgBytes) / avgBytes) * 100);
  }
  return { count, measured, bytes, files, failed, avgBytes, avgMs, deltaPct, newestFreed };
}

function historyDeltaText(deltaPct) {
  if (deltaPct === null || deltaPct === undefined || !Number.isFinite(Number(deltaPct))) return 'no average yet';
  const value = Math.round(Number(deltaPct));
  if (value === 0) return 'same as average';
  return value > 0 ? `${value}% above average` : `${Math.abs(value)}% below average`;
}

// One line for the plain-text report, built from the same summary numbers.
function historySummaryLine(history) {
  const summary = historySummary(history);
  if (!summary) return '';
  const parts = [`${summary.count} ${summary.count === 1 ? 'pass' : 'passes'}`];
  parts.push(summary.measured ? `${formatBytes(summary.bytes)} freed all-time` : 'no freed number saved');
  if (summary.avgBytes !== null) parts.push(`${formatBytes(summary.avgBytes)} average`);
  if (summary.avgMs !== null) parts.push(`${Math.round(summary.avgMs / 100) / 10} s average`);
  if (summary.deltaPct !== null) parts.push(`last pass ${historyDeltaText(summary.deltaPct)}`);
  return parts.join(' · ');
}

// One saved pass as facts for the detail dialog plus one copyable line.
function historyDetailModel(entry) {
  const data = entry && typeof entry === 'object' ? entry : {};
  const status = String(data.status || 'ok');
  const title = status === 'error' ? 'Finished with errors' : status === 'warn' ? 'Finished with warnings' : 'Clean pass';
  const rawFreed = data.freedBytes;
  const hasFreed = rawFreed !== null && rawFreed !== '' && rawFreed !== undefined
    && Number.isFinite(Number(rawFreed)) && Number(rawFreed) >= 0;
  const freed = hasFreed ? Math.max(0, Number(rawFreed)) : null;
  const files = Math.max(0, Number(data.deletedFiles) || 0);
  const failed = Math.max(0, Number(data.failedFiles) || 0);
  const ms = Number(data.durationMs);
  const duration = Number.isFinite(ms) && ms > 0 ? `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s` : '—';
  const when = formatHistoryDate(data.date);
  const freedText = freed !== null ? formatBytes(freed) : 'not saved';
  const profile = String(data.profileName || 'Optimization');
  const filesText = files.toLocaleString('en-US');
  const failedText = failed.toLocaleString('en-US');
  const facts = [
    { label: 'when', value: when },
    { label: 'profile', value: profile },
    { label: 'status', value: status },
    { label: 'freed', value: freedText },
    { label: 'files deleted', value: filesText },
    { label: 'files in use', value: failedText },
    { label: 'duration', value: duration },
  ];
  const lineParts = [`Saved pass ${when}`, profile, `${freedText} freed`, `${filesText} files`];
  if (failed) lineParts.push(`${failedText} in use`);
  lineParts.push(status);
  return { title, status, freed, facts, line: lineParts.join(' · ') };
}

function renderHistorySummary() {
  const summary = historySummary(state.history);
  if (els.passAverages) {
    els.passAverages.hidden = !summary;
    if (summary) {
      if (els.passAvgCount) els.passAvgCount.textContent = String(summary.count);
      if (els.passAvgTotal) els.passAvgTotal.textContent = summary.measured ? formatBytes(summary.bytes) : '—';
      if (els.passAvgValue) els.passAvgValue.textContent = summary.avgBytes !== null ? formatBytes(summary.avgBytes) : '—';
      if (els.passAvgDelta) els.passAvgDelta.textContent = historyDeltaText(summary.deltaPct);
    }
  }
  if (els.copyDigest) els.copyDigest.disabled = !(Array.isArray(state.history) && state.history.length);
  if (!els.passRecent) return;
  const recent = (Array.isArray(state.history) ? state.history : [])
    .filter((entry) => entry && typeof entry === 'object')
    .slice(0, 3);
  els.passRecent.hidden = !recent.length;
  if (!els.passRecentList) return;
  els.passRecentList.replaceChildren();
  for (const entry of recent) {
    const model = historyDetailModel(entry);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pass-recent-row';
    button.dataset.status = model.status;
    const when = document.createElement('span');
    when.textContent = formatHistoryDate(entry.date);
    const size = document.createElement('strong');
    size.textContent = model.facts[3].value;
    const mark = document.createElement('small');
    mark.textContent = model.status;
    button.append(when, size, mark);
    button.addEventListener('click', () => openPassDetail(entry, button));
    els.passRecentList.append(button);
  }
}

function openPassDetail(entry, opener) {
  if (!els.passDetail) return;
  const model = historyDetailModel(entry);
  state.passDetail = model;
  passDetailReturn = opener || null;
  if (els.passDetailTitle) els.passDetailTitle.textContent = model.title;
  if (els.passDetailLine) els.passDetailLine.textContent = model.line;
  if (els.passDetailFacts) {
    els.passDetailFacts.replaceChildren();
    for (const fact of model.facts) {
      const row = document.createElement('div');
      const term = document.createElement('dt');
      term.textContent = fact.label;
      const value = document.createElement('dd');
      value.textContent = fact.value;
      row.append(term, value);
      els.passDetailFacts.append(row);
    }
  }
  if (els.passDetailCopy) els.passDetailCopy.textContent = 'copy line';
  if (typeof els.passDetail.showModal === 'function') {
    if (!els.passDetail.open) els.passDetail.showModal();
  } else {
    els.passDetail.setAttribute('open', '');
  }
  els.passDetailClose?.focus();
}

function closePassDetail(returnFocus = true) {
  if (!els.passDetail || !els.passDetail.open) return;
  if (typeof els.passDetail.close === 'function') els.passDetail.close();
  else els.passDetail.removeAttribute('open');
  if (returnFocus && passDetailReturn && typeof passDetailReturn.focus === 'function') passDetailReturn.focus();
  passDetailReturn = null;
}

async function copyPassDetail() {
  const model = state.passDetail;
  if (!model || !model.line) return;
  try {
    await invoke(api.copyText, model.line);
    if (els.passDetailCopy) {
      els.passDetailCopy.textContent = 'copied';
      setTimeout(() => { if (els.passDetailCopy) els.passDetailCopy.textContent = 'copy line'; }, 1500);
    }
    showToast('Saved pass line copied.');
  } catch {
    showToast('Could not copy the saved pass line.', 'error');
  }
}

function renderHistory() {
  if (!els.historyList) return;
  $$('.history-item', els.historyList).forEach((item) => item.remove());
  els.historyEmpty.hidden = state.history.length > 0;
  els.clearHistory.disabled = !state.history.length;
  if (els.exportHistory) els.exportHistory.disabled = !state.history.length;
  renderReminder();
  renderHistorySummary();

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
    renderWeekly(weeklyPasses(state.history));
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
    renderWeekly(weeklyPasses([]));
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
  if (!status) return 'check now';
  switch (status.state) {
    case 'available':
      return 'download';
    case 'downloaded':
      return 'restart & install';
    case 'checking':
      return 'checking…';
    case 'downloading':
      return 'downloading…';
    case 'installing':
      return 'installing…';
    case 'error':
      return status.canDownload ? 'retry download' : 'retry update';
    case 'up-to-date':
      return 'check again';
    default:
      return 'check now';
  }
}

function updatePillText(status) {
  switch (status?.state) {
    case 'checking':
      return 'checking';
    case 'available':
      return `v${status.version || status.availableVersion || 'new'} ready`;
    case 'downloading':
      return `${Math.max(0, Math.min(100, Number(status.percent) || 0))}%`;
    case 'downloaded':
      return 'restart to update';
    case 'installing':
      return 'installing…';
    case 'up-to-date':
      return 'up to date';
    case 'error':
      return 'retry update';
    default:
      return 'updates';
  }
}

// The four stages an update really goes through: download the asset, verify its
// SHA-256, stage it as ready, then restart and apply it. The card lights the
// current stage so a user always knows what is happening and what comes next.
function updateSteps(status) {
  const state = status?.state || 'idle';
  if (!['available', 'downloading', 'downloaded', 'installing'].includes(state)) return null;
  const order = ['download', 'verify', 'ready', 'restart'];
  const reached = state === 'downloaded' || state === 'installing' ? 3 : 0;
  const nowIndex = state === 'downloaded' || state === 'installing' ? 3 : 0;
  return order.map((name, index) => ({
    name,
    label: name,
    state: index < reached ? 'done' : index === nowIndex ? 'now' : 'todo',
  }));
}

function renderUpdateSteps(status) {
  if (!els.updateSteps) return;
  const steps = updateSteps(status);
  els.updateSteps.hidden = !steps;
  if (!steps) return;
  const items = els.updateSteps.querySelectorAll('li[data-step]');
  steps.forEach((step, index) => {
    const li = items[index];
    if (!li) return;
    li.dataset.state = step.state;
    li.textContent = step.state === 'done' ? `${step.label} ✓` : step.label;
  });
}

function renderUpdate(status) {
  if (!status || !els.updateCard) return;
  state.update = status;
  els.updateCard.dataset.state = status.state || 'idle';
  els.updateVersion.textContent = `v${status.currentVersion || state.info?.version || '—'}`;
  els.updateStatus.textContent = status.message || 'Check for a new version.';
  renderUpdateSteps(status);

  const percent = Math.max(0, Math.min(100, Number(status.percent) || 0));
  const showProgress = status.state === 'downloading' || status.state === 'downloaded' || status.state === 'installing';
  els.updateProgress.hidden = !showProgress;
  els.updateProgressBar.style.width = `${percent}%`;

  let disabled = !status.canCheck;
  if (status.state === 'available') disabled = !status.canDownload;
  else if (status.state === 'downloaded') disabled = !status.canInstall;
  else if (status.state === 'error') disabled = !(status.canCheck || status.canDownload);
  else if (status.state === 'checking' || status.state === 'downloading' || status.state === 'installing') disabled = true;
  else if (['dev', 'portable', 'unconfigured', 'disabled', 'unsupported'].includes(status.state)) {
    disabled = true;
  }

  els.updateAction.textContent = updateActionLabel(status);
  els.updateAction.disabled = disabled;

  // The pill is the visible path from any page: it names the state, carries
  // the short changelog in its tooltip and runs the same action as the card.
  // It only shows when a newer release really exists (available, downloading
  // or downloaded). Up to date, idle and a failed check keep it hidden, so a
  // visible update control always means an update to install.
  if (els.updatePill) {
    const hasUpdate = status.state === 'available' || status.state === 'downloading'
      || status.state === 'downloaded' || status.state === 'installing';
    els.updatePill.hidden = !hasUpdate;
    if (!hasUpdate && updatePopOpen()) closeUpdatePop(false);
    els.updatePill.dataset.state = status.state || 'idle';
    els.updatePill.disabled = status.state === 'checking' || status.state === 'downloading' || status.state === 'installing';
    const firstNote = Array.isArray(status.notesList) && status.notesList.length
      ? status.notesList[0]
      : status.notes;
    els.updatePill.title = firstNote || status.message || 'check for updates';
    if (els.updatePillLabel) els.updatePillLabel.textContent = updatePillText(status);
  }
  if (els.updateNotes) {
    // The card lists up to three changes. A release body without list items
    // keeps the one-line changelog, so the row is never empty.
    const hasNote = paintUpdateNotes(els.updateNotes, status, false);
    els.updateNotes.hidden = !hasNote;
  }
  if (els.updatePopStatus) els.updatePopStatus.textContent = status.message || 'Check for a new version.';
  if (els.updatePopMeta) {
    // The popover says when the last check ran and what it found, so the
    // pill never looks stale after a restart.
    const checked = Number(status.checkedAt) || 0;
    let meta = '';
    if (checked) {
      const age = Math.max(0, Date.now() - checked);
      const when = age >= 86400000 ? `${Math.floor(age / 86400000)} d ago`
        : age >= 3600000 ? `${Math.floor(age / 3600000)} h ago`
          : age >= 60000 ? `${Math.floor(age / 60000)} min ago` : 'just now';
      meta = `last checked ${when}`;
      if (status.state === 'available' && status.version) meta += ` · update ${status.version}`;
      else if (status.state === 'up-to-date') meta += ' · up to date';
      else if (status.state === 'error') meta += ' · check failed';
    }
    els.updatePopMeta.textContent = meta;
    els.updatePopMeta.hidden = !meta;
  }
  if (els.updatePopAction) {
    els.updatePopAction.textContent = updateActionLabel(status);
    els.updatePopAction.disabled = disabled;
  }
  if (els.updatePopNotes) {
    // The popover opens from the pill at any time. When GitHub has no release
    // body yet it still shows the short changelog of this build.
    const hasNote = paintUpdateNotes(els.updatePopNotes, status, true);
    els.updatePopNotes.hidden = !hasNote;
  }
}

function currentChangelogNotes() {
  const source = typeof window !== 'undefined' ? window.ezurysethChangelog : null;
  return source && Array.isArray(source.notes) ? source.notes.filter(Boolean).slice(0, 3) : [];
}

function paintUpdateNotes(container, status, useFallback) {
  const bullets = Array.isArray(status.notesList) ? status.notesList.filter(Boolean).slice(0, 3) : [];
  const fallback = !bullets.length && !status.notes && useFallback ? currentChangelogNotes() : [];
  const lines = bullets.length ? bullets : fallback;
  container.textContent = '';
  if (lines.length) {
    const title = document.createElement('b');
    title.className = 'update-notes-title';
    title.textContent = "what's new";
    const list = document.createElement('ul');
    for (const line of lines) {
      const item = document.createElement('li');
      item.textContent = line;
      list.appendChild(item);
    }
    container.append(title, list);
    return true;
  }
  if (status.notes) {
    container.textContent = status.notes;
    return true;
  }
  return false;
}

let lastUpdateNotice = '';

function handleUpdateStatus(status) {
  const previous = state.update?.state;
  renderUpdate(status);
  if (status.state === 'available') {
    const version = status.version || '';
    if (version && version !== lastUpdateNotice) {
      lastUpdateNotice = version;
      showToast(`New version ${version} available.`, 'warn');
    }
  }
  if (status.state === 'downloaded' && previous !== 'downloaded') {
    lastUpdateNotice = '';
    showToast('Update downloaded. Restart to install it.');
  }
  if (status.state === 'error' && previous === 'checking') {
    const message = status.message || '';
    if (message && message !== lastUpdateNotice) {
      lastUpdateNotice = message;
      showToast(message, 'error');
    }
  }
  if (status.state === 'up-to-date') lastUpdateNotice = '';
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

  // A failed download keeps the pending release, so the same button retries
  // the download itself; only an error with nothing pending runs a new check.
  if (status.state === 'available' || (status.state === 'error' && status.canDownload)) {
    els.updateAction.disabled = true;
    els.updateAction.textContent = 'downloading…';
    try {
      await invoke(api.downloadUpdate);
    } catch (error) {
      showToast(error.message, 'error');
      // A download that never starts used to leave the button dead with the
      // "Downloading…" label, so the only way to retry was a restart.
      renderUpdate(state.update);
    }
    return;
  }

  try {
    await invoke(api.checkForUpdates);
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function updatePopOpen() {
  return !!(els.updatePop && !els.updatePop.hidden);
}

function openUpdatePop() {
  if (!els.updatePop) return;
  els.updatePop.hidden = false;
  els.updatePill?.setAttribute('aria-expanded', 'true');
  if (els.updatePopAction && !els.updatePopAction.disabled) els.updatePopAction.focus();
  else els.updatePopClose?.focus();
}

function closeUpdatePop(returnFocus = false) {
  if (!els.updatePop || els.updatePop.hidden) return;
  els.updatePop.hidden = true;
  els.updatePill?.setAttribute('aria-expanded', 'false');
  if (returnFocus) els.updatePill?.focus();
}

function toggleUpdatePop() {
  if (updatePopOpen()) closeUpdatePop(true);
  else openUpdatePop();
}

async function runUpdateActionFromPop() {
  await runUpdateAction();
  renderUpdate(state.update);
}

async function copyReceipt() {
  const model = state.lastReceipt;
  if (!model || !model.text) {
    showToast('There is no receipt to copy yet.', 'warn');
    return;
  }
  const text = [model.text, state.week && state.week.passes ? state.week.text : '']
    .filter(Boolean)
    .join('\n');
  try {
    await invoke(api.copyText, text);
    els.copyReceipt.textContent = 'Copied';
    setTimeout(() => { if (els.copyReceipt) els.copyReceipt.textContent = 'copy receipt'; }, 1500);
  } catch {
    showToast('Could not copy the receipt.', 'error');
  }
}

function saveTextFile(filename, text, type = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  (document.body || document.documentElement).appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// One plain-text report for a support message: the last pass, the week, the
// health score, the setup rows and the saved runs. No file paths and no
// machine names leave the app.
function cleanupReportText(input) {
  const data = input || {};
  const lines = [];
  lines.push('Ezuryseth report');
  lines.push(`Version: ${data.version || 'unknown'}`);
  lines.push(`Generated: ${data.generatedAt || ''}`);
  lines.push('');
  lines.push('Last pass');
  lines.push(data.receipt || 'No pass yet. Run Optimize PC.');
  if (data.week) {
    lines.push('');
    lines.push('Last 7 days');
    lines.push(data.week);
  }
  if (data.historySummary) {
    lines.push('');
    lines.push('History summary');
    lines.push(data.historySummary);
  }
  if (data.score) {
    lines.push('');
    lines.push('PC health');
    lines.push(`Score: ${data.score}${data.grade ? ` (${data.grade})` : ''}`);
  }
  lines.push('');
  lines.push('Setup check');
  const rows = Array.isArray(data.doctor) ? data.doctor : [];
  if (rows.length) {
    for (const row of rows) {
      lines.push(`[${String(row.state || 'info').toUpperCase()}] ${row.term || 'Check'}: ${row.value || ''}`);
    }
  } else {
    lines.push('No setup check run yet. Open Check my setup.');
  }
  lines.push('');
  lines.push('Saved runs');
  const history = Array.isArray(data.history) ? data.history : [];
  if (history.length) {
    for (const entry of history.slice(0, 20)) {
      const freed = Number.isFinite(Number(entry.freedBytes)) ? formatBytes(Number(entry.freedBytes)) : 'unmeasured';
      lines.push(`${entry.date || 'unknown date'} · ${entry.profileName || 'Optimization'} · ${freed} freed · ${Number(entry.deletedFiles) || 0} files · ${entry.status || 'ok'}`);
    }
  } else {
    lines.push('No saved runs yet.');
  }
  return lines.join('\n');
}

function downloadCleanupReport() {
  const brief = briefSnapshot();
  const now = new Date();
  const snapshot = {
    version: state.info?.version || '',
    generatedAt: now.toISOString(),
    receipt: state.lastReceipt?.text || '',
    week: state.week && state.week.passes ? state.week.text : '',
    historySummary: historySummaryLine(state.history),
    score: brief.score,
    grade: brief.grade,
    doctor: state.doctor ? doctorRows(state.doctor) : [],
    history: state.history,
  };
  const text = cleanupReportText(snapshot);
  saveTextFile(`ezuryseth-report-${now.toISOString().slice(0, 10)}.txt`, text);
  showToast('Report saved to Downloads.');
}

// One plain-text battery report for a support message or a warranty claim:
// charge, health, cycles, runway estimate and the capacity history summary.
// No file paths and no machine names leave the app.
function batteryReportText(input) {
  const data = input || {};
  const battery = data.battery && typeof data.battery === 'object' ? data.battery : {};
  const lines = [];
  lines.push('Ezuryseth battery report');
  lines.push(`Version: ${data.version || 'unknown'}`);
  lines.push(`Generated: ${data.generatedAt || ''}`);
  lines.push('');
  lines.push('Battery');
  if (battery.available !== true) {
    lines.push(`State: ${battery.state || 'Battery data unavailable'}`);
    lines.push(`Detail: ${battery.detail || 'Windows did not return battery data.'}`);
  } else {
    const percent = Number(battery.percent);
    const health = Number(battery.health);
    const cycles = Number(battery.cycles);
    const time = formatBatteryMinutes(battery.minutes);
    lines.push(`State: ${battery.state || 'Battery present'}`);
    lines.push(`Charge: ${Number.isFinite(percent) ? `${percent}%` : 'not reported'}`);
    lines.push(`Health: ${Number.isFinite(health) ? `${health}%` : 'not reported'}`);
    lines.push(`Cycles: ${Number.isFinite(cycles) ? String(cycles) : 'not reported'}`);
    lines.push(`Time left: ${time === '—' ? 'not reported' : time}`);
    const runway = batteryRunway(battery.health, battery.cycles);
    if (runway.state === 'ready') {
      lines.push(`Runway: about ${runway.left} cycles to 80% (${runway.health}% health, ${runway.wear}% wear, ${runway.cycles} cycles)`);
    } else if (runway.state === 'fresh') {
      lines.push('Runway: fresh, no wear measured yet');
    } else if (runway.state === 'replace') {
      lines.push(`Runway: at the 80% line (${runway.health}% health)`);
    } else if (runway.state === 'unknown') {
      lines.push(`Runway: cycle count not reported (${runway.health}% health)`);
    } else {
      lines.push('Runway: not available');
    }
  }
  lines.push('');
  lines.push('Capacity history');
  const report = data.capacity && typeof data.capacity === 'object' ? data.capacity : null;
  if (!report) {
    lines.push('No Windows battery report read yet. Open Capacity history and press Read report.');
  } else if (report.available !== true) {
    lines.push(report.detail || report.state || 'The battery report is not available.');
  } else {
    const model = batteryHistoryModel(report.history);
    if (model.ready) {
      const change = model.delta === 0
        ? 'steady'
        : `${model.delta < 0 ? 'down' : 'up'} ${Math.abs(model.delta)} points`;
      lines.push(`${model.count} daily readings from ${model.first.date} to ${model.last.date}. Health ${model.first.health}% to ${model.last.health}% (${change}).`);
    } else if (Number.isFinite(Number(report.health))) {
      lines.push(`One capacity reading at ${report.health}% health.`);
    } else {
      lines.push('Windows returned the battery, but no capacity history.');
    }
  }
  return lines.join('\n');
}

function downloadBatteryReport() {
  const now = new Date();
  const snapshot = {
    version: state.info?.version || '',
    generatedAt: now.toISOString(),
    battery: state.battery,
    capacity: state.batteryReport,
  };
  saveTextFile(`ezuryseth-battery-${now.toISOString().slice(0, 10)}.txt`, batteryReportText(snapshot));
  showToast('Battery report saved to Downloads.');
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
      els.copyReport.textContent = 'copy report';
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

function cachePickInputs() {
  if (!els.cachePicks) return [];
  return Array.from(els.cachePicks.querySelectorAll('[data-cache-pick]'));
}

function readCachePicks() {
  const picks = {};
  for (const input of cachePickInputs()) picks[input.dataset.cachePick] = input.checked !== false;
  return picks;
}

function applyCachePicksUi(picks) {
  const source = picks && typeof picks === 'object' ? picks : {};
  let kept = 0;
  for (const input of cachePickInputs()) {
    const name = input.dataset.cachePick;
    input.checked = source[name] !== false;
    if (!input.checked) kept += 1;
  }
  if (els.cachePicksNote) {
    els.cachePicksNote.textContent = kept
      ? `${kept} ${kept === 1 ? 'browser keeps its cache' : 'browsers keep their cache'} in the pass.`
      : 'Every browser cache is cleared in the pass.';
  }
}

function readTempPick() {
  return !els.tempPick || els.tempPick.checked !== false;
}

function applyTempPickUi(value) {
  if (!els.tempPick) return;
  els.tempPick.checked = value !== false;
  if (els.tempPickNote) {
    els.tempPickNote.textContent = els.tempPick.checked
      ? 'User and Windows temp files are cleared in the pass. Windows Temp needs admin.'
      : 'System temp files stay in place during the pass.';
  }
}

function wireCachePicks() {
  if (!els.cachePicks) return;
  applyCachePicksUi(readCachePicks());
  els.cachePicks.addEventListener('change', () => {
    const picks = readCachePicks();
    applyCachePicksUi(picks);
    resetCleanupEstimate();
    if (api && api.savePrefs) {
      void Promise.resolve(api.savePrefs({ cachePicks: picks })).catch(() => {});
    }
  });
  if (els.tempPick) {
    applyTempPickUi(readTempPick());
    els.tempPick.addEventListener('change', () => {
      const tempPick = readTempPick();
      applyTempPickUi(tempPick);
      resetCleanupEstimate();
      if (api && api.savePrefs) {
        void Promise.resolve(api.savePrefs({ tempPick })).catch(() => {});
      }
    });
  }
}

// ---- keep list: names or relative paths that the clean pass skips ----
const KEEP_LIST_LIMIT = 40;
let keepListRules = [];
let restorePointPickOn = false;

function normalizeKeepPattern(value) {
  if (typeof value !== 'string') return '';
  let pattern = value.trim().replace(/\\/g, '/').toLowerCase();
  pattern = pattern.replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
  if (!pattern || pattern.length > 64 || pattern.includes('..')) return '';
  return pattern;
}

function normalizeKeepList(list) {
  const clean = [];
  for (const item of Array.isArray(list) ? list : []) {
    const pattern = normalizeKeepPattern(item);
    if (!pattern || clean.includes(pattern)) continue;
    clean.push(pattern);
    if (clean.length >= KEEP_LIST_LIMIT) break;
  }
  return clean;
}

function saveKeepList(next) {
  keepListRules = normalizeKeepList(next);
  renderKeepListUi();
  resetCleanupEstimate();
  if (api && api.savePrefs) {
    void Promise.resolve(api.savePrefs({ keepList: keepListRules })).catch(() => {});
  }
}

function renderKeepListUi(message) {
  if (els.keepListChips) {
    els.keepListChips.replaceChildren();
    for (const rule of keepListRules) {
      const chip = document.createElement('span');
      chip.className = 'keep-chip';
      chip.dataset.rule = rule;
      const label = document.createElement('span');
      label.textContent = rule;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'keep-chip-remove';
      remove.setAttribute('aria-label', `remove keep rule ${rule}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        saveKeepList(keepListRules.filter((item) => item !== rule));
        if (els.keepListInput) els.keepListInput.focus();
      });
      chip.append(label, remove);
      els.keepListChips.append(chip);
    }
  }
  if (els.keepListAdd) {
    els.keepListAdd.disabled = keepListRules.length >= KEEP_LIST_LIMIT;
  }
  if (els.keepListNote) {
    const count = keepListRules.length;
    const base = 'Matching files and folders stay in place. * and ? are wildcards; a / keeps by relative path.';
    els.keepListNote.textContent = message
      ? message
      : count
        ? `${count} rule${count === 1 ? '' : 's'} saved. Matching files keep their place in the pass.`
        : base;
  }
}

function addKeepRuleFromInput() {
  const raw = els.keepListInput ? els.keepListInput.value : '';
  const pattern = normalizeKeepPattern(raw);
  if (!pattern) {
    renderKeepListUi('Use up to 64 characters, no "..". Example: *.log');
    return;
  }
  if (keepListRules.includes(pattern)) {
    renderKeepListUi(`${pattern} is already on the keep list.`);
    if (els.keepListInput) els.keepListInput.value = '';
    return;
  }
  if (keepListRules.length >= KEEP_LIST_LIMIT) {
    renderKeepListUi(`The keep list holds up to ${KEEP_LIST_LIMIT} rules.`);
    return;
  }
  if (els.keepListInput) els.keepListInput.value = '';
  saveKeepList([...keepListRules, pattern]);
}

function applyKeepListUi(list) {
  keepListRules = normalizeKeepList(list);
  renderKeepListUi();
}

function readRestorePointPick() {
  return restorePointPickOn === true;
}

function applyRestorePointUi(value) {
  restorePointPickOn = value === true;
  if (els.restorePointPick) els.restorePointPick.checked = restorePointPickOn;
  if (els.restorePointNote) {
    els.restorePointNote.textContent = restorePointPickOn
      ? (state.info && state.info.isAdmin === false
        ? 'Needs administrator rights: it will be skipped and the pass still runs.'
        : 'Creates a restore point with Checkpoint-Computer before the pass. Windows allows one per 24 hours.')
      : 'Needs administrator rights. Skipped otherwise; the pass still runs.';
  }
}

function wireKeepList() {
  applyKeepListUi(keepListRules);
  applyRestorePointUi(restorePointPickOn);
  if (els.keepListAdd) els.keepListAdd.addEventListener('click', addKeepRuleFromInput);
  if (els.keepListInput) {
    els.keepListInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        addKeepRuleFromInput();
      }
    });
  }
  if (els.restorePointPick) {
    els.restorePointPick.addEventListener('change', () => {
      restorePointPickOn = els.restorePointPick.checked === true;
      applyRestorePointUi(restorePointPickOn);
      if (api && api.savePrefs) {
        void Promise.resolve(api.savePrefs({ restorePointPick: restorePointPickOn })).catch(() => {});
      }
    });
  }
}

// ---- cleanup estimate: read-only size of the folders the pass would clear ----
const CLEANUP_ESTIMATE_IDLE = 'read-only measurement of the chosen temp and browser cache folders. nothing is deleted.';
const cleanupEstimateState = { busy: false, last: null };

function cleanupEstimateSummary(result) {
  if (!result || typeof result !== 'object') return CLEANUP_ESTIMATE_IDLE;
  const files = Math.max(0, Number(result.files) || 0);
  const bytes = Math.max(0, Number(result.bytes) || 0);
  if (!files) return 'Nothing to clear in the chosen folders right now.';
  const kept = Math.max(0, Number(result.kept) || 0);
  const keptPart = kept
    ? ` ${kept.toLocaleString('en-US')} ${kept === 1 ? 'entry' : 'entries'} kept by the keep list.`
    : '';
  const part = result.truncated || result.timedOut ? ' Partial scan; the real total may be higher.' : '';
  return `${formatBytes(bytes)} in ${files.toLocaleString('en-US')} ${files === 1 ? 'file' : 'files'} can be freed by the pass.${keptPart}${part}`;
}

function cleanupEstimateBreakdown(result) {
  if (!result || typeof result !== 'object') return [];
  const groups = Array.isArray(result.groups) ? result.groups : [];
  return groups
    .map((group) => ({
      title: String((group && group.title) || 'Folder'),
      files: Math.max(0, Number(group && group.files) || 0),
      bytes: Math.max(0, Number(group && group.bytes) || 0),
    }))
    .filter((group) => group.files > 0)
    .sort((a, b) => b.bytes - a.bytes)
    .map((group) => `${group.title}: ${formatBytes(group.bytes)} in ${group.files.toLocaleString('en-US')} ${group.files === 1 ? 'file' : 'files'}`);
}

function renderCleanupEstimateGroups(result) {
  if (!els.cleanupEstimateGroups) return;
  els.cleanupEstimateGroups.replaceChildren();
  const lines = cleanupEstimateBreakdown(result);
  els.cleanupEstimateGroups.hidden = lines.length === 0;
  for (const line of lines) {
    const row = document.createElement('li');
    row.textContent = line;
    els.cleanupEstimateGroups.append(row);
  }
}

function resetCleanupEstimate() {
  if (els.cleanupEstimateNote) els.cleanupEstimateNote.textContent = CLEANUP_ESTIMATE_IDLE;
  renderCleanupEstimateGroups(null);
  if (els.cleanupEstimateBtn && !cleanupEstimateState.busy) {
    els.cleanupEstimateBtn.textContent = 'measure cleanup';
  }
}

async function measureCleanupUi() {
  if (cleanupEstimateState.busy || !els.cleanupEstimateBtn) return;
  if (!api || typeof api.estimateCleanup !== 'function') {
    if (els.cleanupEstimateNote) {
      els.cleanupEstimateNote.textContent = 'Measurement is not available in this build.';
    }
    renderCleanupEstimateGroups(null);
    return;
  }
  cleanupEstimateState.busy = true;
  els.cleanupEstimateBtn.disabled = true;
  els.cleanupEstimateBtn.textContent = 'measuring…';
  if (els.cleanupEstimateNote) els.cleanupEstimateNote.textContent = 'measuring the chosen folders…';
  try {
    const result = await invoke(api.estimateCleanup, {
      cachePicks: readCachePicks(),
      tempPick: readTempPick(),
      keepList: keepListRules,
    });
    if (els.cleanupEstimateNote) els.cleanupEstimateNote.textContent = cleanupEstimateSummary(result);
    renderCleanupEstimateGroups(result);
    cleanupEstimateState.last = result && Number(result.files) > 0 ? result : null;
    if (els.cleanupPreviewBtn) els.cleanupPreviewBtn.disabled = !cleanupEstimateState.last;
    els.cleanupEstimateBtn.textContent = 'measure again';
  } catch {
    if (els.cleanupEstimateNote) {
      els.cleanupEstimateNote.textContent = 'Could not measure the folders. The pass still runs.';
    }
    renderCleanupEstimateGroups(null);
    els.cleanupEstimateBtn.textContent = 'measure cleanup';
  } finally {
    if (els.cleanupEstimateBtn) els.cleanupEstimateBtn.disabled = false;
    cleanupEstimateState.busy = false;
    els.cleanupEstimateBtn.disabled = false;
  }
}

// Copy preview: the read-only cleanup estimate as plain text (summary line +
// one line per folder, biggest first).
async function copyCleanupPreview() {
  if (!cleanupEstimateState.last || !api?.estimatePreview || !api?.copyText) {
    showToast('Measure the cleanup first, then copy the preview.', 'warn');
    return;
  }
  try {
    const text = await invoke(api.estimatePreview, cleanupEstimateState.last);
    if (!text) {
      showToast('Nothing to clear in the chosen folders right now.', 'warn');
      return;
    }
    await invoke(api.copyText, text);
    showToast('Cleanup preview copied.');
  } catch {
    showToast('Could not copy the cleanup preview.', 'error');
  }
}

function wireCleanupEstimate() {
  if (!els.cleanupEstimateBtn) return;
  els.cleanupEstimateBtn.addEventListener('click', measureCleanupUi);
  if (els.cleanupPreviewBtn) els.cleanupPreviewBtn.addEventListener('click', copyCleanupPreview);
}

function wireStaticEvents() {
  wireCachePicks();
  wireKeepList();
  wireLargeFiles();
  wireScanSkip();
  wireStorageBreakdown();
  wireDuplicates();
  wireRecycle();
  wireStability();
  wireBootTimes();
  wireCleanupEstimate();
  els.optimizeBtn.addEventListener('click', () => runOptimization());
  els.copySignatureHash?.addEventListener('click', copyBuildHash);
  els.ramOptimizeBtn.addEventListener('click', freeMemory);
  els.autoOptimizeBtn.addEventListener('click', toggleAutoOptimize);
  els.optimizePcBtn?.addEventListener('click', openFullOptimization);
  els.quickOptimizeBtn?.addEventListener('click', openStandardOptimization);
  els.standardOptimizeBtn?.addEventListener('click', openStandardOptimization);
  els.auditRefresh.addEventListener('click', () => loadAudit({ refresh: true }));
  els.advancedPanel?.addEventListener('toggle', () => {
    if (els.advancedPanel.open) void loadAdvanced();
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
    resetCleanupEstimate();
    els.quickDialogConfirm.disabled = false;
    els.quickDialogConfirm.textContent = 'apply & optimize';
    els.quickDialogCancel.textContent = 'cancel';
    els.quickDialogWarning.hidden = true;
    els.quickDialogRamRow.hidden = false;
    renderQuickMode();
  });
  els.elevateBtn.addEventListener('click', relaunchAdmin);
  els.exportElevationHistory?.addEventListener('click', downloadElevationHistory);
  els.releaseRetry?.addEventListener('click', loadReleaseHistory);
  $('#doctorOpen')?.addEventListener('click', () => openDoctor());
  $('#doctorClose')?.addEventListener('click', closeDoctor);
  els.doctorRun?.addEventListener('click', () => openDoctor({ refresh: true }));
  els.doctorSaveJson?.addEventListener('click', downloadDoctorJson);
  els.doctorSaveHtml?.addEventListener('click', downloadDoctorHtml);
  els.doctorHistoryClear?.addEventListener('click', clearSetupHistory);
  els.doctorCopy?.addEventListener('click', copyDoctorReport);
  els.doctorCopyLine?.addEventListener('click', copyDoctorLine);
  els.briefCopy?.addEventListener('click', copyBrief);
  els.nextStepAction?.addEventListener('click', followNextStep);
  els.batteryHistoryLoad?.addEventListener('click', loadBatteryReport);
  els.batteryHistorySave?.addEventListener('click', downloadBatteryReport);
  els.updateAction.addEventListener('click', runUpdateAction);
  els.updatePill?.addEventListener('click', toggleUpdatePop);
  els.updatePopClose?.addEventListener('click', () => closeUpdatePop(true));
  els.updatePopAction?.addEventListener('click', runUpdateActionFromPop);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && updatePopOpen()) closeUpdatePop(true);
  });
  document.addEventListener('click', (event) => {
    if (!updatePopOpen()) return;
    const target = event.target;
    if (els.updatePop?.contains(target) || els.updatePill?.contains(target)) return;
    closeUpdatePop();
  });
  els.copyReport.addEventListener('click', copyReport);
  if (els.copyReceipt) els.copyReceipt.addEventListener('click', copyReceipt);
  if (els.copyDigest) els.copyDigest.addEventListener('click', copyDigest);
  if (els.saveReport) els.saveReport.addEventListener('click', downloadCleanupReport);
  if (els.copySettingsBackup) els.copySettingsBackup.addEventListener('click', copySettingsBackup);
  if (els.restoreSettingsBackup) els.restoreSettingsBackup.addEventListener('click', restoreSettingsBackup);
  if (els.exportHistory) els.exportHistory.addEventListener('click', downloadHistoryCsv);
  if (els.remindDays) {
    els.remindDays.addEventListener('change', () => {
      const remindDays = normalizeRemindDays(els.remindDays.value);
      applyRemindUi(remindDays);
      if (api && api.savePrefs) {
        void Promise.resolve(api.savePrefs({ remindDays })).catch(() => {});
      }
      showToast(remindDays ? `Reminder set to every ${remindDays} days.` : 'Cleanup reminder is off.');
    });
  }
  if (els.passDetailClose) els.passDetailClose.addEventListener('click', () => closePassDetail(true));
  if (els.passDetailDone) els.passDetailDone.addEventListener('click', () => closePassDetail(true));
  if (els.passDetailCopy) els.passDetailCopy.addEventListener('click', copyPassDetail);
  if (els.passDetail) {
    els.passDetail.addEventListener('cancel', (event) => {
      event.preventDefault();
      closePassDetail(true);
    });
    els.passDetail.addEventListener('click', (event) => {
      if (event.target === els.passDetail) closePassDetail(true);
    });
  }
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
    paintBrief();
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

// The advanced panel is a separate script. Load it on first open, then keep
// the parsed chunk for the rest of the session.
function loadAdvanced() {
  if (advancedLoad) return advancedLoad;
  advancedLoad = new Promise((resolve, reject) => {
    if (window.EzurysethAdvanced) {
      resolve(window.EzurysethAdvanced);
      return;
    }
    const script = document.createElement('script');
    script.src = 'advanced.js';
    script.onload = () => resolve(window.EzurysethAdvanced);
    script.onerror = () => reject(new Error('The advanced panel did not load. Reload the app and try again.'));
    document.head.append(script);
  })
    .then((factory) => {
      advancedModule = factory({
        api,
        els,
        state,
        invoke,
        formatBytes,
        formatBackupDate,
        loadAudit,
        loadHistory,
        loadUpdateState,
        addLog,
        showToast,
        saveCsv,
        saveTextFile,
        setAdvStatus,
      });
      advancedModule.wire();
      renderStartupBudget();
      return advancedModule.load();
    })
    .catch((error) => {
      advancedLoad = null;
      addLog({ status: 'error', title: 'Advanced panel did not load', detail: error.message });
      showToast(error.message, 'error');
      throw error;
    });
  return advancedLoad;
}

function refreshAdvanced(kind = 'all') {
  if (!advancedModule) return Promise.resolve();
  return kind === 'rollback' ? advancedModule.refreshRollback() : advancedModule.refresh();
}

function showStorageError(message) {
  if (!els.storageCard) return;
  els.storageCard.dataset.state = 'error';
  if (els.storageState) els.storageState.textContent = 'Free space is unknown';
  if (els.storageDetail) els.storageDetail.textContent = message;
  if (els.storageBars) {
    els.storageBars.replaceChildren();
    els.storageBars.setAttribute('aria-label', 'Free space is not available.');
  }
  if (els.storageChartMeta) els.storageChartMeta.textContent = 'No reading';
}

// The storage card is a separate chunk. Load it after the first values, like
// the advanced panel, so the launch path stays small.
function loadStorage() {
  if (storageLoad) return storageLoad;
  storageLoad = new Promise((resolve, reject) => {
    if (window.EzurysethStorage) {
      resolve(window.EzurysethStorage);
      return;
    }
    const script = document.createElement('script');
    script.src = 'storage.js';
    script.onload = () => resolve(window.EzurysethStorage);
    script.onerror = () => reject(new Error('The storage card did not load. Reload the app and try again.'));
    document.head.append(script);
  })
    .then((factory) => factory({
      api,
      els,
      invoke,
      formatBytes,
      showToast,
      onTrend: (trend) => { state.storageTrend = trend; },
    }).load())
    .then(() => paintBrief())
    .catch((error) => {
      storageLoad = null;
      showStorageError(error.message);
      paintBrief();
      addLog({ status: 'warn', title: 'Storage card did not load', detail: error.message });
    });
  return storageLoad;
}

// ---- large files: read-only scan, opened in the folder, never deleted ----
const LARGE_FILES_SHOW = 10;
const largeFilesState = { busy: false, shown: false, files: [], scanned: 0, skipped: 0, truncated: false, area: 'all', sort: 'size' };
const SCAN_SKIP_LIMIT = 12;
let scanSkipRules = [];

// Folder names the storage scans leave out. Same rules as src/scan-skip.js:
// whole path segments, lower case, saved on this PC.
function normalizeScanTerm(value) {
  if (typeof value !== 'string') return '';
  let term = value.trim().replace(/\\/g, '/').toLowerCase();
  term = term.replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
  if (!term || term.length > 64 || term.includes('..') || /[:*?<>|"]/.test(term)) return '';
  return term;
}

function normalizeScanSkip(list) {
  const clean = [];
  for (const item of Array.isArray(list) ? list : []) {
    const term = normalizeScanTerm(item);
    if (!term || clean.includes(term)) continue;
    clean.push(term);
    if (clean.length >= SCAN_SKIP_LIMIT) break;
  }
  return clean;
}

function renderScanSkipUi(message) {
  if (els.scanSkipChips) {
    els.scanSkipChips.replaceChildren();
    for (const rule of scanSkipRules) {
      const chip = document.createElement('span');
      chip.className = 'keep-chip';
      chip.dataset.skip = rule;
      const label = document.createElement('span');
      label.textContent = rule;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'keep-chip-remove';
      remove.setAttribute('aria-label', `remove skipped folder ${rule}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        saveScanSkip(scanSkipRules.filter((item) => item !== rule));
        if (els.scanSkipInput) els.scanSkipInput.focus();
      });
      chip.append(label, remove);
      els.scanSkipChips.append(chip);
    }
  }
  if (els.scanSkipAdd) els.scanSkipAdd.disabled = scanSkipRules.length >= SCAN_SKIP_LIMIT;
  if (els.scanSkipNote) {
    const count = scanSkipRules.length;
    els.scanSkipNote.textContent = message
      ? message
      : count
        ? `${count} folder${count === 1 ? '' : 's'} saved · skipped on the next scan.`
        : 'saved on this PC. whole folder names left out of large files and disk breakdown.';
  }
}

function saveScanSkip(next) {
  scanSkipRules = normalizeScanSkip(next);
  renderScanSkipUi();
  if (api && api.savePrefs) {
    void Promise.resolve(api.savePrefs({ scanSkip: scanSkipRules })).catch(() => {});
  }
}

function addScanSkipFromInput() {
  const raw = els.scanSkipInput ? els.scanSkipInput.value : '';
  const term = normalizeScanTerm(raw);
  if (!term) {
    renderScanSkipUi('Use a folder name up to 64 characters, no ".." or wildcards. Example: node_modules');
    return;
  }
  if (scanSkipRules.includes(term)) {
    renderScanSkipUi(`${term} is already skipped.`);
    if (els.scanSkipInput) els.scanSkipInput.value = '';
    return;
  }
  if (scanSkipRules.length >= SCAN_SKIP_LIMIT) {
    renderScanSkipUi(`Skip folders holds up to ${SCAN_SKIP_LIMIT} names.`);
    return;
  }
  if (els.scanSkipInput) els.scanSkipInput.value = '';
  saveScanSkip([...scanSkipRules, term]);
}

function applyScanSkipUi(list) {
  scanSkipRules = normalizeScanSkip(list);
  renderScanSkipUi();
}

function wireScanSkip() {
  if (!els.scanSkipInput) return;
  applyScanSkipUi(scanSkipRules);
  els.scanSkipAdd?.addEventListener('click', addScanSkipFromInput);
  els.scanSkipInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addScanSkipFromInput();
    }
  });
}

// The CSV keeps the file name, the area (downloads, documents, desktop, temp)
// and the size, never the full user path.
function largeFileArea(file) {
  const areas = ['downloads', 'documents', 'desktop', 'temp', 'tmp'];
  const parts = String(file?.path || '').replaceAll('\\', '/').split('/').filter(Boolean).map((part) => part.toLowerCase());
  const match = parts.find((part) => areas.includes(part));
  if (!match) return 'other';
  return match === 'tmp' ? 'temp' : match;
}

function largeFilesCsv(files) {
  const cell = (value) => {
    const text = String(value ?? '');
    const needsQuotes = text.includes('"') || text.includes(',') || text.includes('\r') || text.includes('\n');
    return needsQuotes ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const rows = [['name', 'folder', 'size_bytes', 'size', 'age_days', 'modified']];
  for (const file of Array.isArray(files) ? files : []) {
    const size = Math.max(0, Number(file?.size) || 0);
    rows.push([
      String(file?.name || 'file'),
      largeFileArea(file),
      size,
      formatBytes(size),
      Math.max(0, Number(file?.ageDays) || 0),
      String(file?.modifiedAt || ''),
    ]);
  }
  const eol = String.fromCharCode(13, 10);
  return `${rows.map((row) => row.map(cell).join(',')).join(eol)}${eol}`;
}

function largeFilesCounts(files) {
  const counts = { all: 0, downloads: 0, documents: 0, desktop: 0, temp: 0, other: 0 };
  for (const file of Array.isArray(files) ? files : []) {
    counts.all += 1;
    const area = largeFileArea(file);
    counts[area] = (counts[area] || 0) + 1;
  }
  return counts;
}

// Same saved files in the chosen folder and order. The CSV and the list read
// this view, so what is on screen is what gets exported.
function largeFilesView(files, area = 'all', sort = 'size') {
  const list = Array.isArray(files) ? files : [];
  const counts = largeFilesCounts(list);
  const chosen = area !== 'all' && counts[area] > 0 ? area : 'all';
  const comparers = {
    size: (a, b) => (Number(b.size) || 0) - (Number(a.size) || 0) || String(a.name || '').localeCompare(String(b.name || '')),
    age: (a, b) => (Number(b.ageDays) || 0) - (Number(a.ageDays) || 0) || (Number(b.size) || 0) - (Number(a.size) || 0) || String(a.name || '').localeCompare(String(b.name || '')),
    name: (a, b) => String(a.name || '').localeCompare(String(b.name || '')) || (Number(b.size) || 0) - (Number(a.size) || 0),
  };
  const chosenSort = comparers[sort] ? sort : 'size';
  const visible = list
    .filter((file) => chosen === 'all' || largeFileArea(file) === chosen)
    .sort(comparers[chosenSort]);
  return { area: chosen, sort: chosenSort, counts, files: visible };
}

function paintLargeFiles() {
  if (!els.largeFilesList || !els.largeFilesEmpty) return;
  const files = largeFilesState.files;
  const view = largeFilesView(files, largeFilesState.area, largeFilesState.sort);
  largeFilesState.area = view.area;
  largeFilesState.sort = view.sort;
  if (els.largeFilesTools) els.largeFilesTools.hidden = files.length === 0;
  if (els.largeFilesAreas) {
    els.largeFilesAreas.replaceChildren();
    if (files.length) {
      const labels = { all: 'all', downloads: 'downloads', documents: 'documents', desktop: 'desktop', temp: 'temp', other: 'other' };
      for (const area of ['all', 'downloads', 'documents', 'desktop', 'temp', 'other']) {
        if (area !== 'all' && !view.counts[area]) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'large-file-chip';
        button.dataset.area = area;
        button.setAttribute('aria-pressed', String(view.area === area));
        button.textContent = `${labels[area]} ${view.counts[area] || 0}`;
        els.largeFilesAreas.append(button);
      }
    }
  }
  if (els.largeFilesSort && files.length) els.largeFilesSort.value = view.sort;
  if (els.largeFilesCount) {
    els.largeFilesCount.hidden = files.length === 0;
    if (files.length) {
      const total = view.files.length;
      els.largeFilesCount.textContent = `${view.area} · ${total} of ${files.length} ${files.length === 1 ? 'file' : 'files'} · sorted by ${view.sort === 'age' ? 'oldest' : view.sort === 'name' ? 'name' : 'largest'}${total > LARGE_FILES_SHOW ? ` · showing ${LARGE_FILES_SHOW}` : ''}`;
    }
  }
  els.largeFilesList.replaceChildren();
  const visible = view.files.slice(0, LARGE_FILES_SHOW);
  const hasVisible = visible.length > 0;
  if (els.largeFilesSave) {
    els.largeFilesSave.hidden = !hasVisible;
    els.largeFilesSave.disabled = !hasVisible;
  }
  if (!files.length) {
    els.largeFilesList.hidden = true;
    els.largeFilesEmpty.hidden = false;
    els.largeFilesEmpty.textContent = 'no large files found in downloads, documents, desktop or temp.';
    return;
  }
  if (!hasVisible) {
    els.largeFilesList.hidden = true;
    els.largeFilesEmpty.hidden = false;
    els.largeFilesEmpty.textContent = `no scanned files in ${view.area}. choose all or scan again.`;
    return;
  }
  els.largeFilesEmpty.hidden = true;
  els.largeFilesList.hidden = false;
  for (const file of visible) {
    const row = document.createElement('li');
    row.className = 'large-file-row';
    row.dataset.path = String(file.path || '');
    row.dataset.area = largeFileArea(file);
    const copy = document.createElement('div');
    copy.className = 'large-file-copy';
    const name = document.createElement('strong');
    name.textContent = String(file.name || file.path || 'file');
    name.title = String(file.path || '');
    const meta = document.createElement('small');
    meta.textContent = `${formatBytes(file.size)} · ${Number(file.ageDays) || 0} d old`;
    copy.append(name, meta);
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'btn btn-ghost large-file-open';
    open.textContent = 'show in folder';
    open.addEventListener('click', () => {
      if (!api?.showLargeFile) return;
      void Promise.resolve(api.showLargeFile(String(file.path || '')))
        .then(() => showToast('shown in the folder', 'ok'))
        .catch((error) => showToast(error.message, 'error'));
    });
    row.append(copy, open);
    els.largeFilesList.append(row);
  }
}

function downloadLargeFilesCsv() {
  if (!largeFilesState.files.length) {
    showToast('Scan large files first.', 'warn');
    return;
  }
  const view = largeFilesView(largeFilesState.files, largeFilesState.area, largeFilesState.sort);
  if (!view.files.length) {
    showToast('No large files in this view.', 'warn');
    return;
  }
  const now = new Date();
  saveCsv(`ezuryseth-large-files-${now.toISOString().slice(0, 10)}.csv`, largeFilesCsv(view.files));
  showToast('Large file list saved to Downloads.');
}

function renderLargeFiles(result) {
  if (!els.largeFilesList || !els.largeFilesEmpty) return;
  largeFilesState.shown = true;
  largeFilesState.files = Array.isArray(result?.files) ? result.files : [];
  largeFilesState.scanned = Number(result?.scanned) || 0;
  largeFilesState.skipped = Number(result?.skipped) || 0;
  largeFilesState.truncated = Boolean(result?.truncated);
  largeFilesState.area = 'all';
  largeFilesState.sort = 'size';
  if (els.largeFilesNote) {
    const scanned = Number(result?.scanned) || 0;
    const skipped = Number(result?.skipped) || 0;
    const tail = `${largeFilesState.truncated ? ' · time limit reached' : ''}${skipped ? ` · ${skipped} skipped` : ''}`;
    els.largeFilesNote.textContent = `Read-only, never deletes. Scanned ${scanned.toLocaleString('en-US')} entries${tail}.`;
  }
  paintLargeFiles();
}

async function scanLargeFilesUi() {
  if (largeFilesState.busy || !els.largeFilesScan) return;
  if (!api?.scanLargeFiles) {
    showToast('The large file scan is not available in this build.', 'warn');
    return;
  }
  largeFilesState.busy = true;
  els.largeFilesScan.disabled = true;
  els.largeFilesScan.textContent = 'scanning…';
  if (els.largeFilesSave) els.largeFilesSave.disabled = true;
  try {
    const result = unwrap(await api.scanLargeFiles({ skip: scanSkipRules }));
    renderLargeFiles(result || { files: [], scanned: 0 });
  } catch (error) {
    showToast(error.message, 'error');
    largeFilesState.files = [];
    largeFilesState.shown = true;
    paintLargeFiles();
    if (els.largeFilesEmpty) {
      els.largeFilesEmpty.hidden = false;
      els.largeFilesEmpty.textContent = 'the scan could not finish. try again.';
    }
    if (els.largeFilesNote) els.largeFilesNote.textContent = 'Read-only, never deletes. The scan could not finish.';
  } finally {
    largeFilesState.busy = false;
    els.largeFilesScan.disabled = false;
    els.largeFilesScan.textContent = largeFilesState.shown ? 'scan again' : 'scan large files';
  }
}

function wireLargeFiles() {
  if (!els.largeFilesScan) return;
  els.largeFilesScan.addEventListener('click', scanLargeFilesUi);
  els.largeFilesSave?.addEventListener('click', downloadLargeFilesCsv);
  els.largeFilesSort?.addEventListener('change', () => {
    largeFilesState.sort = els.largeFilesSort.value;
    paintLargeFiles();
  });
  els.largeFilesAreas?.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-area]');
    if (!button) return;
    largeFilesState.area = button.dataset.area;
    paintLargeFiles();
    els.largeFilesAreas.querySelector(`button[data-area="${largeFilesState.area}"]`)?.focus();
  });
}

// ---- disk breakdown: read-only bytes by file type, same bounds as large files ----
const BREAKDOWN_LABELS = {
  videos: 'videos',
  images: 'images',
  audio: 'audio',
  documents: 'documents',
  archives: 'archives',
  installers: 'installers',
  other: 'other',
};
const breakdownState = { busy: false, shown: false, result: null, delta: null, previousAt: null };
const BREAKDOWN_STORE_KEY = 'ezuryseth.breakdown.last';

function readLastBreakdown() {
  try {
    const raw = window.localStorage.getItem(BREAKDOWN_STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.categories) || !parsed.at) return null;
    return {
      at: String(parsed.at),
      totalBytes: Math.max(0, Number(parsed.totalBytes) || 0),
      totalFiles: Math.max(0, Number(parsed.totalFiles) || 0),
      categories: parsed.categories
        .filter((row) => row && BREAKDOWN_LABELS[row.category])
        .map((row) => ({ category: row.category, bytes: Math.max(0, Number(row.bytes) || 0), files: Math.max(0, Number(row.files) || 0) })),
    };
  } catch {
    return null;
  }
}

function saveLastBreakdown(result) {
  try {
    const snapshot = {
      at: new Date().toISOString(),
      totalBytes: Math.max(0, Number(result?.totalBytes) || 0),
      totalFiles: Math.max(0, Number(result?.totalFiles) || 0),
      categories: breakdownRows(result).map((row) => ({ category: row.category, bytes: row.bytes, files: row.files })),
    };
    window.localStorage.setItem(BREAKDOWN_STORE_KEY, JSON.stringify(snapshot));
    return snapshot;
  } catch {
    return null;
  }
}

function compareBreakdown(previous, current) {
  const before = {};
  for (const row of Array.isArray(previous?.categories) ? previous.categories : []) {
    before[row.category] = (before[row.category] || 0) + Math.max(0, Number(row?.bytes) || 0);
  }
  const now = {};
  for (const row of Array.isArray(current?.categories) ? current.categories : []) {
    now[row.category] = (now[row.category] || 0) + Math.max(0, Number(row?.bytes) || 0);
  }
  const labels = Object.keys({ ...before, ...now });
  const changes = labels
    .map((category) => ({ category, delta: (now[category] || 0) - (before[category] || 0) }))
    .filter((row) => row.delta !== 0);
  changes.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const prevTotal = Math.max(0, Number(previous?.totalBytes) || Object.values(before).reduce((a, b) => a + b, 0));
  const nextTotal = Math.max(0, Number(current?.totalBytes) || Object.values(now).reduce((a, b) => a + b, 0));
  return { changes, delta: nextTotal - prevTotal };
}

function breakdownDeltaText(previous, comparison) {
  if (!previous) return 'first saved scan · the next scan shows what changed';
  const day = String(previous.at || '').slice(0, 10);
  if (!comparison.changes.length) return `vs last scan (${day}): no change`;
  const parts = comparison.changes.slice(0, 3).map((row) => {
    const sign = row.delta > 0 ? '+' : '-';
    return `${sign}${formatBytes(Math.abs(row.delta))} ${BREAKDOWN_LABELS[row.category] || 'other'}`;
  });
  const rest = comparison.changes.length > 3 ? ` · +${comparison.changes.length - 3} more` : '';
  return `vs last scan (${day}): ${parts.join(' · ')}${rest}`;
}

function paintBreakdownDelta() {
  if (!els.storageBreakdownDelta) return;
  const rows = breakdownRows(breakdownState.result);
  const hasRows = rows.length > 0;
  els.storageBreakdownDelta.hidden = !hasRows;
  if (hasRows) {
    els.storageBreakdownDelta.textContent = breakdownDeltaText(breakdownState.previousAt, breakdownState.delta || { changes: [], delta: 0 });
  }
}

function breakdownRows(result) {
  const categories = Array.isArray(result?.categories) ? result.categories : [];
  const total = Math.max(0, Number(result?.totalBytes) || 0);
  return categories
    .map((row) => {
      const bytes = Math.max(0, Number(row?.bytes) || 0);
      const files = Math.max(0, Number(row?.files) || 0);
      const category = BREAKDOWN_LABELS[row?.category] ? row.category : 'other';
      return { category, files, bytes, share: total > 0 ? Math.round((bytes / total) * 1000) / 10 : 0 };
    })
    .filter((row) => row.files > 0)
    .sort((a, b) => b.bytes - a.bytes || a.category.localeCompare(b.category));
}

function breakdownCsv(result) {
  const cell = (value) => {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const rows = [['category', 'files', 'bytes', 'share_percent']];
  for (const row of breakdownRows(result)) {
    rows.push([row.category, row.files, row.bytes, row.share]);
  }
  const eol = String.fromCharCode(13, 10);
  return `${rows.map((row) => row.map(cell).join(',')).join(eol)}${eol}`;
}

function paintBreakdown() {
  if (!els.storageBreakdownBars || !els.storageBreakdownEmpty) return;
  const result = breakdownState.result;
  const rows = breakdownRows(result);
  const totalFiles = Math.max(0, Number(result?.totalFiles) || 0);
  const totalBytes = Math.max(0, Number(result?.totalBytes) || 0);
  const hasRows = rows.length > 0;
  els.storageBreakdownBars.replaceChildren();
  els.storageBreakdownBars.hidden = !hasRows;
  if (els.storageBreakdownSave) {
    els.storageBreakdownSave.hidden = !hasRows;
    els.storageBreakdownSave.disabled = !hasRows;
  }
  if (els.storageBreakdownCount) {
    els.storageBreakdownCount.hidden = !hasRows;
    if (hasRows) {
      const scanned = Math.max(0, Number(result?.scanned) || 0);
      const skipped = Math.max(0, Number(result?.skipped) || 0);
      const tail = `${result?.truncated ? ' · time limit reached' : ''}${skipped ? ` · ${skipped} skipped` : ''}`;
      els.storageBreakdownCount.textContent = `${totalFiles} ${totalFiles === 1 ? 'file' : 'files'} · ${formatBytes(totalBytes)} · ${rows.length} ${rows.length === 1 ? 'type' : 'types'} · scanned ${scanned.toLocaleString('en-US')} entries${tail}`;
    }
  }
  if (els.storageBreakdownEmpty) {
    els.storageBreakdownEmpty.hidden = !breakdownState.shown || hasRows;
    if (breakdownState.shown && !hasRows) {
      els.storageBreakdownEmpty.textContent = 'no files found in downloads, documents, desktop or temp.';
    }
  }
  paintBreakdownDelta();
  if (!hasRows) return;
  const maxBytes = Math.max(1, ...rows.map((row) => row.bytes));
  for (const row of rows) {
    const line = document.createElement('div');
    line.className = 'breakdown-row';
    line.dataset.category = row.category;
    const label = document.createElement('strong');
    label.textContent = BREAKDOWN_LABELS[row.category] || 'other';
    const track = document.createElement('div');
    track.className = 'breakdown-track';
    const fill = document.createElement('div');
    fill.className = 'breakdown-fill';
    fill.style.setProperty('--share', String(Math.max(0.04, row.bytes / maxBytes)));
    track.append(fill);
    const meta = document.createElement('small');
    meta.textContent = `${formatBytes(row.bytes)} · ${row.share}% · ${row.files} ${row.files === 1 ? 'file' : 'files'}`;
    line.append(label, track, meta);
    els.storageBreakdownBars.append(line);
  }
}

function renderBreakdown(result) {
  breakdownState.result = result || { categories: [], totalFiles: 0, totalBytes: 0, scanned: 0, skipped: 0 };
  breakdownState.shown = true;
  const rows = breakdownRows(breakdownState.result);
  const previous = readLastBreakdown();
  breakdownState.previousAt = previous;
  breakdownState.delta = previous ? compareBreakdown(previous, breakdownState.result) : null;
  if (rows.length) saveLastBreakdown(breakdownState.result);
  if (els.storageBreakdownNote) {
    const scanned = Math.max(0, Number(result?.scanned) || 0);
    const skipped = Math.max(0, Number(result?.skipped) || 0);
    const tail = `${result?.truncated ? ' · time limit reached' : ''}${skipped ? ` · ${skipped} skipped` : ''}`;
    els.storageBreakdownNote.textContent = `Read-only, never deletes. Scanned ${scanned.toLocaleString('en-US')} entries${tail}.`;
  }
  paintBreakdown();
}

function downloadBreakdownCsv() {
  const rows = breakdownRows(breakdownState.result);
  if (!rows.length) {
    showToast('Scan disk breakdown first.', 'warn');
    return;
  }
  const now = new Date();
  saveCsv(`ezuryseth-storage-breakdown-${now.toISOString().slice(0, 10)}.csv`, breakdownCsv(breakdownState.result));
}

async function scanStorageBreakdownUi() {
  if (breakdownState.busy || !els.storageBreakdownScan) return;
  if (!api?.scanStorageBreakdown) {
    showToast('The storage breakdown scan is not available in this build.', 'warn');
    return;
  }
  breakdownState.busy = true;
  els.storageBreakdownScan.disabled = true;
  els.storageBreakdownScan.textContent = 'scanning…';
  if (els.storageBreakdownSave) els.storageBreakdownSave.disabled = true;
  try {
    const result = unwrap(await api.scanStorageBreakdown({ skip: scanSkipRules }));
    renderBreakdown(result || {});
  } catch (error) {
    showToast(error.message, 'error');
    breakdownState.result = null;
    breakdownState.shown = true;
    paintBreakdown();
    if (els.storageBreakdownEmpty) {
      els.storageBreakdownEmpty.hidden = false;
      els.storageBreakdownEmpty.textContent = 'the scan could not finish. try again.';
    }
    if (els.storageBreakdownNote) els.storageBreakdownNote.textContent = 'Read-only, never deletes. The scan could not finish.';
  } finally {
    breakdownState.busy = false;
    els.storageBreakdownScan.disabled = false;
    els.storageBreakdownScan.textContent = breakdownState.shown ? 'scan again' : 'scan breakdown';
  }
}

function wireStorageBreakdown() {
  if (!els.storageBreakdownScan) return;
  els.storageBreakdownScan.addEventListener('click', scanStorageBreakdownUi);
  els.storageBreakdownSave?.addEventListener('click', downloadBreakdownCsv);
}

// ---- duplicate files: read-only size + sha-256 groups, never deletes ----
const duplicatesState = { busy: false, shown: false, result: null };

function duplicatesCsv(result) {
  const cell = (value) => {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const rows = [['group', 'size_bytes', 'copies', 'wasted_bytes', 'file_name', 'file_path']];
  const groups = Array.isArray(result?.groups) ? result.groups : [];
  groups.forEach((group, index) => {
    const files = Array.isArray(group?.files) ? group.files : [];
    for (const file of files) {
      rows.push([
        index + 1,
        Math.max(0, Number(group?.size) || 0),
        files.length,
        Math.max(0, Number(group?.wasted) || 0),
        String(file?.name || 'file'),
        String(file?.path || ''),
      ]);
    }
  });
  const eol = String.fromCharCode(13, 10);
  return `${rows.map((row) => row.map(cell).join(',')).join(eol)}${eol}`;
}

function duplicateGroups(result) {
  const groups = Array.isArray(result?.groups) ? result.groups : [];
  return groups
    .map((group) => {
      const files = (Array.isArray(group?.files) ? group.files : []).filter((file) => file && file.path);
      const size = Math.max(0, Number(group?.size) || 0);
      return { size, wasted: Math.max(0, Number(group?.wasted) || size * Math.max(0, files.length - 1)), files };
    })
    .filter((group) => group.files.length >= 2)
    .sort((a, b) => b.wasted - a.wasted || String(a.files[0].name).localeCompare(String(b.files[0].name)));
}

function paintDuplicates() {
  if (!els.storageDuplicatesList || !els.storageDuplicatesEmpty) return;
  const groups = duplicateGroups(duplicatesState.result);
  const hasGroups = groups.length > 0;
  els.storageDuplicatesList.replaceChildren();
  els.storageDuplicatesList.hidden = !hasGroups;
  if (els.storageDuplicatesSave) {
    els.storageDuplicatesSave.hidden = !hasGroups;
    els.storageDuplicatesSave.disabled = !hasGroups;
  }
  if (els.storageDuplicatesCount) {
    els.storageDuplicatesCount.hidden = !hasGroups;
    if (hasGroups) {
      const result = duplicatesState.result || {};
      const totalWasted = Math.max(0, Number(result.totalWasted) || groups.reduce((total, group) => total + group.wasted, 0));
      const totalGroups = Math.max(groups.length, Number(result.totalGroups) || 0);
      const tail = `${result.truncated ? ' · time or file limit reached' : ''}${Number(result.skipped) ? ` · ${result.skipped} skipped` : ''}`;
      els.storageDuplicatesCount.textContent = `${totalGroups} ${totalGroups === 1 ? 'group' : 'groups'} · ${formatBytes(totalWasted)} wasted · hashed ${Math.max(0, Number(result.hashed) || 0)} files${tail}`;
    }
  }
  if (els.storageDuplicatesEmpty) {
    els.storageDuplicatesEmpty.hidden = !duplicatesState.shown || hasGroups;
    if (duplicatesState.shown && !hasGroups) {
      els.storageDuplicatesEmpty.textContent = 'no duplicate files of 1 MB or more found in downloads, documents, desktop or temp.';
    }
  }
  if (!hasGroups) return;
  for (const group of groups.slice(0, 10)) {
    const row = document.createElement('li');
    row.className = 'large-file-row duplicate-row';
    row.dataset.bytes = String(group.size);
    const copy = document.createElement('div');
    copy.className = 'large-file-copy';
    const title = document.createElement('strong');
    title.textContent = `${formatBytes(group.size)} × ${group.files.length} copies · ${formatBytes(group.wasted)} wasted`;
    const meta = document.createElement('small');
    const names = group.files.slice(0, 3).map((file) => String(file.name || 'file')).join(' · ');
    const more = group.files.length > 3 ? ` · +${group.files.length - 3} more` : '';
    meta.textContent = `${names}${more}`;
    meta.title = group.files.map((file) => String(file.path || '')).join('\n');
    copy.append(title, meta);
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'btn btn-ghost large-file-open';
    open.textContent = 'show in folder';
    open.addEventListener('click', () => {
      if (!api?.showLargeFile) return;
      void Promise.resolve(api.showLargeFile(String(group.files[0].path || '')))
        .then(() => showToast('shown in the folder', 'ok'))
        .catch((error) => showToast(error.message, 'error'));
    });
    row.append(copy, open);
    els.storageDuplicatesList.append(row);
  }
}

function renderDuplicates(result) {
  if (!els.storageDuplicatesList || !els.storageDuplicatesEmpty) return;
  duplicatesState.result = result || { groups: [], totalGroups: 0, totalWasted: 0, scanned: 0, hashed: 0 };
  duplicatesState.shown = true;
  if (els.storageDuplicatesNote) {
    const scanned = Math.max(0, Number(result?.scanned) || 0);
    const skipped = Math.max(0, Number(result?.skipped) || 0);
    const tail = `${result?.truncated ? ' · time or file limit reached' : ''}${skipped ? ` · ${skipped} skipped` : ''}`;
    els.storageDuplicatesNote.textContent = `Read-only, never deletes. Scanned ${scanned.toLocaleString('en-US')} entries${tail}.`;
  }
  paintDuplicates();
}

function downloadDuplicatesCsv() {
  const groups = duplicateGroups(duplicatesState.result);
  if (!groups.length) {
    showToast('Scan duplicates first.', 'warn');
    return;
  }
  const now = new Date();
  saveCsv(`ezuryseth-duplicate-files-${now.toISOString().slice(0, 10)}.csv`, duplicatesCsv(duplicatesState.result));
  showToast('Duplicate list saved to Downloads.');
}

async function scanDuplicatesUi() {
  if (duplicatesState.busy || !els.storageDuplicatesScan) return;
  if (!api?.scanDuplicates) {
    showToast('The duplicate file scan is not available in this build.', 'warn');
    return;
  }
  duplicatesState.busy = true;
  els.storageDuplicatesScan.disabled = true;
  els.storageDuplicatesScan.textContent = 'scanning…';
  if (els.storageDuplicatesSave) els.storageDuplicatesSave.disabled = true;
  try {
    const result = unwrap(await api.scanDuplicates({ skip: scanSkipRules }));
    renderDuplicates(result || { groups: [] });
  } catch (error) {
    showToast(error.message, 'error');
    duplicatesState.result = null;
    duplicatesState.shown = true;
    paintDuplicates();
    if (els.storageDuplicatesEmpty) {
      els.storageDuplicatesEmpty.hidden = false;
      els.storageDuplicatesEmpty.textContent = 'the scan could not finish. try again.';
    }
    if (els.storageDuplicatesNote) els.storageDuplicatesNote.textContent = 'Read-only, never deletes. The scan could not finish.';
  } finally {
    duplicatesState.busy = false;
    els.storageDuplicatesScan.disabled = false;
    els.storageDuplicatesScan.textContent = duplicatesState.shown ? 'scan again' : 'scan duplicates';
  }
}

function wireDuplicates() {
  if (!els.storageDuplicatesScan) return;
  els.storageDuplicatesScan.addEventListener('click', scanDuplicatesUi);
  els.storageDuplicatesSave?.addEventListener('click', downloadDuplicatesCsv);
}


const recycleState = { busy: false, shown: false, confirming: false, result: null };

function recycleItemLabel(count) {
  return `${count} ${count === 1 ? 'item' : 'items'}`;
}

function recycleSummaryLine(model) {
  const count = Math.max(0, Math.round(Number(model && model.count) || 0));
  if (!count) return 'the Recycle Bin is empty.';
  const bytes = Math.max(0, Number(model && model.bytes) || 0);
  const largest = Array.isArray(model && model.largest) && model.largest.length ? model.largest[0] : null;
  const name = largest ? String(largest.name || 'file').slice(0, 36) : '';
  const tail = largest && name ? ` · largest: ${name} (${formatBytes(largest.bytes)})` : '';
  return `${recycleItemLabel(count)} · ${formatBytes(bytes)} in the Recycle Bin${tail}`;
}

function recycleConfirmLine(model) {
  const count = Math.max(0, Math.round(Number(model && model.count) || 0));
  if (!count) return 'the Recycle Bin is empty.';
  return `this permanently deletes ${recycleItemLabel(count)} (${formatBytes(model && model.bytes)}) from the Recycle Bin. it cannot be undone.`;
}

function paintRecycle() {
  const model = recycleState.result;
  const shown = recycleState.shown && Boolean(model);
  const count = model ? Math.max(0, Math.round(Number(model.count) || 0)) : 0;
  if (els.storageRecycleCount) {
    els.storageRecycleCount.hidden = !shown;
    els.storageRecycleCount.classList.toggle('recycle-note-danger', recycleState.confirming);
    if (shown) {
      els.storageRecycleCount.textContent = recycleState.confirming
        ? recycleConfirmLine(model)
        : recycleSummaryLine(model);
    }
  }
  if (els.storageRecycleEmptyBtn) {
    els.storageRecycleEmptyBtn.hidden = !shown || count === 0;
    els.storageRecycleEmptyBtn.disabled = recycleState.busy;
    els.storageRecycleEmptyBtn.textContent = recycleState.busy
      ? 'emptying…'
      : recycleState.confirming
        ? `confirm: delete ${recycleItemLabel(count)}`
        : 'empty recycle bin';
  }
  if (els.storageRecycleCancel) {
    els.storageRecycleCancel.hidden = !recycleState.confirming;
    els.storageRecycleCancel.disabled = recycleState.busy;
  }
  if (els.storageRecycleScan) {
    els.storageRecycleScan.disabled = recycleState.busy;
    els.storageRecycleScan.textContent = recycleState.busy && !recycleState.confirming
      ? 'checking…'
      : recycleState.shown ? 'check again' : 'check recycle bin';
  }
}

function renderRecycle(result) {
  recycleState.result = {
    count: Math.max(0, Math.round(Number(result && result.count) || 0)),
    bytes: Math.max(0, Math.round(Number(result && result.bytes) || 0)),
    largest: Array.isArray(result && result.largest) ? result.largest : [],
  };
  recycleState.shown = true;
  recycleState.confirming = false;
  paintRecycle();
}

async function scanRecycleUi() {
  if (recycleState.busy || !els.storageRecycleScan) return;
  if (!api || !api.measureRecycleBin) {
    showToast('The Recycle Bin check is not available in this build.', 'warn');
    return;
  }
  recycleState.busy = true;
  recycleState.confirming = false;
  paintRecycle();
  try {
    const result = await invoke(api.measureRecycleBin);
    recycleState.busy = false;
    renderRecycle(result || { count: 0, bytes: 0, largest: [] });
    if (els.storageRecycleNote) {
      els.storageRecycleNote.textContent = 'read-only until you confirm. measured from the Windows Recycle Bin.';
    }
  } catch (error) {
    recycleState.busy = false;
    recycleState.result = null;
    recycleState.shown = true;
    recycleState.confirming = false;
    paintRecycle();
    if (els.storageRecycleCount) {
      els.storageRecycleCount.hidden = false;
      els.storageRecycleCount.textContent = 'the Recycle Bin could not be read. try again.';
    }
    showToast(error.message, 'error');
  }
}

async function emptyRecycleUi() {
  const model = recycleState.result;
  if (recycleState.busy || !model || Number(model.count) <= 0) return;
  if (!api || !api.emptyRecycleBin) {
    showToast('Emptying the Recycle Bin is not available in this build.', 'warn');
    return;
  }
  // First click only explains what the second click does.
  if (!recycleState.confirming) {
    recycleState.confirming = true;
    paintRecycle();
    return;
  }
  recycleState.busy = true;
  paintRecycle();
  try {
    const result = await invoke(api.emptyRecycleBin);
    const freed = Math.max(0, Number(result && result.bytes) || Number(model.bytes) || 0);
    recycleState.busy = false;
    recycleState.result = { count: 0, bytes: 0, largest: [] };
    recycleState.shown = true;
    recycleState.confirming = false;
    paintRecycle();
    showToast(result && result.emptied === false ? 'The Recycle Bin was already empty.' : `Recycle Bin emptied · ${formatBytes(freed)} freed`, 'ok');
  } catch (error) {
    recycleState.busy = false;
    recycleState.confirming = false;
    paintRecycle();
    showToast(error.message, 'error');
  }
}

function cancelRecycleUi() {
  if (recycleState.busy) return;
  recycleState.confirming = false;
  paintRecycle();
}

function wireRecycle() {
  if (!els.storageRecycleScan) return;
  els.storageRecycleScan.addEventListener('click', scanRecycleUi);
  els.storageRecycleEmptyBtn?.addEventListener('click', emptyRecycleUi);
  els.storageRecycleCancel?.addEventListener('click', cancelRecycleUi);
}

const STABILITY_IDLE_DETAIL = 'reads unexpected restarts, blue screens and recent system errors from the Windows event log. read-only and off the boot path.';
const BOOT_IDLE_DETAIL = 'reads the last five Windows start times from the event log. read-only and off the boot path.';
const BOOT_IDLE_NOTE = 'the list comes from the Windows boot performance record. a slow start is not always the app list: updates and disks play a part.';
const stabilityState = { busy: false, shown: false, report: null, error: '' };
const bootTimesState = { busy: false, shown: false, report: null, error: '' };

function paintStability() {
  const report = stabilityState.report;
  const shown = stabilityState.shown && Boolean(report);
  if (els.stabilityCard) {
    els.stabilityCard.dataset.state = stabilityState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.stabilityCard.dataset.tone = shown && report.tone === 'warn' ? 'warn' : 'ok';
  }
  if (els.stabilityState) {
    if (stabilityState.busy) els.stabilityState.textContent = 'reading the event log…';
    else if (shown) els.stabilityState.textContent = report.summary || '';
    else if (stabilityState.error) els.stabilityState.textContent = stabilityState.error;
    else els.stabilityState.textContent = 'not read yet';
  }
  if (els.stabilityDetail) {
    if (stabilityState.busy) els.stabilityDetail.textContent = STABILITY_IDLE_DETAIL;
    else if (shown) els.stabilityDetail.textContent = report.detail || '';
    else if (stabilityState.error) els.stabilityDetail.textContent = 'the event log could not be read. nothing was changed.';
    else els.stabilityDetail.textContent = STABILITY_IDLE_DETAIL;
  }
  if (els.stabilityLoad) {
    els.stabilityLoad.disabled = stabilityState.busy;
    els.stabilityLoad.textContent = stabilityState.busy ? 'checking…' : stabilityState.shown ? 'check again' : 'check stability';
  }
  if (els.stabilityCopy) {
    els.stabilityCopy.disabled = stabilityState.busy || !shown || !report.text;
  }
  if (els.stabilityList) {
    const rows = shown && Array.isArray(report.events) ? report.events : [];
    els.stabilityList.replaceChildren();
    els.stabilityList.hidden = rows.length === 0;
    for (const row of rows) {
      const item = document.createElement('li');
      const when = document.createElement('strong');
      when.textContent = row.when || '';
      const label = document.createElement('span');
      label.textContent = row.label || '';
      item.append(when, label);
      els.stabilityList.append(item);
    }
  }
}

async function scanStabilityUi() {
  if (stabilityState.busy || !els.stabilityLoad) return;
  if (!api || typeof api.getStability !== 'function') {
    showToast('The stability check is not available in this build.', 'warn');
    return;
  }
  stabilityState.busy = true;
  stabilityState.error = '';
  paintStability();
  try {
    const report = await invoke(api.getStability);
    stabilityState.busy = false;
    stabilityState.report = report || null;
    stabilityState.shown = true;
    stabilityState.error = '';
    paintStability();
  } catch (error) {
    stabilityState.busy = false;
    stabilityState.report = null;
    stabilityState.shown = true;
    stabilityState.error = 'windows did not return the stability history. try again.';
    paintStability();
    showToast(error.message, 'error');
  }
}

async function copyStabilityUi() {
  const report = stabilityState.report;
  if (!report || !report.text || !api?.copyText) {
    showToast('Check stability first, then copy the summary.', 'warn');
    return;
  }
  try {
    await invoke(api.copyText, report.text);
    showToast('Stability summary copied.');
  } catch {
    showToast('Could not copy the stability summary.', 'error');
  }
}

function wireStability() {
  if (!els.stabilityLoad) return;
  els.stabilityLoad.addEventListener('click', scanStabilityUi);
  els.stabilityCopy?.addEventListener('click', copyStabilityUi);
}

function paintBootTimes() {
  const report = bootTimesState.report;
  const shown = bootTimesState.shown && Boolean(report);
  const summary = shown && report.summary ? report.summary : null;
  const stats = shown && report.stats ? report.stats : null;
  if (els.bootCard) {
    els.bootCard.dataset.state = bootTimesState.busy ? 'loading' : shown ? 'ready' : 'idle';
    els.bootCard.dataset.tone = summary && summary.tone === 'warn' ? 'warn' : 'ok';
  }
  if (els.bootState) {
    if (bootTimesState.busy) els.bootState.textContent = 'reading the boot log…';
    else if (summary) els.bootState.textContent = summary.title || '';
    else if (bootTimesState.error) els.bootState.textContent = bootTimesState.error;
    else els.bootState.textContent = 'not read yet';
  }
  if (els.bootDetail) {
    if (bootTimesState.busy) els.bootDetail.textContent = BOOT_IDLE_DETAIL;
    else if (summary) els.bootDetail.textContent = summary.detail || '';
    else if (bootTimesState.error) els.bootDetail.textContent = 'the boot log could not be read. nothing was changed.';
    else els.bootDetail.textContent = BOOT_IDLE_DETAIL;
  }
  if (els.bootLoad) {
    els.bootLoad.disabled = bootTimesState.busy;
    els.bootLoad.textContent = bootTimesState.busy ? 'checking…' : bootTimesState.shown ? 'check again' : 'check boot times';
  }
  if (els.bootLast) els.bootLast.textContent = stats ? stats.last : '—';
  if (els.bootAverage) els.bootAverage.textContent = stats ? stats.average : '—';
  if (els.bootSlowest) els.bootSlowest.textContent = stats ? stats.slowest : '—';
  if (els.bootFlags) els.bootFlags.textContent = stats ? stats.flags : '—';
  if (els.bootChartMeta) {
    els.bootChartMeta.textContent = shown && Array.isArray(report.boots) && report.boots.length
      ? `${stats.average} average · ${report.boots.length} ${report.boots.length === 1 ? 'boot' : 'boots'}`
      : 'not loaded';
  }
  if (els.bootNote) {
    els.bootNote.textContent = summary && summary.hint ? summary.hint : BOOT_IDLE_NOTE;
  }
  if (els.bootBars) {
    const boots = shown && Array.isArray(report.boots) ? report.boots : [];
    els.bootBars.replaceChildren();
    if (!boots.length) {
      const empty = document.createElement('span');
      empty.className = 'startup-empty';
      empty.textContent = shown ? 'No boot records found yet.' : 'Press check boot times to read the last five starts.';
      els.bootBars.append(empty);
      els.bootBars.setAttribute('aria-label', shown ? 'No boot records found' : 'Windows boot time is not loaded');
      return;
    }
    const chart = [...boots].reverse();
    const max = Math.max(...chart.map((boot) => boot.bootMs), 1);
    for (const boot of chart) {
      const column = document.createElement('span');
      column.className = 'startup-bar';
      const value = document.createElement('b');
      value.textContent = boot.short || '';
      const bar = document.createElement('i');
      bar.style.setProperty('--bar', `${Math.max(6, Math.round((boot.bootMs / max) * 100))}%`);
      bar.setAttribute('aria-hidden', 'true');
      const day = document.createElement('small');
      day.textContent = new Date(boot.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      column.title = `${new Date(boot.at).toLocaleString('en-US')} · ${boot.label || ''}`;
      column.append(value, bar, day);
      els.bootBars.append(column);
    }
    els.bootBars.setAttribute(
      'aria-label',
      `Windows boot time by start: ${chart.map((boot) => boot.label || '').join(', ')}.`
    );
  }
}

async function scanBootTimesUi() {
  if (bootTimesState.busy || !els.bootLoad) return;
  if (!api || typeof api.getBootTimes !== 'function') {
    showToast('The boot time check is not available in this build.', 'warn');
    return;
  }
  bootTimesState.busy = true;
  bootTimesState.error = '';
  paintBootTimes();
  try {
    const report = await invoke(api.getBootTimes);
    bootTimesState.busy = false;
    bootTimesState.report = report || null;
    bootTimesState.shown = true;
    bootTimesState.error = '';
    paintBootTimes();
  } catch (error) {
    bootTimesState.busy = false;
    bootTimesState.report = null;
    bootTimesState.shown = true;
    bootTimesState.error = 'windows did not return the boot history. try again.';
    paintBootTimes();
    showToast(error.message, 'error');
  }
}

function wireBootTimes() {
  if (!els.bootLoad) return;
  els.bootLoad.addEventListener('click', scanBootTimesUi);
}

function syncLivePolling() {
  if (document.visibilityState === 'hidden') stopLivePolling();
  else startLivePolling();
}

document.addEventListener('visibilitychange', syncLivePolling);

function setBootStatus(stateName, text) {
  if (!els.bootStatus) return;
  if (bootHideTimer) {
    clearTimeout(bootHideTimer);
    bootHideTimer = null;
  }
  els.bootStatus.hidden = false;
  els.bootStatus.dataset.state = stateName;
  if (els.bootStatusText) els.bootStatusText.textContent = text;
  if (stateName === 'ready') {
    bootHideTimer = window.setTimeout(() => {
      if (els.bootStatus) els.bootStatus.hidden = true;
    }, 700);
  }
}

function wireSectionNav() {
  const nav = $('#sectionNav');
  if (!nav) return;
  const links = $$('a[data-section-link]', nav);
  if (!links.length) return;
  const items = links
    .map((link) => ({ link, target: document.getElementById(link.dataset.sectionLink) }))
    .filter((item) => item.target);
  if (!items.length) return;
  const visible = (target) => {
    if (target.hidden) return false;
    if (typeof target.getClientRects === 'function' && target.getClientRects().length === 0) return false;
    const style = window.getComputedStyle(target);
    return style.display !== 'none' && style.visibility !== 'hidden';
  };
  const setActive = (id) => {
    for (const { link, target } of items) {
      const active = target.id === id;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  };
  const pick = () => {
    const main = $('#main');
    const top = main ? main.getBoundingClientRect().top : 0;
    let current = null;
    for (const item of items) {
      if (!visible(item.target)) continue;
      if (item.target.getBoundingClientRect().top - top <= 120) current = item;
    }
    if (!current) current = items.find((item) => visible(item.target)) || null;
    if (current) setActive(current.target.id);
  };
  let frame = 0;
  const schedule = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      pick();
    });
  };
  const main = $('#main');
  if (main) main.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  document.addEventListener('ezuryseth:theme', schedule);
  const modeButton = $('#modeToggle');
  if (modeButton) modeButton.addEventListener('click', () => window.setTimeout(schedule, 0));
  for (const { link, target } of items) {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      setActive(target.id);
    });
  }
  pick();
}

function start() {
  cacheElements();
  wireWindowControls();
  wireStaticEvents();
  wireSectionNav();
  renderNextStep();

  if (!api) {
    setBootStatus('error', 'The secure bridge did not load. Close the app and start it again.');
    addLog({ status: 'error', title: 'Critical error', detail: 'The secure Electron bridge is not available.' });
    setLogState('Error', 'error');
    return;
  }

  window.addEventListener('focus', () => {
    startLivePolling();
  });

  if (api.getPrefs && (els.cachePicks || els.tempPick || els.remindDays || els.keepListInput || els.restorePointPick || els.scanSkipInput)) {
    void Promise.resolve(api.getPrefs())
      .then((result) => {
        const prefs = unwrap(result);
        if (prefs && prefs.cachePicks) applyCachePicksUi(prefs.cachePicks);
        if (prefs && typeof prefs.tempPick === 'boolean') applyTempPickUi(prefs.tempPick);
        if (prefs && Object.prototype.hasOwnProperty.call(prefs, 'remindDays')) applyRemindUi(prefs.remindDays);
        if (prefs && Object.prototype.hasOwnProperty.call(prefs, 'keepList')) applyKeepListUi(prefs.keepList);
        if (prefs && Object.prototype.hasOwnProperty.call(prefs, 'scanSkip')) applyScanSkipUi(prefs.scanSkip);
        if (prefs && Object.prototype.hasOwnProperty.call(prefs, 'restorePointPick')) {
          applyRestorePointUi(prefs.restorePointPick === true);
        }
      })
      .catch(() => {});
  }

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
  setBootStatus('ready', 'Interface ready');
  loadCore().then(async () => {
    if (!state.info) {
      setBootStatus('error', 'The app engine did not answer. Close the app and start it again.');
      return;
    }
    recordStartupRun();
    renderStartupBudget();
    // Start the read-only audit after the core read, so its scan cannot delay
    // the first useful values. The score still waits for the audit.
    const auditLoad = loadAudit();
    if (api.onAutoStatus) state.unsubscribeAuto = api.onAutoStatus(applyAutoStatus);
    loadAutoState();
    // The card and the pill read the update state at startup, not only after
    // the Advanced panel opens.
    void loadUpdateState();

    const staticLoad = loadStaticInfo();
    void loadBatteryHealth();
    void loadBuildSignature();
    void loadReleaseHistory();
    void loadStorage();
    void loadHistory();
    void loadGpuInfo();

    startLivePolling();
    if (els.advancedPanel?.open) void loadAdvanced();

    void Promise.allSettled([staticLoad]);
    await auditLoad;
    await loadPerformanceScore({ audit: state.audit });
  }).catch((error) => {
    setBootStatus('error', `The interface could not read the system: ${error.message}`);
  });
}

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !els.doctorPanel || els.doctorPanel.hidden) return;
  closeDoctor();
});

window.addEventListener('beforeunload', () => {
  stopLivePolling();
  clearTimeout(toastTimer);
  if (state.unsubscribeUpdates) state.unsubscribeUpdates();
  if (state.unsubscribeAuto) state.unsubscribeAuto();
});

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

document.addEventListener('DOMContentLoaded', start);
