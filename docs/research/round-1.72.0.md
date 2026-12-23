# Round 1.72.0 - security basics references

Checked 23 December 2026. Goal: find the next real gap after the logon tasks
card, and add it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Reddit r/WindowsHelp - Windows firewall completely missing](https://www.reddit.com/r/WindowsHelp/comments/1f19zc4/windows_firewall_completely_missing/) | People cannot tell if Windows Firewall is on, off or missing, and look for a quick way to check. | A firewall row that reads all three profiles (domain, private, public) and names the profile that is off. |
| [Reddit r/techsupport - Firewall turned itself off](https://www.reddit.com/r/techsupport/comments/v3qjtt/firewall_turned_itself_off_a_couple_days_ago/) | A firewall can be off after an update or another app changes it, and the Windows Security screen is the place to turn it back on. | Plain guidance that points to Windows Security > Firewall & network protection. |
| [Reddit r/pcmasterrace - Core isolation / memory integrity on or off](https://www.reddit.com/r/pcmasterrace/comments/12a3t87/core_isolationmemory_integrity_on_or_off/) | People ask if memory integrity is on, and what it does. | A memory integrity row with a plain line and where to turn it on. |
| [Reddit r/WindowsHelp - Help with memory integrity / core isolation](https://www.reddit.com/r/WindowsHelp/comments/162echr/help_with_memory_integritycore_isolation/) | The setting is hard to find in Windows Security. | Guidance names Windows Security > Device security > Core isolation details. |
| [Reddit r/WindowsHelp - Option to turn off Fast Startup is not available](https://www.reddit.com/r/WindowsHelp/comments/1pk19yb/option_to_turn_off_fast_startup_isnt_available/) | Fast Startup is a common question but it is a boot setting, not a security one. | Left for a later round; noted below. |
| [Reddit r/Windows11 - Turn off Fast Startup](https://www.reddit.com/r/Windows11/comments/1c9sw1k/turn_off_fast_startup/) | The same Fast Startup question in another sub. | Left for a later round; noted below. |
| [Microsoft Support - Firewall & network protection in Windows Security](https://support.microsoft.com/en-us/windows/security/windows-security/firewall-and-network-protection-in-the-windows-security-app) | Windows Firewall has domain, private and public profiles, each can be on or off. | The firewall row reads `EnableFirewall` for all three profiles and is `partial` when only some are off. |
| [Microsoft Support - Device security in Windows Security](https://support.microsoft.com/en-us/windows/security/windows-security/device-security-in-the-windows-security-app) | Core isolation and memory integrity live under Device security. | The memory integrity guidance names that path. |
| [Microsoft Learn - Enable virtualization-based protection of code integrity](https://learn.microsoft.com/en-us/windows/security/hardware-security/enable-virtualization-based-protection-of-code-integrity) | Memory integrity is the `HypervisorEnforcedCodeIntegrity` setting. | The check reads `HKLM\SYSTEM\CurrentControlSet\Control\DeviceGuard\Scenarios\HypervisorEnforcedCodeIntegrity\Enabled`. |
| [Microsoft Learn - Trusted Boot](https://learn.microsoft.com/en-us/windows/security/operating-system-security/system-security/trusted-boot) | Secure Boot is a UEFI feature; a PC that boots from legacy BIOS does not report it. | A missing Secure Boot value is `not supported`, not `off`. |
| [Microsoft Support - User Account Control settings](https://support.microsoft.com/en-us/windows/security/user-account-control-settings) | UAC is controlled by `EnableLUA` and lives in Control Panel > User Accounts. | The UAC row reads `EnableLUA` and points to the Control Panel path. |
| [Microsoft Learn - Configure real-time protection](https://learn.microsoft.com/en-us/defender-endpoint/configure-real-time-protection-microsoft-defender-antivirus) | Real-time protection is the `DisableRealtimeMonitoring` value; another antivirus can turn it off on purpose. | The defender row is `off` when the value is 1 and the guidance says another antivirus can make this normal. |
| [How-To Geek - How to check if Secure Boot is enabled](https://www.howtogeek.com/283803/how-to-check-if-secure-boot-is-enabled-on-your-pc/) | `UEFISecureBootEnabled` under `SecureBoot\State` is the registry value behind the System Information Secure Boot line. | The Secure Boot row reads that value. |
| [ElevenForum - Check if Secure Boot is enabled, disabled or unsupported](https://www.elevenforum.com/t/check-if-secure-boot-is-enabled-disabled-or-unsupported-in-windows-11.24248/) | The value can be missing on legacy BIOS PCs. | Missing value is `not supported` with a plain line. |

## What changed

- New `src/security-check.js`: reads six Windows security settings with
  `reg query` (no admin rights, no PowerShell, no network): firewall for the
  domain, private and public profiles, real-time protection, Secure Boot,
  memory integrity, User Account Control and SmartScreen. Each row has a
  state (`on`, `off`, `partial`, `unknown`, `not supported`) and a plain
  guidance line. Off and partial rows come first, then unknown and not
  supported, then on. Summary like `4 of 6 checks are on · 2 need a look.` or
  `all 6 security checks are on.`, detail line `read 6 Windows security
  settings · read-only. nothing is changed.` and a plain copy text that starts
  with `Ezuryseth security check`.
- New IPC `system:security-check` in `main.js` (Windows only) and
  `getSecurityCheck` in `preload.js`.
- New `security` card in PC health: one button reads the settings, six rows
  with the setting name, guidance and state, an amber card when any setting is
  off or partial, an idle state, an error state and a `copy summary` button.
  Read-only, no admin rights.
- New tests: `test/security-check.test.js` covers the parser, the states, the
  summary, the detail line, the copy text, the firewall profiles, the missing
  values and the failing runner; `test/round91.browser.test.js` covers the
  card at 1920, 1440 and 390 px, the copy button and the error path.
- New renders: `docs/renders/ezuryseth-security-1720-*.png`.

## Left for later

- Fast Startup status (`HiberbootEnabled`) and Storage Sense status are small
  read-only facts that fit the boot and storage cards. They were not part of
  this card and can be a small follow-up.
- Windows activation status and reserved storage size are also small
  read-only facts for a later round.

## Rules kept

- Read-only: no security setting is changed, and no admin prompt is shown.
- Bounded: each registry query has a 2.5 second timeout, and a value that
  cannot be read is named `unknown` instead of guessed.
- Honest states: a missing Secure Boot value is `not supported`, a firewall
  with one profile off is `partial`, and the defender line says another
  antivirus can turn real-time protection off on purpose.
- Basic English in every label, guidance line and doc.
