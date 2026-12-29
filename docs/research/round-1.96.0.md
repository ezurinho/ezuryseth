# Round 1.96.0 research — Wi-Fi profiles card

What I looked at on the web before building this round, and what came out of it.

## 1. How Windows lists the saved Wi-Fi profiles

- Microsoft Learn, "Configure EAP Profiles and Settings in Windows" —
  https://learn.microsoft.com/en-us/windows-server/networking/technologies/extensible-authentication-protocol/configure-eap-profiles
  The page shows the two netsh commands: `netsh wlan show profiles` lists
  every profile name, and `netsh wlan show profiles name="ProfileName"` shows
  the details of one profile.
- Microsoft Learn, "netsh wlan" —
  https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/netsh-wlan
  The command list has `show profiles`, `delete profile` and `key=clear`. The
  page says `key=clear` prints the security key in plain text. This card never
  passes `key=clear`, so no password is read or shown.
- Local test on this PC: `netsh wlan show profile name=*` returned the full
  block of every saved profile in one hidden call, in under a second. Each
  block has `Connection mode`, `Authentication`, `Cipher` and
  `Security key`, and the same profile can list more than one
  `Authentication` and `Cipher` pair. The card reads that one command, so it
  needs no admin rights and shows no window.
- What shipped: `src/wifi-profiles.js` runs one hidden `netsh wlan show
  profile name=*` call. It reads the profile name, the connection mode and
  every authentication and cipher value, drops repeated profiles and keeps no
  key. A PC with no wireless interface or a stopped WLAN service returns no
  profile and reads `no saved Wi-Fi network was found.`

## 2. What the security types mean

- Microsoft Learn, "Wi-Fi settings for Windows devices in Microsoft Intune" —
  https://learn.microsoft.com/en-us/intune/device-configuration/templates/ref-wifi-settings-windows
  The page names the security choices: Open (no authentication), only for an
  unsecured network, and WPA/WPA2-Personal as the common secure choice.
- Wi-Fi Alliance, "Security" —
  https://www.wi-fi.org/discover-wi-fi/security
  WPA3 is mandatory for Wi-Fi CERTIFIED devices and gives WPA3-Personal more
  protection from password guessing. Wi-Fi Enhanced Open keeps the ease of
  open networks but adds encryption. Protected Management Frames (PMF) are
  required for all new certified devices.
- Microsoft Learn, "WPA3-Personal with transition mode profile sample" —
  https://learn.microsoft.com/en-us/windows/win32/nativewifi/wpa3-personal-transition-profile-sample
  WPA3-Personal uses SAE. Transition mode lets WPA2-PSK clients use the same
  profile.
- Microsoft Learn, "WiFi CSP" —
  https://learn.microsoft.com/en-us/windows/client-management/mdm/wifi-csp
  The profile schema covers WEP, WPA, WPA2 and WPA3 networks, and the passkey
  is stored encrypted on the device.
- What shipped: `classifyWifiProfile` marks WPA3 and WPA2 as `secure`. It
  marks Open with no cipher, WEP and old WPA as `weak`, and also marks WPA2
  with only TKIP as `old wpa`. Open with CCMP or GCMP is named `enhanced
  open` and stays `secure`. Unknown security stays calm and is counted as
  `unknown`.

## 3. Connection mode and warnings

- The netsh output shows `Connection mode : Connect automatically` or
  `Connect manually`. The card shows the mode in each row and counts the
  automatic networks in the `auto connect` tile.
- An open, WEP or old WPA network turns the card amber and shows the state in
  amber, because the network is weak. A secure network stays calm.
- What shipped: `buildWifiReport` sorts weak rows first (open, WEP, old WPA),
  then unknown, then secure, and stops the list at 8 rows. The summary reads
  like `2 saved networks · 2 secure · 0 weak · 1 auto connect.` or `6 saved
  networks · 3 secure · 3 weak · 3 auto connect.` The detail line says the
  check is read-only.

## 4. Card and tests

- The card follows the features card from 1.95.0: `#wifiCard` sits under
  `#featuresCard` in PC health, with `#wifiLoad` (`check wi-fi` / `check
  again`), `#wifiCopy` (`copy summary`), the four tiles `#wifiSaved`,
  `#wifiSecure`, `#wifiWeak`, `#wifiAuto`, the list `#wifiList` and the note
  `#wifiNote`. `renderer/wifi.js` paints the report and copies `Ezuryseth
  wi-fi profiles` plus the summary, the detail line and one line per row.
- `test/wifi-profiles.test.js` covers the netsh parser, the security
  classifier, the real PC shape, a clean shape, the open, WEP and old WPA
  warnings, the unknown security shape, the empty state, the singular line,
  the 8-row cap, the copy text, the runner calls, the non-Windows and failing
  runner paths.
- `test/round115.browser.test.js` drives the real page with a stubbed bridge
  at 1920, 1440 and 390 px: idle state, the clean shape, the warn shape, the
  unknown shape, the empty shape, the error path, the copy button, the card
  order and the layout inside the PC health card.
