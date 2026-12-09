# Tweak audit against Microsoft documentation

> **1.38.0 update:** the current pass applies **70 values on Windows 11** and **61 on Windows 10**; `REGISTRY_TWEAKS` keeps **88** definitions, including the 18 excluded for old rollbacks. The table below keeps the historical audit of the 70 original IDs; the nine new values are listed at the end.

**Audited version:** Ezuryseth 1.23.0; pass trimmed in 1.27.0; `power-throttling` experimental in 1.30.0; two performance values added in 1.31.0; background app policy added in 1.32.0; read-only GPU/CPU indicator added in 1.33.0 with no new registry values; Start, Widgets and VRR recommendations added in 1.34.0; Windows 10/11 detection and the safe laptop policy in 1.35.0; live-safe optimization with a game open in 1.36.0; three reversible preferences/policies added in 1.38.0  
**Date:** 9 November 2026  
**Scope:** the 70 historical values of `REGISTRY_TWEAKS` in `src/system-tweaks.js`. Since 1.38.0 the pass applies **70 on Windows 11 and 61 on Windows 10** from `DEFAULT_TWEAKS`.  
**Nature:** document and mechanism audit. It is not an A/B FPS benchmark.  
**View in the app:** since 1.30.0, **Advanced → Tweak audit** groups the applicable values of the pass into **Performance**, **Privacy** and **UI/UX**, with purpose and evidence filters and the real registry values. On Windows 10 it shows 61 and explains that nine values are Windows 11 only.

## How to read the verdicts

| Code | Meaning |
| --- | --- |
| **DF** | **Documented and functional.** Microsoft documents the mechanism, the policy or the setting. It does not imply that the exact registry value name is documented, nor that it improves FPS. |
| **RC** | **Real but conditional.** The mechanism exists, but it depends on the app, the Windows edition, the hardware or a feature that must be on. |
| **CU** | **Cosmetic / UX.** It changes the interface, startup, menus or notifications. It is not a game performance gain. |
| **SO** | **No effect / obsolete / duplicate.** Microsoft declares it unused, the feature was removed, or the value is a copy that does not control the effective behaviour. Candidate for removal. |
| **SD** | **No official documentation.** It is a community value or one from a specific version; it may work, but there is not enough documentary evidence. It must not be sold as a guaranteed gain. |

**Historical summary of the 70:** 19 DF, 21 RC, 13 CU, 11 SO and 6 SD. Overall: 40 values have a documented or conditional effect; 11 should not stay in the default pass; 13 are visual/interface preferences; 6 have no official documentation. **None has evidence of improving FPS**; the evidence is about mechanism, not game performance. The current pass uses **70 on Windows 11 (31 DF, 20 RC, 19 CU, 0 SO and 0 SD)** and **61 on Windows 10 (25 DF, 20 RC, 16 CU, 0 SO and 0 SD)**; `power-throttling` and **Ultimate Performance** stay out as opt-in experimental controls.

## Default pass and experimental control since 1.38.0

The pass applies the **70** values on Windows 11 and **61** on Windows 10. The 11 IDs in the "Candidates to clean" section, `power-throttling` and the six remaining SD values were removed from `DEFAULT_TWEAKS`: `games-priority`, `games-gpu-priority`, `telemetry`, `error-reporting`, `remote-assistance`, `preinstalled-ever`, `activity-history`, `activity-upload`, `activity-feed-policy`, `activity-publish-policy`, `activity-upload-policy`, `power-throttling`, `feedback-requests`, `feature-management`, `settings-suggestions`, `welcome-tips`, `windows-tips` and `settings-tips`.

