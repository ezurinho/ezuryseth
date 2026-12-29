# Round 1.95.0 research — features card

What I looked at on the web before building this round, and what came out of it.

## 1. How Windows lists the optional features

- Microsoft Learn, "Win32_OptionalFeature class" —
  https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-optionalfeature
  The `Win32_OptionalFeature` WMI class in `root\cimv2` lists the optional
  features on the PC. `InstallState` is `1` enabled, `2` disabled, `3` absent
  and `4` unknown. The class has been there since Windows 7 and is readable by
  the current user, so no admin rights are needed.
- Microsoft Learn, "Querying the Status of Optional Features" —
  https://learn.microsoft.com/en-us/windows/win32/wmisdk/querying-the-status-of-optional-features
  The page shows the WMI query form: `select * from Win32_OptionalFeature
  where installstate = 1`. The name is case-sensitive.
- Microsoft Learn, "Add, remove, or hide Windows features" —
  https://learn.microsoft.com/en-us/windows/client-management/client-tools/add-remove-hide-features
  The Settings app and the `Get-WindowsOptionalFeature` /
  `Disable-WindowsOptionalFeature` cmdlets are the normal way to change a
  feature. Those cmdlets need elevation, so this card only reads and points
  the user at Control Panel > Programs > Turn Windows features on or off.
- What shipped: `src/features-check.js` runs one hidden PowerShell call:
  `Get-CimInstance -ClassName Win32_OptionalFeature -Filter 'InstallState = 1'`
  and keeps only `Name` and `Caption`. The call took about 5.7 s on this PC,
  so the timeout is 20 s. Nothing is written, no admin rights are needed and
  no window is shown.

## 2. Which features are legacy or risky

- Microsoft Learn, "Detect, enable, and disable SMBv1, SMBv2, and SMBv3 in
  Windows" —
  https://learn.microsoft.com/en-us/windows-server/storage/file-server/troubleshoot/detect-enable-and-disable-smbv1-v2-v3
  "SMBv1 has significant security vulnerabilities, and Microsoft strongly
  encourages you not to use it." Windows 11 does not install SMBv1 by default.
- Microsoft Tech Community, "Stop using SMB1" —
  https://techcommunity.microsoft.com/blog/filecab/stop-using-smb1/425858
  SMB1 loses the protections of later SMB versions: downgrade attacks, wire
  inspection and man-in-the-middle attacks.
- Microsoft Support, "PowerShell 2.0 removal from Windows" —
  https://support.microsoft.com/en-us/servicing/os/windows/docs/2025/08/powershell-2-0-removal-from-windows
  PowerShell 2.0 was deprecated in 2017 and removed from Windows 11 24H2 in
  August 2025. It is still an optional feature on older builds.
- Microsoft Learn, "Deprecated features in the Windows client" —
  https://learn.microsoft.com/en-us/windows/whats-new/deprecated-features
  PowerShell 2.0 is on the deprecated list. The page also lists other legacy
  parts that are still optional features on older builds.
- Tenable CIS audit, "Ensure 'Simple TCP/IP Services (simptcp)' is set to
  Disabled" —
  https://www.tenable.com/audits/items/CIS_Microsoft_Windows_10_EMS_Gateway_v3.0.0_L1.audit:11b9c3b6277a74675929f83f71cff8e6
  Simple TCP/IP Services have very little purpose on a modern PC and add
  exposure.
- STIG Viewer, "TFTP Client" —
  https://www.stigviewer.com/stigs/microsoft-windows-11-security-technical-implementation-guide/2025-05-15/MAC-3_Public
  The TFTP client is not installed by default and does not support the
  required security features, such as encryption.
- ManageEngine, "How to disable Telnet Client" —
  https://www.manageengine.com/vulnerability-management/misconfiguration/legacy-protocols/how-to-disable-telnet-client.html
  Telnet is an obsolete protocol that sends text with no encryption.
- What shipped: `buildFeaturesReport` marks SMB1, PowerShell 2.0, Internet
  Explorer 11, Telnet Client, TFTP Client, Simple TCP/IP Services, DirectPlay,
  Legacy Components, the IIS FTP server, IIS legacy scripts and the fax
  service as `legacy`. Any legacy feature on turns the card amber and shows
  the state in amber. The other families stay calm.

## 3. Feature names and families

- gHacks, "Manage Windows Optional Features With PowerShell" —
  https://www.ghacks.net/2017/07/14/use-windows-optional-features-with-powershell/
  The feature names are not always self-explanatory and the list changes
  between Windows editions and builds.
- Techdows, "How to install Optional Features on Windows 11" —
  https://techdows.com/how-to-install-optional-features-on-windows-11.html
  Lists the common names: `Microsoft-Hyper-V-All` for Hyper-V,
  `Containers-DisposableClientVM` for Windows Sandbox,
  `Microsoft-Windows-Subsystem-Linux` for WSL and `VirtualMachinePlatform`
  for the WSL 2 layer.
- What shipped: `FAMILIES` maps the common names to plain labels and short
  lines, and groups the parts of one family into one row. For example, the
  three printing parts become `printing features` with `3 parts are on.`, the
  two media parts become `media features` with `2 parts are on.`, and the
  Hyper-V parts become `hyper-v`. An unknown feature uses the Windows caption
  when it is plain ASCII, or the cleaned feature name. The list stops at 12
  rows and the detail line says `the first 12 are shown` when it is cut.

## 4. Card and tests

- The card follows the path card from 1.94.0: `#featuresCard` sits under
  `#pathCard` in PC health, with `#featuresLoad` (`check features` / `check
  again`), `#featuresCopy` (`copy summary`), the four tiles `#featuresOn`,
  `#featuresLegacy`, `#featuresVirtual`, `#featuresMedia`, the list
  `#featuresList` and the note `#featuresNote`. `renderer/features.js` paints
  the report and copies `Ezuryseth features` plus the summary, the detail line
  and one line per row.
- `test/features-check.test.js` covers the JSON parser, the family names, the
  caption fallback, the real PC shape, a clean PC shape, the legacy, virtual
  and media shapes, the empty state, the singular line, the 12-row cap, the
  copy text, the runner calls, the non-Windows and failing runner paths.
- `test/round114.browser.test.js` drives the real page with a stubbed bridge
  at 1920, 1440 and 390 px: idle state, the warn shape, the clean shape, the
  virtual shape, the empty shape, the error path, the copy button, the card
  order and the layout inside the PC health card.
