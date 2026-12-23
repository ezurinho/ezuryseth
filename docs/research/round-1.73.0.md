# Round 1.73.0 - Windows settings references

Checked 23 December 2026. Goal: find the next real gap after the security
card, and add it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Reddit r/WindowsHelp - Option to turn off Fast Startup is not available](https://www.reddit.com/r/WindowsHelp/comments/1pk19yb/option_to_turn_off_fast_startup_isnt_available/) | People cannot find the Fast Startup switch and do not know if it is on. | A fast startup row with the current state and the Control Panel path. |
| [Reddit r/Windows11 - Turn off Fast Startup](https://www.reddit.com/r/Windows11/comments/1c9sw1k/turn_off_fast_startup/) | The same question in another sub: is Fast Startup on, and how do I check? | The row reads `HiberbootEnabled` and says when Windows does a full start. |
| [Reddit r/WindowsHelp - bought a Windows 11 key and nothing shows up](https://www.reddit.com/r/WindowsHelp/comments/1odr9z8/bought_a_windows_11_key_and_when_i_try_to_find_it/) | People want a simple way to see if Windows is activated. | A windows activation row with `activated` or `not activated` and the Settings path. |
| [Reddit r/PowerShell - Is there a way to check if Windows is activated or not?](https://www.reddit.com/r/PowerShell/comments/1b6b4wr/is_there_a_way_to_check_if_windows_is_activated/) | The common answer is `SoftwareLicensingProduct` with `LicenseStatus` 1. | The activation check reads `LicenseStatus` from `SoftwareLicensingProduct` and treats 1 as activated. |
| [Reddit r/techsupport - Storage Sense says I have 130GB of installed programs](https://www.reddit.com/r/techsupport/comments/13nxnhr/windows_11_storage_sense_says_i_have_130gb_of/) | People look for Storage Sense and what it counts. | A storage sense row with the Settings > System > Storage path. |
| [Reddit r/techsupport - System Reserve taking up 70GB worth of space](https://www.reddit.com/r/techsupport/comments/6tv21d/system_reserve_taking_up_70gb_worth_of_space/) | Reserved storage is a common mystery in the storage numbers. | A reserved storage row that says Windows keeps space for updates. |
| [Microsoft Support - Shut down, sleep, or hibernate your PC](https://support.microsoft.com/en-us/windows/experience/power-battery/shut-down-sleep-or-hibernate-your-pc) | Fast Startup and hibernation live in Power Options. | The guidance names Control Panel > Power Options. |
| [Microsoft Learn - Fast startup causes hibernation or shutdown to fail](https://learn.microsoft.com/en-us/troubleshoot/windows-client/setup-upgrade-and-drivers/fast-startup-causes-system-hibernation-shutdown-fail) | Fast Startup uses the hibernation file; with hibernation off it cannot work. | Hibernation is its own row next to fast startup. |
| [Microsoft Learn - Powercfg command-line options](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/powercfg-command-line-options) | `powercfg /h on` turns hibernation on and `powercfg /h off` turns it off. | The hibernation guidance names `powercfg /h on`. |
| [Microsoft Support - Manage drive space with Storage Sense](https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/manage-drive-space-with-storage-sense) | Storage Sense is a switch in Settings > System > Storage. | The storage sense row reads the per-user `StoragePolicy\01` value. |
| [Microsoft Support - Storage settings in Windows](https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/storage-settings-in-windows) | Storage settings show Storage Sense and reserved storage. | Both rows point to Settings > System > Storage. |
| [Microsoft Learn - DISM Storage reserve command-line options](https://learn.microsoft.com/en-us/windows-hardware/manufacture/desktop/dism-storage-reserve?view=windows-11) | Reserved storage keeps space for updates and system files. | The reserved storage row reads `ShippedWithReserves`. |
| [Microsoft Support - Pause updates in Windows](https://support.microsoft.com/en-us/windows/deployment/updates-lifecycle/pause-updates-in-windows) | Updates can be paused until a date in Settings > Windows Update. | The windows updates row shows `paused until <date>` or `on`. |
| [StackOverflow - Pause windows update and find out until which date](https://stackoverflow.com/questions/62424065/pause-windows-update-for-up-to-35-days-and-find-out-until-which-date-updates-are) | The pause end date is `PauseUpdatesExpiryTime` under `WindowsUpdate\UX\Settings`. | The row reads `PauseUpdatesExpiryTime` and compares it with today. |
| [Microsoft Q&A - Updates Paused - Get Resume date from command line](https://learn.microsoft.com/en-us/answers/questions/3306699/windows-10-updates-paused-get-resume-date-from-com) | The same value is the resume date people ask about. | A date in the past reads as updates on. |
| [Microsoft Learn - SoftwareLicensingProduct class](https://learn.microsoft.com/en-us/previous-versions/windows/desktop/sppwmi/softwarelicensingproduct) | `LicenseStatus` 1 means licensed; other values mean grace, out of grace or not genuine. | Only 1 reads as `activated`; other numbers read as `not activated`. |
| [Microsoft Learn - PowerShell: Determine Windows License Activation Status](https://learn.microsoft.com/en-us/archive/technet-wiki/5675.powershell-determine-windows-license-activation-status) | The filter uses `PartialProductKey IS NOT NULL` and the Windows application id. | The activation query uses that filter and reads `LicenseStatus`. |

## What changed

- New `src/windows-settings.js`: reads six Windows settings. Five come from
  `reg query` (no admin rights, no PowerShell): fast startup
  (`HiberbootEnabled`), hibernation (`HibernateEnabled`), storage sense
  (`StoragePolicy\01`), reserved storage (`ShippedWithReserves`) and the
  Windows Update pause (`PauseUpdatesExpiryTime`). Windows activation comes
  from `SoftwareLicensingProduct` through PowerShell CIM. Each row has a
  state (`on`, `off`, `paused`, `unknown`) and a plain guidance line. Summary
  like `6 settings · 3 on · 2 off · 1 paused.` or `6 settings · all on.`,
  detail `read 6 Windows settings · read-only. nothing is changed.` and a
  plain copy text that starts with `Ezuryseth Windows settings`. A paused
  update or a Windows that is not activated turns the card amber.
- New IPC `system:windows-settings` in `main.js` (Windows only) and
  `getWindowsSettings` in `preload.js`.
- New `windows settings` card in PC health under the security card: one
  button reads the settings, six rows with the setting name, guidance and
  state, an amber card when updates are paused or Windows is not activated,
  an idle state, an error state and a `copy summary` button. Read-only, no
  admin rights.
- New tests: `test/windows-settings.test.js` covers the parser, the
  activation json, the states, the summary, the detail line, the copy text,
  the pause date and the failing runner; `test/round92.browser.test.js`
  covers the card at 1920, 1440 and 390 px, the copy button and the error
  path.
- New renders: `docs/renders/ezuryseth-windows-settings-1730-*.png`.

## Left for later

- Active hours (`ActiveHoursStart` and `ActiveHoursEnd`) and the metered
  connection flag are small read-only update facts for a later round.
- The reserved storage size and the Windows Update last check time are also
  small read-only facts for a later round.

## Rules kept

- Read-only: no setting is changed, and no admin prompt is shown.
- Bounded: each registry query has a 2.5 second timeout and the activation
  query has a 12 second timeout; a value that cannot be read is named
  `unknown` instead of guessed.
- Honest states: a pause date in the past reads as updates on, a missing
  pause value reads as updates on, and only `LicenseStatus` 1 reads as
  activated.
- Basic English in every label, guidance line and doc.
