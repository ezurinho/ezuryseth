# Round 1.89.0 - crash dump card references

Checked 23 December 2026. Goal: find the next real gap after the time card,
and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Learn - Configure system failure and recovery options in Windows](https://learn.microsoft.com/en-us/troubleshoot/windows-client/performance/configure-system-failure-and-recovery-options) | The `CrashControl` key holds `CrashDumpEnabled` (0 none, 1 complete, 2 kernel, 3 small, 7 automatic), `AutoReboot`, `Overwrite`, `DumpFile` and `MinidumpDir`. | The crash dump parser, the dump type names and the auto restart and overwrite rows. |
| [Microsoft Learn - Overview of memory dump file options for Windows](https://learn.microsoft.com/en-us/troubleshoot/windows-server/performance/memory-dump-file-options) | A complete dump saves all memory, a kernel dump saves kernel memory, a small dump saves the stop code and the stack, and the full dump goes to `%SystemRoot%\Memory.dmp`. | The dump type lines, the dump file row and the `C:\Windows\MEMORY.DMP` default. |
| [Microsoft Learn - Kernel dump storage and clean up behavior in Windows 7](https://learn.microsoft.com/en-us/archive/blogs/wer/kernel-dump-storage-and-clean-up-behavior-in-windows-7) | Windows Error Reporting keeps the last small dumps in `%windir%\Minidump` and the count is set by `MinidumpsCount`. | The minidump folder row with the count and the newest date. |
| [Microsoft Learn - Read small memory dump files](https://learn.microsoft.com/en-us/troubleshoot/windows-client/performance/read-small-memory-dump-file) | Small dumps are saved in `%SystemRoot%\Minidump` with a `.dmp` name and a date. | The `.dmp` file filter and the newest date line. |
| [Microsoft Learn Q&A - Dump file location Windows 11 version 22H2](https://learn.microsoft.com/en-us/answers/questions/4277992/dump-file-location-windows-11-version-22h2) | People ask where the dump file went after a blue screen. | The dump file row that says `not there yet` when the file is missing. |
| [Microsoft Q&A - I can't find the MEMORY.DMP file in Windows](https://learn.microsoft.com/en-us/answers/questions/5729953/i-cant-find-the-memory-dmp-file-in-windows) | The dump file may be missing when the dump type is none or the folder was cleaned. | The amber state when the dump type is none and the plain `none` state for the missing file. |
| [Microsoft Community Hub - Where does Windows store crash dumps after a blue screen?](https://techcommunity.microsoft.com/discussions/Windows11/where-does-windows-store-crash-dumps-after-a-blue-screen/4583292) | The dump file and the minidump folder are the two places people look after a crash. | The two rows for the minidumps and the dump file. |
| [Reddit - BSOD reading minidump file](https://www.reddit.com/r/techsupport/comments/18nkkdd/bsod_reading_minidump_file/) | People look in the minidump folder to find the file to read after a blue screen. | The minidumps row with the folder path and the count. |
| [Reddit - MiniDump file for Windows crashes and BSODs](https://www.reddit.com/r/WindowsHelp/comments/190m43f/minidump_file_for_windows_crashes_and_bsods_need/) | A missing minidump is often caused by the dump settings. | The dump type row and the amber state when no dump is saved. |

## What changed

- New `src/crash-dump-check.js`: one hidden `reg query` reads the
  `CrashControl` key (no admin rights, no window): `CrashDumpEnabled`,
  `AutoReboot`, `Overwrite`, `DumpFile` and `MinidumpDir`. The module
  expands `%SystemRoot%`, `%windir%` and `%SystemDrive%`, counts the `.dmp`
  files in the minidump folder with the newest date, reads the size and
  date of the full dump and names the dump type as none, small, automatic,
  kernel or complete. The summary reads like `crash dump small · auto
  restart on · 0 minidumps · dump file none.` or `crash dump automatic ·
  auto restart off · 3 minidumps · dump file 1.2 GB.` or `crash dump none
  · auto restart on · 0 minidumps · dump file none.`, the detail reads
  `read from the Windows crash dump settings · read-only. nothing is
  changed.` and the copy text starts with `Ezuryseth crash dump`.
- New IPC `system:crash-dump-check` in `main.js` (Windows only) and
  `getCrashDumpCheck` in `preload.js`.
- New `crash dump` card in PC health between the time card and the build
  history card: one button reads the settings, one button copies the
  summary, four tiles (dump type, auto restart, minidumps, dump file), one
  row each for the dump type, the auto restart, the minidumps, the dump
  file and the overwrite. No dump type turns the card amber and shows the
  state in amber. Nothing is changed.
- New tests: `test/crash-dump-check.test.js` covers the registry number
  parser, the path expansion, the crash control parser, the age format,
  the real PC shape, saved minidumps and a full dump, one minidump and a
  missing folder, no dump type, the unknown values, the real folder and
  file readers, the runner calls, the non-Windows and failing runner paths;
  `test/round108.browser.test.js` covers the card at 1920, 1440 and 390 px,
  the copy button, the saved dumps, no dump type, unknown and error paths.
- New renders: `docs/renders/ezuryseth-crashdump-1890-*.png`.

## Left for later

- The WinHTTP proxy can be read with `netsh winhttp show proxy` without
  admin rights; a row for it on the proxy card is a good small fix.
- The display off timeout (`VIDEOIDLE`) is read by the same power query as
  the sleep card and is a good small row for a later round.
- The last successful time sync time needs `w32tm /query /status`, which
  only works while the time service is running and prints localized words,
  so it was left out.
- A biggest folders scan still needs a faster folder walk before it can
  show honest sizes.
- TPM status needs admin rights on some PCs, so it was left out.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: one hidden call with a short timeout, plain string work and
  five rows on screen.
- Honest states: a value that cannot be read reads `unknown`, a missing
  minidump folder reads `none`, a missing dump file reads `none`, and the
  check only fails when the registry call fails.
- Basic English in every label, note and doc.
