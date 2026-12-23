# Round 1.70.0 - system space references

Checked 22 December 2026. Goal: find the biggest thing users still miss in a
Windows cleanup and health app, and add it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Reddit r/WindowsHelp - What is using 40 GB of space on my C drive?](https://www.reddit.com/r/WindowsHelp/comments/1wu8ae1/what_is_using_40_gb_of_space_on_my_c_drive/) | The first answer is almost always the same: open Settings > Storage and the space sits under "System & reserved", not in Downloads. Users cannot tell which file is big or what is safe to touch. | A read-only block that names each big Windows file and folder with its size and one plain line about what it is. |
| [Reddit r/Windows11 - How to reduce the size of "System files" in "System & reserved"?](https://www.reddit.com/r/Windows11/comments/1hikwiu/how_to_reduce_the_size_of_this_system_files_in/) | People guess and delete WinSxS or the Installer folder, then break updates or app repair. The safe answer is Disk Cleanup, Storage settings and `powercfg /h off`. | Guidance lines that say `leave on` for the page file, swap file, WinSxS and the Installer cache, and name the safe tool for the rest. |
| [Reddit r/WindowsHelp - SoftwareDistribution folder taking around 40% of C](https://www.reddit.com/r/WindowsHelp/comments/1sfgqdx/softwaredistribution_folder_taking_around_40_of_c/) | The update download cache is a common surprise. The safe clear is Disk Cleanup > Windows Update Cleanup or Settings > Temporary files, not a manual delete while Windows is running. | The Windows Update cache row with its size and the Disk Cleanup path. |
| [Reddit r/techsupport - Windows system and reserved data](https://www.reddit.com/r/techsupport/comments/1rjstrv/windows_system_and_reserved_data/) | Users want a simple list of what makes up the reserved block and what is not counted. | WinSxS and System Restore points are shown as `not counted` with a plain reason instead of a guessed size. |
| [Microsoft Support - Storage settings in Windows](https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/storage-settings-in-windows) | Storage settings groups temporary files (Windows Update Cleanup, Delivery Optimization Files, previous Windows installation) and keeps System & reserved separate. | The same names in the rows, so the app matches what Windows shows. |
| [Microsoft Support - Free up drive space in Windows](https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/free-up-drive-space-in-windows) | Disk Cleanup and Storage settings are the supported ways to clear update files, previous installs and temp files. | The `disk cleanup` and `settings` actions in the copy text. |
| [pcrepairatlas - System & Reserved Storage in Windows 11: What's Safe](https://pcrepairatlas.com/system-and-reserved-storage-windows-11/) | Lists hiberfil.sys, pagefile.sys, swapfile.sys, Windows.old, WinSxS, Windows Update cache, Delivery Optimization, Installer, crash dumps, Windows Temp and restore points, and marks which ones are safe to clear. | The eleven items in `src/system-space.js` and the `safe to clear`, `cleanup pass`, `disk cleanup`, `settings`, `admin command` and `leave on` actions. |
| [pcrepairatlas - Windows 11 C Drive Full: Find the Cause, Free Space Safely](https://pcrepairatlas.com/windows-11-c-drive-full/) | A size list first, then one safe action per item. Deleting system folders by hand is the usual way people make it worse. | The scan only reads sizes. It never deletes, moves or changes anything. |
| [Raphire/Win11Debloat - Features](https://github.com/Raphire/Win11Debloat/wiki/Features) | A popular debloat script covers Recall, Copilot, Edge AI and other tweaks. Ezuryseth already has 96 tweaks for those, so more tweaks would repeat what is there. | Confirmed the gap is not more tweaks; it is showing where the system space went. |
| [How-To Geek - What Is hiberfil.sys and How Do I Delete It?](https://www.howtogeek.com/15140/what-is-hiberfil-sys-and-how-do-i-delete-it/) | The supported way to remove the hibernation file is `powercfg /h off` in an admin terminal. Deleting the file by hand does not work. | The hibernation row guidance names `powercfg /h off`. |
| [Microsoft Learn - DISM /Cleanup-Image /StartComponentCleanup](https://learn.microsoft.com/en-us/windows-hardware/manufacture/desktop/dism-operating-system-package-servicing-command-line-options) | WinSxS should not be deleted. An admin can shrink old component versions with `DISM /Online /Cleanup-Image /StartComponentCleanup`. | The WinSxS row says `leave on` and names the DISM command. |

## What changed

- New `src/system-space.js`: a read-only scan of eleven items on the system
  drive. Files are measured with `stat`; folders are walked with a time
  budget, a depth limit of 8 and an entry cap per item. A walk that hits its
  budget is marked `partial`; a folder that cannot be read is marked
  `unreadable`; a missing path is marked `missing`; WinSxS and System Restore
  points are marked `not counted`. Rows are sorted biggest counted first.
- New IPC `storage:system-space` in `main.js` (Windows only) and
  `getSystemSpace` in `preload.js`.
- New `system space` block in the storage card: one button reads the sizes,
  each row shows the name, the plain guidance and the size or state, and
  `copy summary` puts the plain lines on the clipboard. Nothing is deleted and
  no admin rights are needed.
- New tests: `test/system-space.test.js` covers the scan, the states, the
  summary, the copy text and the root normalization;
  `test/round89.browser.test.js` covers the block at 1920, 1440 and 390 px,
  the copy button and the error path.
- New renders: `docs/renders/ezuryseth-system-space-1700-*.png`.

## Rules kept

- Read-only: no delete, no move, no registry write, no admin prompt.
- Bounded: every folder walk has a time budget, a depth limit and an entry
  cap, so the card cannot hang the app.
- Honest states: a folder that hit its budget says `partial`, a folder that
  cannot be read says `could not read`, and WinSxS and restore points say
  `not counted` instead of a guessed number.
- Basic English in every label, guidance line and doc.
