# Round 1.91.0 - privacy card references

Checked 23 December 2026. Goal: find the next real gap after the power card,
and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Learn - Configure Windows diagnostic data in your organization](https://learn.microsoft.com/en-us/windows/privacy/configure-windows-diagnostic-data-in-your-organization) | `AllowTelemetry` is 0 Security, 1 Basic, 2 Enhanced and 3 Full, and the policy can be set per user or per machine. | The telemetry row, the four levels and the user, policy and machine key fallback. |
| [Microsoft Support - Diagnostics, feedback, and privacy in Windows](https://support.microsoft.com/en-us/windows/privacy/diagnostics-feedback-and-privacy-in-windows) | Diagnostic data, inking and typing, tailored experiences and feedback requests are set in Settings under Privacy and security. | The telemetry row, the tailored experiences row and the note line. |
| [Microsoft Support - General privacy settings in Windows](https://support.microsoft.com/en-us/windows/privacy/general-privacy-settings-in-windows) | The advertising id, the tailored experiences and the feedback frequency are general privacy settings. | The advertising id row and the tailored experiences row. |
| [Microsoft Support - Privacy settings for Recommendations & offers in Windows 11](https://support.microsoft.com/en-us/windows/privacy/privacy-settings-for-recommendations-offers-in-windows-11) | Suggested apps and tips can be turned off under Recommendations and offers. | The suggested apps row. |
| [Microsoft Support - Windows activity history and your privacy](https://support.microsoft.com/en-us/windows/privacy/windows-activity-history-and-your-privacy) | Activity history lets Windows publish your activity to the timeline. | The activity history row. |
| [Microsoft Support - Windows location service and privacy](https://support.microsoft.com/en-us/windows/privacy/windows-location-service-and-privacy) | The location switch is on or off for the whole device and apps ask for access. | The location row with the `Allow` and `Deny` states. |
| [Microsoft Learn - Manage connections from Windows to Microsoft services](https://learn.microsoft.com/en-us/windows/privacy/manage-connections-from-windows-operating-system-components-to-microsoft-services) | The registry values behind the privacy switches and their defaults. | The registry keys and the default-on states. |
| [GitHub - undergroundwires/privacy.sexy](https://github.com/undergroundwires/privacy.sexy) | An open-source collection of the Windows privacy registry values. | The registry keys for the advertising id, the activity history, the location and the suggested apps. |
| [Microsoft Q&A - Windows 11 Activity History](https://learn.microsoft.com/en-us/answers/questions/1853984/windows-11-activity-history) | People ask where the activity history switch is and what it does. | The activity history row. |
| [Reddit - Which windows edition is better for privacy?](https://www.reddit.com/r/privacy/comments/106gt4z/which_windows_edition_is_better_for_privacy/) | People ask what Windows sends and how to turn it off. | The telemetry row and the amber state when it is not at the lowest level. |
| [Reddit - Disabling windows defender and ripping out Microsoft telemetry on Win 11](https://www.reddit.com/r/MiniPCs/comments/1exle7j/disabling_windows_defender_and_ripping_out/) | People look for the telemetry and suggestion switches. | The telemetry, tailored experiences and suggested apps rows. |
| [Reddit - With Location Services Disabled, will these services no longer run?](https://www.reddit.com/r/WindowsHelp/comments/1iwdmfv/with_location_services_disabled_will_these/) | People ask what the location switch turns off. | The location row. |

## What changed

- New `src/privacy-check.js`: eight hidden `reg query` calls run in
  parallel (no admin rights, no window): the telemetry level from the user
  key with a fallback to the policy and machine keys, the advertising id,
  the activity history, the tailored experiences, the location and the
  suggested apps. A missing value reads as the Windows default. The summary
  reads like `telemetry security · advertising id off · activity history
  off · location off.` or `telemetry default · advertising id default ·
  activity history default · location default.` or `telemetry basic ·
  advertising id on · activity history on · location on.`, the detail reads
  `read from the Windows privacy settings · read-only. nothing is changed.`
  and the copy text starts with `Ezuryseth privacy`.
- New IPC `system:privacy-check` in `main.js` (Windows only) and
  `getPrivacyCheck` in `preload.js`.
- New `privacy` card in PC health between the power card and the build
  history card: one button reads the switches, one button copies the
  summary, four tiles (telemetry, advertising id, activity history,
  location), one row each for the telemetry, the advertising id, the
  activity history, the location, the tailored experiences and the
  suggested apps. A switch that is on or left on the default turns the
  card amber and shows the state in amber. Nothing is changed.
- New tests: `test/privacy-check.test.js` covers the telemetry levels, the
  location states, the real PC shape, a default Windows shape, a mixed
  shape, the enhanced and full levels, the unknown values, the copy text,
  the runner calls, the telemetry fallbacks, the non-Windows and failing
  runner paths; `test/round110.browser.test.js` covers the card at 1920,
  1440 and 390 px, the copy button, the default, mixed, unknown and error
  paths.
- New renders: `docs/renders/ezuryseth-privacy-1910-*.png`.

## Left for later

- The WinHTTP proxy can be read with `netsh winhttp show proxy` without
  admin rights, but the output is localized, so a row for it on the proxy
  card needs a language-safe parser first.
- The hibernate after timeout (`HIBERNATEIDLE`) and hybrid sleep are on the
  same power query as the power card and can be added when hibernate is on.
- The last successful time sync time needs `w32tm /query /status`, which
  only works while the time service is running and prints localized words,
  so it was left out.
- A biggest folders scan still needs a faster folder walk before it can
  show honest sizes.
- TPM status needs admin rights on some PCs, so it was left out.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: eight hidden calls with short timeouts, plain string work and
  six rows on screen.
- Honest states: a value that cannot be read reads `unknown`, a missing
  value reads `default` and names the Windows default, and the check only
  fails when every call fails.
- Basic English in every label, note and doc.
