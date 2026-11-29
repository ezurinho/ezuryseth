'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { DEFAULT_TWEAKS, REMOVED_TWEAKS, REGISTRY_TWEAKS } = require('../src/system-tweaks');
const { PURPOSE_ORDER, VERDICT_ORDER, getTweakAudit } = require('../src/tweak-audit');

test('la vista Audit clasifica exactamente los 70 tweaks del pase por defecto', () => {
  const audit = getTweakAudit();
  assert.equal(audit.total, 70);
  assert.equal(audit.items.length, 70);
  assert.deepEqual(
    audit.items.map((item) => item.id),
    DEFAULT_TWEAKS.map((tweak) => tweak.id)
  );
  assert.deepEqual(audit.counts, { DF: 31, RC: 20, CU: 19, SO: 0, SD: 0 });
  assert.equal(
    Object.values(audit.counts).reduce((total, count) => total + count, 0),
    audit.total
  );
});

test('en Windows 10 la auditoría muestra 61 valores y omite los 9 exclusivos de Windows 11', () => {
  const audit = getTweakAudit({ windowsBuild: 19045 });
  assert.equal(audit.total, 61);
  assert.equal(audit.allTotal, 70);
  assert.deepEqual(audit.counts, { DF: 25, RC: 20, CU: 16, SO: 0, SD: 0 });
  assert.deepEqual(audit.purposeCounts, { performance: 11, privacy: 30, ui: 20 });
  const ids = audit.items.map((item) => item.id);
  for (const id of [
    'start-recommendations',
    'widgets',
    'chat-taskbar',
    'click-to-do',
    'copilot-policy',
    'copilot-button',
    'recall',
    'recall-policy',
    'recall-snapshots',
  ]) {
    assert.equal(ids.includes(id), false, `${id} should be Windows 11-only`);
  }
  assert.equal(audit.windowsName, 'Windows 10');
});

test('los grupos son disjuntos y llevan su etiqueta y descripción', () => {
  const audit = getTweakAudit();
  assert.deepEqual(audit.groups.map((group) => group.id), VERDICT_ORDER);
  for (const group of audit.groups) {
    assert.ok(group.label);
    assert.ok(group.short);
    assert.ok(group.description);
    assert.equal(group.count, audit.items.filter((item) => item.verdict === group.id).length);
  }
});

test('separa los 70 tweaks en Performance, Privacy y UI/UX', () => {
  const audit = getTweakAudit();
  assert.deepEqual(audit.purposes.map((purpose) => purpose.id), PURPOSE_ORDER);
  assert.deepEqual(audit.purposeCounts, { performance: 11, privacy: 36, ui: 23 });
  assert.equal(
    Object.values(audit.purposeCounts).reduce((total, count) => total + count, 0),
    audit.total
  );

  for (const purpose of audit.purposes) {
    assert.ok(purpose.label);
    assert.ok(purpose.description);
    assert.equal(
      purpose.count,
      audit.items.filter((item) => item.purpose === purpose.id).length
    );
    assert.deepEqual(Object.keys(purpose.verdictCounts), VERDICT_ORDER);
    assert.equal(
      Object.values(purpose.verdictCounts).reduce((total, count) => total + count, 0),
      purpose.count
    );
  }

  const byId = new Map(audit.items.map((item) => [item.id, item]));
  assert.equal(byId.get('game-mode').purpose, 'performance');
  assert.equal(byId.get('start-recommendations').purpose, 'privacy');
  assert.equal(byId.get('widgets').purpose, 'ui');
  assert.equal(byId.get('advertising-id').purpose, 'privacy');
  assert.equal(byId.get('mouse-acceleration').purpose, 'ui');
  assert.equal(byId.get('no-auto-restart').purpose, 'ui');
  assert.equal(byId.get('network-throttling').purpose, 'performance');
  assert.equal(byId.get('ntfs-last-access').purpose, 'performance');
  assert.equal(byId.get('background-apps-policy').purpose, 'performance');
  assert.deepEqual(
    audit.purposes.find((purpose) => purpose.id === 'performance').verdictCounts,
    { DF: 2, RC: 9, CU: 0, SO: 0, SD: 0 }
  );
});