`power-throttling` left the pass in 1.28.0 and in 1.30.0 it got the documented key back: `HKLM\SYSTEM\CurrentControlSet\Control\Power\PowerThrottling`, value `PowerThrottlingOff`. It is now only an **Experimental** control in Advanced, with backup and restore; it is not part of Optimize and does not appear in the Audit view. It is a real policy, but global, with a possible power/heat cost and no FPS evidence; that is why it is classified **RC**, not as a performance gain. The six SD values were removed for lack of enough official documentation; they are not reclassified as SO. The 18 definitions stay in `REGISTRY_TWEAKS` for old snapshots; `power-throttling` also feeds the experimental control. In 1.31.0 two reversible values with a documented mechanism were added: `network-throttling` (`NetworkThrottlingIndex=0xFFFFFFFF`, MMCSS/NDIS) and `ntfs-last-access` (`NtfsDisableLastAccessUpdate=1`, NTFS). Both need administrator rights and a restart, are classified **RC** and are not presented as FPS. In 1.32.0 `background-apps-policy` was added (`LetAppsRunInBackground=0`, AppPrivacy), a documented policy that leaves control of UWP/Store apps to the user; the earlier value (2, Force Deny) blocked sync and notifications. It does not affect Win32 apps, needs administrator rights and is classified **RC**. In 1.34.0 `start-recommendations` (`Start_IrisRecommendations=0`) and `widgets` (`TaskbarDa=0`) were added, both per user and reversible; `windowed-optimizations` now also turns on `VRROptimizeEnable=1` next to `SwapEffectUpgradeEnable=1`. Start recommendations is privacy, Widgets is UI/UX and VRR only matters with a supported display. In 1.35.0 both are marked as Windows 11 only: they are applied on Windows 11 and skipped on Windows 10. In 1.38.0 `taskbar-animations` (`TaskbarAnimations=0`) and `aero-shake` (`DisableAeroShake=1`) were added, two per-user preferences that reduce shell animations and are classified **CU**; and `delivery-optimization` (`DODownloadMode=0`) was added, a documented policy that turns off Delivery Optimization peering and keeps HTTP downloads, classified **RC** because it is network/privacy, needs administrator rights and may take time to apply. The six privacy values `recent-docs`, `ink-collection`, `online-speech`, `spotlight-policy`, `cloud-content` and the three UI values `task-view-button`, `chat-taskbar` and `taskbar-search-icon` complete the nine additions.

**Ultimate Performance (opt-in, not counted in the pass):** the experimental card in Advanced uses the template `e9a42b02-d5df-448d-aa00-03f14749eb61` with `powercfg -duplicatescheme`, saves the active plan and restores it when turned off. It is not a registry value, it does not enter the audit of 70 and it can raise power use and heat; it is not presented as FPS. [MS-POWERCFG]

## Grouping by purpose in the app

The evidence classification answers "is it documented?". The purpose grouping answers "what is it for?". The app uses three disjoint groups:

| Purpose | Total | What it includes |
| --- | ---: | --- |
| **Performance** | 11 | Capture, scheduling, presentation, MMCSS, power or activity of background UWP apps. It is the only group related to performance, and even so it does not promise FPS. |
| **Privacy** | 36 | Telemetry, advertising, suggestions, search, activity, content and update peering. It protects privacy; it is not a game gain. |
| **UI/UX** | 23 | Visual effects, pointer input, menus, animations, notifications and update restart. They are preferences, not performance. |

**Performance (11):** `game-dvr`, `app-capture`, `game-dvr-policy`, `game-mode`, `windowed-optimizations`, `win32-priority`, `system-responsiveness`, `games-scheduling`, `network-throttling`, `ntfs-last-access`, `background-apps-policy`.

**Privacy (36):** `advertising-id`, `suggested-apps`, `preinstalled-apps`, `start-suggestions`, `start-recommendations`, `tips-suggestions`, `tailored-experiences`, `content-delivery`, `subscribed-content`, `oem-apps`, `search-cloud-msa`, `search-cloud-aad`, `search-history`, `bing-search`, `copilot-policy`, `recall`, `recall-policy`, `click-to-do`, `recall-snapshots`, `search-highlights`, `app-launch-tracking`, `recent-docs`, `language-access`, `input-collection`, `ink-collection`, `online-speech`, `contacts-harvest`, `telemetry-policy`, `tailored-policy`, `spotlight-policy`, `cloud-content`, `consumer-features-policy`, `error-reporting-policy`, `remote-assistance-policy`, `wifi-sense-policy`, `delivery-optimization`.

**UI/UX (23):** `visual-effects`, `min-animate`, `transparency`, `lock-screen-suggestions`, `welcome-experience`, `sync-provider-notifications`, `mouse-acceleration`, `mouse-threshold-1`, `mouse-threshold-2`, `game-bar-tips`, `widgets`, `task-view-button`, `chat-taskbar`, `taskbar-search-icon`, `file-extensions`, `startup-delay`, `menu-delay`, `copilot-button`, `account-notifications`, `startup-app-notifications`, `no-auto-restart`, `taskbar-animations`, `aero-shake`.

The Performance group has 2 DF and 9 RC. That is, belonging to Performance does not mean improving performance: the evidence badges still show what is documented and what is conditional.

## Explicit classification: real evidence vs cosmetic

The **Verdict** column of the full historical table is the individual mark. This is the breakdown of the 70 IDs:

### Real mechanism evidence: 40

It includes the values Microsoft documents directly (**DF**) or whose mechanism exists but depends on the app, edition, hardware or configuration (**RC**). It is not FPS evidence.

