# Round 1.68.0 - device problems, Windows updates and app crashes

Checked 22 December 2026. Goal: answer three common questions on a local
Windows 10/11 PC with no account, no admin rights and no network call:

- "Why is my controller, camera, audio or Wi-Fi not working?"
- "When did Windows last update, and is a restart pending?"
- "Which app keeps crashing?"

## What other tools do

| Tool | What it does | Gap it leaves for Ezuryseth |
| --- | --- | --- |
| Device Manager (built in) | Marks a device with a yellow triangle and shows the problem code in Properties | Buried in a tree of classes; the code is a number with no plain meaning |
| `pnputil /enum-devices /problem` | Lists devices with a problem code from the command line | Console output, no plain meaning, no copyable summary |
| Windows Update settings | Shows update history and a restart prompt | History is a list of KB links; no last-update line and no copyable summary |
| Event Viewer (built in) | Shows Application Error 1000 with the app and the faulting module | Raw log with many providers that also use Event ID 1000 |
| Reliability Monitor (`perfmon /rel`) | Timeline of app crashes and system events | No fixed 7-day count, no top-app line, no copyable text |
| [WhoCrashed](https://www.resplendence.com/whocrashed) | Reads crash dumps and names the driver | Needs dump files and a driver analysis run |

Sources for the built-in tools: Microsoft Learn, [Troubleshooting device and
driver installations](https://learn.microsoft.com/en-us/windows-hardware/drivers/install/troubleshooting-device-and-driver-installations)
(`pnputil /enum-devices /problem` and the yellow triangle), [Win32_QuickFixEngineering](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-quickfixengineering),
and [application or service crashing behavior](https://learn.microsoft.com/en-us/troubleshoot/windows-server/performance/troubleshoot-application-service-crashing-behavior)
(Event ID 1000 with Error level is the app crash; Event ID 1001 is Windows
Error Reporting).

## Device problems

- `Win32_PnPEntity` has a `ConfigManagerErrorCode` value for every Plug and
  Play device. Zero means the device works. Any other value is a problem code.
  The class also has `Present`, so a device that is not connected can be left
  out. Source: Microsoft Learn, [Win32_PnPEntity class](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-pnpentity).
- The problem code names and display messages come from the Microsoft Learn
  [Device Manager error messages](https://learn.microsoft.com/en-us/windows-hardware/drivers/install/device-manager-error-messages)
  table and the `CM_PROB_*` pages, for example [Code 10](https://learn.microsoft.com/en-us/windows-hardware/drivers/install/cm-prob-failed-start),
  [Code 28](https://learn.microsoft.com/en-us/windows-hardware/drivers/install/cm-prob-failed-install),
  [Code 43](https://learn.microsoft.com/en-us/windows-hardware/drivers/install/cm-prob-failed-post-start)
  and [Code 52](https://learn.microsoft.com/en-us/windows-hardware/drivers/install/cm-prob-unsigned-driver).
- Code 22 means the user disabled the device in Device Manager. It is listed
  as disabled and does not turn the card amber.
- Code 45 means the device is not connected. It is left out.
- On the test PC the query returned 221 present devices and one problem:
  `XBOX Synthetic Gamepad Bus` with code 10.

## Windows updates

- `Win32_QuickFixEngineering` lists the Component Based Servicing (CBS)
  updates installed on the PC: the KB id, the description and the install
  date. Microsoft notes that MSI updates and updates from the Windows Update
  site are not returned by this class, so the card says "updates listed" and
  does not claim to be the full update history. Source: [Win32_QuickFixEngineering class](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-quickfixengineering).
- `InstalledOn` arrives as a `/Date(ms)/` value or a CIM date object with
  `value` and `DateTime`, depending on the Windows build. The parser reads
  every form and keeps the date in local time.
- The restart flags come from the existing read-only `reboot-pending` module:
  Component Based Servicing, Windows Update, pending packages and pending file
  renames. Nothing is written.
- The old `LastSuccessTime` registry value is not present on Windows 11, so
  the card does not use it. Source: [Stack Overflow, Windows 10 update - no LastSuccessTime in registry](https://stackoverflow.com/questions/34008224/windows-10-update-no-lastsuccesstime-in-registry).
- On the test PC the query returned four KB updates: KB5127690, KB5054156,
  KB5127648 and KB5127647.

## App crashes

- The Application log holds Application Error events with Event ID 1000. The
  event data names `AppName` and `ModuleName`, so the card can say which app
  crashed and which module failed. Source: Microsoft Learn, [application or service crashing behavior](https://learn.microsoft.com/en-us/troubleshoot/windows-server/performance/troubleshoot-application-service-crashing-behavior).
- Other providers also write Event ID 1000 to the Application log (for example
  a service that logs "started"). The parser checks the provider name
  `Application Error` as well as the event id.
- The stability card already reads the System log through `wevtutil.exe` with
  no shell and no PowerShell. The app crash query uses the same helper, the
  same 7-day window and the same XML field names, so it works on every
  Windows language.
- On the test PC the query returned two app crashes in the last 7 days:
  `test-common.exe` in `ntdll.dll` and `AOT3.exe` in `nvwgf2umx.dll`.

## Not done

- No driver install, no device enable or disable, no update install and no
  crash dump analysis. All three cards are read-only.
- No background watcher. Each card runs only when its button is pressed, so
  the boot path stays small.
