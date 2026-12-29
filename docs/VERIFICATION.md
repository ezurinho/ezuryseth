# what is verified, and how

This file separates the checks that run on any machine from the ones that need
an elevated session or change the desktop. It exists so a green test run is not
read as proof of more than it covers.

## fake runner, runs in `npm test`

- the exact `reg add`, `reg delete`, `reg import` and `powercfg /setactive`
  command lines, compared as strings
- an HKLM snapshot refused before any command when the app is not elevated
- an elevated HKLM write or delete that Windows still refuses: each is named,
  `ok` stays false and the snapshot is not deleted
- an invalid saved power plan: named before `powercfg` runs
- a refused `reg delete`, a refused power-plan restore and a failed taskbar
  import: each is reported and no later step pretends to have run
- the taskbar rollback: the undo `.reg` and the old `.lnk` files go back when
  the import or the copy fails after a partial restore
- the Explorer restart command, including its failure reason, without running
  PowerShell
- the 24-hour temp rule: old temp files are removed, recent files and folders
  stay, the estimate counts the same files and names recent items, and browser
  and shader caches have no age rule
- the shared byte formatter and the split setup check script order
  (`app.js` then `doctor.js`, both read as one source by the tests)
- the single-instance lock restore after a failed elevation request
- the device check: present devices only, code 0 and phantom code 45 left out,
  disabled code 22 named as disabled, the plain meaning of each documented
  code, the summary, the detail line and the copy text
- the Windows update card: every `InstalledOn` form, KB entries only, repeats
  dropped, newest first, the restart state, the summary, the detail line and
  the copy text
- the app crash parser: Application Error 1000 only, other providers with
  Event ID 1000 ignored, top apps and module names, the summary, the detail
  line, the event rows and the copy text
- the system space scan: file sizes, folder walks bounded by time, depth and
  entry count, missing, unreadable, partial and not-counted states, the
  biggest-first order, the summary, the copy text and the drive root
