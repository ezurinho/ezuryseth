# Ezuryseth

Ezuryseth is a local Windows 10/11 maintenance tool. It runs one reversible cleanup pass, shows read-only system facts and keeps the history on this PC.

[![Download the latest release](https://img.shields.io/badge/Download-Ezuryseth%20Setup-2ea44f?style=for-the-badge&logo=github)](https://github.com/ezurinho/ezuryseth/releases/latest)
[![Install](https://img.shields.io/badge/Install-Releases-2ea44f?style=for-the-badge&logo=github)](https://github.com/ezurinho/ezuryseth/releases/latest)
[![License](https://img.shields.io/badge/License-MIT-0B1118?style=for-the-badge)](LICENSE)

Current local build: **1.91.0**. The latest published release is [1.91.0](https://github.com/ezurinho/ezuryseth/releases/tag/v1.91.0) (2026-12-23): a read-only **privacy** card in PC health that reads the telemetry level, the advertising id, the activity history, the location, the tailored experiences and the suggested apps. It also keeps the power card from 1.90.0, the crash dump card from 1.89.0, the time card from 1.88.0, the sleep card from 1.87.0, the sharing card from 1.86.0, the page file card from 1.85.0, the network card from 1.84.0, the proxy card from 1.83.0, the firmware card from 1.82.0, the memory card from 1.81.0, the shutdown impact card from 1.80.0, the pending restart card from 1.79.0, the startup impact card from 1.78.0, the hosts file card from 1.77.0, the recovery and repair card from 1.76.0, the driver dates card from 1.75.0, the restore points card from 1.74.0, the windows settings card from 1.73.0, the security card from 1.72.0, the logon tasks card from 1.71.0, the system space block from 1.70.0, the new look from 1.69.0, the device check and Windows updates cards from 1.68.0, the temp age rule and setup check split from 1.67.0, the stability and Windows boot cards from 1.66.0, the safer auto-update from 1.65.0, the **recycle bin** card from 1.64.0 and the pass digest and cleanup preview from 1.62.0 and 1.63.0.

## Install

Download one of these files from the [releases page](https://github.com/ezurinho/ezuryseth/releases/latest) and verify it against `SHA256SUMS.txt` from the same release:

- `Ezuryseth-Setup-1.91.0.exe` - installs for the current user and adds Start menu and desktop shortcuts.
- `Ezuryseth-Portable-1.91.0.exe` - one file, no install.

No account and no network call are needed for the main screen. Settings and restore snapshots stay in `%APPDATA%\Ezuryseth`.

From source:

```bash
npm ci
npm start
```

`npm test` runs the unit suite. `npm run check` adds the English gate, ESLint and the packaged check. `npm run pack` builds an unpacked app in `dist\win-unpacked`; `npm run test:e2e` runs the packaged smoke test. `npm run renders` rebuilds the full-page screenshots in `docs/renders`.

## Use

1. Press **optimize pc**, choose which browser caches the pass clears and confirm the pass. Temp files newer than 24 hours stay.
2. Read **check my setup** and the **next step** strip.
3. Press **check stability** in PC health to see unexpected restarts, blue screens, recent system errors and app crashes, **check devices** to see devices with a problem code and what the code means, **check updates** to see the last Windows update and the restart state, **check security** to see firewall, real-time protection, secure boot, memory integrity, user account control and smartscreen with plain guidance, **check settings** to see fast startup, hibernation, storage sense, reserved storage, the update pause and Windows activation, **check restore points** to see the System Restore points on this PC, and **check drivers** to see the third-party drivers on this PC, oldest first, **check recovery** to see the Windows recovery environment state and copy the repair steps, and **check hosts** to see the custom lines in the hosts file, and **check restart flags** to see the flags Windows sets when it wants a restart, and **check memory** to see the memory sticks, speed, channels and slots, and **check firmware** to see the board, the BIOS version and date and the PC type, and **check proxy** to see the proxy switch, the setup script and the bypass list, and **check network** to see the active adapter, the address, the gateway, the DNS servers, the network profile and the Wi-Fi state, and **check page file** to see the page file size, the current use, the peak use and how Windows sets the size, and **check sharing** to see the Remote Desktop switch, the shared folders and the old SMB1 file sharing, and **check sleep** to see the sleep states, hibernation, fast startup, the sleep timeout, the wake timers and the wake devices, and **check time** to see the time zone, the daylight saving, the time sync, the time server, the time service and the BIOS clock, and **check crash dump** to see the dump type, the auto restart, the minidumps, the dump file and the overwrite, and **check power** to see the active power plan, the display timeout, the disk timeout, the cpu state, usb suspend and the pcie link, and **check privacy** to see the telemetry level, the advertising id, the activity history, the location, the tailored experiences and the suggested apps. Press **check boot times** in startup budget to see the last five Windows starts, **check startup impact** to see the items Windows logged as slow at the last start, **check shutdown impact** to see the last shutdown time and the services that slowed it down, and **check logon tasks** to see the third-party scheduled tasks that run at logon or boot.
4. Open **storage headroom** to check the Recycle Bin, large files, disk breakdown or duplicate files (all read-only until you confirm an action). Press **scan system space** to see the big Windows files and folders behind "System & reserved" with their sizes and plain guidance.

**Advanced** shows the full tools panel: TCP, power, DNS, services, startup apps, taskbar layout, rollback and themes. The pass saves registry values and the active power plan before the first change, and rollback restores them.

## Features

- **Ink & Rose look**: a dark ink base with a rose accent, a light theme with the same tokens, a sticky section nav that jumps to Optimize, Health, Startup, Storage and Advanced, and two-column cards on wide screens. Text stays 11 px or more.
- Reversible cleanup pass: documented Windows privacy and responsiveness values, temp files older than 24 hours and browser caches.
- Recycle Bin card: read-only count, size and largest item; two-click empty with a plain warning; reports freed bytes.
- Stability card: unexpected restarts, blue screens with the stop code, the top system error sources and the top app crashes of the last 7 days, with a copyable summary, read from the Windows event log on demand.
- Device check card: present devices with a problem code, the plain meaning of each code, disabled devices named as disabled and a copyable summary, read from Windows on demand.
- Windows updates card: the last installed update, recent KB updates with dates, security update count, restart state and a copyable summary, read from Windows on demand.
- Windows boot card: the last five Windows start times as bars, the average, the slowest start and the slow-start flags from the Windows boot record, read on demand.
- Startup impact card: the apps and services Windows logged as slow at the last start, slowest first, with the friendly name, the total time to start and how much longer it took than usual, and a copyable summary, read on demand. Items that took 5 s or more longer than usual show the added time in amber, repeated names keep the largest added time, the list stops at 8 rows and nothing is changed. No admin rights are needed.
- Shutdown impact card: the last Windows shutdown time, the average and the slowest shutdown, and the services that added time to it, with the friendly name, the time to stop and the added time in amber, and a copyable summary, read on demand. The card turns amber when Windows flagged the shutdown as slow or the items added 5 s or more, the list stops at 6 rows and nothing is changed. No admin rights are needed.
- Logon tasks card: third-party scheduled tasks that run at logon or boot, with trigger, command and enabled/disabled/hidden state, and a copyable summary, read on demand. Microsoft tasks are counted and left out.
- Security card: firewall profiles, real-time protection, secure boot, memory integrity, user account control and smartscreen, with plain guidance for each one, off and partial settings first, and a copyable summary, read on demand. Nothing is changed and no admin rights are needed.
- Windows settings card: fast startup, hibernation, storage sense, reserved storage, the Windows Update pause and Windows activation, with plain guidance for each one and a copyable summary, read on demand. A paused update or a Windows that is not activated turns the card amber. Nothing is changed and no admin rights are needed.
- Restore points card: the System Restore points on this PC, newest first, with date, description and type, and a copyable summary, read on demand. No restore points turns the card amber and names System Protection. Nothing is created or changed.
- Driver dates card: third-party drivers on this PC, oldest first, with maker, version and date, and a copyable summary, read on demand. Drivers older than 5 years show their date in amber. Microsoft drivers are left out and nothing is installed or changed.
- Recovery and repair card: the Windows Recovery Environment state (on, off, not found or unknown) read from `ReAgent.xml`, and the four repair steps in order (DISM, SFC, the quick disk check and the full disk check at the next start) with a copy button on every step and a copyable guide, read on demand. When the recovery environment is off or not found the card turns amber and puts `reagentc /enable` first. Nothing is run or changed, and no admin rights are needed.
- Hosts file card: the custom lines in the Windows hosts file, redirected lines first, with the names, the address and plain words (`blocked on this PC` or `redirected to a fixed address`), the day the file changed and a copyable summary, read on demand. Lines that point at another address turn the card amber and blocked lines stay calm. Comments, blank lines, junk lines and the `localhost` lines are left out, the list stops at 12 rows, and nothing is edited. No admin rights are needed.
- Pending restart card: the flags Windows sets when it wants a restart (a Windows update, a servicing package, file changes queued for the next start and a computer rename), with a plain line for each one, waiting flags first, the state in amber and a copyable summary, read on demand. A flag that cannot be read is named plainly, and nothing is changed. No admin rights are needed.
- Memory card: the memory sticks, speed, channels and slots on this PC, with the total, the stick count, the speed and the slots in four tiles and one row per stick with its size, type and form, channel, slot, maker, part and speed, plus a copyable summary, read on demand. A stick that runs below its rated speed or two sticks in one channel turn the card amber, the list stops at 8 rows and nothing is changed. No admin rights are needed.
- Firmware card: the board, the BIOS version and date and the PC type on this PC, with the BIOS, the BIOS date, the board and the PC type in four tiles and one row each for the board, the BIOS and the PC type with the maker, version and family, plus a copyable summary, read on demand. A BIOS 3 years or older turns the card amber and shows the date in amber, and nothing is changed. No admin rights are needed.
- Proxy card: the Windows proxy switch, the proxy server, the setup script and the bypass list, with the proxy, the script, the bypass list and the status in four tiles and one row each for the proxy, the setup script and the bypass list, plus a copyable summary, read on demand. A proxy that is on or a setup script that is set turns the card amber and shows the state in amber, and nothing is changed. No admin rights are needed.
- Network card: the active adapter, the IPv4 address, the gateway, the DNS servers, the network profile and the Wi-Fi state, with the adapter, the speed, the address and the gateway in four tiles and one row each for the adapter, the address, the DNS servers, the network profile and the Wi-Fi state, plus a copyable summary, read on demand. A missing DNS server, a weak Wi-Fi signal or no connection turns the card amber and shows the state in amber, and nothing is changed. No admin rights are needed.
- Page file card: the page file size, the current use, the peak use and how Windows sets the size, with the size, the in use, the peak and the managed state in four tiles and one row each for the page file, the in use, the peak and the managed by, plus a copyable summary, read on demand. A page file that is 80% in use or more or no page file turns the card amber and shows the state in amber, and nothing is changed. No admin rights are needed.
- Sharing card: the Remote Desktop switch, the shared folders and the old SMB1 file sharing, with the remote desktop, the shared folders, the smb1 and the status in four tiles and one row each for the remote desktop, the shared folders and the smb1, plus a copyable summary, read on demand. Remote Desktop on, a shared folder or SMB1 on turns the card amber and shows the state in amber, and nothing is changed. No admin rights are needed.
- Sleep card: the sleep states Windows reports, hibernation, fast startup, the sleep timeout, the wake timers and the devices that can wake the PC, with the sleep state, the hibernate, the fast startup and the wake timers in four tiles and one row each for the sleep states, the hibernate, the fast startup, the sleep after, the wake timers and the wake devices, plus a copyable summary, read on demand. Wake timers on or no standby sleep state turns the card amber and shows the state in amber, and nothing is changed. No admin rights are needed.
- Time card: the time zone, the daylight saving, the time sync type, the time server, the Windows Time service and the BIOS clock, with the time zone, the daylight saving, the time sync and the server in four tiles and one row each for the time zone, the daylight saving, the time sync, the time server, the time service and the bios clock, plus a copyable summary, read on demand. Time sync off, a disabled time service or ntp with no server turns the card amber and shows the state in amber, and nothing is changed. No admin rights are needed.
- Crash dump card: the dump type, the auto restart switch, the minidump folder, the dump file and the overwrite switch, with the dump type, the auto restart, the minidumps and the dump file in four tiles and one row each for the dump type, the auto restart, the minidumps, the dump file and the overwrite, plus a copyable summary, read on demand. No dump type turns the card amber and shows the state in amber, and nothing is changed. No admin rights are needed.
- Power card: the active power plan, the display timeout, the hard disk timeout, the CPU state range, USB selective suspend and PCIe link power management, with the power plan, the display off, the cpu max and the usb suspend in four tiles and one row each for the power plan, the display off, the disk off, the cpu max, the cpu min, the usb suspend and the pcie link, plus a copyable summary, read on demand. A power saver plan, a screen that never turns off, a capped CPU or a CPU pinned at 100% on AC turns the card amber and shows the state in amber, and nothing is changed. No admin rights are needed.
- Privacy card: the telemetry level, the advertising id, the activity history, the location, the tailored experiences and the suggested apps, with the telemetry, the advertising id, the activity history and the location in four tiles and one row each for the telemetry, the advertising id, the activity history, the location, the tailored experiences and the suggested apps, plus a copyable summary, read on demand. A switch that is on or left on the default turns the card amber and shows the state in amber, and nothing is changed. No admin rights are needed.
- Simple and Advanced views, dark and light themes, an RGB accent option, 120-220 ms motion with reduced-motion support, checked from 390 px to 1920 px.
- Read-only facts: CPU, GPU, RAM, disk, battery health, drive health, network audit, listening ports and startup entries.
- Check my setup: PASS/WARN/FAIL rows, history, comparison with the previous check and a standalone HTML report.
- Storage headroom: large files, disk breakdown, duplicate files, skip folders, the Recycle Bin card and the read-only system space block.
- System space block: sizes and plain guidance for the big Windows files and folders behind "System & reserved" (hibernation file, page file, swap file, previous Windows install, update and Delivery Optimization caches, Installer cache, crash dumps, Windows temp), with WinSxS and restore points named as not counted and a copyable summary. Nothing is deleted and no admin rights are needed.
- Pass history: saved passes, weekly summary, pass digest, cleanup preview and reports.
- Updates only appear when a newer release exists; the pill shows a short changelog and the build checks the size and SHA-256 of the downloaded file before install.

## Updates

The app checks the latest GitHub release when it opens, every 10 minutes and when the window regains focus. A newer release shows the update pill and the update card.

1. **Check**: the release tag must be a valid version, the release must not be a draft or a pre-release, and the asset must be the exact setup or portable file for that version.
2. **Download**: the asset must be uploaded, have a size, have a SHA-256 digest and live on this GitHub repository over HTTPS. The download stops if the size does not match or if it leaves HTTPS.
3. **Verify**: the file must match the release size and SHA-256 digest. A wrong file is deleted and never runs.
4. **Install**: the digest is checked again right before the swap. A portable build keeps the old file as `.old` until the next start. An installed build runs the setup silently in the same folder. The card locks in `installing…` so a second click cannot start a second installer.

A downloaded update is remembered across a restart. If the file is damaged or missing, the app drops it and asks for a new check or download.

## Command line

The app answers `--help` and `--version` without opening a window. The checks use `--smoke-test`, `--smoke-tweak`, `--minimized`, `--test-offscreen` and `--startup-probe`. After a portable update the new copy starts with `--updated` and removes the old file.

## What it does not do

It does not detect games, boost FPS, kill processes or touch anti-cheat. It does not clean the registry, uninstall programs or change Defender, firewall, UAC, SmartScreen, BitLocker, memory integrity or GPU drivers. Administrator rights are optional; entries that need elevation are skipped without it.

## Uninstall

Use Settings > Apps > Ezuryseth > Uninstall. `%APPDATA%\Ezuryseth` keeps the settings and the restore snapshots; delete it only when the restore data is no longer needed.

Docs: [docs/VERIFY.md](docs/VERIFY.md), [docs/renders/](docs/renders/), [PRIVACY.md](PRIVACY.md), [SECURITY.md](SECURITY.md). Research notes live in [docs/research/](docs/research/).
