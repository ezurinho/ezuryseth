# Round 1.77.0 - hosts file references

Checked 23 December 2026. Goal: find the next real gap after the recovery
and repair card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Support - How to reset the Hosts file back to the default](https://support.microsoft.com/en-us/windows/experience/how-to-reset-the-hosts-file-back-to-the-default) | Each line is an IP address followed by one or more hostnames separated by spaces or tabs; `#` starts a comment; blank lines are ignored; the default file is only comments. | The parser rules and the clean state. |
| [How-To Geek - How to Edit the hosts File on Windows 10 or 11](https://www.howtogeek.com/784196/how-to-edit-the-hosts-file-on-windows-10-or-11/) | The file lives at `C:\Windows\System32\drivers\etc\hosts`. | The path the check reads. |
| [Reddit r/Windows10 - Hosts file not blocking sites in Windows 10](https://www.reddit.com/r/Windows10/comments/d5sy4t/hosts_file_not_blocking_sites_in_windows_10/) | People add lines like `127.0.0.1 www.facebook.com` and want to check them. | Blocked lines are listed with their address and stay calm. |
| [Reddit r/techsupport - is it safe to edit Hosts.txt file](https://www.reddit.com/r/techsupport/comments/1abyzny/is_it_safe_to_edit_hoststxt_file_just_to_block/) | Blocking sites with the hosts file is a normal choice, and a block often has a second line for the IPv6 address. | Each line is its own row; several names on one line are shown together. |
| [Reddit r/HomeNetworking - How to block all meta products/services/apps using hosts file](https://www.reddit.com/r/HomeNetworking/comments/1ptx4kx/how_to_block_all_meta_productsservicesapps_using/) | Block lists can have many lines. | Rows are capped at 12, the summary counts every entry, and blocked alone keeps the card calm. |
| [Reddit r/techsupport - SettingsModifier:Win32/PossibleHostsFileHijack](https://www.reddit.com/r/techsupport/comments/10nvk50/settingsmodifierwin32possiblehostsfilehijack_has/) | A changed hosts file is a common alarm and people want to see what changed. | The detail line names the day the file changed. |
| [Reddit r/computerviruses - HOST file has been compromised](https://www.reddit.com/r/computerviruses/comments/1e6hb7q/need_help_removing_a_virus_file_and_any_other/) | Malware edits the hosts file to send names to another address. | Redirected lines come first, so they are never hidden by the cap. |
| [Reddit r/antivirus - Malware blocks security software and websites](https://www.reddit.com/r/antivirus/comments/1sei737/malware_on_my_new_pc_blocks_security_software_and/) | A tampered hosts file can block security and update sites. | The card lists blocked and redirected lines with plain words. |
| [Reddit r/sysadmin - Unauthorised Host file changed](https://www.reddit.com/r/sysadmin/comments/9vllmr/unauthorised_host_file_changed/) | Admins want a fast look at the hosts file. | One read-only button and a copyable summary. |
| [Tech-Pro - How to: Check and repair the Hosts file](https://www.tech-pro.net/how-to-check-repair-hosts-file.html) | A clean file has only comments and the `localhost` lines. | `localhost` lines are left out of the custom list. |
| [Fortect - How to Secure Your Windows Hosts File](https://www.fortect.com/how-to-guides/how-to-secure-your-windows-hosts-file-from-redirection-attacks/) | Legitimate entries usually include only `127.0.0.1 localhost` and `::1 localhost`. | Same localhost filter, IPv4 and IPv6. |
| [RescuePC - Repair Hijacked Hosts File](https://www.rescuepcrepairs.com/repairs/repair-hosts-file) | Blocking security or update sites at `0.0.0.0` or `127.0.0.1`, and major sites at a public IP, are the warning signs. | Two kinds: `blocked` for loopback and zero addresses, `redirected` for any other address; a redirect turns the card amber. |
| [positioniseverything - Hijack.Host in scan](https://www.positioniseverything.net/hijack-host-in-scan-resolved-malware-removal-logs/) | Look for lines sent to `0.0.0.0`, `127.0.0.1` or an unfamiliar public address. | The right side of each row is the address in plain text. |

## What changed

- New `src/hosts-file.js`: reads
  `C:\Windows\System32\drivers\etc\hosts` with plain Node file reads (no
  PowerShell, no admin rights, no window), drops comments, blank lines,
  invalid lines and the `localhost` lines, reads the address and names of
  every custom line, marks loopback and zero addresses as `blocked` and any
  other address as `redirected`, puts redirected lines first and caps the
  list at 12 rows. The summary reads like `no custom entries in the hosts
  file.` or `3 custom entries · 2 blocked · 1 redirected.`, the detail reads
  like `read 3 custom entries · file changed 2026-12-20 · read-only. nothing
  is changed.` and the copy text starts with `Ezuryseth hosts file`.
- New IPC `system:hosts-file` in `main.js` (Windows only) and
  `getHostsFile` in `preload.js`.
- New `hosts file` card in PC health under the recovery and repair card:
  one button reads the file, one button copies the summary, each row shows
  the names, the plain words `blocked on this PC` or `redirected to a fixed
  address`, and the address on the right. A redirect turns the card amber,
  blocked lines stay calm and a default file reads clean. Read-only, no
  admin rights, nothing is written.
- The empty check boxes now say `reading…` while a check runs and `nothing
  to list` when a finished check has no rows, instead of `nothing read yet`.
- New tests: `test/hosts-file.test.js` covers the address checks, the
  parser, the three-name cap, the default file, the custom report, blocked
  only, one entry, the 12-row cap with a late redirect, the missing and
  unreadable states and the file read errors; `test/round96.browser.test.js`
  covers the card at 1920, 1440 and 390 px, the copy button, the clean
  state, the empty box text and the error path.
- New renders: `docs/renders/ezuryseth-hosts-file-1770-*.png`.

## Left for later

- Windows Update active hours (`ActiveHoursStart` and `ActiveHoursEnd`), the
  metered connection flag and the last update check time are small read-only
  facts for a later round.
- A biggest folders scan still needs a faster folder walk before it can
  show honest sizes.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: the check is one small file read, the parse is plain string work
  and the list stays at 12 rows.
- Honest states: comments, blank lines, junk lines and `localhost` lines are
  left out; blocked and redirected are named plainly; a default file reads
  clean; a missing or unreadable file is named in plain words.
- Basic English in every label, note and doc.
