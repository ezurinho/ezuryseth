# Round 1.86.0 - sharing card references

Checked 23 December 2026. Goal: find the next real gap after the page file
card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Learn - fDenyTSConnections](https://learn.microsoft.com/en-us/windows-hardware/customize/desktop/unattend/microsoft-windows-terminalservices-localsessionmanager-fdenytsconnections) | The value is `1` when Remote Desktop is denied and `0` when it is allowed. | The Remote Desktop switch read from `HKLM\SYSTEM\CurrentControlSet\Control\Terminal Server` with `reg query`. |
| [Microsoft Learn - Enable Remote Desktop on your PC](https://learn.microsoft.com/en-us/windows-server/remote/remote-desktop-services/remotepc/remote-desktop-allow-access) | Remote Desktop lets another device sign in to the PC with a password, and the switch is in Windows settings. | The plain words in the remote desktop row and the note. |
| [Microsoft Learn - Win32_OptionalFeature](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-optionalfeature) | `InstallState` is `1` enabled, `2` disabled, `3` absent and `4` unknown. | The SMB1 state read with one hidden PowerShell call and named as on, off, not installed or unknown. |
| [Microsoft Learn - Detect, enable, and disable SMBv1, SMBv2, and SMBv3 in Windows](https://learn.microsoft.com/en-us/windows-server/storage/file-server/troubleshoot/detect-enable-and-disable-smbv1-v2-v3) | SMB1 is the old file sharing protocol and Microsoft recommends leaving it off. | The `SMB1Protocol` feature name and the calm warning line. |
| [KBY Technologies - Find and Disable SMBv1 on Windows Servers with PowerShell](https://www.kbytechnologies.com/systems-engineering/find-windows-servers-smbv1-powershell-audit-disable-safe-order) | SMBv1 is legacy and insecure; admins audit it with PowerShell before turning it off. | The read-only check with `Get-CimInstance Win32_OptionalFeature`. |
| [ZDNet - Microsoft disables SMB1 file-sharing protocol by default in Windows 11 Home](https://www.zdnet.com/article/microsoft-disables-smb1-file-sharing-protocol-by-default-in-windows-11-home/) | SMB1 is off by default on new Windows 11 Home PCs. | The `smb1 is not installed.` and `smb1 is off.` states. |
| [Microsoft Support - File sharing over a network in Windows](https://support.microsoft.com/en-us/windows/experience/connectivity-networking/file-sharing-over-a-network-in-windows) | Shared folders are set in Windows settings and other devices on the network can read them. | The shared folders row, the folder count and the note. |
| [Microsoft Support - How to use Remote Desktop](https://support.microsoft.com/en-us/windows/experience/connectivity-networking/how-to-use-remote-desktop) | Remote Desktop is turned on in Settings under System and Remote Desktop. | The note line that names where to change it. |
| [Reddit - Failing to Create Network Shared Folder for 4 Computers](https://www.reddit.com/r/WindowsHelp/comments/1pvp6f2/failing_to_create_network_shared_folder_for_4/) | People cannot tell why a shared folder is not reachable from another PC. | The shared folders row and the copyable summary. |
| [Reddit - Windows 11 Credentials For Shared Folder](https://www.reddit.com/r/WindowsHelp/comments/1fvv415/windows_11_credentials_for_shared_folder/) | People ask which folders are shared and which account they use. | The folder names in the row and the summary. |
| [Reddit - Sharing folder on windows 11 shares WHOLE users folder](https://www.reddit.com/r/windows/comments/10p6otj/sharing_folder_on_windows_11_shares_whole_users/) | A wrong share can expose more folders than expected. | The amber state when any folder is shared. |
| [Microsoft Q&A - Is there a permanent fix for the SMB file sharing issues](https://learn.microsoft.com/en-us/answers/questions/5595121/is-there-a-permanent-fix-for-the-smb-file-sharing) | SMB sharing breaks after some Windows updates and people look for the current state. | The SMB1 row and the plain on, off, not installed and unknown states. |

## What changed

- New `src/sharing-check.js`: three hidden calls run in parallel (no admin
  rights, no window): `reg query` reads `fDenyTSConnections`, `net share`
  lists the shared folders and one PowerShell call reads the `SMB1Protocol`
  optional feature. Hidden admin shares that end with `$` are left out, the
  share list stops at 12 names and the SMB1 state is named as on, off, not
  installed or unknown. The summary reads like `remote desktop is off · no
  shared folder · smb1 is off.` or `remote desktop is on · 1 shared folder:
  Documents · smb1 is on.` or `remote desktop is off · no shared folder ·
  smb1 is not installed.`, the detail reads `read from the Windows sharing
  settings · read-only. nothing is changed.` and the copy text starts with
  `Ezuryseth sharing`.
- New IPC `system:sharing-check` in `main.js` (Windows only) and
  `getSharingCheck` in `preload.js`.
- New `sharing` card in PC health between the page file card and the build
  history card: one button reads the settings, one button copies the
  summary, four tiles (remote desktop, shared folders, smb1, status), one
  row each for the remote desktop, the shared folders and the smb1. Remote
  Desktop on, a shared folder or SMB1 on turns the card amber and shows the
  state in amber. Nothing is changed.
- New tests: `test/sharing-check.test.js` covers the remote desktop value
  parser, the share list parser, the SMB1 state parser, the real PC shape,
  remote desktop on, one and many shared folders, smb1 on and not installed,
  the unknown values, all three warnings together, the runner calls, the
  non-Windows and failing runner paths; `test/round105.browser.test.js`
  covers the card at 1920, 1440 and 390 px, the copy button, the warn,
  unknown and error paths.
- New renders: `docs/renders/ezuryseth-sharing-1860-*.png`.

## Left for later

- The Remote Desktop firewall rule is not read yet; the switch alone is a
  good first fact.
- The WinHTTP proxy can be read with `netsh winhttp show proxy` without
  admin rights; a row for it on the proxy card is a good small fix.
- The Windows time sync state and the last sync time are small read-only
  facts for a later round.
- The network profile firewall state (private or public) is already on the
  network card; a firewall row on the sharing card would repeat it.
- A pending domain join (`Netlogon\JoinDomain`) is the fifth Microsoft
  restart cause; it is rare on a home PC and was left out.
- A biggest folders scan still needs a faster folder walk before it can
  show honest sizes.
- TPM status needs admin rights on some PCs, so it was left out.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: three hidden calls with short timeouts, plain string work and
  three rows on screen.
- Honest states: a value that cannot be read reads `unknown`, hidden admin
  shares are left out, and the check only fails when all three calls fail.
- Basic English in every label, note and doc.
