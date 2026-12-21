'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('fps', {
  getInfo: () => invoke('app:info'),
  getSmokeTweak: () => invoke('smoke:tweak-state'),
  getStaticInfo: () => invoke('system:static'),
  getDeviceInfo: () => invoke('system:device'),
  getBattery: () => invoke('system:battery'),
  getBatteryReport: () => invoke('system:battery-report'),
  getBuildSignature: () => invoke('app:signature'),
  getReleaseHistory: () => invoke('app:release-history'),
  getGpuInfo: () => invoke('system:gpu'),
  getLiveInfo: () => invoke('system:live'),
  getDiskInfo: () => invoke('system:disk'),
  getRebootPending: () => invoke('system:reboot-pending'),
  getPowerPlan: () => invoke('system:power-plan'),
  getSystemFacts: () => invoke('system:facts'),
  getInstalledApps: () => invoke('system:installed-apps'),
  getListeningPorts: () => invoke('system:listening-ports'),
  getPortDetails: (payload) => invoke('system:port-details', payload),
  repairListeners: (payload) => invoke('system:repair-listeners', payload),
  cancelRepair: () => invoke('system:repair-cancel'),
  getWindowsVersion: () => invoke('system:windows-version'),
  getDriveHealth: () => invoke('system:drive-health'),
  getBottleneck: (payload) => invoke('system:bottleneck', payload),
  getSystemAudit: (payload) => invoke('system:audit', payload),
  getTweakAudit: () => invoke('system:tweak-audit'),
  getPerformanceScore: (payload) => invoke('performance:score', payload),
  getRollbackState: () => invoke('system:rollback-state'),
  archiveRollbackSnapshot: () => invoke('system:rollback-archive'),
  restoreWindowsSettings: () => invoke('system:rollback'),
  getStartupApps: () => invoke('startup:list'),
  setStartupApp: (payload) => invoke('startup:set', payload),
  getTaskbarLayout: () => invoke('taskbar:state'),
  backupTaskbarLayout: () => invoke('taskbar:backup'),
  restoreTaskbarLayout: () => invoke('taskbar:restore'),
  getServices: () => invoke('services:state'),
  applyServices: () => invoke('services:apply'),
  restoreServices: () => invoke('services:restore'),
  getProcesses: () => invoke('system:processes'),
  clearShaderCaches: () => invoke('cache:clear-shaders'),
  getPrefs: () => invoke('prefs:get'),
  savePrefs: (prefs) => invoke('prefs:save', prefs),
  exportSettings: () => invoke('settings:export'),
  restoreSettings: () => invoke('settings:restore'),
  getAutoState: () => invoke('auto:state'),
  setAutoEnabled: (enabled) => invoke('auto:set-enabled', enabled === true),
  onAutoStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('auto:status', listener);
    return () => ipcRenderer.removeListener('auto:status', listener);
  },
  optimize: (payload) => invoke('optimize:run', payload),
  optimizeFull: () => invoke('optimize:full'),
  optimizeMemory: () => invoke('memory:optimize'),
  optimizeNetwork: () => invoke('network:optimize'),
  getNetworkAudit: () => invoke('network:audit'),
  applyTcpProfile: () => invoke('network:tcp-apply'),
  restoreTcpProfile: () => invoke('network:tcp-restore'),
  getDnsState: () => invoke('dns:state'),
  benchmarkDns: () => invoke('dns:benchmark'),
  applyDns: (providerId) => invoke('dns:apply', { providerId }),
  restoreDns: () => invoke('dns:restore'),
  getStorageState: () => invoke('storage:state'),
  trimStorage: () => invoke('storage:trim'),
  scanLargeFiles: (options) => invoke('storage:large-files', options),
  scanStorageBreakdown: (options) => invoke('storage:breakdown', options),
  scanDuplicates: (options) => invoke('storage:duplicates', options),
  estimateCleanup: (payload) => invoke('cleanup:estimate', payload),
  showLargeFile: (filePath) => invoke('storage:show-file', { path: filePath }),
  getPowerState: () => invoke('power:state'),
  applyPowerTweaks: () => invoke('power:apply'),
  restorePowerTweaks: () => invoke('power:restore'),
  getPowerThrottlingState: () => invoke('experimental:power-throttling-state'),
  applyPowerThrottling: () => invoke('experimental:power-throttling-apply'),
  restorePowerThrottling: () => invoke('experimental:power-throttling-restore'),
  getUltimatePerformanceState: () => invoke('experimental:ultimate-performance-state'),
  applyUltimatePerformance: () => invoke('experimental:ultimate-performance-apply'),
  restoreUltimatePerformance: () => invoke('experimental:ultimate-performance-restore'),
  measureLatency: () => invoke('network:latency'),
  getHistory: () => invoke('history:list'),
  clearHistory: () => invoke('history:clear'),
  relaunchAsAdmin: () => invoke('app:relaunch-admin'),
  getUpdateState: () => invoke('updates:state'),
  checkForUpdates: () => invoke('updates:check'),
  downloadUpdate: () => invoke('updates:download'),
  installUpdate: () => invoke('updates:install'),
  onUpdateStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('updates:status', listener);
    return () => ipcRenderer.removeListener('updates:status', listener);
  },
  copyText: (text) => invoke('clipboard:write', text),
  openLocalUrl: (url) => invoke('shell:open-local-url', url),
  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
    onState: (callback) => {
      const listener = (_event, state) => callback(state);
      ipcRenderer.on('window:state', listener);
      return () => ipcRenderer.removeListener('window:state', listener);
    },
  },
});
