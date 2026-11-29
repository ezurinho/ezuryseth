'use strict';

const { execFile } = require('node:child_process');
const { isTweakAvailable, windowsNameForBuild } = require('./device-profile');

const HIGH_PERFORMANCE_GUID = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
const SKIP_ENV = 'FPSBOOSTER_SKIP_SYSTEM_TWEAKS';
const DIRECTX_GLOBAL_KEY = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';
const DIRECTX_GLOBAL_NAME = 'DirectXUserGlobalSettings';
const WINDOWED_OPTIMIZATION_PAIRS = Object.freeze([
  'SwapEffectUpgradeEnable=1',
  'VRROptimizeEnable=1',
]);
const WINDOWED_OPTIMIZATION_DATA = `${WINDOWED_OPTIMIZATION_PAIRS.join(';')};`;

const REGISTRY_TWEAKS = Object.freeze([
  {
    id: 'game-dvr',
    label: 'Game DVR',
    key: 'HKCU\\System\\GameConfigStore',
    name: 'GameDVR_Enabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'app-capture',
    label: 'Background capture',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR',
    name: 'AppCaptureEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'game-dvr-policy',
    label: 'Game DVR policy',
    key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\GameConfigStore',
    name: 'AllowGameDVR',
    type: 'REG_DWORD',
    data: '0',
    requiresAdmin: true,
  },
  {
    id: 'game-mode',
    label: 'Game Mode',
    key: 'HKCU\\Software\\Microsoft\\GameBar',
    name: 'AutoGameModeEnabled',
    type: 'REG_DWORD',
    data: '1',
  },
  {
    id: 'visual-effects',
    label: 'Visual effects',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VisualEffects',
    name: 'VisualFXSetting',
    type: 'REG_DWORD',
    data: '2',
  },
  {
    id: 'min-animate',
    label: 'Window animations',
    key: 'HKCU\\Control Panel\\Desktop\\WindowMetrics',
    name: 'MinAnimate',
    type: 'REG_SZ',
    data: '0',
  },
  {
    id: 'transparency',
    label: 'Transparency',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize',
    name: 'EnableTransparency',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'telemetry',
    label: 'Telemetry',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\DataCollection',
    name: 'AllowTelemetry',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'error-reporting',
    label: 'Error reporting',
    key: 'HKCU\\Software\\Microsoft\\Windows\\Windows Error Reporting',
    name: 'Disabled',
    type: 'REG_DWORD',
    data: '1',
  },
  {
    id: 'remote-assistance',
    label: 'Remote assistance',
    key: 'HKCU\\Software\\Microsoft\\Remote Assistance',
    name: 'fAllowToGetHelp',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'advertising-id',
    label: 'Advertising ID',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo',
    name: 'Enabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'feedback-requests',
    label: 'Feedback requests',
    key: 'HKCU\\Software\\Microsoft\\Siuf\\Rules',
    name: 'NumberOfSIUFInPeriod',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'suggested-apps',
    label: 'Suggested app installs',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    name: 'SilentInstalledAppsEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'preinstalled-apps',
    label: 'Preinstalled app suggestions',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    name: 'PreInstalledAppsEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'start-suggestions',
    label: 'Start menu suggestions',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    name: 'SystemPaneSuggestionsEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'start-recommendations',
    label: 'Start recommendations',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced',
    name: 'Start_IrisRecommendations',
    type: 'REG_DWORD',
    data: '0',
    windows11Only: true,
  },
  {
    id: 'tips-suggestions',
    label: 'Windows tips',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    name: 'SoftLandingEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'lock-screen-suggestions',
    label: 'Lock screen suggestions',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    name: 'RotatingLockScreenOverlayEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'welcome-experience',
    label: 'Welcome experience',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\UserProfileEngagement',
    name: 'ScoobeSystemSettingEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'sync-provider-notifications',
    label: 'Sync provider ads',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced',
    name: 'ShowSyncProviderNotifications',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'mouse-acceleration',
    label: 'Mouse acceleration',
    key: 'HKCU\\Control Panel\\Mouse',
    name: 'MouseSpeed',
    type: 'REG_SZ',
    data: '0',
  },
  {
    id: 'mouse-threshold-1',
    label: 'Mouse threshold 1',
    key: 'HKCU\\Control Panel\\Mouse',
    name: 'MouseThreshold1',
    type: 'REG_SZ',
    data: '0',
  },
  {
    id: 'mouse-threshold-2',
    label: 'Mouse threshold 2',
    key: 'HKCU\\Control Panel\\Mouse',
    name: 'MouseThreshold2',
    type: 'REG_SZ',
    data: '0',
  },
  {
    id: 'windowed-optimizations',
    label: 'Windowed game optimizations',
    key: DIRECTX_GLOBAL_KEY,
    name: DIRECTX_GLOBAL_NAME,
    type: 'REG_SZ',
    data: WINDOWED_OPTIMIZATION_DATA,
    merge: 'directx-global-settings',
  },
  {
    id: 'game-bar-tips',
    label: 'Game Bar tips',
    key: 'HKCU\\Software\\Microsoft\\GameBar',
    name: 'ShowStartupPanel',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'widgets',
    label: 'Widgets taskbar button',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced',
    name: 'TaskbarDa',
    type: 'REG_DWORD',
    data: '0',
    windows11Only: true,
  },
  {
    id: 'task-view-button',
    label: 'Task View taskbar button',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced',
    name: 'ShowTaskViewButton',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'chat-taskbar',
    label: 'Chat taskbar button',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced',
    name: 'TaskbarMn',
    type: 'REG_DWORD',
    data: '0',
    windows11Only: true,
  },
  {
    id: 'taskbar-search-icon',
    label: 'Taskbar search mode',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Search',
    name: 'SearchboxTaskbarMode',
    type: 'REG_DWORD',
    data: '1',
  },
  {
    id: 'file-extensions',
    label: 'File name extensions',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced',
    name: 'HideFileExt',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'startup-delay',
    label: 'Startup delay',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Serialize',
    name: 'StartupDelayInMSec',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'menu-delay',
    label: 'Menu delay',
    key: 'HKCU\\Control Panel\\Desktop',
    name: 'MenuShowDelay',
    type: 'REG_SZ',
    data: '0',
  },
  {
    id: 'win32-priority',
    label: 'Foreground CPU priority',
    key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl',
    name: 'Win32PrioritySeparation',
    type: 'REG_DWORD',
    data: '38',
    requiresAdmin: true,
  },
  {
    id: 'system-responsiveness',
    label: 'Multimedia scheduling',
    key: 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile',
    name: 'SystemResponsiveness',
    type: 'REG_DWORD',
    data: '10',
    requiresAdmin: true,
  },
  {
    id: 'games-priority',
    label: 'Game task priority',
    key: 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games',
    name: 'Priority',
    type: 'REG_DWORD',
    data: '6',
    requiresAdmin: true,
  },
  {
    id: 'games-scheduling',
    label: 'Game scheduling category',
    key: 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games',
    name: 'Scheduling Category',
    type: 'REG_SZ',
    data: 'High',
    requiresAdmin: true,
  },
  {
    id: 'games-gpu-priority',
    label: 'Game GPU priority',
    key: 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games',
    name: 'GPU Priority',
    type: 'REG_DWORD',
    data: '8',
    requiresAdmin: true,
  },
  {
    id: 'power-throttling',
    label: 'Power throttling',
    key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling',
    name: 'PowerThrottlingOff',
    type: 'REG_DWORD',
    data: '1',
    requiresAdmin: true,
  },
  {
    id: 'activity-history',
    label: 'Activity history',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Privacy',
    name: 'PublishUserActivities',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'activity-upload',
    label: 'Activity upload',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Privacy',
    name: 'UploadUserActivities',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'tailored-experiences',
    label: 'Tailored experiences',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Privacy',
    name: 'TailoredExperiencesWithDiagnosticDataEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'content-delivery',
    label: 'Content delivery',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    name: 'ContentDeliveryAllowed',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'subscribed-content',
    label: 'Suggested content',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    name: 'SubscribedContentEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'feature-management',
    label: 'Feature suggestions',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    name: 'FeatureManagementEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'oem-apps',
    label: 'OEM app suggestions',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    name: 'OemPreInstalledAppsEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'preinstalled-ever',
    label: 'Preinstalled app offers',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    name: 'PreInstalledAppsEverEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'search-cloud-msa',
    label: 'Microsoft account cloud search',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Search',
    name: 'IsMSACloudSearchEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'search-cloud-aad',
    label: 'Work account cloud search',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Search',
    name: 'IsAADCloudSearchEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'search-history',
    label: 'Search history',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Search',
    name: 'IsDeviceSearchHistoryEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'bing-search',
    label: 'Bing web results in Start',
    key: 'HKCU\\Software\\Policies\\Microsoft\\Windows\\Explorer',
    name: 'DisableSearchBoxSuggestions',
    type: 'REG_DWORD',
    data: '1',
  },
  {
    id: 'copilot-policy',
    label: 'Windows Copilot',
    key: 'HKCU\\Software\\Policies\\Microsoft\\Windows\\WindowsCopilot',
    name: 'TurnOffWindowsCopilot',
    type: 'REG_DWORD',
    data: '1',
    windows11Only: true,
  },
  {
    id: 'copilot-button',
    label: 'Copilot taskbar button',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced',
    name: 'ShowCopilotButton',
    type: 'REG_DWORD',
    data: '0',
    windows11Only: true,
  },
  {
    id: 'recall',
    label: 'Recall AI analysis',
    key: 'HKCU\\Software\\Policies\\Microsoft\\Windows\\WindowsAI',
    name: 'DisableAIDataAnalysis',
    type: 'REG_DWORD',
    data: '1',
    windows11Only: true,
  },
  {
    id: 'recall-policy',
    label: 'Recall policy',
    key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsAI',
    name: 'DisableAIDataAnalysis',
    type: 'REG_DWORD',
    data: '1',
    requiresAdmin: true,
    windows11Only: true,
  },
  {
    id: 'click-to-do',
    label: 'Click to Do AI analysis',
    key: 'HKCU\\Software\\Policies\\Microsoft\\Windows\\WindowsAI',
    name: 'DisableClickToDo',
    type: 'REG_DWORD',
    data: '1',
    windows11Only: true,
  },
  {
    id: 'recall-snapshots',
    label: 'Recall snapshots',
    key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsAI',
    name: 'TurnOffSavingSnapshots',
    type: 'REG_DWORD',
    data: '1',
    requiresAdmin: true,
    windows11Only: true,
  },
  {
    id: 'search-highlights',
    label: 'Search highlights',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Search',
    name: 'IsDynamicSearchBoxEnabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'app-launch-tracking',
    label: 'App launch tracking',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced',
    name: 'Start_TrackProgs',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'recent-docs',
    label: 'Recent document tracking',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced',
    name: 'Start_TrackDocs',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'language-access',
    label: 'Website language access',
    key: 'HKCU\\Control Panel\\International\\User Profile',
    name: 'HttpAcceptLanguageOptOut',
    type: 'REG_DWORD',
    data: '1',
  },
  {
    id: 'input-collection',
    label: 'Typing data collection',
    key: 'HKCU\\Software\\Microsoft\\InputPersonalization',
    name: 'RestrictImplicitTextCollection',
    type: 'REG_DWORD',
    data: '1',
  },
  {
    id: 'ink-collection',
    label: 'Ink data collection',
    key: 'HKCU\\Software\\Microsoft\\InputPersonalization',
    name: 'RestrictImplicitInkCollection',
    type: 'REG_DWORD',
    data: '1',
  },
  {
    id: 'online-speech',
    label: 'Online speech recognition',
    key: 'HKCU\\Software\\Microsoft\\Speech_OneCore\\Settings\\OnlineSpeechPrivacy',
    name: 'HasAccepted',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'contacts-harvest',
    label: 'Contact data collection',
    key: 'HKCU\\Software\\Microsoft\\InputPersonalization\\TrainedDataStore',
    name: 'HarvestContacts',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'settings-suggestions',
    label: 'Settings suggestions',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    name: 'SubscribedContent-338393Enabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'welcome-tips',
    label: 'Welcome tips',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    name: 'SubscribedContent-353694Enabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'windows-tips',
    label: 'Windows tips content',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    name: 'SubscribedContent-353696Enabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'settings-tips',
    label: 'Settings tips content',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    name: 'SubscribedContent-353698Enabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'account-notifications',
    label: 'Account notifications',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced',
    name: 'EnableAccountNotifications',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'startup-app-notifications',
    label: 'Startup app notifications',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings\\Windows.SystemToast.StartupApp',
    name: 'Enabled',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'telemetry-policy',
    label: 'Telemetry policy',
    key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection',
    name: 'AllowTelemetry',
    type: 'REG_DWORD',
    data: '0',
    requiresAdmin: true,
  },
  {
    id: 'activity-feed-policy',
    label: 'Activity feed policy',
    key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System',
    name: 'EnableActivityFeed',
    type: 'REG_DWORD',
    data: '0',
    requiresAdmin: true,
  },
  {
    id: 'activity-publish-policy',
    label: 'Activity publish policy',
    key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System',
    name: 'PublishUserActivities',
    type: 'REG_DWORD',
    data: '0',
    requiresAdmin: true,
  },
  {
    id: 'activity-upload-policy',
    label: 'Activity upload policy',
    key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System',
    name: 'UploadUserActivities',
    type: 'REG_DWORD',
    data: '0',
    requiresAdmin: true,
  },
  {
    id: 'tailored-policy',
    label: 'Tailored experiences policy',
    key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent',
    name: 'DisableTailoredExperiencesWithDiagnosticData',
    type: 'REG_DWORD',
    data: '1',
    requiresAdmin: true,
  },
  {
    id: 'spotlight-policy',
    label: 'Windows Spotlight features',
    key: 'HKCU\\Software\\Policies\\Microsoft\\Windows\\CloudContent',
    name: 'DisableWindowsSpotlightFeatures',
    type: 'REG_DWORD',
    data: '1',
  },
  {
    id: 'cloud-content',
    label: 'Cloud optimized content',
    key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent',
    name: 'DisableCloudOptimizedContent',
    type: 'REG_DWORD',
    data: '1',
    requiresAdmin: true,
  },
  {
    id: 'consumer-features-policy',
    label: 'Consumer feature suggestions',
    key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent',
    name: 'DisableWindowsConsumerFeatures',
    type: 'REG_DWORD',
    data: '1',
    requiresAdmin: true,
  },
  {
    id: 'error-reporting-policy',
    label: 'Error reporting policy',
    key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\Windows Error Reporting',
    name: 'Disabled',
    type: 'REG_DWORD',
    data: '1',
    requiresAdmin: true,
  },
  {
    id: 'remote-assistance-policy',
    label: 'Remote assistance policy',
    key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Remote Assistance',
    name: 'fAllowToGetHelp',
    type: 'REG_DWORD',
    data: '0',
    requiresAdmin: true,
  },
  {
    id: 'wifi-sense-policy',
    label: 'Wi-Fi Sense hotspot sharing',
    key: 'HKLM\\SOFTWARE\\Microsoft\\WcmSvc\\wifinetworkmanager\\config',
    name: 'AutoConnectAllowedOEM',
    type: 'REG_DWORD',
    data: '0',
    requiresAdmin: true,
  },
  {
    id: 'no-auto-restart',
    label: 'Automatic update restart',
    key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU',
    name: 'NoAutoRebootWithLoggedOnUsers',
    type: 'REG_DWORD',
    data: '1',
    requiresAdmin: true,
  },
  {
    id: 'network-throttling',
    label: 'MMCSS network throttling',
    key: 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile',
    name: 'NetworkThrottlingIndex',
    type: 'REG_DWORD',
    data: '4294967295',
    requiresAdmin: true,
  },
  {
    id: 'ntfs-last-access',
    label: 'NTFS last-access writes',
    key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\FileSystem',
    name: 'NtfsDisableLastAccessUpdate',
    type: 'REG_DWORD',
    data: '1',
    requiresAdmin: true,
  },
  {
    // 0 means the user controls background apps. Force-deny (2) blocked
    // synchronization and notifications, so the general pass must not use it.
    id: 'background-apps-policy',
    label: 'UWP background apps (user control)',
    key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppPrivacy',
    name: 'LetAppsRunInBackground',
    type: 'REG_DWORD',
    data: '0',
    requiresAdmin: true,
  },
  {
    id: 'taskbar-animations',
    label: 'Taskbar animations',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced',
    name: 'TaskbarAnimations',
    type: 'REG_DWORD',
    data: '0',
  },
  {
    id: 'aero-shake',
    label: 'Aero Shake',
    key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced',
    name: 'DisableAeroShake',
    type: 'REG_DWORD',
    data: '1',
  },
  {
    id: 'delivery-optimization',
    label: 'Delivery Optimization peer uploads',
    key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization',
    name: 'DODownloadMode',
    type: 'REG_DWORD',
    data: '0',
    requiresAdmin: true,
  },
]);

