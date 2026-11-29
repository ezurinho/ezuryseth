'use strict';

const { DEFAULT_TWEAKS } = require('./system-tweaks');
const { isTweakAvailable, windowsNameForBuild } = require('./device-profile');

const VERDICT_ORDER = Object.freeze(['DF', 'RC', 'CU', 'SO', 'SD']);

const GROUP_META = Object.freeze({
  DF: Object.freeze({
    label: 'Documented',
    short: 'Documented',
    description: 'Microsoft documents the setting or mechanism. It does not mean a specific performance gain.',
  }),
  RC: Object.freeze({
    label: 'Conditional',
    short: 'Conditional',
    description: 'The mechanism exists, but its effect depends on the app, edition, hardware or another setting.',
  }),
  CU: Object.freeze({
    label: 'Cosmetic / UX',
    short: 'Cosmetic',
    description: 'Changes the interface, menus or notifications. It is not a performance optimization.',
  }),
  SO: Object.freeze({
    label: 'No effect / legacy',
    short: 'No effect',
    description: 'Ignored, retired or duplicated. It should not be sold as a performance tweak.',
  }),
  SD: Object.freeze({
    label: 'No official docs',
    short: 'No docs',
    description: 'No sufficient official Microsoft documentation. It is not presented as proven.',
  }),
});

const VERDICT_IDS = Object.freeze({
  DF: Object.freeze([
    'game-mode',
    'start-recommendations',
    'mouse-acceleration',
    'mouse-threshold-1',
    'mouse-threshold-2',
    'advertising-id',
    'tailored-experiences',
    'search-cloud-msa',
    'search-cloud-aad',
    'search-history',
    'search-highlights',
    'app-launch-tracking',
    'recent-docs',
    'language-access',
    'input-collection',
    'ink-collection',
    'online-speech',
    'contacts-harvest',
    'tailored-policy',
    'consumer-features-policy',
    'error-reporting-policy',
    'remote-assistance-policy',
    'spotlight-policy',
    'cloud-content',
    'game-dvr-policy',
    'bing-search',
    'copilot-policy',
    'click-to-do',
    'recall',
    'recall-policy',
    'recall-snapshots',
  ]),
  RC: Object.freeze([
    'game-dvr',
    'app-capture',
    'windowed-optimizations',
    'win32-priority',
    'system-responsiveness',
    'games-scheduling',
    'suggested-apps',
    'preinstalled-apps',
    'start-suggestions',
    'tips-suggestions',
    'content-delivery',
    'subscribed-content',
    'oem-apps',
    'telemetry-policy',
    'wifi-sense-policy',
    'no-auto-restart',
    'network-throttling',
    'ntfs-last-access',
    'background-apps-policy',
    'delivery-optimization',
  ]),
  CU: Object.freeze([
    'visual-effects',
    'transparency',
    'game-bar-tips',
    'widgets',
    'task-view-button',
    'chat-taskbar',
    'taskbar-search-icon',
    'file-extensions',
    'startup-delay',
    'menu-delay',
    'lock-screen-suggestions',
    'welcome-experience',
    'sync-provider-notifications',
    'account-notifications',
    'startup-app-notifications',
    'taskbar-animations',
    'aero-shake',
    'min-animate',
    'copilot-button',
  ]),
  // Removed values are not shown in the active audit. The historical docs
  // keep their evidence labels and REGISTRY_TWEAKS keeps them for rollback.
  SO: Object.freeze([]),
  SD: Object.freeze([]),
});

const PURPOSE_ORDER = Object.freeze(['performance', 'privacy', 'ui']);

const PURPOSE_META = Object.freeze({
  performance: Object.freeze({
    label: 'Performance',
    description:
      'Targets a scheduling, power or capture mechanism. Verdict badges show what is documented; none promises a specific performance gain.',
  }),
  privacy: Object.freeze({
    label: 'Privacy',
    description:
      'Reduces data collection, advertising, suggestions, search, activity or peer-to-peer update uploads. It protects privacy, not system performance.',
  }),
  ui: Object.freeze({
    label: 'UI/UX',
    description:
      'Changes visual effects, pointer input, menus, notifications or update prompts. Preferences, not performance gains.',
  }),
});

const PURPOSE_IDS = Object.freeze({
  performance: Object.freeze([
    'game-dvr',
    'app-capture',
    'game-mode',
    'windowed-optimizations',
    'win32-priority',
    'system-responsiveness',
    'games-scheduling',
    'network-throttling',
    'ntfs-last-access',
    'background-apps-policy',
    'game-dvr-policy',
  ]),
  privacy: Object.freeze([
    'advertising-id',
    'suggested-apps',
    'preinstalled-apps',
    'start-suggestions',
    'start-recommendations',
    'tips-suggestions',
    'tailored-experiences',
    'content-delivery',
    'subscribed-content',
    'oem-apps',
    'search-cloud-msa',
    'search-cloud-aad',
    'search-history',
    'search-highlights',
    'app-launch-tracking',
    'recent-docs',
    'language-access',
    'input-collection',
    'ink-collection',
    'online-speech',
    'contacts-harvest',
    'telemetry-policy',
    'tailored-policy',
    'consumer-features-policy',
    'error-reporting-policy',
    'remote-assistance-policy',
    'wifi-sense-policy',
    'delivery-optimization',
    'spotlight-policy',
    'cloud-content',
    'bing-search',
    'copilot-policy',
    'click-to-do',
    'recall',
    'recall-policy',
    'recall-snapshots',
  ]),
  ui: Object.freeze([
    'visual-effects',
    'transparency',
    'lock-screen-suggestions',
    'welcome-experience',
    'sync-provider-notifications',
    'mouse-acceleration',
    'mouse-threshold-1',
    'mouse-threshold-2',
    'game-bar-tips',
    'widgets',
    'task-view-button',
    'chat-taskbar',
    'taskbar-search-icon',
    'file-extensions',
    'startup-delay',
    'menu-delay',
    'account-notifications',
    'startup-app-notifications',
    'no-auto-restart',
    'taskbar-animations',
    'aero-shake',
    'min-animate',
    'copilot-button',
  ]),
});

