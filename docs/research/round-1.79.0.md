# Round 1.79.0 - pending restart references

Checked 23 December 2026. Goal: find the next real gap after the startup
impact card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Learn - Microsoft.Windows/RebootPending](https://learn.microsoft.com/en-us/powershell/dsc/reference/resources/microsoft/windows/rebootpending/?view=dsc-3.0) | A pending restart has five causes: Windows Updates, Component-Based Servicing, pending file rename operations, a pending computer rename and a pending domain join. | The four home PC causes the card checks: update, servicing, file changes and computer name. |
| [Microsoft Q&A - From the command line, how can I tell if a reboot is pending?](https://learn.microsoft.com/en-us/answers/questions/675843/from-the-command-line-how-can-i-tell-if-a-reboot-i) | The `RebootPending` key under Component Based Servicing, the `RebootRequired` key under WindowsUpdate Auto Update and the `PendingFileRenameOperations` value under Session Manager are the flags to read. | The three registry keys the check reads. |
| [EndpointWeekly - "Pending reboot" has at least five sources](https://endpointweekly.com/blog/pending-reboot-five-sources-windows-diagnostic.html) | `RebootPending` and `PackagesPending` are keys that exist or not; `PendingFileRenameOperations` is a `REG_MULTI_SZ` value; a stuck CBS flag often means `%windir%\WinSxS\pending.xml` still holds unapplied work; read every marker before deleting anything. | Key presence checks, the `pending.xml` file check and the read-only rule. |
| [Microsoft Scripting Blog - Determine Pending Reboot Status, Part 1](https://devblogs.microsoft.com/scripting/determine-pending-reboot-statuspowershell-style-part-1/) | A community script checks the same keys and the file rename value. | Same sources, same plain names. |
| [Adam the Automator - Test Pending Reboot on Windows Servers with PowerShell](https://adamtheautomator.com/pending-reboot-registry/) | Lists the registry keys and the file rename value with sample output. | The `reg query` shape the parser reads. |
| [fleschutz/PowerShell - check-pending-reboot.ps1](https://github.com/fleschutz/PowerShell/blob/main/scripts/check-pending-reboot.ps1) | An open script checks the same keys plus the computer rename. | The computer name check. |
| [Stack Overflow - Check for pending reboots](https://stackoverflow.com/questions/21287966/check-for-pending-reboots) | Compares `ComputerName\ComputerName` with `ActiveComputerName` to spot a pending rename. | The two name values the check compares. |
| [Super User - Cancel a pending computer name change](https://superuser.com/questions/1072206/cancel-a-pending-computer-name-change-in-windows-server-2012-r2) | The active name and the next name live in two registry keys. | Same two keys, read only. |
| [Server Fault - Why does computer name change require a reboot in Windows?](https://serverfault.com/questions/531818/why-does-computer-name-change-require-a-reboot-in-windows) | A rename waits for the next start. | Plain words: `the pc will be named X at the next start (now Y).` |
| [Microsoft Learn - MoveFileExA function](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-movefileexa) | `MOVEFILE_DELAY_UNTIL_REBOOT` queues a file move or delete for the next start. | Why file changes wait for the next start. |
| [Microsoft Learn - PendMoves and MoveFile](https://learn.microsoft.com/en-us/sysinternals/downloads/pendmoves) | Sysinternals PendMoves shows the queued file renames. | The card shows the count and a few file names instead of a tool. |
| [Windows Forum - Check and Resolve Pending Reboots Before Installing Windows Updates](https://windowsforum.com/tutorials/check-and-resolve-pending-reboots-before-installing-windows-updates.419524/) | A pending restart blocks the next update. | The note says a restart clears the flags. |
| [Reddit r/WindowsHelp - Windows update won't update and keeps telling me just to restart](https://www.reddit.com/r/WindowsHelp/comments/1sbzioa/windows_update_wont_update_and_keeps_telling_me/) | People see the restart ask and want to know what is waiting. | One card that names each flag in plain words. |
| [Reddit r/Windows11 - Windows 11 tells you to "Restart now" to finish installing](https://www.reddit.com/r/Windows11/comments/1xhs77h/windows_11_tells_you_to_restart_now_to_finish/) | The restart ask is common after updates. | The update flag is named first in the summary. |
| [Reddit r/SCCM - Troubleshooting Windows Updates: Reboot Pending Loop](https://www.reddit.com/r/SCCM/comments/1aycuhu/troubleshooting_windows_updates_reboot_pending/) | A stuck pending flag loops the restart ask. | The card shows which flag is set, so a stuck one is visible. |

## What changed

- New `src/pending-restart.js`: reads the Windows restart flags with
  `reg query` (no admin rights, no window) and the file rename list with
  one small PowerShell read (the value can be megabytes long, so the
  script returns only the count and three file names). It checks the
  Windows Update `RebootRequired` key, the servicing `RebootPending` and
  `PackagesPending` keys, the `WinSxS\pending.xml` file, the
  `PendingFileRenameOperations` list and the computer name pair. Rows
  with a waiting flag come first, then flags that could not be read, then
  clear ones. The summary reads like `2 restart flags are set: file
  changes and computer name.` or `no restart flag is set right now.`, the
  detail reads like `read from the Windows restart flags · read-only.
  nothing is changed.` and the copy text starts with `Ezuryseth pending
  restart`.
- New IPC `system:pending-restart` in `main.js` (Windows only) and
  `getPendingRestart` in `preload.js`.
- New `pending restart` card in PC health under the hosts file card: one
  button reads the flags, one button copies the summary, each row shows
  the flag name, a plain line and the state (`waiting`, `clear` or
  `could not read`). Waiting rows show the state in amber and turn the
  card amber; a clean PC stays calm. Read-only, no admin rights, nothing
  is written.
- New tests: `test/pending-restart.test.js` covers the count format, the
  registry value parser, the rename json parser, the waiting-first order,
  the clean state, the singular lines, the servicing package and
  `pending.xml` cases, the unknown flags, the runner calls and the
  non-Windows and failing runner paths; `test/round98.browser.test.js`
  covers the card at 1920, 1440 and 390 px, the copy button, the clean
  state and the error path.
- New renders: `docs/renders/ezuryseth-pending-restart-1790-*.png`.

## Left for later

- Windows Update active hours, the metered connection flag and the last
  update check time are small read-only facts for a later round.
- A pending domain join (`Netlogon\JoinDomain`) is the fifth Microsoft
  cause; it is rare on a home PC and was left out.
- BitLocker status and the Windows time sync state need a closer look:
  one may need admin rights and the other depends on a running service.
- A biggest folders scan still needs a faster folder walk before it can
  show honest sizes.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: five small `reg query` reads, one PowerShell read that returns
  only a count and three names, one file check and four rows on screen.
- Honest states: a flag that cannot be read is named `could not read`, a
  clean PC reads calm, and the note says a restart clears the flags.
- Basic English in every label, note and doc.
