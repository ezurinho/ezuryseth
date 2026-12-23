# Round 1.83.0 - proxy card references

Checked 23 December 2026. Goal: find the next real gap after the firmware
card, and fill it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Malwarebytes - Hijack.AutoConfigURL](https://www.malwarebytes.com/blog/detections/hijack-autoconfigurl) | Hijackers change the `AutoConfigURL` value under `HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings` (or the HKLM copy) to point at a remote WPAD file that sets proxy settings. | The `AutoConfigURL` read and the amber card when a setup script is set. |
| [BleepingComputer - How to remove the AutoConfigUrl Browser Hijacker](https://www.bleepingcomputer.com/virus-removal/remove-autoconfigurl-browser-hijacker) | Adware sets a remote WPAD file as the Automatic Configuration Script; the script is under the adware maker's control and can show ads or redirect pages. Setup scripts are also used by companies for a real proxy. | The plain words: a setup script sends browser traffic through another server, and it can be a hijack when you did not set it. |
| [gHacks - PAC File: What It Is and How to Check It](https://www.ghacks.net/2014/03/14/check-malicious-proxy-auto-config-files-windows/) | Windows finds a PAC file in two ways: a script address typed in, or automatic detection (WPAD). | The `setup script` row and the note about the Windows proxy settings. |
| [GridinSoft - Proxy Server Keeps Turning On in Windows 11](https://blog.gridinsoft.com/proxy-keeps-turning-on-windows/) | A proxy is not automatically malicious: organizations, VPNs, filters, security apps and developer tools use one; a PAC or WPAD setup script and WinHTTP are other places to look. | The calm wording when a proxy is set and the note that you can change it in Windows settings. |
| [Superuser - Remotely detect if a PAC file is set up on a device](https://superuser.com/questions/1866716/remotely-detect-if-a-pac-file-is-set-up-on-a-device-on-the-network) | The automatic configuration script is the `AutoConfigURL` value under `HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings`. | The exact registry key and value names. |
| [nullbind - Get-WinProxyInfo.ps1](https://gist.github.com/nullbind/c0cee65a281d30e4d53b618f026ccd12) | The proxy check reads `AutoConfigURL`, `ProxyEnable`, `ProxyServer` and `ProxyOverride` from the internet settings key. | The four values the card reads. |

## What changed

- New `src/proxy-settings.js`: reads
  `HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings` with
  `reg query` (no admin rights, no window), reads `ProxyEnable`,
  `ProxyServer`, `ProxyOverride` and `AutoConfigURL`, reuses the registry
  value parser from the pending restart check and turns the values into
  plain lines. The summary reads like `no proxy is set on this PC.` or `a
  proxy is set: 10.0.0.5:8080 · a setup script is set:
  http://proxy.example.com/pac.` or `a proxy is turned on but no server is
  named.`, the detail reads `read from the Windows internet settings ·
  read-only. nothing is changed.` and the copy text starts with
  `Ezuryseth proxy`.
- New IPC `system:proxy-settings` in `main.js` (Windows only) and
  `getProxySettings` in `preload.js`.
- New `proxy` card in PC health between the firmware card and the build
  history card: one button reads the settings, one button copies the
  summary, four tiles (proxy, script, bypass, status), one row each for the
  proxy, the setup script and the bypass list. A proxy that is on or a
  setup script that is set turns the card amber and shows the state in
  amber, and nothing is changed.
- New tests: `test/proxy-settings.test.js` covers the registry value
  parser, the clean real PC shape, the proxy with a server, the setup
  script, both together, the switch with no server, the saved server with
  the proxy off, the missing and long bypass list, the empty output, the
  runner calls, the non-Windows and failing runner paths;
  `test/round102.browser.test.js` covers the card at 1920, 1440 and 390 px,
  the copy button, the warn and error paths.
- New renders: `docs/renders/ezuryseth-proxy-1830-*.png`.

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
  they were left out to keep the card simple and honest.

## Rules kept

- Read-only: nothing is written and no admin prompt is shown.
- Bounded: one `reg query` with a 2.5 s timeout, plain string work and
  three rows on screen.
- Honest states: a saved server with the proxy off is named as saved, a
  switch with no server is named plainly, a missing bypass list reads
  none, and a clean PC reads `no proxy is set on this PC.`
- Basic English in every label, note and doc.
