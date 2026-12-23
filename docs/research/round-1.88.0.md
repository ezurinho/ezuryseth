# Round 1.88.0 - time card references

Checked 23 December 2026. Goal: find the next real gap after the sleep
card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Learn - Windows Time service tools and settings](https://learn.microsoft.com/en-us/windows-server/networking/windows-time-service/windows-time-service-tools-and-settings) | The Windows Time service (W32Time) synchronizes the date and time; a domain-joined computer syncs through a domain hierarchy, and a workgroup PC uses the configured NTP servers. | The time sync row, the domain and ntp states and the time server row. |
| [Microsoft Support - Set time, date, and time zone settings in Windows](https://support.microsoft.com/en-us/windows/experience/personalization/set-time-date-and-time-zone-settings-in-windows) | Time, date and time zone are set in Settings under Time and language, and the clock can sync automatically. | The note line that names where to change the settings. |
| [Microsoft Learn - sc.exe config](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/sc-config) | A service start type is 2 Automatic, 3 Manual (demand) or 4 Disabled. | The time service row with the `auto`, `demand` and `disabled` states. |
| [winreg-kb - Time zones registry key](https://github.com/libyal/winreg-kb/blob/main/docs/sources/system-keys/Time-zones.md) | `HKLM\SYSTEM\CurrentControlSet\Control\TimeZoneInformation` holds `TimeZoneKeyName`, `Bias`, `ActiveTimeBias`, `DaylightStart` and `DynamicDaylightTimeDisabled`. | The time zone parser and the UTC offset from the bias in minutes. |
| [GitHub - Windows UTC Time](https://github.com/StellarSand/Windows-UTC-Time) | Dual boot with Linux needs `RealTimeIsUniversal` set to 1 so Windows treats the BIOS clock as UTC. | The bios clock row and the `good for dual boot with linux.` line. |
| [Reddit - Windows clock not always syncing](https://www.reddit.com/r/WindowsHelp/comments/1gr6q1b/windows_clock_not_always_syncing/) | People ask why the clock drifts and whether time sync is on. | The time sync row and the amber state when sync is off. |
| [Reddit - Does anyone know how to fix a PC clock](https://www.reddit.com/r/techsupport/comments/11jssc/does_anyone_know_how_to_fix_a_pc_clock/) | A wrong clock is a common question and the time zone and daylight saving are the first things to check. | The time zone and daylight saving rows. |
| [Reddit - Date/Time issue on new laptop](https://www.reddit.com/r/Windows11/comments/123kkhr/datetime_issue_on_new_laptop/) | A new PC can have the wrong time zone or a stopped time service. | The time zone tile and the time service row. |
| [Reddit - Seriously now, why is my time sync ALWAYS wrong?](https://www.reddit.com/r/Windows10/comments/hhtzos/seriously_now_why_is_my_time_sync_always_wrong/) | People look for the time server and the sync type when the clock keeps drifting. | The time server row with the server list and the sync type. |

## What changed

- New `src/time-check.js`: three hidden calls run in parallel (no admin
  rights, no window): `reg query` reads the `TimeZoneInformation` key (zone
  name, bias, daylight saving switch, daylight start and
  `RealTimeIsUniversal`), `reg query` reads the `W32Time` `Parameters` key
  (sync type and server list) and `sc qc w32time` reads the time service
  start type. The module turns the bias into a `utc-06:00` offset, strips
  the `,0x` server flags and names the sync type as ntp, domain, all or off.
  The summary reads like `time zone utc-06:00 central standard time ·
  daylight saving on · time sync ntp · server 0.pool.ntp.org.` or `time
  zone utc+01:00 w. europe standard time · daylight saving off · time sync
  domain · server domain.` or `time zone unknown · daylight saving unknown
  · time sync unknown · server unknown.`, the detail reads `read from the
  Windows time settings · read-only. nothing is changed.` and the copy text
  starts with `Ezuryseth time`.
- New IPC `system:time-check` in `main.js` (Windows only) and
  `getTimeCheck` in `preload.js`.
- New `time` card in PC health between the sleep card and the build history
  card: one button reads the settings, one button copies the summary, four
  tiles (time zone, daylight saving, time sync, server), one row each for
  the time zone, the daylight saving, the time sync, the time server, the
  time service and the bios clock. Time sync off, a disabled time service
  or ntp with no server turns the card amber and shows the state in amber.
  Nothing is changed.
- New tests: `test/time-check.test.js` covers the registry number parser,
  the UTC offset format, the time zone parser, the time service parser, the
  W32Time parser, the real PC shape, time sync off, a disabled time
  service, ntp with no server, a domain clock, a UTC zone with the bios
  clock on UTC, the unknown values, the runner calls, the non-Windows and
  failing runner paths; `test/round107.browser.test.js` covers the card at
  1920, 1440 and 390 px, the copy button, the warn, domain, unknown and
  error paths.
- New renders: `docs/renders/ezuryseth-time-1880-*.png`.

## Left for later

- The last successful sync time needs `w32tm /query /status`, which only
  works while the time service is running and prints localized words, so it
  was left out.
- The display off timeout (`VIDEOIDLE`) is read by the same power query as
  the sleep card and is a good small row for a later round.
- The WinHTTP proxy can be read with `netsh winhttp show proxy` without
  admin rights; a row for it on the proxy card is a good small fix.
- The crash dump settings (`CrashControl`) and the minidump folder are a
  good small card for a later round.
- A biggest folders scan still needs a faster folder walk before it can
  show honest sizes.
- TPM status needs admin rights on some PCs, so it was left out.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: three hidden calls with short timeouts, plain string work and
  six rows on screen.
- Honest states: a value that cannot be read reads `unknown`, the UTC
  offset comes from the bias in minutes, a zero `DaylightStart` means the
  zone has no daylight saving, and the check only fails when all three
  calls fail.
- Basic English in every label, note and doc.
