# Round 1.93.0 - services card references

Checked 23 December 2026. Goal: find the next real gap after the defender
card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Learn - Get-Service (Microsoft.PowerShell.Management)](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.management/get-service?view=powershell-7.6) | `Get-Service` returns the `Status` and the `StartType` of a service. | One hidden PowerShell call that reads both for the twelve services. |
| [Microsoft Learn - Managing services](https://learn.microsoft.com/en-us/powershell/scripting/samples/managing-services?view=powershell-7.6) | Services run, stop and start on demand, and the start type says when Windows starts them. | The running, stopped and disabled states and the start type line. |
| [Microsoft Learn - ServiceStartMode Enum](https://learn.microsoft.com/en-us/dotnet/api/system.serviceprocess.servicestartmode?view=net-11.0) | The start types are Boot, System, Automatic, Manual and Disabled. | The start type names and the `auto start` tile. |
| [Microsoft Learn - Win32_Service class](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-service) | The service state and the start mode are plain strings. | The plain words in each row. |
| [Microsoft Support - Fix print spooler service not running errors in Windows](https://support.microsoft.com/en-us/windows/hardware/printer/fix-print-spooler-service-not-running-errors-in-windows) | Printing fails when the print spooler service is not running. | The print spooler row and the amber state when it is disabled. |
| [Microsoft Learn - Printing issues caused by Print Spooler service not running](https://learn.microsoft.com/en-us/troubleshoot/windows-server/printing/print-spooler-service-not-running) | The spooler owns the print queue. | The print spooler row. |
| [Reddit - Is disabling SysMain (Superfetch) on Windows 11 still worth it in 2026?](https://www.reddit.com/r/Windows11/comments/1y6j5gs/is_disabling_sysmain_superfetch_on_windows_11/) | People debate turning SysMain off. | The sysmain row as an optional service that stays calm when disabled. |
| [Reddit - Don't disable SysMain (previously known as SuperFetch)](https://www.reddit.com/r/computers/comments/c8iq9o/dont_disable_sysmain_previously_known_as/) | Turning SysMain off is a common tweak with mixed results. | The sysmain row. |
| [Reddit - Is SysMain worth disabling?](https://www.reddit.com/r/computers/comments/1t8kezf/is_sysmain_worth_disabling/) | People ask what SysMain does. | The plain line `preloads apps into memory.` |
| [Reddit - Disabled Win11 SysMain and PC is BORKED](https://www.reddit.com/r/pcmasterrace/comments/1qlqiyb/disabled_win11_sysmain_and_pc_is_borked/) | A disabled service can break a PC. | The services card shows the real state after a tweak. |
| [Reddit - Thoughts on sysmain (Prefetch) service being ON or OFF on an SSD?](https://www.reddit.com/r/Windows11/comments/15azl3i/thoughts_on_sysmain_prefetch_service_being_on_or/) | People check whether SysMain is on or off. | The sysmain row. |
| [Reddit - Windows Update service is stopped, and I don't have admin](https://www.reddit.com/r/WindowsHelp/comments/ufqjua/windows_update_service_is_stopped_and_i_dont_have/) | People ask why the Windows Update service is stopped. | The windows update row with the stopped and disabled states. |
| [Reddit - Windows Update completely broken (wuauserv) service](https://www.reddit.com/r/computer/comments/1wtxpjw/windows_update_completely_broken_wuauserv_service/) | A disabled Windows Update service blocks updates. | The amber state when windows update is disabled. |
| [Reddit - I can't update my Windows due to wuauserv](https://www.reddit.com/r/Windows10TechSupport/comments/1mxbexq/hello_i_cant_update_my_windows_due_to_wuauserv_is/) | People look for the update service state. | The windows update row. |
| [Microsoft Learn - Windows Search is disabled by default](https://learn.microsoft.com/en-us/troubleshoot/windows-server/shell-experience/windows-search-is-disabled-by-default) | Windows Search can be off by default on some editions. | The windows search row as an optional service that stays calm when disabled. |
| [Microsoft Q&A - Windows search service is turned off](https://learn.microsoft.com/en-us/answers/questions/3188151/windows-search-service-is-turned-off) | People ask why search is off. | The windows search row. |
| [TheWindowsClub - The Audio Service is not running on Windows 11](https://www.thewindowsclub.com/the-audio-service-is-not-running-on-windows) | No sound when the audio service is not running. | The windows audio row and the amber state when it is stopped or disabled. |
| [Microsoft Answers - Can't start Windows audio service](https://answers.microsoft.com/en-us/windows/forum/all/cant-start-windows-audio-service/498e5592-d665-4b25-92d0-b15a63ecd21d) | People look for the audio service state. | The windows audio row. |
| [Superuser - Cannot enable or restart Windows Firewall](https://superuser.com/questions/1638927/cannot-enable-or-restart-windows-firewall) | The firewall service can stop and block the firewall. | The windows firewall row and the amber state when it is stopped. |
| [BleepingComputer - Windows Firewall fails to start error 0x8007042c](https://www.bleepingcomputer.com/forums/t/791077/windows-firewall-fails-to-start-error-0x8007042c/) | People debug the firewall service. | The windows firewall row. |
| [Reddit - I am doing something wrong with the time service](https://www.reddit.com/r/sysadmin/comments/1q41707/i_am_doing_something_wrong_with_the_time_service/) | People check the Windows Time service. | The windows time row. |
| [Reddit - The current time on your PC might not be accurate](https://www.reddit.com/r/ITSupport/comments/1owkl7o/the_current_time_on_your_pc_might_not_be_accurate/) | A stopped time service shows a clock warning. | The windows time row. |

## What changed

- New `src/services-check.js`: one hidden PowerShell call (no admin rights,
  no window, 15 s timeout, 2.6 s on the real PC) reads `Get-Service` for
  twelve key services: windows update, background transfers, delivery
  optimization, print spooler, windows search, sysmain, windows audio,
  windows time, dns client, windows firewall, windows event log and
  telemetry. The status and the start type are named in plain words, a
  missing service reads `not found`, and the summary reads like
  `5 running · 4 stopped · 3 disabled.` or `12 running · 0 stopped · 0
  disabled.` or `5 running · 4 stopped · 2 disabled · 1 not found.`. The
  detail reads `read from the Windows services · read-only. nothing is
  changed.` and the copy text starts with `Ezuryseth services`.
- New IPC `system:services-check` in `main.js` (Windows only) and
  `getServicesCheck` in `preload.js`.
- New `services` card in PC health between the defender card and the build
  history card: one button reads the state, one button copies the summary,
  four tiles (running, stopped, disabled, auto start), one row each for the
  twelve services with a plain line and the state on the right. A core
  service that is stopped or disabled, or an on-demand service that is
  disabled, turns the card amber and shows the state in amber. A disabled
  optional service stays calm. Nothing is changed.
- New tests: `test/services-check.test.js` covers the status and start type
  names, the JSON parser, the real PC shape, a clean PC shape, a stopped
  core service, a disabled on-demand service, the optional services, the
  paused and pending states, the missing service, the unknown values, the
  copy text, the runner calls, the non-Windows and failing runner paths;
  `test/round112.browser.test.js` covers the card at 1920, 1440 and 390 px,
  the copy button, the warn, clean, missing and error paths.
- New renders: `docs/renders/ezuryseth-services-1930-*.png`.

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
- A Wi-Fi card with the band, the channel and the link speed needs a
  language-safe `netsh wlan` parser first.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: one hidden call with a 15 s timeout, plain string work and
  twelve rows on screen.
- Honest states: a missing service reads `not found`, an unreadable state
  reads `unknown`, and the check only fails when the call fails or the
  output is not JSON.
- Calm by default: optional services that people turn off on purpose
  (windows search, sysmain, delivery optimization, telemetry) stay calm
  when they are disabled, and stopped on-demand services stay calm.
- Basic English in every label, note and doc.