- **DF (19):** `game-mode`, `start-recommendations`, `mouse-acceleration`, `mouse-threshold-1`, `mouse-threshold-2`, `advertising-id`, `tailored-experiences`, `search-cloud-msa`, `search-cloud-aad`, `search-history`, `search-highlights`, `app-launch-tracking`, `language-access`, `input-collection`, `contacts-harvest`, `tailored-policy`, `consumer-features-policy`, `error-reporting-policy`, `remote-assistance-policy`.
- **RC (21):** `game-dvr`, `app-capture`, `windowed-optimizations`, `win32-priority`, `system-responsiveness`, `games-scheduling`, `power-throttling`, `suggested-apps`, `preinstalled-apps`, `start-suggestions`, `tips-suggestions`, `content-delivery`, `subscribed-content`, `oem-apps`, `telemetry-policy`, `wifi-sense-policy`, `no-auto-restart`, `network-throttling`, `ntfs-last-access`, `background-apps-policy`, `delivery-optimization`.

Of these, only some touch game performance: Game Mode, Game DVR/capture, windowed optimizations, `Win32PrioritySeparation`, MMCSS (`SystemResponsiveness`, `Scheduling Category` and `NetworkThrottlingIndex`), NTFS last access and the activity of background UWP apps. The rest is privacy, input or content.

### Cosmetic/UX only: 13

`visual-effects`, `transparency`, `game-bar-tips`, `widgets`, `startup-delay`, `menu-delay`, `lock-screen-suggestions`, `welcome-experience`, `sync-provider-notifications`, `account-notifications`, `startup-app-notifications`, `taskbar-animations`, `aero-shake`.

They change animations, menus, notices or visual content. They are valid preferences; they are not game optimizations and have no FPS evidence.

### No effect, obsolete or duplicate: 11

`games-priority`, `games-gpu-priority`, `telemetry`, `error-reporting`, `remote-assistance`, `preinstalled-ever`, `activity-history`, `activity-upload`, `activity-feed-policy`, `activity-publish-policy`, `activity-upload-policy`.

### Without enough official documentation: 6

`feedback-requests`, `feature-management`, `settings-suggestions`, `welcome-tips`, `windows-tips`, `settings-tips`.

These six also left the default pass in 1.29.0. They stay here as a historical classification and in `REGISTRY_TWEAKS` only for rollback.

**Historical integrity check:** `REGISTRY_TWEAKS` has 70 IDs; the table has 70 rows, with no missing, extra or duplicate IDs. Counts checked: 19 + 21 + 13 + 11 + 6 = 70. The current pass uses 70: 31 + 20 + 19 + 0 + 0 = 70.

## Main findings

1. **`GPU Priority=8` does nothing.** The MMCSS documentation says literally that the GPU priority "is not yet used". It is not HAGS and not a real GPU priority. [MS-MCSS]
2. **`Priority=6` is ignored when `Scheduling Category=High`.** Microsoft states that, for tasks with the High category, `Priority` is always treated as 2. The two values contradict each other: the 6 adds nothing. [MS-MCSS]
3. **`SystemResponsiveness=10` and `Scheduling Category=High` only affect apps that use MMCSS.** If the game does not register its threads with `AvSetMmThreadCharacteristics`, the change does not reach it. The 10 is valid: below 10 it is forced to 20. [MS-MCSS]
4. **`Win32PrioritySeparation=38` is a real scheduling change, not an "FPS boost".** 38 decimal is `0x26`, which splits quanta 18/6 between foreground and background. It changes the quantum length, not the process priority. Microsoft keeps the default value 2 and does not recommend changing it blindly. [MS-QUANTUM]
5. **`PowerThrottlingOff=1` has no documented official configuration.** Microsoft Q&A describes it as an unofficial setting that future versions may ignore; turning it off globally can raise power use and heat. [MS-QOS][MS-POWER-QA]
6. **Telemetry "off" is not universal.** `AllowTelemetry=0` is only supported on Enterprise, Education and Server. On Windows 11 Home/Pro it means 1 (Required). The HKCU copy is not the effective policy. [MS-TELEMETRY]
7. **Automatic restart is partial.** `NoAutoRebootWithLoggedOnUsers=1` needs `AUOptions=4` for the classic behaviour. The app does not set `AUOptions`, so it cannot promise that Windows 11 will not restart; updates stay on. [MS-RESTART]
8. **Activity History/Timeline was removed in Windows 11.** The five activity values are legacy for Windows 11; the local setting may exist, but Timeline is gone. [MS-DEPRECATED]
9. **Wi-Fi Sense is only documented for Windows 10.** `AutoConnectAllowedOEM=0` is still a real value, but there is no evidence that it changes anything on Windows 11. [MS-WIFI]
10. **There are HKCU/HKLM duplicates.** Telemetry, error reporting and remote assistance are applied twice. The HKLM policy is the one that rules; the HKCU copies add nothing and make rollback harder.

## Full table

### Gaming, scheduling and presentation

