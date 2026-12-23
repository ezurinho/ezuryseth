# Round 1.81.0 - memory card references

Checked 23 December 2026. Goal: find the next real gap after the shutdown
impact card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Learn - Win32_PhysicalMemory](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-physicalmemory) | One instance per memory stick: `Capacity` in bytes, `Speed` and `ConfiguredClockSpeed` in MHz, `SMBIOSMemoryType`, `MemoryType`, `FormFactor`, `DeviceLocator`, `BankLabel`, `Manufacturer` and `PartNumber`. `FormFactor` 8 is DIMM and 12 is SODIMM. | The fields the PowerShell read asks for, the byte size format and the DIMM/SODIMM names. |
| [Microsoft Learn - Win32_PhysicalMemoryArray](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-physicalmemoryarray) | `MemoryDevices` is the number of physical slots and `MaxCapacityEx` is the maximum memory in kilobytes. | The `4 of 4 slots used` words and the `max 128 GB` detail line. |
| [Winhelponline - How to find the RAM type, speed, etc.](https://www.winhelponline.com/blog/determine-memory-module-type-ddr-ddr2-ddr3-installed/) | `MemoryType` shows 0 on DDR4 and newer, so `SMBIOSMemoryType` is the field to read: 20 DDR, 21 DDR2, 22 DDR2 FB-DIMM, 24 DDR3, 26 DDR4, 34 DDR5. | The type table with `MemoryType` as the fallback. |
| [Fettle - a free check-up for Windows PCs](https://fettle.page/) | The memory receipt shows size, type (DDR4 SO-DIMM), speed in MT/s, slot (Channel A · DIMM 0), total, slots in use and single or dual channel, and says whether a second stick would help. | The card shape: four tiles, one row per stick with the channel and slot, and plain channel words. |
| [MakeUseOf - Your RAM might be running in single-channel mode](https://www.makeuseof.com/ram-might-be-running-single-channel-mode-how-to-check/) | People check single and dual channel because one channel leaves memory speed on the table. | The `single channel` and `dual channel` words and the amber card when two sticks share one channel. |
| [RigSight - How to check if RAM is dual channel, and if XMP or EXPO is on](https://rigsight.app/blog/check-ram-dual-channel-xmp) | Task Manager shows slots used and speed; one stick means single channel; XMP or EXPO off is why memory runs below its rated speed. | The `running at 2133 MT/s (rated 3200 MT/s)` line and the note about XMP or EXPO. |
| [PC Part Picker - RAM not running at correct speeds](https://pcpartpicker.com/forums/topic/343771-ram-not-running-at-correct-speeds) | Memory runs below its rated speed when XMP or DOCP is off in the BIOS. | The note: a speed below the rated speed often means XMP or EXPO is off in the BIOS. |
| [NextOfWindows - Wrong RAM speed on Windows 11](https://www.nextofwindows.com/wrong-ram-speed-on-windows-11-fixed) | Mismatched sticks and XMP or DOCP not enabled are the most common reasons for a wrong speed. | The per-stick speed on the right and the slow flag on each stick. |
| [CGDirector - How to check if your RAM is running in dual-channel](https://www.cgdirector.com/check-ram-dual-channel/) | Task Manager shows speed and slots used, but channel mode is not always clear. | One button in PC health that reads the bank labels and names the channels. |
| [Frametide - How to check if your RAM runs in dual channel](https://frametide.de/guides/ram-dual-channel) | CPU-Z shows the channel count; Windows tools show the slot and bank labels. | Count the channels from the `BankLabel` values (`P0 CHANNEL A`, `P0 CHANNEL B`). |
| [Superuser - Interpretation of wmic memphysical output](https://superuser.com/questions/1805414/interpretation-of-wmic-memphysical-query-output-values) | `MaxCapacity` is deprecated; use `MaxCapacityEx`, which is in kilobytes. | `MaxCapacityEx * 1024` bytes for the max memory line. |
| [RAM Index - How to find out which RAM your computer takes](https://ram-index.net/en-us/guides/how-to-check-what-ram-fits/) | `MemoryDevices` is the socket count and `MaxCapacityEx` is in kilobytes. | The slot count and the max memory line. |

## What changed

- New `src/memory-info.js`: reads `Win32_PhysicalMemory` and
  `Win32_PhysicalMemoryArray` through one hidden PowerShell call (no admin
  rights, no window), keeps the size, type, form, rated and configured
  speed, channel, slot, maker and part of each stick, counts the channels
  from the bank labels and reads the slot count and the max memory from the
  memory array. The summary reads like `32 GB of memory · 4 sticks · 3200
  MT/s · dual channel · 4 of 4 slots used.` or `8 GB of memory · 1 stick ·
  2400 MT/s · single channel · 1 of 2 slots used.` or `no memory sticks were
  found.`, the detail reads like `read from the Windows memory records · 4
  of 4 slots used · max 128 GB · read-only. nothing is changed.` and the
  copy text starts with `Ezuryseth memory`.
- New IPC `system:memory-info` in `main.js` (Windows only) and
  `getMemoryInfo` in `preload.js`.
- New `memory` card in PC health between the pending restart card and the
  build history card: one button reads the memory, one button copies the
  summary, four tiles (total, sticks, speed, slots), one row per stick with
  the size, type and form, channel, slot, maker and part, and the speed on
  the right. A stick that runs below its rated speed shows its speed in
  amber, the card turns amber when a stick runs below its rated speed or two
  sticks share one channel, the list stops at 8 rows and nothing is changed.
- New tests: `test/memory-info.test.js` covers the PowerShell script, the
  stick parser, the real PC shape, the single stick laptop, the slow stick,
  the shared channel, the missing labels and slot array, the empty state,
  the 8-row cap, the DDR5 and fallback types, the size and speed formats,
  the runner calls, the non-Windows and failing runner paths;
  `test/round100.browser.test.js` covers the card at 1920, 1440 and 390 px,
  the copy button, the slow, empty and error paths.
- New renders: `docs/renders/ezuryseth-memory-1810-*.png`.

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
- The memory card reads the sticks; a memory test or a free-slot upgrade
  hint is a separate job.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: one PowerShell call with a 20 s timeout, plain string work and
  at most 8 rows on screen.
- Honest states: a missing channel label or slot array is left out instead
  of guessed, a stick below its rated speed names both speeds, two sticks in
  one channel are named plainly, and an empty read says no sticks were
  found.
- Basic English in every label, note and doc.
