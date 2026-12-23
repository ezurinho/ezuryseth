# Round 1.85.0 - page file card references

Checked 23 December 2026. Goal: find the next real gap after the network
card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Learn - Win32_PageFileUsage](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-pagefileusage) | The class holds the run-time state of the page file: `AllocatedBaseSize`, `CurrentUsage` and `PeakUsage` in megabytes. | The size, the in use and the peak tiles and rows. |
| [Microsoft Learn - Win32_PageFileSetting](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-pagefilesetting) | The class holds the page file parameters used when the file is created at startup: `InitialSize` and `MaximumSize` in megabytes. | The custom size range in the managed by row and the summary. |
| [Microsoft Learn - Introduction to page files](https://learn.microsoft.com/en-us/troubleshoot/windows-client/performance/introduction-to-the-page-file) | A page file is an optional hidden system file; it extends RAM, some products and services need one, and it backs system crash dumps. | The plain words in the note and the no page file warning. |
| [Microsoft Learn - How to determine the appropriate page file size](https://learn.microsoft.com/en-us/troubleshoot/windows-client/performance/how-to-determine-the-appropriate-page-file-size-for-64-bit-versions-of-windows) | The commit limit is RAM plus all page files; with no page files it is slightly less than RAM; sizing depends on the crash dump setting and the peak commit charge. | The calm wording for Windows managed and custom sizes. |
| [PDQ - What is pagefile.sys and why is it so huge?](https://www.pdq.com/blog/why-is-my-pagefile-sys-so-huge/) | People ask why the hidden file is so big and how to resize or manage it. | The size, the in use and the custom range on one card. |
| [Superuser - Windows 10 huge page file, how to limit it](https://superuser.com/questions/1663707/windows-10-huge-windows-pagefile-how-to-limited-it) | A growing page file can fill the disk; Windows automatic size is tied to RAM and shrinking it too far can make the disk thrash. | The calm wording: the card shows the range and does not tell people to shrink it. |
| [ElevenForum - Manage virtual memory paging file in Windows 11](https://www.elevenforum.com/t/manage-virtual-memory-paging-file-in-windows-11.8618/) | The page file is changed in Advanced system settings under Performance and Virtual memory. | The note line that names where to change it. |
| [Reddit - How do I shrink my page file?](https://www.reddit.com/r/WindowsHelp/comments/1b2l4h4/how_do_i_shrink_my_page_file/) | People look for the page file size and how to change it. | The `managed by` row and the note. |
| [Reddit - Pagefile won't stop growing until its maximum size](https://www.reddit.com/r/WindowsHelp/comments/1ao82gp/pagefile_wont_stop_growing_until_its_maximum_size/) | A custom maximum lets the file grow up to that size. | The custom size range in the summary. |
| [Reddit - Pagefile ballooned to 83 GB](https://www.reddit.com/r/pchelp/comments/166oj0d/im_running_windows_11_and_noticed_my_pagefile_had/) | A big custom page file can eat a lot of disk space. | The size and the custom range shown plainly. |

## What changed

- New `src/page-file.js`: one hidden PowerShell call reads
  `Win32_ComputerSystem` (`AutomaticManagedPagefile`),
  `Win32_PageFileUsage` (`AllocatedBaseSize`, `CurrentUsage`, `PeakUsage`)
  and `Win32_PageFileSetting` (`InitialSize`, `MaximumSize`) (no admin
  rights, no window, 12 s timeout). The module turns megabytes into `48 GB`
  or `3.7 GB`, reads the custom size range and names the managed state as
  `windows` or `custom`. The summary reads like `page file 48 GB · 3.7 GB in
  use · peak 13.6 GB · custom size from 48 GB to 96 GB.` or `page file
  16 GB · 2.1 GB in use · peak 4 GB · windows manages the size.` or `no page
  file is set.`, the detail reads `read from the Windows page file settings
  · read-only. nothing is changed.` and the copy text starts with
  `Ezuryseth page file`.
- New IPC `system:page-file` in `main.js` (Windows only) and `getPageFile`
  in `preload.js`.
- New `page file` card in PC health between the network card and the build
  history card: one button reads the settings, one button copies the
  summary, four tiles (size, in use, peak, managed), one row each for the
  page file, the in use, the peak and the managed by. A page file that is
  80% in use or more turns the card amber, shows the in use state in amber
  and adds `almost full` to the summary; no page file turns the card amber
  and says what needs one. Nothing is changed.
- New tests: `test/page-file.test.js` covers the PowerShell query, the size
  format, the page file parser, the real PC shape, the Windows managed page
  file, the one bound custom sizes, the zero setting, the almost full page
  file, the no page file state, the more than one page file rows, the runner
  calls, the non-Windows and failing runner paths;
  `test/round104.browser.test.js` covers the card at 1920, 1440 and 390 px,
  the copy button, the warn, no page file and error paths.
- New renders: `docs/renders/ezuryseth-pagefile-1850-*.png`.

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
- TPM status needs admin rights on some PCs, so it was left out.
- The WinHTTP proxy and the auto-detect flag live in binary registry values;
  they were left out to keep the proxy card simple and honest.
- The WinHTTP proxy can be read with `netsh winhttp show proxy` without
  admin rights; a row for it on the proxy card is a good small fix.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: one PowerShell call with a 12 s timeout, plain string work and
  four rows on screen.
- Honest states: no page file reads `no page file is set.`, a zero setting
  reads `windows sets the size.`, a one bound custom size reads `custom size
  from 48 GB.` or `custom size up to 96 GB.`, and more than one page file is
  named in the page file row.
- Basic English in every label, note and doc.
