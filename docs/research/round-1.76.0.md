# Round 1.76.0 - recovery and repair references

Checked 23 December 2026. Goal: find the next real gap after the driver
dates card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Reddit r/pcmasterrace - Good advice](https://www.reddit.com/r/pcmasterrace/comments/1h7u6gk/good_advice/) | People share the order DISM, restart, SFC, restart when Windows acts up. | The repair steps are listed in order, one per row. |
| [Reddit r/sysadmin - DISM and SFC: A plea to the subreddit to stop the myths](https://www.reddit.com/r/sysadmin/comments/1jkzurh/dism_and_sfc_a_plea_to_the_subreddit_to_stop_the/) | DISM fixes the image and SFC fixes the files; people mix the order. | Step 1 is DISM, step 2 is SFC, and each note says which one comes first. |
| [Reddit r/sysadmin - Has sfc /scannow ever helped anyone?](https://www.reddit.com/r/sysadmin/comments/1knmxo4/has_sfc_scannow_ever_helped_anyone/) | SFC helps only when the image behind it is healthy. | The card does not promise a fix; it gives the steps in order. |
| [Reddit r/WindowsHelp - dism, sfc, chkdsk can't fix corrupted files](https://www.reddit.com/r/WindowsHelp/comments/w0yob2/dism_sfc_chkdsk_cant_fix_corrupted_files/) | chkdsk /f /r asks to run at the next restart. | The full disk step says Windows asks to run it at the next start. |
| [Reddit r/WindowsHelp - Windows 11 upgrade blocked, WinRE missing](https://www.reddit.com/r/WindowsHelp/comments/1vjdc3g/windows_11_upgrade_blocked_winrerecovery/) | reagentc /info shows Windows RE status Disabled when the recovery setup is broken. | A read-only recovery environment check comes first in the card. |
| [Reddit r/techsupport - Windows 11 recovery environment](https://www.reddit.com/r/techsupport/comments/1q8uegq/windows_11_recovery_environment/) | People run reagentc /enable and check the status again. | When the recovery environment is off, reagentc /enable is the first copyable step. |
| [Microsoft Support - Use the System File Checker tool](https://support.microsoft.com/en-us/windows/experience/backup-recovery/use-the-system-file-checker-tool-to-repair-missing-or-corrupted-system-files) | Run DISM before SFC; SFC replaces bad files from the repaired image. | Step 1 DISM, step 2 SFC, with the plain time hints. |
| [Microsoft Support - Using System File Checker in Windows](https://support.microsoft.com/en-us/windows/experience/backup-recovery/using-system-file-checker-in-windows) | Open Command Prompt as administrator, run DISM, then sfc /scannow. | Every note names the admin command prompt. |
| [Microsoft Learn - Repair a Windows Image](https://learn.microsoft.com/en-us/windows-hardware/manufacture/desktop/repair-a-windows-image?view=windows-11) | DISM /Online /Cleanup-Image /RestoreHealth repairs the online image. | The exact DISM command is copied as is. |
| [Microsoft Learn - chkdsk](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/chkdsk) | /scan runs an online scan; /f fixes errors and asks for a restart if the disk is in use; /r adds a bad sector scan. | Step 3 is chkdsk C: /scan and step 4 is chkdsk C: /f /r with the restart note. |
| [Microsoft Learn - REAgentC command-line options](https://learn.microsoft.com/en-us/windows-hardware/manufacture/desktop/reagentc-command-line-options?view=windows-11) | reagentc /info shows the Windows RE status; reagentc /enable turns Windows RE back on. | The recovery row copies reagentc /enable. |
| [Microsoft Q&A - help me reagentc error](https://learn.microsoft.com/en-us/answers/questions/4100396/help-me-reagentc-error) | reagentc can only be run from an elevated command prompt. | The recovery row says to run it in an admin command prompt. |
| [Super User - Registry Flag to Detect WinRE Enabled](https://superuser.com/questions/1803444/registry-flag-to-detect-winre-enabled-windows-recovery-environment) | ReAgent.xml changes with the state: enabled has an install state of 1, a real BCD id and a location path; disabled has 0, a zero GUID and an empty path. | The check reads ReAgent.xml in plain Node and needs no admin rights and no PowerShell. |
| [WindowsForum - Fix Windows 11/10 WinRE with Reagentc and Test Recovery](https://windowsforum.com/tutorials/fix-windows-11-10-winre-with-reagentc-and-test-recovery.444219/) | A blank location or a disabled status means Windows has no usable recovery registration. | The card names the missing or off recovery state in plain words. |
| [MajorGeeks - Windows 11 Repair Playbook: SFC, DISM, CHKDSK Without Breaking Stuff](https://www.majorgeeks.com/content/page/windows_11_repair_playbook.html) | The three built-in tools cover files, image and disk without extra apps. | The card shows only the built-in steps and installs nothing. |

## What changed

- New `src/recovery-repair.js`: reads
  `C:\Windows\System32\Recovery\ReAgent.xml` with plain Node file reads (no
  PowerShell, no admin rights, no window), reads the BCD id, the recovery
  location and the install state, and names the state `on`, `off`,
  `not found` or `unknown`. It lists the four repair steps in order (DISM,
  SFC, `chkdsk C: /scan`, `chkdsk C: /f /r`) and, when the recovery
  environment is off or not found, puts `reagentc /enable` first. The
  summary reads like `recovery environment is on · windows reset and repair
  tools are ready.` or `recovery environment is off · windows reset and
  repair tools may not work.`, the detail reads `read from ReAgent.xml ·
  read-only. nothing is changed.` and the copy text starts with `Ezuryseth
  recovery and repair`.
- New IPC `system:recovery-repair` in `main.js` (Windows only) and
  `getRecoveryRepair` in `preload.js`.
- New `recovery and repair` card in PC health under the driver dates card:
  one button reads the recovery state, one button copies the whole guide,
  every row has a `copy` button for its own command, an error state and an
  amber state when the recovery environment is off or not found. Read-only,
  no admin rights, nothing is run.
- New tests: `test/recovery-repair.test.js` covers the XML attribute
  reader, the enabled and disabled ReAgent.xml fixtures, the zero BCD and
  empty path cases, the four steps, the summary, the detail line, the copy
  text, the off and missing states with the `reagentc /enable` step first
  and the file read errors; `test/round95.browser.test.js` covers the card
  at 1920, 1440 and 390 px, the copy buttons, the off state and the error
  path.
- New renders: `docs/renders/ezuryseth-recovery-repair-1760-*.png`.

## Left for later

- Windows Update active hours (`ActiveHoursStart` and `ActiveHoursEnd`), the
  metered connection flag and the last update check time are small read-only
  facts for a later round.
- The hosts file check is still on the list: read
  `C:\Windows\System32\drivers\etc\hosts`, count the custom lines and flag
  redirects.
- A biggest folders scan still needs a faster folder walk before it can
  show honest sizes.

## Rules kept

- Read-only: nothing is run, repaired or changed, and no admin prompt is
  shown. The commands are only copied as text.
- Bounded: the check is one small file read, the XML parse is plain string
  work and the list stays at four steps plus one optional recovery step.
- Honest states: enabled, off, not found and unknown are named in plain
  words; an off or missing recovery environment turns the card amber; a
  failed read shows a plain retry line.
- Basic English in every label, note and doc.
