# Round 1.84.0 - network card references

Checked 23 December 2026. Goal: find the next real gap after the proxy card,
and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Microsoft Learn - Get-NetAdapter](https://learn.microsoft.com/en-us/powershell/module/netadapter/get-netadapter?view=windowsserver2025-ps) | `Get-NetAdapter` returns the adapter name, the description, the status and the link speed. | The adapter row and the speed tile. |
| [Microsoft Learn - Get-NetConnectionProfile](https://learn.microsoft.com/en-us/powershell/module/netconnection/get-netconnectionprofile?view=windowsserver2025-ps) | The network profile has a category: public, private or domain. | The `network profile` row and the plain words for each kind. |
| [Microsoft Learn - ipconfig](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/ipconfig) | `ipconfig` shows the current TCP/IP values: address, mask, gateway and DNS servers. | The address, the gateway and the DNS rows. |
| [Microsoft Support - Essential network settings and tasks in Windows](https://support.microsoft.com/en-us/windows/experience/connectivity-networking/essential-network-settings-and-tasks-in-windows) | A public network hides the PC from other devices; a private network lets other devices see it. DHCP sets the address and DNS by itself; manual sets them by hand. | The profile row words and the `dhcp` or `static` state. |
| [Windows Central - How to check network connection details on Windows 11](https://www.windowscentral.com/how-check-network-connection-details-windows-11) | People look up the IP, the DNS, the default gateway, the SSID, whether the address is static or DHCP and the network profile type. | The five rows and the four tiles. |
| [Digital Citizen - What is my DNS?](https://www.digitalcitizen.life/what-is-my-dns/) | The DNS servers are a common thing to look up, and Windows shows them per adapter. | The DNS row with the servers on the right. |
| [Guiding Tech - 3 Ways to Check Network Adapter Speed on Windows 11](https://www.guidingtech.com/check-network-adapter-speed-on-windows/) | The link speed is the adapter speed Windows reports, not a speed test. | The `speed` tile and the adapter row state. |
| [Superuser - How to detect Wi-Fi signal strength on Windows](https://superuser.com/questions/1046158/how-to-detect-all-wi-fi-consumers-and-their-signal-strength-on-windows) | `netsh wlan show interfaces` prints the Wi-Fi state, the SSID and the signal percent. | The Wi-Fi row and the weak signal amber line. |
| [Techies Diary - Wi-Fi connected but no internet on Windows 11](https://www.techiesdiary.com/tips-tricks/windows-11-wifi-connected-no-internet-troubleshooting) | When the internet is down, check the address, the gateway and the DNS first. | The no-connection row and the missing DNS amber line. |
| [Reddit - Windows public vs. private networks?](https://www.reddit.com/r/Network/comments/1bxjpe2/windows_public_vs_private_networks/) | People often do not know which profile their network uses. | The plain words for private, public and domain. |

## What changed

- New `src/network-info.js`: one hidden PowerShell call reads
  `Win32_NetworkAdapterConfiguration`, `Win32_NetworkAdapter` and
  `Get-NetConnectionProfile` (no admin rights, no window), and one hidden
  `netsh wlan show interfaces` call reads the Wi-Fi state. The module turns
  the link speed into `1 Gbps` or `866.7 Mbps`, turns the subnet mask into a
  prefix and names the profile as private, public or domain. The summary
  reads like `ethernet 4 · 1 Gbps · 10.0.0.189 · gateway 10.0.0.1 · dns
  1.1.1.1, 1.0.0.1.` or `wi-fi · 866.7 Mbps · 192.168.1.24 · gateway
  192.168.1.1 · dns 192.168.1.1 · signal 28% (weak).` or `no network
  connection was found.`, the detail reads `read from the Windows network
  settings · read-only. nothing is changed.` and the copy text starts with
  `Ezuryseth network`.
- New IPC `system:network-info` in `main.js` (Windows only) and
  `getNetworkInfo` in `preload.js`.
- New `network` card in PC health between the proxy card and the build
  history card: one button reads the settings, one button copies the
  summary, four tiles (adapter, speed, address, gateway), one row each for
  the adapter, the address, the DNS servers, the network profile and the
  Wi-Fi state. A missing DNS server, a weak Wi-Fi signal (under 40%) or no
  connection turns the card amber and shows the state in amber, and nothing
  is changed.
- New tests: `test/network-info.test.js` covers the PowerShell query, the
  link speed and mask formats, the adapter parser, the Wi-Fi parser, the
  real PC shape, the connected Wi-Fi, the weak signal, the missing DNS
  server, the static address, the domain and unnamed profiles, the missing
  and disconnected Wi-Fi adapter, the no-connection state, the runner calls,
  the non-Windows and failing runner paths; `test/round103.browser.test.js`
  covers the card at 1920, 1440 and 390 px, the copy button, the warn,
  offline and error paths.
- New renders: `docs/renders/ezuryseth-network-1840-*.png`.

## Left for later

- Events 201 (apps) and 202 (devices) that delay a shutdown are not read
  yet; event 203 covers the services.
- Windows Update active hours, the metered connection flag and the last
  update check time are small read-only facts for a later round.
- A pending domain join (`Netlogon\JoinDomain`) is the fifth Microsoft
  restart cause; it is rare on a home PC and was left out.
- BitLocker status and the Windows time sync state need a closer look:
  one may need admin rights and the other depends on a running service.
- A biggest folders scan still needs a faster folder walk before it can
  show honest sizes.
- TPM status needs admin rights on some PCs, so it was left out.
- The WinHTTP proxy and the auto-detect flag live in binary registry values;
  they were left out to keep the proxy card simple and honest.
- The page file size, use and peak are readable without admin rights; a
  page file card is a good next read-only card.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: one PowerShell call with a 12 s timeout, one `netsh` call with a
  2.5 s timeout, plain string work and five rows on screen.
- Honest states: no connection reads `no network connection was found.`,
  a missing DNS server reads `no dns server is set.`, a weak Wi-Fi signal
  reads `signal 28% (weak).`, a missing Wi-Fi adapter reads `no Wi-Fi
  adapter was found.`, and a static address reads `set by hand.`
- Basic English in every label, note and doc.