test('el pase por defecto excluye los 18 valores no defendibles', () => {
  assert.equal(DEFAULT_TWEAKS.length, 70);
  assert.equal(REMOVED_TWEAKS.length, 18);
  assert.equal(REGISTRY_TWEAKS.length, 88);

  const removedIds = new Set(REMOVED_TWEAKS.map((tweak) => tweak.id));
  assert.deepEqual(
    [...removedIds].sort(),
    [
      'activity-feed-policy',
      'activity-history',
      'activity-publish-policy',
      'activity-upload',
      'activity-upload-policy',
      'error-reporting',
      'feature-management',
      'feedback-requests',
      'games-gpu-priority',
      'games-priority',
      'power-throttling',
      'preinstalled-ever',
      'remote-assistance',
      'settings-suggestions',
      'settings-tips',
      'telemetry',
      'welcome-tips',
      'windows-tips',
    ]
  );
  assert.equal(
    DEFAULT_TWEAKS.some((tweak) => removedIds.has(tweak.id)),
    false,
    'a removed tweak is still in the default pass'
  );
  assert.equal(
    getTweakAudit().items.some((item) => removedIds.has(item.id)),
    false,
    'a removed tweak is still in the Audit view'
  );
});

test('la vista conserva el valor real y separa los ajustes que requieren administrador', () => {
  const audit = getTweakAudit();
  const startRecommendations = audit.items.find((item) => item.id === 'start-recommendations');
  assert.equal(startRecommendations.verdict, 'DF');
  assert.equal(startRecommendations.name, 'Start_IrisRecommendations');
  assert.equal(startRecommendations.data, '0');

  const widgets = audit.items.find((item) => item.id === 'widgets');
  assert.equal(widgets.verdict, 'CU');
  assert.equal(widgets.name, 'TaskbarDa');
  assert.equal(widgets.data, '0');

  const windowed = audit.items.find((item) => item.id === 'windowed-optimizations');
  assert.equal(windowed.data, 'SwapEffectUpgradeEnable=1;VRROptimizeEnable=1;');

  const gameMode = audit.items.find((item) => item.id === 'game-mode');
  assert.equal(gameMode.label, 'Game Mode');
  assert.equal(gameMode.name, 'AutoGameModeEnabled');
  assert.equal(gameMode.data, '1');
  assert.equal(gameMode.requiresAdmin, false);
  assert.equal(audit.items.filter((item) => item.requiresAdmin).length, 18);

  const gameDvrPolicy = audit.items.find((item) => item.id === 'game-dvr-policy');
  assert.equal(gameDvrPolicy.name, 'AllowGameDVR');
  assert.equal(gameDvrPolicy.data, '0');
  assert.equal(gameDvrPolicy.requiresAdmin, true);

  const copilot = audit.items.find((item) => item.id === 'copilot-policy');
  assert.equal(copilot.name, 'TurnOffWindowsCopilot');
  assert.equal(copilot.data, '1');
  assert.equal(copilot.windows11Only, true);

  const clickToDo = audit.items.find((item) => item.id === 'click-to-do');
  assert.equal(clickToDo.name, 'DisableClickToDo');
  assert.equal(clickToDo.data, '1');
  assert.equal(clickToDo.windows11Only, true);

  const recall = audit.items.find((item) => item.id === 'recall-policy');
  assert.equal(recall.key, 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsAI');
  assert.equal(recall.name, 'DisableAIDataAnalysis');
  assert.equal(recall.requiresAdmin, true);

  const bingSearch = audit.items.find((item) => item.id === 'bing-search');
  assert.equal(bingSearch.name, 'DisableSearchBoxSuggestions');
  assert.equal(bingSearch.data, '1');

  const minAnimate = audit.items.find((item) => item.id === 'min-animate');
  assert.equal(minAnimate.name, 'MinAnimate');
  assert.equal(minAnimate.type, 'REG_SZ');
  assert.equal(minAnimate.data, '0');

  const networkThrottling = audit.items.find((item) => item.id === 'network-throttling');
  assert.equal(networkThrottling.name, 'NetworkThrottlingIndex');
  assert.equal(networkThrottling.data, '4294967295');
  assert.equal(networkThrottling.requiresAdmin, true);

  const ntfsLastAccess = audit.items.find((item) => item.id === 'ntfs-last-access');
  assert.equal(ntfsLastAccess.name, 'NtfsDisableLastAccessUpdate');
  assert.equal(ntfsLastAccess.data, '1');
  assert.equal(ntfsLastAccess.requiresAdmin, true);

  const backgroundApps = audit.items.find((item) => item.id === 'background-apps-policy');
  assert.equal(backgroundApps.name, 'LetAppsRunInBackground');
  assert.equal(backgroundApps.data, '0');
  assert.equal(backgroundApps.requiresAdmin, true);
  assert.equal(backgroundApps.purpose, 'performance');
});

test('añade privacidad y limpieza de la interfaz con valores documentados', () => {
  const audit = getTweakAudit();
  const expected = {
    'recent-docs': ['Start_TrackDocs', '0', 'privacy', 'DF', false],
    'ink-collection': ['RestrictImplicitInkCollection', '1', 'privacy', 'DF', false],
    'online-speech': ['HasAccepted', '0', 'privacy', 'DF', false],
    'spotlight-policy': ['DisableWindowsSpotlightFeatures', '1', 'privacy', 'DF', false],
    'cloud-content': ['DisableCloudOptimizedContent', '1', 'privacy', 'DF', true],
    'task-view-button': ['ShowTaskViewButton', '0', 'ui', 'CU', false],
    'chat-taskbar': ['TaskbarMn', '0', 'ui', 'CU', false],
    'taskbar-search-icon': ['SearchboxTaskbarMode', '1', 'ui', 'CU', false],
    'file-extensions': ['HideFileExt', '0', 'ui', 'CU', false],
  };
  for (const [id, [name, data, purpose, verdict, requiresAdmin]] of Object.entries(expected)) {
    const item = audit.items.find((entry) => entry.id === id);
    assert.ok(item, `${id} is missing from the audit`);
    assert.equal(item.name, name);
    assert.equal(item.data, data);
    assert.equal(item.purpose, purpose);
    assert.equal(item.verdict, verdict);
    assert.equal(item.requiresAdmin, requiresAdmin);
  }
  assert.equal(audit.items.find((item) => item.id === 'chat-taskbar').windows11Only, true);
});

test('añade dos preferencias de UI y una política de red reversibles', () => {
  const audit = getTweakAudit();
  const taskbar = audit.items.find((item) => item.id === 'taskbar-animations');
  assert.equal(taskbar.label, 'Taskbar animations');
  assert.equal(taskbar.name, 'TaskbarAnimations');
  assert.equal(taskbar.data, '0');
  assert.equal(taskbar.verdict, 'CU');
  assert.equal(taskbar.purpose, 'ui');
  assert.equal(taskbar.requiresAdmin, false);

  const aero = audit.items.find((item) => item.id === 'aero-shake');
  assert.equal(aero.name, 'DisableAeroShake');
  assert.equal(aero.data, '1');
  assert.equal(aero.verdict, 'CU');
  assert.equal(aero.purpose, 'ui');

  const delivery = audit.items.find((item) => item.id === 'delivery-optimization');
  assert.equal(delivery.name, 'DODownloadMode');
  assert.equal(delivery.data, '0');
  assert.equal(delivery.verdict, 'RC');
  assert.equal(delivery.purpose, 'privacy');
  assert.equal(delivery.requiresAdmin, true);
});
