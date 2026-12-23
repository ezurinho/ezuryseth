# Round 1.87.0 - sleep card references

Checked 23 December 2026. Goal: find the next real gap after the sharing
card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Learn - Powercfg command-line options](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/powercfg-command-line-options) | `/availablesleepstates` (`/a`) reports the sleep states available on the system, `/query` (`/q`) shows a power scheme and `/devicequery` lists devices that meet a criterion. | The three hidden `powercfg` calls: `/a`, `/q SCHEME_CURRENT SUB_SLEEP` and `/devicequery wake_armed`. |
| [Microsoft Learn - System power states](https://learn.microsoft.com/en-us/windows/win32/power/system-power-states) | S0 low-power idle is Modern Standby, S1 to S3 are sleep states that keep memory refreshed, S4 is hibernate, fast startup is a hibernate file made after logoff and hybrid sleep writes the hibernate file while in S1 to S3. | The plain words for the sleep states, hibernate and fast startup rows. |
| [Microsoft Learn - Modern Standby vs S3](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/modern-standby-vs-s3) | Windows 10 and 11 have two power models: S3 and Modern Standby (S0 low-power idle); SoC systems that support Modern Standby do not use S1 to S3. | The `s0` and `s3` states and the `modern standby (s0) is not supported.` line. |
| [Microsoft Learn - Automatically wake for tasks](https://learn.microsoft.com/en-us/windows-hardware/customize/power-settings/sleep-settings-automatically-wake-for-tasks) | The wake timers setting is `RTCWAKE` with GUID `bd3b718a-0680-4d9d-8ab2-e1d2b4ac806d`: 0 No, 1 Yes, 2 Important (internal system timers only). | The wake timers row, the `on`, `off` and `important` states and the amber warning when wake timers are on. |
| [Microsoft Learn - Sleep settings overview](https://learn.microsoft.com/en-us/windows-hardware/customize/power-settings/sleep-settings) | The sleep subgroup is `SUB_SLEEP` with GUID `238c9fa8-0aad-41ed-83f4-97be242c8f20` and holds the sleep and hibernate timeouts and the wake timers setting. | Reading the settings by GUID so the language of the output does not matter. |
| [Microsoft Learn - Sleep idle timeout](https://learn.microsoft.com/en-us/windows-hardware/customize/power-settings/sleep-settings-sleep-idle-timeout) | The sleep after setting is `STANDBYIDLE` with GUID `29f6c1db-86da-48c5-9fdb-f2b67b1f44da`; 0 means never. | The sleep after row and the `never` state. |
| [Microsoft Learn - Hibernate idle timeout](https://learn.microsoft.com/en-us/windows-hardware/customize/power-settings/sleep-settings-hibernate-idle-timeout) | The hibernate after setting is `HIBERNATEIDLE` with GUID `9d7815a6-7ee4-497e-8888-515a05f02364`. | The hibernate row and the sleep settings query. |
| [Microsoft Learn - Desktop wakes up unexpectedly from sleep or hibernation](https://learn.microsoft.com/en-us/troubleshoot/windows-client/setup-upgrade-and-drivers/desktop-wakes-up-unexpectedly-from-sleep-hibernation) | Allow wake timers defaults to Enabled for AC power on desktops, so the maintenance task can wake the PC at 3:00 AM. | The amber warning and the plain line `apps and windows can wake this pc from sleep.` |
| [Microsoft Support - Shut down, sleep, or hibernate your PC](https://support.microsoft.com/en-us/windows/experience/power-battery/shut-down-sleep-or-hibernate-your-pc) | Sleep keeps the session in memory, hibernate saves it to disk and turns the PC off, and both are set in Power Options. | The note line that names where to change the settings. |
| [Microsoft Learn - How to disable and re-enable hibernation](https://learn.microsoft.com/en-us/troubleshoot/windows-client/setup-upgrade-and-drivers/disable-and-re-enable-hibernation) | Hibernation is turned on and off with `powercfg /h` and the hibernation file is not on the disk when it is off. | The `hibernation is off · the hibernation file is not on the disk.` line. |
| [Reddit - Windows 11 PC Waking from sleep, cant disable wake timers](https://www.reddit.com/r/techsupport/comments/1lb3xha/windows_11_pc_waking_from_sleep_cant_disable_wake/) | People look for the wake timers setting when the PC wakes by itself. | The wake timers row and the amber state. |
| [Reddit - Constantly waking up from sleep](https://www.reddit.com/r/WindowsHelp/comments/1k08glz/constantly_waking_up_from_sleep/) | A PC that wakes on its own is a common question and the wake devices matter too. | The wake devices row with the device count and names. |
| [Reddit - Windows 11 refused to sleep, finally got it](https://www.reddit.com/r/Windows11/comments/1kzicr0/windows_11_refused_to_sleep_finally_got_it/) | People cannot tell why the PC never sleeps. | The sleep after row and the `never` state. |
| [Reddit - confusion with hibernation feature of windows 11](https://www.reddit.com/r/Windows11/comments/1hym2m6/confusion_with_hibernation_feature_of_windows_11/) | People ask why hibernate is missing or what it does. | The hibernate row and the sleep states row. |
| [ElevenForum - Hibernation not available - solved!](https://www.elevenforum.com/t/hibernation-not-available-solved.25172/) | `powercfg /a` is the first check when hibernate is missing. | The sleep states row with the `s3` and `s0` states. |
| [ElevenForum - FAST STARTUP is not available](https://www.elevenforum.com/t/fast-startup-is-not-available.42200/) | Fast startup depends on hibernation, so it is not available when hibernation is off. | The fast startup row and the `fast startup is off` line. |

## What changed

- New `src/sleep-check.js`: five hidden calls run in parallel (no admin
  rights, no window): `powercfg /a` reads the sleep states, `powercfg /q
  SCHEME_CURRENT SUB_SLEEP` reads the sleep after timeout and the wake
  timers, `powercfg /devicequery wake_armed` lists the devices that can wake
  the PC and two `reg query` calls read `HibernateEnabled` and
  `HiberbootEnabled`. The sleep states are read by their S0 to S3 codes and
  the settings by their GUIDs, so the language of the output does not
  matter. The summary reads like `sleep s3 · hibernate off · fast startup
  off · wake timers on.` or `sleep s0 · hibernate on · fast startup on ·
  wake timers off.` or `sleep none · hibernate off · fast startup off ·
  wake timers off.`, the detail reads `read from the Windows sleep settings
  · read-only. nothing is changed.` and the copy text starts with
  `Ezuryseth sleep`.
- New IPC `system:sleep-check` in `main.js` (Windows only) and
  `getSleepCheck` in `preload.js`.
- New `sleep` card in PC health between the sharing card and the build
  history card: one button reads the settings, one button copies the
  summary, four tiles (sleep, hibernate, fast startup, wake timers), one row
  each for the sleep states, the hibernate, the fast startup, the sleep
  after, the wake timers and the wake devices. Wake timers on or no standby
  sleep state turns the card amber and shows the state in amber. Nothing is
  changed.
- New tests: `test/sleep-check.test.js` covers the sleep states parser, the
  power settings parser, the wake devices parser, the registry number
  parser, the duration format, the real PC shape, a modern standby laptop,
  important wake timers, the unknown values, no standby state, the runner
  calls, the non-Windows and failing runner paths;
  `test/round106.browser.test.js` covers the card at 1920, 1440 and 390 px,
  the copy button, the calm, unknown and error paths.
- New renders: `docs/renders/ezuryseth-sleep-1870-*.png`.

## Left for later

- The display off timeout (`VIDEOIDLE`) is read by the same query and is a
  good small row for a later round.
- The hibernate after timeout (`HIBERNATEIDLE`) and hybrid sleep are in the
  same query and can be added when hibernate is on.
- The last wake source (`powercfg /lastwake`) and the active wake timers
  (`powercfg /waketimers`) need admin rights on some PCs, so they were left
  out.
- The WinHTTP proxy can be read with `netsh winhttp show proxy` without
  admin rights; a row for it on the proxy card is a good small fix.
- The Windows time sync state and the last sync time are small read-only
  facts for a later round.
- A biggest folders scan still needs a faster folder walk before it can
  show honest sizes.
- TPM status needs admin rights on some PCs, so it was left out.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: five hidden calls with short timeouts, plain string work and six
  rows on screen.
- Honest states: a value that cannot be read reads `unknown`, the sleep
  states are read by their codes and the settings by their GUIDs, and the
  check only fails when all five calls fail.
- Basic English in every label, note and doc.
