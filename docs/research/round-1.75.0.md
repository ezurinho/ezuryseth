# Round 1.75.0 - driver dates references

Checked 23 December 2026. Goal: find the next real gap after the restore
points card, and add it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Reddit r/Windows11 - How can i know which drivers are outdated?](https://www.reddit.com/r/Windows11/comments/1nsw54b/how_can_i_know_which_drivers_are_outdated/) | People want a simple way to see which drivers are old without a paid updater. | A read-only list of third-party drivers, oldest first, with dates. |
| [Reddit r/techsupport - Is there any other way to check if all of my drivers are up to date other than device manager?](https://www.reddit.com/r/techsupport/comments/1gl8107/is_there_any_other_way_to_check_to_see_if_all_of/) | Device Manager hides the driver date behind several clicks. | The card shows the date next to each driver. |
| [Reddit r/buildapc - Any tool to keep all drivers updated that isn't riddled with spam?](https://www.reddit.com/r/buildapc/comments/1hge7ez/any_tool_to_keep_all_drivers_updated_that_isnt/) | People do not trust driver updater apps. | The card never installs anything and points to Windows Update and the PC maker. |
| [Reddit r/software - A FREE software to check what drivers to update?](https://www.reddit.com/r/software/comments/1nm8gyk/a_free_software_to_check_what_drivers_to_update/) | People want a free check, not an updater. | The check is free, local and read-only. |
| [Reddit r/privacy - Are there any driver updaters for your whole system that are safe?](https://www.reddit.com/r/privacy/comments/1bgdinl/are_there_any_driver_updaters_for_your_whole/) | Driver updaters are seen as risky. | No download, no install, no network call. |
| [Microsoft Learn - Win32_PnPSignedDriver class](https://learn.microsoft.com/en-us/previous-versions/windows/desktop/whqlprov/win32-pnpsigneddriver) | The class has `DeviceName`, `DriverVersion`, `DriverDate` and `DriverProviderName`. | The check reads those four fields. |
| [Microsoft Learn - INF DriverVer directive](https://learn.microsoft.com/en-us/windows-hardware/drivers/install/inf-driverver-directive) | The driver date is the date of the driver package in the INF file. | The date is named as the driver package date. |
| [Microsoft Learn - DEVPKEY_Device_DriverDate](https://learn.microsoft.com/en-us/windows-hardware/drivers/install/devpkey-device-driverdate) | Windows stores the driver date as a property on the device. | The date comes from the signed driver record, not from the file date. |
| [Microsoft Support - Update drivers through Device Manager](https://support.microsoft.com/en-us/windows/hardware/drivers/update-drivers-through-device-manager-in-windows) | The safe way to update a driver is Device Manager or the PC maker. | The guidance names Windows Update and the PC maker's site. |
| [Microsoft Support - Automatically get recommended and updated hardware drivers](https://support.microsoft.com/en-us/windows/hardware/drivers/automatically-get-recommended-and-updated-hardware-drivers) | Windows Update can offer driver updates. | The card points to Windows Update first. |
| [Microsoft Support - Understanding driver updates](https://support.microsoft.com/en-us/servicing/os/windows/docs/2025/10/understanding-driver-updates) | Driver updates arrive through Windows Update in stages. | Old drivers are not always a problem; the card says so. |
| [Microsoft Q&A - How to check if drivers are up to date](https://learn.microsoft.com/en-us/answers/questions/5906642/how-to-check-if-drivers-are-up-to-date) | The answer is to compare the driver date and version in Device Manager. | The card shows the date and version in one plain list. |

## What changed

- New `src/driver-dates.js`: asks `Win32_PnPSignedDriver` through PowerShell
  (15 s timeout, no admin prompt, no window), keeps the drivers whose maker
  is not Microsoft, reads the device name, maker, version and date, turns
  the WMI `/Date(ms)/` value into `YYYY-MM-DD`, drops duplicates, sorts
  oldest first and shows the 12 oldest. Summary like `26 third-party
  drivers · 2 older than 5 years · oldest 2020-05-27 (AMD Special Tools
  Driver).` or `no third-party drivers were found.`, detail `read 26
  third-party drivers · the 12 oldest are shown · read-only. nothing is
  changed.` and a plain copy text that starts with `Ezuryseth driver dates`.
  Drivers older than 5 years show their date in amber.
- New IPC `system:driver-dates` in `main.js` (Windows only) and
  `getDriverDates` in `preload.js`.
- New `driver dates` card in PC health under the restore points card: one
  button reads the list, rows with device name, maker, version and date,
  an error state and a `copy summary` button. Read-only, no admin rights.
- New tests: `test/driver-dates.test.js` covers the date parser, the
  Microsoft filter, the duplicate filter, the sort, the summary, the detail
  line, the copy text, the 12-row cap and the failing runner;
  `test/round94.browser.test.js` covers the card at 1920, 1440 and 390 px,
  the copy button and the error path.
- New renders: `docs/renders/ezuryseth-driver-dates-1750-*.png`.

## Left for later

- Windows Update active hours (`ActiveHoursStart` and `ActiveHoursEnd`),
  the metered connection flag and the last update check time are small
  read-only facts for a later round.
- A biggest folders scan still needs a faster folder walk before it can
  show honest sizes.

## Rules kept

- Read-only: no driver is installed, updated or removed, and no admin
  prompt is shown.
- Bounded: the PowerShell query has a 15 second timeout, the list is capped
  at 12 rows and the copy text stays plain.
- Honest states: Microsoft drivers are left out, duplicates are dropped,
  an old date is amber but the card stays calm, and a failed query shows a
  plain retry line.
- Basic English in every label, guidance line and doc.