| # | Tweak | Value | Verdict | Evidence / reading |
| --- | --- | --- | --- | --- |
| 1 | `game-dvr` | `GameDVR_Enabled=0` | RC | Turns off Game DVR capture. It only changes something if capture was on; if it was already off, there is no effect. [MS-GAMEDVR-QA] |
| 2 | `app-capture` | `AppCaptureEnabled=0` | RC | Same as the previous one: it is the background capture switch, not a universal boost. [MS-GAMEDVR-QA] |
| 3 | `game-mode` | `AutoGameModeEnabled=1` | DF | Game Mode gives the game priority on resources; Microsoft says the gain depends on how much background activity there is. [MS-GAMEMODE] |
| 4 | `visual-effects` | `VisualFXSetting=2` | CU | "Adjust for best performance" changes animations and shadows. It may free a little on very limited machines, but it is not an FPS tweak. |
| 5 | `transparency` | `EnableTransparency=0` | CU | Purely visual effect. |
| 18 | `mouse-acceleration` | `MouseSpeed=0` | DF | Turns off "Enhance pointer precision". It is a real input change, not performance. |
| 19 | `mouse-threshold-1` | `MouseThreshold1=0` | DF | Part of the same pointer acceleration setting. |
| 20 | `mouse-threshold-2` | `MouseThreshold2=0` | DF | Part of the same pointer acceleration setting. |
| 21 | `windowed-optimizations` | `SwapEffectUpgradeEnable=1;VRROptimizeEnable=1` | RC | The "Optimizations for windowed games" feature exists and VRR optimization only matters with a supported display. The registry entry is not documented and only applies to DX10/11 in a window; it is not universal. |
| 22 | `game-bar-tips` | `ShowStartupPanel=0` | CU | Only avoids the Game Bar tips panel. |
| 23 | `startup-delay` | `StartupDelayInMSec=0` | CU | Removes the startup app delay; it is startup UX, not gaming. |
| 24 | `menu-delay` | `MenuShowDelay=0` | CU | Instant menus; cosmetic. |
| 25 | `win32-priority` | `Win32PrioritySeparation=38` | RC | `0x26` = quanta 18/6; real mechanism, gaming benefit not shown. [MS-QUANTUM] |
| 26 | `system-responsiveness` | `SystemResponsiveness=10` | RC | MMCSS reserves 10% for low priority tasks; MMCSS apps only. [MS-MCSS] |
| 27 | `games-priority` | `Priority=6` | SO | With `Scheduling Category=High`, Microsoft forces Priority=2; the 6 is ignored. [MS-MCSS] |
| 28 | `games-scheduling` | `Scheduling Category=High` | RC | MMCSS High category; apps that use MMCSS only. [MS-MCSS] |
| 29 | `games-gpu-priority` | `GPU Priority=8` | SO | Microsoft: "This priority is not yet used". [MS-MCSS] |
| 30 | `power-throttling` | `PowerThrottlingOff=1` | RC | Policy documented at `...\Control\Power\PowerThrottling`. It is global, it can raise power use and heat and it has no FPS evidence; since 1.30.0 it is an opt-in experimental control in Advanced, outside the pass. [MS-POWER-QA] |
| 63 | `network-throttling` | `NetworkThrottlingIndex=0xFFFFFFFF` | RC | Removes the packets-per-millisecond limit that MMCSS/NDIS applies to non-multimedia traffic. It only acts while an MMCSS task is active; it does not lower ping on its own. The MMCSS page does not list the value name, so it is classified RC by mechanism, not as DF. It may need a restart. [MS-MMCSS] |
| 64 | `ntfs-last-access` | `NtfsDisableLastAccessUpdate=1` | RC | Reduces last-access metadata writes. Windows 10 1803+ already manages it; the effect is I/O, not FPS, and it may affect backups that rely on that mark. It needs a restart. [MS-FSUTIL] |
| 65 | `background-apps-policy` | HKLM `LetAppsRunInBackground=0` | RC | Documented AppPrivacy policy: it leaves control of UWP/Store apps to the user. The value 2 (Force Deny) blocked sync, notifications or background tasks; 0 restores the configurable Windows behaviour. It does not affect Win32 apps. It needs administrator rights. It is not an FPS tweak. [MS-APPPRIVACY] |
| 66 | `start-recommendations` | `Start_IrisRecommendations=0` | DF | Microsoft documents this Start preference for tips, shortcuts and new apps. It is privacy/UI; it is not performance. |
| 67 | `widgets` | `TaskbarDa=0` | CU | Microsoft documents the taskbar Widgets button. It hides the button; it does not uninstall Widgets. It is UI/UX, not performance. |
| 68 | `taskbar-animations` | `TaskbarAnimations=0` | CU | Avoids the taskbar animation; a UI/UX preference, not a boost. |
| 69 | `aero-shake` | `DisableAeroShake=1` | CU | Stops shaking a window from minimizing the others; a UI/UX preference, not a boost. |