// These values are no longer applied by the default pass. They remain in
// REGISTRY_TWEAKS so an older rollback snapshot can still restore them.
// power-throttling remains excluded from the default pass and is exposed only
// through the opt-in Advanced control in src/power-throttling.js.
const REMOVED_TWEAK_IDS = Object.freeze([
  'games-priority',
  'games-gpu-priority',
  'power-throttling',
  'telemetry',
  'error-reporting',
  'remote-assistance',
  'feedback-requests',
  'feature-management',
  'settings-suggestions',
  'welcome-tips',
  'windows-tips',
  'settings-tips',
  'preinstalled-ever',
  'activity-history',
  'activity-upload',
  'activity-feed-policy',
  'activity-publish-policy',
  'activity-upload-policy',
]);

const REMOVED_TWEAK_ID_SET = new Set(REMOVED_TWEAK_IDS);
const DEFAULT_TWEAKS = Object.freeze(
  REGISTRY_TWEAKS.filter((tweak) => !REMOVED_TWEAK_ID_SET.has(tweak.id))
);
const REMOVED_TWEAKS = Object.freeze(
  REGISTRY_TWEAKS.filter((tweak) => REMOVED_TWEAK_ID_SET.has(tweak.id))
);
if (REMOVED_TWEAKS.length !== REMOVED_TWEAK_IDS.length) {
  throw new Error('A removed tweak ID does not exist in REGISTRY_TWEAKS.');
}

