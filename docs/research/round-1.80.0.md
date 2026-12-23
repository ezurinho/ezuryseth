# Round 1.80.0 - shutdown impact references

Checked 23 December 2026. Goal: find the next real gap after the pending
restart card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [XDA - A single Windows diagnostic tells you why your PC takes forever to shut down](https://www.xda-developers.com/one-windows-diagnostic-why-pc-takes-forever-to-shut-down/) | The Diagnostics-Performance log keeps shutdown delays; filter event 203 to see the file name and the total time it added to the shutdown; the example culprit was the GameInput Host Service. | The event 203 read and the plain row: name, friendly name, time to stop and added time. |
| [detection.wiki - Diagnostics-Performance events](https://detection.wiki/microsoft-windows-diagnostics-performance/) | Event 200 means Windows has shut down; 201 is an app delay, 202 a device delay and 203 a service delay in the shutdown; 300 is resume from standby. | Event 200 for the shutdown time and event 203 for the slow services. |
| [DFIRHub - Diagnostics-Performance event ID 200](https://dfirhub.com/eventlogs/diagnostics-performance/200) | Event 200 is `Windows System was shutdown` with `ShutdownStartTime`, `ShutdownEndTime`, `ShutdownTime`, `ShutdownServicesTime`, `ShutdownKernelTime`, `ShutdownIsDegradation` and `ShutdownTimeChange`. | The fields the card reads: start time, total time and the slow flag. |
| [Event Log Explorer - Windows boot performance diagnostics. Part 2](https://eventlogxp.com/blog/windows-boot-performance-diagnostics-part-2/) | Events 100, 200 and 300 are the base records for start, shutdown and resume; 101-199 and 201-299 are the details that follow. | Read 200 for the time and 203 for the items, like 100 and 101 for start. |
| [Microsoft Q&A - How to fix the ShutDown Duration is reported too High (Event ID:200)](https://learn.microsoft.com/en-au/answers/questions/5884582/how-to-fix-the-shutdown-duration-is-reported-too-h) | Event 200 holds the shutdown duration and the step times. | Plain seconds in the tiles and the summary. |
| [Microsoft Q&A - Shutdown Duration is reported too High (Event ID:200)](https://learn.microsoft.com/en-us/answers/questions/848074/under-the-shutdown-event-event-id-200-shutdown-dur) | People see a huge shutdown duration in event 200 and want to know what it means. | The card shows the last shutdown time and the slow flag in plain words. |
| [Reddit r/Windows10 - Long restart/shutdown, Event Log 200](https://www.reddit.com/r/Windows10/comments/ljryxc/long_restartshutdown_event_log_200/) | People look at event 200 when a shutdown takes long. | One button in startup budget instead of Event Viewer. |
| [TechCommunity - What makes the Restart take 10 minutes but the Shut down take 10 seconds?](https://techcommunity.microsoft.com/discussions/windows11/what-makes-the-restart-take-10-minutes-but-the-shut-down-take-10-seconds/4576875) | Shutdown and restart times differ and the log shows why. | The card reads the shutdown record, not the start record. |
| [BleepingComputer - Windows 10 takes a long time to shut down](https://www.bleepingcomputer.com/forums/t/766379/windows-10-takes-a-long-time-to-shut-down/) | Event 203 names the service that delayed the shutdown. | Rows named by service with the friendly name. |
| [TenForums - Slow shutdown with event id errors](https://www.tenforums.com/threads/slow-shutdown-with-event-id-errors.94866/) | The Diagnostics-Performance log is the place to look for slow shutdowns. | The detail line: `read from the Windows shutdown log`. |
| [HP Support - Slow boot up after update to Windows 10 2004](https://h30434.www3.hp.com/t5/Notebook-Operating-System-and-Recovery/Slow-boot-up-after-update-to-Windows-10-2004/td-p/7734065) | A sample event 200 reads `Shutdown Duration : 71282ms IsDegradation : true`. | The `ShutdownIsDegradation` flag turns the card amber. |
| [Microsoft Learn - wevtutil](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/wevtutil) | `wevtutil qe` reads events with an XPath query, a count cap, newest first and XML output. | The two read commands: event 200 capped at 10 and event 203 capped at 60. |

## What changed

- New `src/shutdown-impact.js`: reads the Diagnostics-Performance log
  through `wevtutil` (no admin rights, no window), keeps event 200 from
  that provider only for the last five shutdowns, keeps event 203 for the
  services that added time, matches the items to the newest shutdown by
  start time, drops duplicate names keeping the largest added time, sorts
  by the added time and caps the list at 6 rows. The summary reads like
  `last shutdown 10.2 s · windows flagged it as slow · 1 item logged:
  GameInputSvc (1.0 s added).` or `last shutdown 8.0 s · no slow shutdown
  item was logged.` or `no shutdown records were found.`, the detail reads
  like `read from the Windows shutdown log · last shutdown oct 19, 23:10 ·
  read-only. nothing is changed.` and the copy text starts with
  `Ezuryseth shutdown impact`.
- New IPC `system:shutdown-impact` in `main.js` (Windows only) and
  `getShutdownImpact` in `preload.js`.
- New `shutdown impact` card in startup budget between the startup impact
  card and the logon tasks card: one button reads the log, one button
  copies the summary, four tiles (last shutdown, average, slowest, slow
  items), rows with the service name, the friendly name and the time to
  stop, and the added time on the right in amber when it added 0.5 s or
  more. The card turns amber when Windows flagged the shutdown as slow or
  the items added 5 s or more. Read-only, no admin rights, nothing is
  written.
- New tests: `test/shutdown-impact.test.js` covers the event 200 and 203
  filters, the newest shutdown group, the duplicate filter, the sort, the
  calm and plural lines, the empty state, items with no record, the 6-row
  cap, the wevtutil args and the failing runner;
  `test/round99.browser.test.js` covers the card at 1920, 1440 and 390 px,
  the copy button, the empty state and the error path.
- New renders: `docs/renders/ezuryseth-shutdown-impact-1800-*.png`.

## Left for later

- Events 201 (apps) and 202 (devices) that delay a shutdown are not read
  yet; event 203 covers the services.
- Windows Update active hours, the metered connection flag and the last
  update check time are small read-only facts for a later round.
- A pending domain join (`Netlogon\JoinDomain`) is the fifth Microsoft
  restart cause; it is rare on a home PC and was left out.
- BitLocker status and the Windows time sync state need a closer look:
  one may need admin rights and the other depends on a running service.
- A biggest folders scan still needs a faster folder walk before it can
  show honest sizes.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: two `wevtutil` reads capped at 10 and 60 events, plain string
  work and at most 6 rows on screen.
- Honest states: the newest shutdown is read, items are matched to that
  shutdown, repeated names keep the largest added time, a missing record
  or item is named plainly, and the note says a slow shutdown is often a
  busy service.
- Basic English in every label, note and doc.