### Privacy and content

| # | Tweak | Value | Verdict | Evidence / reading |
| --- | --- | --- | --- | --- |
| 6 | `telemetry` | HKCU `AllowTelemetry=0` | SO | The effective policy is in HKLM; this copy is not the documented path. [MS-TELEMETRY] |
| 7 | `error-reporting` | HKCU `Disabled=1` | SO | The effective policy is HKLM; the HKCU copy is redundant. [MS-WER] |
| 8 | `remote-assistance` | HKCU `fAllowToGetHelp=0` | SO | The system policy is HKLM; the HKCU copy is redundant. |
| 9 | `advertising-id` | `Enabled=0` | DF | Turns off the advertising ID; real privacy, not performance. |
| 10 | `feedback-requests` | `NumberOfSIUFInPeriod=0` | SD | Feedback setting with no clear official documentation. |
| 11 | `suggested-apps` | `SilentInstalledAppsEnabled=0` | RC | Stops suggested installs; the effect depends on the version and on the content. |
| 12 | `preinstalled-apps` | `PreInstalledAppsEnabled=0` | RC | Preinstalled app suggestions; edition/version dependent. |
| 13 | `start-suggestions` | `SystemPaneSuggestionsEnabled=0` | RC | Start menu suggestions; UX/content, not FPS. |
| 14 | `tips-suggestions` | `SoftLandingEnabled=0` | RC | Windows tips; UX/content. |
| 15 | `lock-screen-suggestions` | `RotatingLockScreenOverlayEnabled=0` | CU | Lock screen suggestions; cosmetic. |
| 16 | `welcome-experience` | `ScoobeSystemSettingEnabled=0` | CU | Welcome experience; cosmetic. |
| 17 | `sync-provider-notifications` | `ShowSyncProviderNotifications=0` | CU | Sync provider ads; cosmetic. |
| 33 | `tailored-experiences` | `TailoredExperiencesWithDiagnosticDataEnabled=0` | DF | Stops diagnostic data from being used for recommendations; documented privacy. [MS-EXPERIENCE] |
| 34 | `content-delivery` | `ContentDeliveryAllowed=0` | RC | Content/suggestions; the effect varies by version. |
| 35 | `subscribed-content` | `SubscribedContentEnabled=0` | RC | Subscribed content/suggestions; version dependent. |
| 36 | `feature-management` | `FeatureManagementEnabled=0` | SD | No individual official documentation. |
| 37 | `oem-apps` | `OemPreInstalledAppsEnabled=0` | RC | Only relevant on OEM images; not on a PC that is already set up. |
| 38 | `preinstalled-ever` | `PreInstalledAppsEverEnabled=0` | SO | Legacy value; no documented current effect. |
| 39 | `search-cloud-msa` | `IsMSACloudSearchEnabled=0` | DF | Cloud search privacy with a Microsoft account. |
| 40 | `search-cloud-aad` | `IsAADCloudSearchEnabled=0` | DF | Cloud search privacy with a work account. |
| 41 | `search-history` | `IsDeviceSearchHistoryEnabled=0` | DF | Local search history; privacy. |
| 42 | `search-highlights` | `IsDynamicSearchBoxEnabled=0` | DF | Search highlights; a user setting, it may be set by policy. |
| 43 | `app-launch-tracking` | `Start_TrackProgs=0` | DF | Stops Windows from tracking launches for Start/search; privacy. |
| 44 | `language-access` | `HttpAcceptLanguageOptOut=1` | DF | Stops sites from reading the language list; privacy. |
| 45 | `input-collection` | `RestrictImplicitTextCollection=1` | DF | Restricts implicit text collection; keyboard privacy. |
| 46 | `contacts-harvest` | `HarvestContacts=0` | DF | Stops contact harvesting for personalization; privacy. |
| 47 | `settings-suggestions` | `SubscribedContent-338393Enabled=0` | SD | Specific content ID; no individual official doc. |
| 48 | `welcome-tips` | `SubscribedContent-353694Enabled=0` | SD | Specific content ID; no individual official doc. |
| 49 | `windows-tips` | `SubscribedContent-353696Enabled=0` | SD | Specific content ID; no individual official doc. |
| 50 | `settings-tips` | `SubscribedContent-353698Enabled=0` | SD | Specific content ID; no individual official doc. |
| 51 | `account-notifications` | `EnableAccountNotifications=0` | CU | Account notifications only; UX. |
| 52 | `startup-app-notifications` | `Enabled=0` | CU | Startup app notifications only; UX. |

### System, activity and update policies