const CLASSIFICATION = new Map();
for (const verdict of VERDICT_ORDER) {
  for (const id of VERDICT_IDS[verdict]) {
    if (CLASSIFICATION.has(id)) {
      throw new Error(`Duplicate tweak audit classification for ${id}.`);
    }
    CLASSIFICATION.set(id, verdict);
  }
}

const PURPOSE_CLASSIFICATION = new Map();
for (const purpose of PURPOSE_ORDER) {
  for (const id of PURPOSE_IDS[purpose]) {
    if (PURPOSE_CLASSIFICATION.has(id)) {
      throw new Error(`Duplicate tweak audit purpose for ${id}.`);
    }
    PURPOSE_CLASSIFICATION.set(id, purpose);
  }
}

function buildTweakAudit({ windowsBuild = null } = {}) {
  const allSourceIds = new Set(DEFAULT_TWEAKS.map((tweak) => tweak.id));
  if (allSourceIds.size !== DEFAULT_TWEAKS.length) {
    throw new Error('DEFAULT_TWEAKS contains duplicate IDs.');
  }
  if (CLASSIFICATION.size !== DEFAULT_TWEAKS.length) {
    throw new Error(
      `Tweak audit has ${CLASSIFICATION.size} classifications for ${DEFAULT_TWEAKS.length} values.`
    );
  }
  if (PURPOSE_CLASSIFICATION.size !== DEFAULT_TWEAKS.length) {
    throw new Error(
      `Tweak audit has ${PURPOSE_CLASSIFICATION.size} purposes for ${DEFAULT_TWEAKS.length} values.`
    );
  }
  for (const id of CLASSIFICATION.keys()) {
    if (!allSourceIds.has(id)) throw new Error(`Unknown tweak audit ID: ${id}.`);
  }
  for (const id of PURPOSE_CLASSIFICATION.keys()) {
    if (!allSourceIds.has(id)) throw new Error(`Unknown tweak audit purpose ID: ${id}.`);
  }

  const activeTweaks = DEFAULT_TWEAKS.filter((tweak) => isTweakAvailable(tweak, windowsBuild));
  const skippedForOs = DEFAULT_TWEAKS.filter((tweak) => !isTweakAvailable(tweak, windowsBuild));

  const counts = Object.fromEntries(VERDICT_ORDER.map((verdict) => [verdict, 0]));
  const purposeCounts = Object.fromEntries(PURPOSE_ORDER.map((purpose) => [purpose, 0]));
  const purposeVerdictCounts = Object.fromEntries(
    PURPOSE_ORDER.map((purpose) => [
      purpose,
      Object.fromEntries(VERDICT_ORDER.map((verdict) => [verdict, 0])),
    ])
  );

  const items = activeTweaks.map((tweak) => {
    const verdict = CLASSIFICATION.get(tweak.id);
    const purpose = PURPOSE_CLASSIFICATION.get(tweak.id);
    if (!verdict) throw new Error(`Missing tweak audit classification for ${tweak.id}.`);
    if (!purpose) throw new Error(`Missing tweak audit purpose for ${tweak.id}.`);
    counts[verdict] += 1;
    purposeCounts[purpose] += 1;
    purposeVerdictCounts[purpose][verdict] += 1;
    return Object.freeze({
      id: tweak.id,
      label: tweak.label,
      verdict,
      verdictLabel: GROUP_META[verdict].short,
      purpose,
      purposeLabel: PURPOSE_META[purpose].label,
      key: tweak.key,
      name: tweak.name,
      type: tweak.type,
      data: tweak.data,
      requiresAdmin: tweak.requiresAdmin === true,
      windows11Only: tweak.windows11Only === true,
    });
  });

  return Object.freeze({
    total: items.length,
    allTotal: DEFAULT_TWEAKS.length,
    windowsBuild,
    windowsName: windowsNameForBuild(windowsBuild),
    skippedForOs: Object.freeze(
      skippedForOs.map((tweak) => Object.freeze({ id: tweak.id, label: tweak.label }))
    ),
    counts: Object.freeze(counts),
    groups: Object.freeze(
      VERDICT_ORDER.map((verdict) =>
        Object.freeze({
          id: verdict,
          ...GROUP_META[verdict],
          count: counts[verdict],
        })
      )
    ),
    purposeCounts: Object.freeze(purposeCounts),
    purposes: Object.freeze(
      PURPOSE_ORDER.map((purpose) =>
        Object.freeze({
          id: purpose,
          ...PURPOSE_META[purpose],
          count: purposeCounts[purpose],
          verdictCounts: Object.freeze(purposeVerdictCounts[purpose]),
        })
      )
    ),
    items: Object.freeze(items),
  });
}

const auditCache = new Map();

function getTweakAudit({ windowsBuild = null } = {}) {
  const key = windowsBuild === null || windowsBuild === undefined ? 'all' : String(windowsBuild);
  if (!auditCache.has(key)) auditCache.set(key, buildTweakAudit({ windowsBuild }));
  return auditCache.get(key);
}

module.exports = {
  GROUP_META,
  PURPOSE_IDS,
  PURPOSE_META,
  PURPOSE_ORDER,
  VERDICT_IDS,
  VERDICT_ORDER,
  buildTweakAudit,
  getTweakAudit,
};