function buildRegistryArguments(tweak) {
  return ['add', tweak.key, '/v', tweak.name, '/t', tweak.type, '/d', tweak.data, '/f'];
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseRegistryString(stdout, name) {
  const pattern = new RegExp(`^\\s*${escapeRegExp(name)}\\s+REG_SZ\\s+(.*)$`, 'mi');
  const match = String(stdout || '').match(pattern);
  return match ? match[1].trim() : '';
}

/**
 * DirectXUserGlobalSettings is one semicolon-separated string shared by every
 * DirectX preference. Never replace it: keep pairs such as AutoHDREnable and
 * only force the windowed presentation upgrade on.
 */
function mergeDirectXGlobalSettings(current) {
  const pairs = String(current || '')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => !/^(SwapEffectUpgradeEnable|VRROptimizeEnable)\s*=/i.test(part));
  pairs.push(...WINDOWED_OPTIMIZATION_PAIRS);
  return `${pairs.join(';')};`;
}

async function readRegistryString(tweak, runner) {
  const result = await runner('reg', ['query', tweak.key, '/v', tweak.name]);
  if (!result.ok) return '';
  return parseRegistryString(result.stdout, tweak.name);
}

function runProcess(command, args) {
  return new Promise((resolve) => {
    execFile(command, args, { windowsHide: true, timeout: 12000 }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        code: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
        stdout: String(stdout || ''),
        stderr: String(stderr || '').trim(),
      });
    });
  });
}