| # | Tweak | Value | Verdict | Evidence / reading |
| --- | --- | --- | --- | --- |
| 31 | `activity-history` | HKCU `PublishUserActivities=0` | SO | Timeline was removed in Windows 11; legacy value. [MS-DEPRECATED] |
| 32 | `activity-upload` | HKCU `UploadUserActivities=0` | SO | Activity sync was removed; legacy value. [MS-DEPRECATED] |
| 53 | `telemetry-policy` | HKLM `AllowTelemetry=0` | RC | 0 only on Enterprise/Education/Server; on Home/Pro it means 1. [MS-TELEMETRY] |
| 54 | `activity-feed-policy` | HKLM `EnableActivityFeed=0` | SO | Timeline removed in Windows 11; legacy policy. [MS-DEPRECATED] |
| 55 | `activity-publish-policy` | HKLM `PublishUserActivities=0` | SO | Timeline removed in Windows 11; legacy policy. [MS-DEPRECATED] |
| 56 | `activity-upload-policy` | HKLM `UploadUserActivities=0` | SO | Timeline removed in Windows 11; legacy policy. [MS-DEPRECATED] |
| 57 | `tailored-policy` | HKLM `DisableTailoredExperiencesWithDiagnosticData=1` | DF | Documented privacy policy. [MS-EXPERIENCE] |
| 58 | `consumer-features-policy` | HKLM `DisableWindowsConsumerFeatures=1` | DF | Documented policy; it reduces suggestions/consumer experiences, not FPS. [MS-EXPERIENCE] |
| 59 | `error-reporting-policy` | HKLM `Disabled=1` | DF | Documented Windows Error Reporting policy. [MS-WER] |
| 60 | `remote-assistance-policy` | HKLM `fAllowToGetHelp=0` | DF | System policy; turns off remote assistance. |
| 61 | `wifi-sense-policy` | HKLM `AutoConnectAllowedOEM=0` | RC | Policy documented for Windows 10 1507 and later; it controls suggested/contact hotspots, not performance. [MS-WIFI] |
| 62 | `no-auto-restart` | HKLM `NoAutoRebootWithLoggedOnUsers=1` | RC | Documented, but it needs `AUOptions=4`; the app does not set it. Partial. [MS-RESTART] |
| 70 | `delivery-optimization` | HKLM `DODownloadMode=0` | RC | Documented policy: HTTP only, no peering. It turns off Delivery Optimization P2P uploads, but Windows Update still downloads over HTTP. It needs administrator rights and may take time to apply; it is privacy/network, not FPS. [MS-DO] |

## What has real performance evidence

Nothing in this list guarantees more FPS. What has a documented mechanism is:

- **MMCSS:** `SystemResponsiveness=10` and `Scheduling Category=High` for apps that use MMCSS. `Priority=6` and `GPU Priority=8` add nothing in the current combination. [MS-MCSS]
- **CPU scheduling:** `Win32PrioritySeparation=38` changes quanta 18/6; it is real, but there is no FPS evidence and Microsoft does not recommend changing it blindly. [MS-QUANTUM]
- **Game Mode:** documented resource priority; it depends on background load. [MS-GAMEMODE]
- **Game DVR/capture:** turning capture off helps only if it was on. [MS-GAMEDVR-QA]
- **Windowed optimizations:** a real feature, tied to DX10/11 in a window and to the app. The registry entry is not documented; VRR only applies with a supported display.
- **Power Throttling off:** a real power policy, global and with a heat/power cost; no FPS evidence. [MS-POWER-QA]
- **Network throttling (MMCSS/NDIS):** `NetworkThrottlingIndex=0xFFFFFFFF` removes the packets/ms limit for non-multimedia traffic while an MMCSS task is active. It does not lower ping on its own and it depends on the game using MMCSS. The MMCSS page does not document the value name, which is why it is RC and not DF. [MS-MMCSS]
- **NTFS last access:** `NtfsDisableLastAccessUpdate=1` reduces last-access metadata writes. Microsoft already manages it since Windows 10 1803; the effect is I/O, not FPS, and it may affect backups. [MS-FSUTIL]
- **UWP background apps:** `LetAppsRunInBackground=0` lets the user decide which UWP/Store apps may run in the background. It does not affect Win32 apps. The value 2 (Force Deny) was removed because it broke sync and notifications. [MS-APPPRIVACY]

## What is privacy, not performance

`advertising-id`, `start-recommendations`, `tailored-experiences`, `search-cloud-msa`, `search-cloud-aad`, `search-history`, `search-highlights`, `app-launch-tracking`, `language-access`, `input-collection`, `contacts-harvest`, `tailored-policy`, `consumer-features-policy`, `error-reporting-policy`, `remote-assistance-policy` and `delivery-optimization` reduce collection, experiences or network uploads. They are legitimate privacy settings, but they must not be presented as "more FPS".

