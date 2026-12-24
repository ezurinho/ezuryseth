# Round 1.90.0 - power card references

Checked 23 December 2026. Goal: find the next real gap after the crash dump
card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Learn - Powercfg command-line options](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/powercfg-command-line-options) | `powercfg /q` dumps the settings of a power scheme, `/getactivescheme` prints the active plan, and the GUIDs and aliases are the same on every language. | One hidden `powercfg /q SCHEME_CURRENT` call and the GUID-based parser. |
| [Microsoft Learn - Fine-Tune a Custom Power Plan](https://learn.microsoft.com/en-us/windows-hardware/manufacture/desktop/fine-tune-a-custom-power-plan-technicalreference?view=windows-11) | The power plan settings and their GUIDs for the display, the disk, the processor, USB and PCIe. | The setting GUIDs for the display off, disk off, cpu max, cpu min, usb suspend and pcie link rows. |
| [Microsoft Learn - Power Policy Settings](https://learn.microsoft.com/en-us/windows/win32/power/power-policy-settings) | Power policy settings are per power scheme and hold a value for AC and a value for DC. | The AC and DC values on every row. |
| [Microsoft Learn - Link state power management](https://learn.microsoft.com/en-us/windows-hardware/customize/power-settings/pci-express-settings-link-state-power-management) | PCIe link state power management has three states: Off, Moderate power savings and Maximum power savings. | The pcie link row and its `off`, `moderate` and `maximum` states. |
| [Microsoft Learn - USB Selective Suspend](https://learn.microsoft.com/en-us/windows-hardware/drivers/usbcon/usb-selective-suspend) | USB selective suspend lets USB devices sleep to save power. | The usb suspend row with the `on` and `off` states. |
| [Microsoft Support - Power settings in Windows 11](https://support.microsoft.com/en-us/windows/experience/power-battery/power-settings-in-windows-11) | The screen and sleep timeouts are set in Settings under System and Power and battery. | The note line and the display off row. |
| [Microsoft Support - Change the power mode for your Windows PC](https://support.microsoft.com/en-us/windows/experience/change-the-power-mode-for-your-windows-pc) | The power mode and the power plan are two different settings. | The plan row and the note line that names Control Panel. |
| [Microsoft Q&A - Power Mode vs power plan in Windows 11](https://learn.microsoft.com/en-us/answers/questions/4256599/power-mode-vs-power-plan-in-windows-11) | People mix up the power mode and the power plan. | The plan row that names the active plan plainly. |
| [GitHub - microsoft/BaselineManagement PowerOptions.ps1](https://github.com/microsoft/BaselineManagement/blob/master/src/Parsers/GPO/PowerOptions.ps1) | Microsoft's own parser lists the power setting GUIDs and aliases. | The setting GUIDs. |
| [GitHub - mkht/DSCR_PowerPlan GUID_LIST_SETTING](https://github.com/mkht/DSCR_PowerPlan/blob/master/DSCResources/cPowerPlanSetting/DATA/GUID_LIST_SETTING) | The list of power setting GUIDs and aliases. | The setting GUIDs. |
| [Reddit - Windows power plan and power mode?](https://www.reddit.com/r/Windows11/comments/xytqk9/windows_power_plan_and_power_mode/) | People ask what the power plan and the power mode do. | The plan row and the plain plan names. |
| [Reddit - Windows 11 Power Plan, monitor wont turn off](https://www.reddit.com/r/techsupport/comments/1c8vgau/windows_11_power_plan_monitor_wont_turn_off/) | The monitor stays on because the display timeout is never. | The display off row and the amber state when the screen never turns off. |
| [Reddit - Did MS Remove the Ability to Shutdown Idle Computers?](https://www.reddit.com/r/Windows11/comments/1hge0fi/did_ms_remove_the_ability_to_shutdown_idle/) | People look for the idle timeout settings. | The display off and disk off rows. |

## What changed

- New `src/power-check.js`: one hidden `powercfg /q SCHEME_CURRENT` call
  (no admin rights, no window) reads the active plan and the settings. The
  plan is named by its GUID and its name (ultimate performance, high
  performance, balanced, power saver or custom), and the display off, disk
  off, cpu max, cpu min, usb suspend and pcie link settings are read by
  their GUIDs so the language does not matter. The summary reads like
  `power plan ultimate performance · display off never · cpu max 100% · usb
  suspend off.` or `power plan balanced · display off 10 min · cpu max
  100% · usb suspend on.` or `power plan balanced · display off 10 min ·
  cpu max 80% · usb suspend on.`, the detail reads `read from the Windows
  power settings · read-only. nothing is changed.` and the copy text starts
  with `Ezuryseth power`.
- New IPC `system:power-check` in `main.js` (Windows only) and
  `getPowerCheck` in `preload.js`.
- New `power` card in PC health between the crash dump card and the build
  history card: one button reads the settings, one button copies the
  summary, four tiles (power plan, display off, cpu max, usb suspend), one
  row each for the power plan, the display off, the disk off, the cpu max,
  the cpu min, the usb suspend and the pcie link. A power saver plan, a
  screen that never turns off, a capped CPU or a CPU pinned at 100% on AC
  turns the card amber and shows the state in amber. Nothing is changed.
- New tests: `test/power-check.test.js` covers the plan classifier, the
  scheme parser, the real PC shape, a balanced laptop, a capped CPU, a
  power saver plan, a custom plan, the unknown values, the timeout rows,
  the USB and PCIe rows, the copy text, the runner calls, the non-Windows
  and failing runner paths; `test/round109.browser.test.js` covers the card
  at 1920, 1440 and 390 px, the copy button, the balanced, capped, unknown
  and error paths.
- New renders: `docs/renders/ezuryseth-power-1900-*.png`.

## Left for later

- The WinHTTP proxy can be read with `netsh winhttp show proxy` without
  admin rights; a row for it on the proxy card is a good small fix.
- The last successful time sync time needs `w32tm /query /status`, which
  only works while the time service is running and prints localized words,
  so it was left out.
- The hibernate after timeout (`HIBERNATEIDLE`) and hybrid sleep are on the
  same power query and can be added when hibernate is on.
- A biggest folders scan still needs a faster folder walk before it can
  show honest sizes.
- TPM status needs admin rights on some PCs, so it was left out.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: one hidden call with a short timeout, plain string work and
  seven rows on screen.
- Honest states: a value that cannot be read reads `unknown`, a zero
  timeout reads `never`, the AC and DC values are both named when they
  differ, and the check only fails when the powercfg call fails.
- Basic English in every label, note and doc.