- the logon task scan: task XML in UTF-16 LE, UTF-16 BE and UTF-8, logon and boot triggers, disabled triggers, enabled and hidden settings, the built-in filter, the states, the summary, the detail line, the copy text and the file cap
- the security check: the registry value parser, the firewall profiles, real-time protection, Secure Boot, memory integrity, User Account Control and SmartScreen states, the off-first order, the summary, the detail line, the copy text, missing values and the failing runner
- the Windows settings check: the registry value parser, the activation json parser, fast startup, hibernation, storage sense, reserved storage, the update pause date and Windows activation states, the summary, the detail line, the copy text, missing values and the failing runner
- the restore points check: the WMI date parser, the type labels, the newest-first sort, the summary, the detail line, the copy text, the 20-row cap, the empty list, the disabled System Restore message and the failing runner
- the driver dates check: the WMI json date parser, the Microsoft filter, the duplicate filter, the oldest-first sort, the old count, the summary, the detail line, the copy text, the 12-row cap and the failing runner
- the recovery and repair check: the XML attribute reader, the enabled and disabled ReAgent.xml states, the zero BCD and empty path cases, the four repair steps, the off and missing states with the reagentc /enable step first, the summary, the detail line, the copy text and the file read errors
- the hosts file check: the IPv4 and IPv6 address checks, the comment and localhost filter, the blocked and redirected kinds with redirected lines first, the three-name cap, the clean default file, the singular and plural summaries, the 12-row cap with a late redirect, the file changed day, the missing and unreadable states and the file read errors
- the startup impact check: the time format, the event 101 and provider filter, the newest start group, the duplicate name filter keeping the largest added time, the added-time sort, the 5 s slow line, the singular and plural summaries, the empty state, the 8-row cap, the StartTime fallback and the failing runner
- the pending restart check: the count format, the registry value parser, the rename list parser, the waiting-first order, the clean state, the singular lines, the servicing package and pending.xml cases, the unknown flags, the runner calls, the non-Windows and failing runner paths
- the shutdown impact check: the event 200 and 203 filters, the newest shutdown group, the duplicate filter, the sort, the calm and plural lines, the empty state, items with no record, the 6-row cap, the wevtutil args and the failing runner
- the memory check: the PowerShell script, the stick parser, the real PC shape, the single stick laptop, the slow stick, the shared channel, the missing labels and slot array, the empty state, the 8-row cap, the DDR5 and fallback types, the size and speed formats, the runner calls, the non-Windows and failing runner paths
- the firmware check: the PowerShell script, the short maker names, the firmware parser, the real PC shape, the recent BIOS, the laptop and tablet types, the missing pieces, the empty state, the runner calls, the non-Windows and failing runner paths
- the proxy check: the registry value parser, the clean real PC shape, the proxy with a server, the setup script, both together, the switch with no server, the saved server with the proxy off, the missing and long bypass list, the empty output, the runner calls, the non-Windows and failing runner paths
- the network check: the PowerShell query, the link speed and mask formats, the adapter parser, the Wi-Fi parser, the real PC shape, the connected Wi-Fi, the weak signal, the missing DNS server, the static address, the domain and unnamed profiles, the missing and disconnected Wi-Fi adapter, the no-connection state, the runner calls, the non-Windows and failing runner paths
- the page file check: the PowerShell query, the size format, the page file parser, the real PC shape, the Windows managed page file, the one bound custom sizes, the zero setting, the almost full page file, the no page file state, the more than one page file rows, the runner calls, the non-Windows and failing runner paths
- the sharing check: the remote desktop value parser, the share list parser, the SMB1 state parser, the real PC shape, remote desktop on, one and many shared folders, smb1 on and not installed, the unknown values, all three warnings together, the runner calls, the non-Windows and failing runner paths
- the sleep check: the sleep states parser, the power settings parser, the wake devices parser, the registry number parser, the duration format, the real PC shape, a modern standby laptop, important wake timers, the unknown values, no standby state, the runner calls, the non-Windows and failing runner paths
- the time check: the registry number parser, the UTC offset format, the time zone parser, the time service parser, the W32Time parser, the real PC shape, time sync off, a disabled time service, ntp with no server, a domain clock, a UTC zone with the bios clock on UTC, the unknown values, the runner calls, the non-Windows and failing runner paths
- the crash dump check: the registry number parser, the path expansion, the crash control parser, the age format, the real PC shape, saved minidumps and a full dump, one minidump and a missing folder, no dump type, the unknown values, the real folder and file readers, the runner calls, the non-Windows and failing runner paths
- the power check: the plan classifier, the scheme parser, the real PC shape, a balanced laptop, a capped CPU, a power saver plan, a custom plan, the unknown values, the timeout rows, the USB and PCIe rows, the copy text, the runner calls, the non-Windows and failing runner paths
- the privacy check: the telemetry levels, the location states, the real PC shape, a default Windows shape, a mixed shape, the enhanced and full levels, the unknown values, the copy text, the runner calls, the telemetry fallbacks, the non-Windows and failing runner paths
- the defender check: the WMI date parser, the age format, the JSON parser, the real PC shape, a clean PC shape, stale signatures, the exclusion rows, the unknown values, the copy text, the runner calls, the non-Windows and failing runner paths
- the services check: the status and start type names, the JSON parser, the real PC shape, a clean PC shape, a stopped core service, a disabled on-demand service, the optional services, the paused and pending states, the missing service, the unknown values, the copy text, the runner calls, the non-Windows and failing runner paths
- the features check: the JSON parser, the family names, the caption fallback, the real PC shape, a clean PC shape, the legacy, virtual and media shapes, the empty state, the singular line, the 12-row cap, the copy text, the runner calls, the non-Windows and failing runner paths
- the Wi-Fi profiles check: the netsh profile parser, the security classifier, the real PC shape, a clean shape, the open, WEP and old WPA warnings, the unknown security shape, the empty state, the singular line, the 8-row cap, the copy text, the runner calls, the non-Windows and failing runner paths
- the accounts check: the PowerShell script, the JSON parser, the age format, the SID checks, the service accounts, the real PC shape, a clean shape, the guest, auto sign-in and blank password warnings, the missing guest account, the unknown admin list, the name fallback, the empty state, the 8-row cap, the copy text, the runner calls, the non-Windows and failing runner paths
- the UI polish layer: the redesign sheet loads last, keeps the flat rules
  (no colour gradients, no coloured shadows, no glow, no box-shadow other
  than none), keeps every font at 11 px or more, keeps the light token set
  and stops every new transition under reduced motion

## live, opt-in

- `EZURYSETH_LIVE_REG=1 node --test test/live-registry.test.js` writes and
  deletes a temporary value under `HKCU\Software\EzurysethTest` with the real
  `reg.exe`, then removes the key. It does not touch HKLM.

## not tested on this machine

- restoring an HKLM snapshot in an elevated session
- `powercfg /setactive` against the live power service
- the Explorer restart itself: it closes the desktop for a moment, so it is
  never run by the suite

Those three need an elevated Windows session and a user who accepts the desktop
restart. The code paths are covered with the fake runner above.