## What is cosmetic or UX

`visual-effects`, `transparency`, `lock-screen-suggestions`, `welcome-experience`, `sync-provider-notifications`, `game-bar-tips`, `widgets`, `startup-delay`, `menu-delay`, `account-notifications`, `startup-app-notifications`, `taskbar-animations` and `aero-shake` change the visual or startup experience. They are valid preferences, not game optimizations.

## Candidates to clean from the default pass

These 11 values are no longer part of the default pass since 1.27.0 and should not be sold again as an optimization on Windows 11:

1. `telemetry` (HKCU; duplicate)
2. `error-reporting` (HKCU; duplicate)
3. `remote-assistance` (HKCU; duplicate)
4. `games-priority` (ignored with High)
5. `games-gpu-priority` (not used)
6. `activity-history` (Timeline removed)
7. `activity-upload` (Timeline removed)
8. `preinstalled-ever` (legacy)
9. `activity-feed-policy` (legacy)
10. `activity-publish-policy` (legacy)
11. `activity-upload-policy` (legacy)

In 1.28.0 `power-throttling` was also removed: the path the app used was not the documented one. In 1.30.0 the key was fixed and it was added as an opt-in **Experimental** control in Advanced, with backup and restore. It does not return to the pass and is not presented as an FPS gain; its historical classification goes from SO to RC.

In 1.29.0 the six remaining SD values were removed: `feedback-requests`, `feature-management`, `settings-suggestions`, `welcome-tips`, `windows-tips` and `settings-tips`. They stay classified as SD in this history, but they are no longer applied.

Also:

- **Move to Advanced/experimental:** `win32-priority`. It is not junk, but it does not have enough evidence for the main pass. `power-throttling` is already in Advanced as an opt-in experimental control; it must not return to the one-click pass.
- **Relabel:** all privacy values as "Privacy", not as "Performance". Interface values as "UI preferences". This is already implemented in the 1.26.0 Audit view; it does not change the pass.
- **Fix `telemetry-policy`:** use 0 only on Enterprise/Education; on Home/Pro use 1 and explain that Windows does not let it be turned off completely.
- **Fix `no-auto-restart`:** either set `AUOptions=4` with backup, or remove it and rely on Active Hours. The current half solution guarantees nothing.
- **Keep only what is defensible:** `SystemResponsiveness=10` and `Scheduling Category=High`; remove `Priority=6` and `GPU Priority=8`. If `Priority` should have an effect, Scheduling Category Medium would be needed, but then the High category is lost. The most honest option is High without Priority.

## Limits of this audit

- It is documentary, not an A/B FPS test. Input latency, frame time and 1% lows were not measured.
- Some values have no individual Microsoft documentation; they are marked SD, not "it works".
- The behaviour may change between Windows 11 23H2, 24H2, 25H2 and 26H2.
- The 70 values were not tested on a clean VM; the app already has apply/rollback tests, but none of real effect.
- The original 1.23.0 audit did not change the code. Removing the 11 values was implemented in 1.27.0, `power-throttling` in 1.28.0, the six SD values in 1.29.0 and their return as an opt-in experimental control with the fixed key in 1.30.0; the table of 70 is kept as history; the two new values were added in 1.31.0, the UWP app policy in 1.32.0 and the Start, Widgets and VRR recommendations in 1.34.0. Windows 10/11 detection and the safe laptop policy arrived in 1.35.0. In 1.36.0 the Windows pass can be applied with a game open; cleanup, network/TCP, services and RAM trimming are postponed and the snapshot is captured anyway. In 1.38.0 the two UI preferences and the Delivery Optimization policy were added, all inside the snapshot and the rollback.

## 1.38.0 additions (9 values)

| ID | Value | Verdict | Purpose | Reading |
| --- | --- | --- | --- | --- |
| `recent-docs` | `Start_TrackDocs=0` | DF | Privacy | Documented Start/File Explorer recent-item preference; affects recommendations and Jump Lists, not performance. |
| `ink-collection` | `RestrictImplicitInkCollection=1` | DF | Privacy | Disables implicit ink collection for inking/typing personalization. |
| `online-speech` | `HasAccepted=0` | DF | Privacy | Microsoft documents this value for turning off online speech recognition. |
| `spotlight-policy` | `DisableWindowsSpotlightFeatures=1` | DF | Privacy | User Cloud Content policy that turns off Windows Spotlight features. |
| `cloud-content` | HKLM `DisableCloudOptimizedContent=1` | DF | Privacy | Documented Cloud Content policy; requires admin and falls back to local content. |
| `task-view-button` | `ShowTaskViewButton=0` | CU | UI/UX | Hides the Task View button; the feature remains available with Win+Tab. |
| `chat-taskbar` | `TaskbarMn=0` | CU | UI/UX | Hides the Windows 11 Chat taskbar button; skipped on Windows 10. |
| `taskbar-search-icon` | `SearchboxTaskbarMode=1` | CU | UI/UX | Shows only the search icon instead of the full search box. |
| `file-extensions` | `HideFileExt=0` | CU | UI/UX | Shows file name extensions in File Explorer for clearer file types. |

