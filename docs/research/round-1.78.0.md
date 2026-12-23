# Round 1.78.0 - startup impact references

Checked 23 December 2026. Goal: find the next real gap after the hosts file
card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Learn - wevtutil](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/wevtutil) | `wevtutil qe` reads events from a log with an XPath query, `/c` caps the count, `/rd:true` reads newest first and `/f:xml` returns the event XML. | The read command: `qe` on the Diagnostics-Performance log, query `*[System[(EventID=101)]]`, cap 60, newest first, XML. |
| [DFIRHub - Diagnostics-Performance event 101](https://dfirhub.com/eventlogs/diagnostics-performance/101) | Event 101 is `Boot Performance Monitoring Degradation` from `Microsoft-Windows-Diagnostics-Performance/Operational`. The event data holds `StartTime`, `Name`, `FriendlyName`, `TotalTime`, `DegradationTime`, `Path`, `Version` and `CompanyName`. | The fields the card reads and the provider plus event id filter. |
| [EricZimmerman/evtx - event 101 map](https://github.com/EricZimmerman/evtx/blob/master/evtx/Maps/Microsoft-Windows-Diagnostics-Performance-Operational_Microsoft-Windows-Diagnostics-Performance_101.map) | A real map of the same event: `Name`, `FriendlyName`, `DegradationTime` and `StartTime` in the event data, one event per slow app or service. | The same field names, and the sample event with `svchost.exe`, `Host Process for Windows Services`, `TotalTime 3865`, `DegradationTime 1341`. |
| [Event Log Explorer - Windows boot performance diagnostics. Part 2](https://eventlogxp.com/blog/windows-boot-performance-diagnostics-part-2/) | Event 100 is the overall boot record and the events 101-199 list what made it slower. | Read the slow items, not the boot record (the boot card already covers 100). |
| [Event Log Explorer - Windows boot performance diagnostics. Part 1](https://eventlogxp.com/blog/windows-boot-performance-diagnostics-1/) | The Diagnostics-Performance log is where Windows writes why a start was slow. | The plain detail line: `read from the Windows startup log`. |
| [MakeUseOf - Windows already logs why your PC starts up slowly](https://www.makeuseof.com/windows-already-logs-why-pc-starts-up-slowly-check-it/) | Windows writes slow start items to the event log and people rarely look at it. | One button in startup budget instead of digging in Event Viewer. |
| [Stack Overflow - How to get boot time from Diagnostics-Performance](https://stackoverflow.com/questions/56560883/how-to-get-boot-time-from-diagnostics-performance) | Event 100 gives the boot time and the millisecond values are plain numbers. | Plain seconds in the rows (`82.3 s`), not raw milliseconds. |
| [Winaero - How the Windows Task Manager calculates Startup Impact](https://winaero.com/how-the-windows-8-task-manager-calculates-startup-impact-of-apps/) | Task Manager shows a startup impact per app from the same boot data. | The name `startup impact` that people already know. |
| [Microsoft Support - Configure Startup applications in Windows](https://support.microsoft.com/en-us/windows/experience/startup-boot/configure-startup-applications-in-windows) | Startup apps can be turned off in Task Manager and Settings. | The note says some items are Windows services, so a big number is not always a fault. |
| [Super User - Windows 11 boots slowly with Boot Degradation (ID 101)](https://superuser.com/questions/1808138/windows-11-boots-slowly-tens-of-minutes-with-boot-degradation-id-101-in-ev) | People see event 101 and want to know which app is slow. | Rows named by exe with the friendly name and the added time. |
| [Reddit r/TechnologyProTips - Use Windows Event Viewer to identify what's slow](https://www.reddit.com/r/TechnologyProTips/comments/1r2m5wv/tpt_use_windows_event_viewer_to_identify_exactly/) | A popular tip: open the event log to see what slows the start. | The card does the same read in one click. |
| [Reddit r/Windows11 - Fixed slow startup apps on Windows 11](https://www.reddit.com/r/Windows11/comments/1xteavn/psa_fixed_slow_startup_apps_on_windows_11/) | Slow startup apps are a common complaint. | The slowest items come first and the count over 5 s is in the summary. |
| [Reddit r/WindowsHelp - Slow bootup and working for a few minutes](https://www.reddit.com/r/WindowsHelp/comments/1hqfcub/slow_bootup_and_working_for_a_few_minutes_windows/) | After a slow start people want to know what ran. | The card sits next to the Windows boot card and the logon tasks card. |
| [Microsoft Q&A - Startup delays](https://learn.microsoft.com/en-us/answers/questions/2494882/startup-delays) | Event 101 repeats for each slow app of the same start. | Events are grouped by start time; repeated names keep the largest added time. |

## What changed

- New `src/startup-impact.js`: reads the Diagnostics-Performance log
  through `wevtutil` (no admin rights, no window), keeps event 101 from
  that provider only, groups the events by the start time, keeps the
  newest start, drops duplicate names keeping the largest added time,
  sorts by the added time and caps the list at 8 rows. The summary reads
  like `4 items logged at the last start · 3 took over 5 s longer than
  usual · slowest MsMpEng.exe (77.3 s longer).` or `no slow startup items
  were logged.`, the detail reads like `read from the Windows startup
  log · start oct 20, 19:58 · read-only. nothing is changed.` and the
  copy text starts with `Ezuryseth startup impact`.
- New IPC `system:startup-impact` in `main.js` (Windows only) and
  `getStartupImpact` in `preload.js`.
- New `startup impact` card in startup budget between the Windows boot
  card and the logon tasks card: one button reads the log, one button
  copies the summary, each row shows the exe, the friendly name, the
  total time to start and the added time on the right. Rows with 5 s or
  more added show the added time in amber; the card stays calm. Read-only,
  no admin rights, nothing is written.
- New tests: `test/startup-impact.test.js` covers the time format, the
  event and provider filter, the newest start group, the duplicate
  filter, the sort, the 5 s slow line, the singular summary, the empty
  state, the 8-row cap, the `StartTime` fallback and the failing runner;
  `test/round97.browser.test.js` covers the card at 1920, 1440 and
  390 px, the copy button, the empty state and the error path.
- New renders: `docs/renders/ezuryseth-startup-impact-1780-*.png`.

## Left for later

- Windows Update active hours, the metered connection flag and the last
  update check time are small read-only facts for a later round.
- BitLocker status and the Windows time sync state need a closer look:
  one may need admin rights and the other depends on a running service.
- A biggest folders scan still needs a faster folder walk before it can
  show honest sizes.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: one `wevtutil` read capped at 60 events, plain string work and
  at most 8 rows on screen.
- Honest states: the newest start is read, repeated names keep the
  largest added time, events with no `StartTime` use the event time, and
  the note says some items are Windows services.
- Basic English in every label, note and doc.
