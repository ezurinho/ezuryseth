# Round 1.66.0 - restarts, blue screens and Windows boot time

Checked 22 December 2026. Goal: read-only checks that answer two common
questions on a local Windows 10/11 PC with no account, no admin rights and no
network call: "why did my PC restart?" and "why is Windows slow to start?".

## What other tools do

| Tool | What it does | Gap it leaves for Ezuryseth |
| --- | --- | --- |
| Event Viewer (built in) | Opens the System and Diagnostics-Performance logs and shows raw events | Buried in several logs, no plain summary, no merge of the crash records |
| Reliability Monitor (`perfmon /rel`) | Built-in timeline of crashes, updates and installs | No copyable line, no fixed 7-day error count, no boot time |
| [WhoCrashed](https://www.resplendence.com/whocrashed) | Reads crash dumps and names the driver | Needs dump files and a driver analysis run |
| [BlueScreenView](https://www.nirsoft.net/utils/blue_screen_view.html) | Lists minidumps and marks the crashing driver | Reads the dump folder only; no power loss or restart without a dump |
| [BootRacer](https://www.greatis.com/bootracer/) | Measures boot time with its own watcher | Stays resident and keeps its own record instead of reading the Windows record |

Sources for the built-in tools: Microsoft Learn, [`perfmon`](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/perfmon)
(`/rel` starts Reliability Monitor); Microsoft Q&A on [opening Reliability Monitor](https://learn.microsoft.com/en-us/answers/questions/1632789/could-someone-just-confirm-that-this-is-how-to-fin).

## What the event log already holds

- **Kernel-Power 41** is logged on the next start after an unexpected
  shutdown. It stores `BugcheckCode` as a decimal number: 0 means Windows did
  not record a blue screen, and a non-zero `PowerButtonTimestamp` means the
  power button was held down. Source: Microsoft Learn, [Event ID 41](https://learn.microsoft.com/en-us/troubleshoot/windows-client/performance/event-id-41-restart).
- **BugCheck 1001** is logged after a blue screen. `param1` holds the stop code
  and its four parameters, `param2` the dump path. Source: [whycrashed, Event ID 1001](https://whycrashed.com/why/event-id/bugcheck-1001),
  [Microsoft Q&A example](https://learn.microsoft.com/en-us/answers/questions/4105580/event-id-1001).
- **EventLog 6008** ("the previous system shutdown was unexpected") is often
  logged seconds after 41 for the same crash. The app merges records within
  120 seconds so one crash counts once.
- **Diagnostics-Performance 100** is written once per start with `BootTime`,
  `MainPathBootTime`, `BootPostBootTime`, `BootNumStartupApps` and
  `BootIsDegradation`. `BootTime = MainPathBootTime + BootPostBootTime`:
  main path ends when the desktop appears, post boot ends when the PC is 80%
  idle. Sources: [DFIRHub event 100 sample](https://dfirhub.com/eventlogs/diagnostics-performance/100),
  [Event Log Explorer, boot performance diagnostics](https://eventlogxp.com/blog/windows-boot-performance-diagnostics-1/),
  [Super User, boot duration via Event Viewer](https://superuser.com/questions/1189336/win10-boot-time-duration-via-event-viewer).
- `wevtutil qe <channel> /q:... /f:xml` prints fixed XML field names on every
  Windows language, so the parser never reads localized text. On the test PC
  the System query took about 0.4 s and the boot query about 0.5 s with no
  shell and no PowerShell startup cost.

## Chosen features

- **Stability card** in PC health: unexpected restarts (41 and 6008, last 30
  days), blue screens with the stop code (1001 and the code inside 41), the
  top system error sources of the last 7 days, a recent-events list and a
  `copy summary` button. One crash logged by several events counts once.
- **Windows boot card** in startup budget: the last five Windows starts as
  bars (oldest to newest, newest highlighted), last boot time, average,
  slowest start, how many starts Windows flagged as slow, and a plain hint
  when the average is 60 s or more.
- Both cards run only when their button is pressed, so the boot path of the
  app stays small, and both use `wevtutil.exe` with no shell.

## Not done

- No dump analysis (WhoCrashed and BlueScreenView name a driver from dump
  files). Ezuryseth names the stop code and the time, which is what the event
  log knows without a debugger.
- No background watcher, no scheduled boot test and no resident process.
