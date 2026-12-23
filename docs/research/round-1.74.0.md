# Round 1.74.0 - restore points references

Checked 23 December 2026. Goal: find the next real gap after the Windows
settings card, and add it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Reddit r/Windows11 - Windows Restore Points](https://www.reddit.com/r/Windows11/comments/1iit728/windows_restore_points/) | People ask if Windows still makes restore points and how to see them. | A read-only list of the restore points on this PC with dates. |
| [Reddit r/pcmasterrace - How much disk space should I allocate to the system restore?](https://www.reddit.com/r/pcmasterrace/comments/16hdedt/how_much_disk_space_should_i_allocate_to_the/) | People want to know what System Restore keeps and when it runs. | The card names System Protection when there are no points. |
| [Reddit r/techsupport - Is there a way to create a permanent restore point?](https://www.reddit.com/r/techsupport/comments/111w8ta/is_there_a_way_to_create_a_permanent_restore/) | People look for their restore points before a big change. | The card sits in PC health next to the other read-only checks. |
| [Microsoft Learn - Get-ComputerRestorePoint](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.management/get-computerrestorepoint?view=powershell-5.1) | The cmdlet lists the restore points on the local computer. | The check runs `Get-ComputerRestorePoint` through PowerShell. |
| [Microsoft Learn - SystemRestore class](https://learn.microsoft.com/en-us/windows/win32/sr/systemrestore) | A restore point has `Description`, `CreationTime`, `SequenceNumber` and `RestorePointType`. | The parser reads those four fields. |
| [Microsoft Learn - SystemRestore class types](https://learn.microsoft.com/en-us/windows/win32/sr/systemrestore) | `RestorePointType` values: 0 application install, 1 application uninstall, 10 driver install, 12 modify settings, 13 cancelled operation. | Those values get plain labels; other values read `type N`. |
| [ElevenForum - System Restore - show all restore points](https://www.elevenforum.com/t/system-restore-show-all-restore-points.20800/) | The System Restore window only shows some points; people want the full list. | The card lists every point, newest first, up to 20 rows. |
| [ElevenForum - See List of Available Restore Points in Windows 11](https://www.elevenforum.com/t/see-list-of-available-restore-points-in-windows-11.12864/) | The list can be read from PowerShell without opening System Restore. | The check needs no admin prompt and no window. |
| [ElevenForum - Automatic daily Restore points](https://www.elevenforum.com/t/automatic-daily-restore-points.29683/) | Windows makes restore points on its own for updates and some changes. | The summary names the latest point and its description. |
| [WindowsForum - Fix System Restore not working and restore points missing](https://windowsforum.com/tutorials/fix-windows-10-11-system-restore-not-working-and-restore-points-missing.409283/) | No restore points usually means System Protection is off. | An empty list turns the card amber and names System Protection. |
| [Superuser - How can I list all system restore points?](https://superuser.com/questions/461592/how-can-i-list-all-system-restore-points) | `Get-ComputerRestorePoint` is the simple way to list them. | The copy text has one plain line per point. |

## What changed

- New `src/restore-points.js`: runs `Get-ComputerRestorePoint` through
  PowerShell (15 s timeout, no admin prompt, no window), reads the sequence
  number, description, creation time and type, turns the WMI date into
  `YYYY-MM-DD HH:MM`, sorts newest first and caps the list at 20 rows.
  Summary like `2 restore points · latest 2026-12-22 21:33 (Windows Update).`
  or `no restore points found.`, detail `read 2 restore points · read-only.
  nothing is changed.` and a plain copy text that starts with `Ezuryseth
  restore points`. No restore points turns the card amber and names System
  Protection. A disabled System Restore message reads as zero points; any
  other failure is an error.
- New IPC `system:restore-points` in `main.js` (Windows only) and
  `getRestorePoints` in `preload.js`.
- New `restore points` card in PC health under the windows settings card:
  one button reads the list, rows with description, date, type and sequence
  number, an amber empty state, an error state and a `copy summary` button.
  Read-only, no admin rights.
- New tests: `test/restore-points.test.js` covers the WMI date parser, the
  type labels, the sort, the summary, the detail line, the copy text, the
  20-row cap, the disabled message and the failing runner;
  `test/round93.browser.test.js` covers the card at 1920, 1440 and 390 px,
  the copy button, the empty state and the error path.
- New renders: `docs/renders/ezuryseth-restore-points-1740-*.png`.

## Left for later

- A biggest folders scan was tried first: a full folder walk of the user
  profile took more than 5 seconds and still stopped at the scan limit on
  this PC, so the sizes would be partial and misleading. It can come back
  with a faster walk or a longer budget.
- Driver dates (`Win32_PnPSignedDriver`) and the Windows Update active hours
  are small read-only facts for a later round.

## Rules kept

- Read-only: no restore point is created, changed or deleted, and no admin
  prompt is shown.
- Bounded: the PowerShell query has a 15 second timeout, the list is capped
  at 20 rows and the copy text stays plain.
- Honest states: an empty list names System Protection, an unknown type
  reads `type N`, and a failed query shows a plain retry line.
- Basic English in every label, guidance line and doc.