All nine are captured in the Windows rollback snapshot before they are applied. The five privacy values reduce collection or promoted content; the four UI values only change shell preferences. None is presented as an FPS or latency gain. Windows 10 receives 61 of the 70 active values because nine are Windows 11-only.

## References

- [MS-MCSS] [Multimedia Class Scheduler Service](https://learn.microsoft.com/en-us/windows/win32/procthread/multimedia-class-scheduler-service) — `SystemResponsiveness`, `Priority`, `Scheduling Category`, `GPU Priority`.
- [MS-FSUTIL] [fsutil behavior](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/fsutil-behavior) — `disablelastaccess` and the `NtfsDisableLastAccessUpdate` key.
- [MS-APPPRIVACY] [Privacy Policy CSP — LetAppsRunInBackground](https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-privacy) — values 0/1/2 and UWP scope.
- [MS-POWERCFG] [powercfg command-line options](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/powercfg-command-line-options) — `-duplicatescheme`, `/setactive` and `/delete`.
- [MS-QUANTUM] [Win32PrioritySeparation](https://learn.microsoft.com/en-us/previous-versions/cc976120(v=technet.10)) — the 0x26 value and quanta 18/6.
- [MS-TELEMETRY] [System Policy CSP — AllowTelemetry](https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-system) — 0 only on Enterprise/Education/Server.
- [MS-RESTART] [Manage device restarts after updates](https://learn.microsoft.com/en-us/windows/deployment/update/waas-restart?tabs=registry) — `AUOptions=4` and `NoAutoRebootWithLoggedOnUsers`.
- [MS-DEPRECATED] [Deprecated features in the Windows client](https://learn.microsoft.com/en-us/windows/whats-new/deprecated-features) — Timeline removed in Windows 11.
- [MS-GAMEMODE] [Game Mode](https://learn.microsoft.com/en-us/previous-versions/windows/desktop/gamemode/game-mode-portal) — resource priority and dependence on background activity.
- [MS-EXPERIENCE] [Experience Policy CSP](https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-experience) — tailored experiences and consumer features.
- [MS-WER] [ErrorReporting Policy CSP](https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-errorreporting) — `Disabled` in HKLM.
- [MS-WIFI] [Wifi Policy CSP](https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-wifi) — `AutoConnectAllowedOEM`, valid for Windows 10 1507 and later.
- [MS-DO] [Delivery Optimization reference](https://learn.microsoft.com/en-us/windows/deployment/do/waas-delivery-optimization-reference) — `DODownloadMode=0` turns off peering and keeps the HTTP download.
- [MS-QOS] [Quality of Service](https://learn.microsoft.com/en-us/windows/win32/procthread/quality-of-service) — power throttling and QoS.
- [MS-POWER-QA] [Microsoft Q&A: Efficiency Mode](https://learn.microsoft.com/en-us/answers/questions/2224687/how-do-i-permanently-disable-efficiency-mode-that) — `PowerThrottlingOff` described as unofficial.
- [MS-GAMEDVR-QA] [Microsoft Q&A: Game DVR registry](https://learn.microsoft.com/en-us/answers/questions/3218609/windows-10-xbox-game-dvr-background-recording-pick) — `GameDVR_Enabled` and `AppCaptureEnabled`.
- [MS-WIN11SETTINGS] [Reference for Windows 11 settings](https://learn.microsoft.com/en-us/windows/apps/develop/settings/settings-windows-11) — `Start_IrisRecommendations`, `TaskbarDa`, Game Bar and Game Mode.
- [MS-VRR] [OS Variable Refresh Rate](https://devblogs.microsoft.com/directx/os-variable-refresh-rate/) — variable refresh rate on Windows.
- [MS-PRIVACY] [Windows Privacy Compliance Guide](https://learn.microsoft.com/en-us/windows/privacy/windows-privacy-compliance-guide) — privacy controls and diagnostic data.
- [MS-SPEECH] [Speech, voice activation, inking, typing and privacy](https://support.microsoft.com/en-US/Windows/privacy/speech-voice-activation-inking-typing-and-privacy) — online speech recognition and inking/typing personalization.
- [MS-EXPERIENCE] [Experience Policy CSP](https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-experience) — `DisableWindowsSpotlightFeatures` and `DisableCloudOptimizedContent`.