function plannedDetail(total, skippedCount, windowsName) {
  const skipNote = skippedCount
    ? ` On ${windowsName}, ${skippedCount} Windows 11-only value${skippedCount === 1 ? '' : 's'} will be skipped.`
    : '';
  return `Simulation: ${total} reversible Windows tweaks and the power plan are ready.${skipNote} Nothing was changed.`;
}

async function applySystemTweaks({
  isAdmin = false,
  dryRun = false,
  skip = process.env[SKIP_ENV] === '1',
  windowsBuild = null,
  deviceProfile = null,
  runner = runProcess,
} = {}) {
  const steps = [];
  const applied = [];
  const requestedBuild = Number(windowsBuild ?? deviceProfile?.windowsBuild);
  const effectiveBuild =
    Number.isInteger(requestedBuild) && requestedBuild > 0 ? requestedBuild : null;
  const windowsName = deviceProfile?.windowsName || windowsNameForBuild(effectiveBuild);
  const availableTweaks = DEFAULT_TWEAKS.filter((tweak) =>
    isTweakAvailable(tweak, effectiveBuild)
  );
  const applicableTweaks = availableTweaks;
  const skippedForOs = DEFAULT_TWEAKS.filter((tweak) => !isTweakAvailable(tweak, effectiveBuild));
  const osNote = skippedForOs.length
    ? ` ${skippedForOs.length} Windows 11-only value${skippedForOs.length === 1 ? '' : 's'} ${skippedForOs.length === 1 ? 'was' : 'were'} skipped on ${windowsName}.`
    : '';

  if (skip || dryRun) {
    steps.push({
      id: 'system',
      status: 'info',
      title: 'Windows tweaks',
      detail: skip
        ? 'System tweaks are disabled for this run.'
        : plannedDetail(applicableTweaks.length, skippedForOs.length, windowsName),
    });
    return {
      steps,
      applied,
      requiresRestart: false,
      simulated: true,
      applicable: applicableTweaks.length,
      skippedForOs: skippedForOs.map((tweak) => tweak.id),
    };
  }

  const failures = [];
  const skippedAdmin = [];
  for (const tweak of applicableTweaks) {
    if (tweak.requiresAdmin && !isAdmin) {
      skippedAdmin.push(tweak.label);
      continue;
    }

    let data = tweak.data;

    if (tweak.merge === 'directx-global-settings') {
      const current = await readRegistryString(tweak, runner);
      data = mergeDirectXGlobalSettings(current);
      if (current && current === data) {
        applied.push(tweak.id);
        continue;
      }
    }

    const result = await runner('reg', buildRegistryArguments({ ...tweak, data }));
    if (result.ok) applied.push(tweak.id);
    else failures.push(tweak.label);
  }

  if (failures.length) {
    steps.push({
      id: 'system',
      status: 'warn',
      title: 'Windows tweaks',
      detail: `${applied.length} of ${applicableTweaks.length} tweaks applied. Failed: ${failures.join(
        ', '
      )}.${osNote}${skippedAdmin.length ? ` ${skippedAdmin.length} system-wide tweaks need administrator rights.` : ''} You can change them in Windows Settings.`,
    });
  } else if (skippedAdmin.length) {
    steps.push({
      id: 'system',
      status: 'info',
      title: 'Windows tweaks',
      detail: `${applied.length} of ${applicableTweaks.length} tweaks applied, including desktop responsiveness, privacy, notifications and update behavior.${osNote} ${skippedAdmin.length} system-wide tweaks need administrator rights; click "Elevate" and optimize again to apply them.`,
    });
  } else {
    steps.push({
      id: 'system',
      status: 'ok',
      title: 'Windows tweaks',
      detail: `${applied.length} Windows tweaks applied on ${windowsName}: foreground scheduling, MMCSS network throttling and NTFS last-access writes, Game DVR and background capture off, Game Mode on, animations, taskbar animations, Aero Shake and transparency reduced, mouse acceleration disabled, Copilot, Recall and Click to Do disabled on supported builds, Bing web results in Start disabled, online speech, ink and recent-document tracking reduced, Windows Spotlight and cloud content limited, windowed DX10/11 presentation and VRR optimizations enabled, Delivery Optimization peer uploads disabled, telemetry policy, UWP background apps left under user control, cloud search and suggested content reduced, and update restarts deferred while you are signed in.${osNote} Sign out for the remaining per-user values, and restart Windows to apply the network-throttling, NTFS, Game DVR policy and Delivery Optimization changes.`,
    });
  }

  const laptopProfile = deviceProfile?.isLaptop === true;
  const unknownProfile = Boolean(deviceProfile) && deviceProfile.isLaptop === null;
  if (laptopProfile || unknownProfile) {
    const active = await runner('powercfg', ['/getactivescheme']);
    const match = active.ok ? String(active.stdout || '').match(/\(([^)]+)\)/) : null;
    const activePlan = match ? match[1].trim() : '';
    const batteryNote =
      deviceProfile?.onBattery === true
        ? ' It is currently on battery.'
        : deviceProfile?.onBattery === false
          ? ' It is currently plugged in.'
          : '';
    steps.push({
      id: 'power',
      status: 'info',
      title: 'Power plan',
      detail: laptopProfile
        ? `Laptop detected.${batteryNote} The current plan${activePlan ? ` (${activePlan})` : ''} was kept to avoid extra heat and battery drain. Choose High performance in Windows settings when plugged in if you prefer it.`
        : `The device type could not be confirmed. The current plan${activePlan ? ` (${activePlan})` : ''} was kept; High performance was not forced.`,
    });
  } else if (!isAdmin) {
    steps.push({
      id: 'power',
      status: 'warn',
      title: 'Power plan',
      detail:
        'The High performance plan requires administrator rights. Click "Elevate" and optimize again to enable it.',
    });
  } else {
    const active = await runner('powercfg', ['/getactivescheme']);
    if (active.ok && active.stdout.toLowerCase().includes(HIGH_PERFORMANCE_GUID)) {
      steps.push({
        id: 'power',
        status: 'info',
        title: 'Power plan',
        detail: 'High performance was already active.',
      });
    } else {
      const changed = await runner('powercfg', ['/setactive', 'SCHEME_MIN']);
      steps.push({
        id: 'power',
        status: changed.ok ? 'ok' : 'warn',
        title: 'Power plan',
        detail: changed.ok
          ? 'High performance plan enabled on this desktop to prevent clock drops.'
          : 'Could not enable the High performance plan. Change it in Windows Settings.',
      });
    }
  }

  return {
    steps,
    applied,
    requiresRestart: false,
    simulated: false,
    applicable: applicableTweaks.length,
    skippedForOs: skippedForOs.map((tweak) => tweak.id),
  };
}

module.exports = {
  DEFAULT_TWEAKS,
  REGISTRY_TWEAKS,
  REMOVED_TWEAK_IDS,
  REMOVED_TWEAKS,
  HIGH_PERFORMANCE_GUID,
  buildRegistryArguments,
  applySystemTweaks,
  mergeDirectXGlobalSettings,
  parseRegistryString,
  runProcess,
};
