# Round 1.92.0 - defender card references

Checked 23 December 2026. Goal: find the next real gap after the privacy
card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Learn - Evaluate Microsoft Defender Antivirus using PowerShell](https://learn.microsoft.com/en-us/defender-endpoint/microsoft-defender-antivirus-using-powershell) | `Get-MpComputerStatus` returns the real-time state, the signature version and date, the last quick and full scan and the tamper state; `Get-MpPreference` returns the exclusions and the PUA setting. | One hidden PowerShell call that reads both cmdlets. |
| [Microsoft Learn - Exclusions in Microsoft Defender Antivirus](https://learn.microsoft.com/en-us/defender-endpoint/microsoft-defender-antivirus-exclusions-overview) | Exclusions let files, folders, processes and addresses skip the scan, and malware can hide in an excluded folder. | The exclusions row and the amber state when anything is excluded. |
| [Microsoft Learn - Configure custom exclusions for Microsoft Defender Antivirus](https://learn.microsoft.com/en-us/defender-endpoint/microsoft-defender-antivirus-exclusions-configure) | The four exclusion lists are `ExclusionPath`, `ExclusionExtension`, `ExclusionProcess` and `ExclusionIpAddress`. | The four counts in the exclusions row. |
| [Microsoft Learn - Detect and block potentially unwanted applications](https://learn.microsoft.com/en-us/defender-endpoint/detect-block-potentially-unwanted-apps-microsoft-defender-antivirus) | PUA protection blocks adware and bundlers and is off by default. | The pua protection row and the amber state when it is off. |
| [Microsoft Learn - Tamper protection overview](https://learn.microsoft.com/en-us/defender-endpoint/tamper-protection-overview) | Tamper protection stops apps from changing the Defender settings. | The tamper protection row and the amber state when it is off. |
| [Microsoft Learn - Protect Microsoft Defender Antivirus exclusions](https://learn.microsoft.com/en-us/defender-endpoint/tamper-protection-antivirus-exclusions) | Tamper protection also protects the exclusion list. | The tamper protection row. |
| [Microsoft Learn - Configure tamper protection for Microsoft Defender](https://learn.microsoft.com/en-us/defender-endpoint/tamper-protection-windows-configure) | Tamper protection is turned on in Windows Security under Virus and threat protection settings. | The note line that names Windows Security. |
| [Microsoft Q&A - Potentially unwanted application protection - turning on](https://learn.microsoft.com/en-us/answers/questions/3820987/potentially-unwanted-application-protection-turnin) | People ask where the PUA switch is and why it is off. | The pua protection row. |
| [Microsoft Q&A - Windows Security skipped 1 file, how can I see what it was?](https://learn.microsoft.com/en-us/answers/questions/3272128/windows-security-skipped-1-file-how-can-i-see-what) | People ask why a file was skipped by the scan. | The exclusions row with the count and the kinds. |
| [Microsoft Q&A - Definition Update for Windows Defender Antivirus fails](https://learn.microsoft.com/en-us/answers/questions/2802994/definition-update-for-windows-defender-antivirus-k) | People ask why the signatures are out of date. | The signatures row with the version and the age. |
| [ElevenForum - Is my Defender stuck on yesterdays definitions?](https://www.elevenforum.com/t/is-my-defender-stuck-on-yesterdays-definitions.48775/) | People check the signature date when they think Defender is stale. | The signatures row and the amber state after 7 days. |
| [ElevenForum - I Disabled Real Time Protection but Windows Defender Is still Running](https://www.elevenforum.com/t/i-disabled-real-time-protection-but-windows-defender-is-still-running.11935/) | People ask what the real-time switch really does. | The real-time protection row. |
| [ElevenForum - Turn On or Off Tamper Protection in Windows 11](https://www.elevenforum.com/t/turn-on-or-off-tamper-protection-for-microsoft-defender-antivirus-in-windows-11.3973/) | People look for the tamper protection switch. | The tamper protection row. |
| [Superuser - How to enable/disable real time monitoring in Windows?](https://superuser.com/questions/1687523/how-to-enable-disable-real-time-monitoring-in-windows) | The real-time state is a common question after a slow down or a false alarm. | The real-time protection row. |

## What changed

- New `src/defender-check.js`: one hidden PowerShell call (no admin rights,
  no window, 20 s timeout, 4.6 s on the real PC) reads
  `Get-MpComputerStatus` and `Get-MpPreference`: the real-time protection,
  the tamper protection, the signature version and date, the last quick
  and full scans, the PUA protection and the four exclusion counts. The
  WMI dates are parsed, the ages read as today, one day ago or many days
  ago, and the exclusions read as a plain count with the kinds. The summary
  reads like `real-time off · signatures 1 day ago · 52 exclusions · last
  scan today.` or `real-time on · signatures today · 0 exclusions · last
  scan today.` or `real-time unknown · signatures unknown · 0 exclusions ·
  last scan never.`, the detail reads `read from the Windows Defender
  status · read-only. nothing is changed.` and the copy text starts with
  `Ezuryseth defender`.
- New IPC `system:defender-check` in `main.js` (Windows only) and
  `getDefenderCheck` in `preload.js`.
- New `defender` card in PC health between the privacy card and the build
  history card: one button reads the status, one button copies the summary,
  four tiles (real-time, signatures, exclusions, last scan), one row each
  for the real-time protection, the signatures, the last quick scan, the
  last full scan, the exclusions, the pua protection and the tamper
  protection. Real-time protection off, stale signatures, exclusions, PUA
  protection off or tamper protection off turns the card amber and shows
  the state in amber. Nothing is changed.
- New tests: `test/defender-check.test.js` covers the WMI date parser, the
  age format, the JSON parser, the real PC shape, a clean PC shape, stale
  signatures, the exclusion rows, the unknown values, the copy text, the
  runner calls, the non-Windows and failing runner paths;
  `test/round111.browser.test.js` covers the card at 1920, 1440 and 390 px,
  the copy button, the clean, stale, unknown and error paths.
- New renders: `docs/renders/ezuryseth-defender-1920-*.png`.

## Left for later

- The WinHTTP proxy can be read with `netsh winhttp show proxy` without
  admin rights, but the output is localized and the `WinHttpSettings`
  binary is not documented, so a row for it on the proxy card needs a
  language-safe parser first.
- The hibernate after timeout (`HIBERNATEIDLE`) and hybrid sleep are on the
  same power query as the power card and can be added when hibernate is on.
- The metered connection flags are in `DefaultMediaCost` (1 not metered,
  2 metered) and can be a row on the network card.
- A biggest folders scan still needs a faster folder walk before it can
  show honest sizes.
- TPM status needs admin rights on some PCs, so it was left out.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: one hidden call with a 20 s timeout, plain string work and seven
  rows on screen.
- Honest states: a value that cannot be read reads `unknown`, a missing
  scan date reads `never`, a missing signature date reads `unknown` and
  stays calm, and the check only fails when the call fails or the output is
  not JSON.
- Basic English in every label, note and doc.
