# Round 1.97.0 research — Accounts card

What I looked at before building this round, and what came out of it.

## 1. How Windows lists the local accounts

- Microsoft Learn, "Get-LocalUser" —
  https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.localaccounts/get-localuser
  The cmdlet lists the local user accounts. Each account has a name, the
  enabled state, the password-required flag, the SID, the last logon and the
  password last set date. It works for a normal user and needs no admin
  rights.
- Microsoft Learn, "Get-LocalGroupMember" —
  https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.localaccounts/get-localgroupmember
  The cmdlet lists the members of a local group. The `-SID` parameter takes
  the group SID, so `S-1-5-32-544` names the built-in Administrators group on
  every Windows language.
- Microsoft Learn, "Win32_UserAccount" —
  https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-useraccount
  The WMI class has the same facts for tools that do not use the local
  accounts module.
- Microsoft Learn, "Local Accounts" —
  https://learn.microsoft.com/en-us/windows/security/identity-protection/access-control/local-accounts
  Windows has built-in local accounts. The built-in Administrator account
  (RID 500) can do anything on the PC. The Guest account (RID 501) lets
  anyone sign in with no password when it is on.
- Microsoft Learn, "Well-known SIDs" —
  https://learn.microsoft.com/en-us/windows/win32/adsi/sid-components
  The RID is the last number of a SID: 500 is the built-in Administrator and
  501 is the Guest. The `S-1-5-32-544` group is Administrators.
- Local test on this PC: one hidden PowerShell call returned 8 local accounts
  and 2 administrators in about 2.6 s. Three of the accounts are Windows
  service accounts: DefaultAccount (RID 503), WDAGUtilityAccount (RID 504)
  and WsiAccount. No admin rights, no window and no password were needed.
- What shipped: `src/accounts-check.js` runs one hidden PowerShell call. It
  reads `Get-LocalUser`, `Get-LocalGroupMember -SID 'S-1-5-32-544'` and the
  `AutoAdminLogon` and `DefaultUserName` values from the Winlogon key. It
  leaves out the Windows service accounts, matches admins by SID (with a name
  fallback when a member has no SID), and names the built-in Administrator
  and the Guest account by RID so the card works on any Windows language.

## 2. What the sign-in risks are

- Microsoft Learn, "Security options" —
  https://learn.microsoft.com/en-us/windows-server/security/group-policy/security-options
  The security baseline turns the built-in Administrator account off and
  turns the Guest account off. A blank password should not let a remote user
  sign in.
- Microsoft Learn, "How User Account Control works" —
  https://learn.microsoft.com/en-us/windows/security/application-security/application-control/user-account-control/how-it-works
  An administrator account can change any setting on the PC. Keep the number
  of local admins small and use a standard account for daily work.
- NIST SP 800-63B, "Digital Identity Guidelines" —
  https://pages.nist.gov/800-63-3/sp800-63b.html
  Modern guidance does not ask for a forced password change every few months.
  The card shows the password age as a fact and does not warn about it.
- Auto sign-in lives in the Winlogon key: `AutoAdminLogon` and
  `DefaultUserName`. When it is on, Windows signs in with no password at
  start. The key can also hold `DefaultPassword`; this card never reads that
  value and the script does not name it.
- What shipped: the card turns amber and counts a risk for each of these: an
  enabled built-in Administrator, an enabled Guest account, an enabled
  account that needs no password, and auto sign-in that is on. An admin
  count by itself stays calm. A password age stays calm. When the admin list
  cannot be read, the card says `admins unknown` and marks no account as an
  admin.

## 3. Rows, counts and warnings

- The real PC has 5 local accounts, 4 enabled, 2 admins and 1 risk. The
  summary reads `5 local accounts · 4 enabled · 2 admins · 1 risk.` and the
  built-in Administrator row reads
  `built-in administrator · password set 6 months ago · last sign-in 1 day ago.`
- The four tiles show the accounts, the admins, the enabled and the risks
  counts. The list shows risky rows first, then enabled admins, then enabled
  users, then disabled accounts, then the auto sign-in row when it is off.
- The list stops at 8 rows. The auto sign-in row always stays on screen, so
  a PC with many accounts still shows it. The detail line says
  `the first 8 are shown` when the list is cut.
- The summary reads like `5 local accounts · 4 enabled · 2 admins · 1 risk.`
  or `4 local accounts · 2 enabled · 1 admin · no risk.` or
  `no local account was found.` The detail line says the check is read-only.

## 4. Card and tests

- The card follows the Wi-Fi profiles card from 1.96.0: `#accountsCard` sits
  under `#wifiCard` in PC health, with `#accountsLoad` (`check accounts` /
  `check again`), `#accountsCopy` (`copy summary`), the four tiles
  `#accountsTotal`, `#accountsAdmins`, `#accountsEnabled`, `#accountsRisks`,
  the list `#accountsList` and the note `#accountsNote`. `renderer/accounts.js`
  paints the report and copies `Ezuryseth accounts` plus the summary, the
  detail line and one line per row.
- `test/accounts-check.test.js` covers the script, the JSON parser, the age
  format, the SID checks, the service accounts, the real PC shape, a clean
  shape, the guest, auto sign-in and blank password warnings, the missing
  guest account, the unknown admin list, the name fallback, the empty state,
  the 8-row cap, the copy text, the runner calls and the non-Windows and
  failing runner paths.
- `test/round116.browser.test.js` drives the real page with a stubbed bridge
  at 1920, 1440 and 390 px: idle state, the warn shape, the clean shape, the
  unknown shape, the empty shape, the error path, the copy button, the card
  order and the layout inside the PC health card.
