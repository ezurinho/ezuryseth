# Round 1.82.0 - firmware card references

Checked 23 December 2026. Goal: find the next real gap after the memory
card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Learn - Win32_BIOS](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-bios) | `Manufacturer`, `SMBIOSBIOSVersion`, `ReleaseDate` and `Version` describe the BIOS; `ReleaseDate` is a CIM datetime. | The BIOS fields the PowerShell read asks for and the BIOS date. |
| [Microsoft Learn - Win32_BaseBoard](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-baseboard) | `Manufacturer`, `Product` and `Version` describe the board. | The board row and the board tile. |
| [Microsoft Learn - Win32_ComputerSystem](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-computersystem) | `PCSystemType` and `PCSystemTypeEx` name the PC type: 1 Desktop, 2 Mobile, 3 Workstation, 4 Enterprise Server, 5 SOHO Server, 6 Appliance PC, 7 Performance Server, 8 Slate, 9 Maximum. | The `desktop`, `laptop`, `workstation`, `server`, `appliance` and `tablet` words, with `PCSystemTypeEx` first and `PCSystemType` as fallback. |
| [ASUS - How to check the model name and BIOS version](https://www.asus.com/us/support/faq/1030673/) | The BIOS Version/Date field in System Information is where people read the BIOS version and date. | One button in PC health instead of System Information. |
| [TechTarget - How IT admins can check BIOS or UEFI versions in Windows 11](https://www.techtarget.com/news/How-IT-admins-can-check-BIOS-or-UEFI-versions-in-Windows-11/848763/) | The BIOS Version/Date entry in the system summary and the command line tools both show the version. | The BIOS version and date in the summary and the tiles. |
| [Reddit r/RigBuild - How do I find out what BIOS version I have?](https://www.reddit.com/r/RigBuild/comments/1rk5575/how_do_i_find_out_what_bios_version_i_have/) | BIOS updates come up when troubleshooting random PC issues, newer CPUs or RAM compatibility. | The BIOS date and the plain note about a newer BIOS. |
| [HowToGeek - How to check your BIOS version and update it](https://www.howtogeek.com/196916/how-to-check-your-bios-version-and-update-it/) | The BIOS version is shown in System Information and in the BIOS setup menu. | The board and BIOS rows with the maker and version. |
| [Fettle - a free check-up for Windows PCs](https://fettle.page/) | The receipt lists the board and the BIOS version with its date (for example `N23ET86W (1.61) · 18 May 2023`). | The card shape: board, BIOS version and date, and the PC type. |
| [TechMitra - PowerShell commands to check PC details](https://techmitra.in/powershell-commands-to-check-pc-details-serial-number/) | `Get-CimInstance Win32_BIOS | Select Manufacturer, SMBIOSBIOSVersion, ReleaseDate` shows the BIOS version and date. | The PowerShell fields in the one hidden call. |
| [Ars OpenForum - Can I trust this hardware now? Firmware, updating, security](https://arstechnica.com/civis/threads/can-i-trust-this-hardware-now-firmware-updating-security.1504430/) | People check the board firmware version and date when they want to know if security fixes are missing. | The amber card when the BIOS is 3 years or older. |
| [Lemmy - How do I manually check for BIOS security updates from my motherboard manufacturer?](https://old.lemmy.net.au/post/719107) | The BIOS version and the maker site are the two things needed to look for a BIOS update. | The note: check the maker site before you update. |

## What changed

- New `src/firmware-info.js`: reads `Win32_BIOS`, `Win32_BaseBoard` and
  `Win32_ComputerSystem` through one hidden PowerShell call (no admin
  rights, no window), reads the BIOS date from `ReleaseDate`, names the PC
  type from `PCSystemTypeEx` with `PCSystemType` as fallback, shortens the
  maker names (`Gigabyte Technology Co., Ltd.` -> `Gigabyte`) and turns the
  board, the BIOS and the PC type into plain lines. The summary reads like
  `board Gigabyte Z790 AORUS ELITE AX · bios FHc from 2023-11-09 (3 years
  old) · desktop.` or `board ASRock B650M.` or `no firmware records were
  found.`, the detail reads like `read from the Windows firmware records ·
  bios by American Megatrends · read-only. nothing is changed.` and the
  copy text starts with `Ezuryseth firmware`.
- New IPC `system:firmware-info` in `main.js` (Windows only) and
  `getFirmwareInfo` in `preload.js`.
- New `firmware` card in PC health between the memory card and the build
  history card: one button reads the firmware, one button copies the
  summary, four tiles (bios, bios date, board, type), one row each for the
  board, the BIOS and the PC type with the maker, version and family. A
  BIOS 3 years or older turns the card amber and shows the date in amber,
  and nothing is changed.
- New tests: `test/firmware-info.test.js` covers the PowerShell script, the
  short maker names, the firmware parser, the real PC shape, the recent
  BIOS, the laptop and tablet types, the missing pieces, the empty state,
  the runner calls, the non-Windows and failing runner paths;
  `test/round101.browser.test.js` covers the card at 1920, 1440 and 390 px,
  the copy button, the calm, empty and error paths.
- New renders: `docs/renders/ezuryseth-firmware-1820-*.png`.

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
- The proxy settings check (a hijacked proxy or setup script) is a good
  next read-only security card.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: one PowerShell call with a 20 s timeout, plain string work and
  three rows on screen.
- Honest states: a missing maker, version or date is left out instead of
  guessed, the BIOS date is the date Windows reports, and an old BIOS is
  named with its age in plain words.
- Basic English in every label, note and doc.
