# Ezuryseth

Ezuryseth is a local Windows 10/11 maintenance tool. It runs one reversible cleanup pass, shows read-only system facts and keeps the history on this PC.

[![Download the latest release](https://img.shields.io/badge/Download-Ezuryseth%20Setup-2ea44f?style=for-the-badge&logo=github)](https://github.com/ezurinho/ezuryseth/releases/latest)

Current local build: **1.63.0**. The latest published release is [1.63.0](https://github.com/ezurinho/ezuryseth/releases/tag/v1.63.0) (2026-12-21): after `measure cleanup`, a `copy preview` button copies the read-only preview of the next pass (summary plus one line per folder, biggest first) to the clipboard. It carries `Ezuryseth-Setup-1.63.0.exe`, `Ezuryseth-Portable-1.63.0.exe`, `SHA256SUMS.txt`, `RELEASE_NOTES.txt`, `LICENSE`, `SECURITY.md`, `PRIVACY.md` and `RELEASE.md`.

## Install

Run the setup file and launch Ezuryseth from the Start menu, or double-click the portable file. No account is needed.

From source:

bash
npm ci
npm start


`npm test` runs the unit suite. `npm run check` adds the English gate, ESLint and the packaged check. `npm run pack` builds an unpacked app in `dist\win-unpacked`; `npm run test:e2e` runs the packaged smoke test. `npm run install:silent` builds the Windows setup when it is missing and installs it headless with `/S` (no wizard, no console, no popup); a per-user install needs no admin rights, and `docs/RELEASE.md` names the folder argument.

## Use

1. Press **Optimize PC**, choose which browser caches the pass clears and confirm the pass.
2. Read **Check my setup** and the **Next step** strip.
3. Open **Storage headroom**, **Capacity history** or **Build history** for detail.

The pass saves the registry values and the active power plan before the first change, and **Advanced** offers the restore path. **Check my setup** shows PASS, WARN or FAIL on each row, the overall state and a **Run again** button. Every completed check is saved on this PC (last 14) and shown under the rows as **Setup history**: flat bars by state, pass share, points changed since the previous check and a **clear** button; **Save json** includes the saved history and a single-line `summaryLine`; the **copy line** button copies that line, and **vs previous check** lists the rows that improved, regressed or changed since the last saved check. The **Last 7 days** line under the receipt totals the freed space and the pass count. **Check my setup** repeats it in the **Pass week** row.

## Features

- **Section nav**: a sticky strip under the brief jumps to Optimize, Health, Startup, Storage and Advanced, and marks the section in view. The **Ink & Rose** look uses a dark ink base with a rose accent, a light theme with the same tokens, and text no smaller than 11px.
- **Watched ports**: each row in the listening ports card has a `watch` toggle. Watched ports appear as chips with their live state (`watching :3000 · open (node)` or `closed`), stay in settings, and the next scan that opens or closes one raises a toast.
- **Automatic update checks**: on open, every 10 minutes, and when the window regains focus; the pill only shows when a newer release exists.
- **Listening ports sort and CSV**: the read-only ports card adds `default order`, `exposed first` and `process a–z` chips that reorder rows and both exports, and a `save csv` button writes `ezuryseth-listening-ports-YYYY-MM-DD.csv`.
- **Setup HTML report**: **save html** in **Check my setup** writes a standalone `ezuryseth-setup-YYYY-MM-DD.html` with the summary line, all checks, the comparison vs the previous check and the startup names; no scripts and no paths.
- **Disk breakdown** in Storage headroom: a manual read-only scan sums real sizes by file type (videos, images, audio, documents, archives, installers, other) across downloads, documents, desktop and user temp, with flat bars, share, file counts and **save csv** (`category,files,bytes,share_percent`). Every walk is bounded by time, depth and entry count.
- **Skip folders** in Storage headroom: saved folder names or relative paths stay out of the large files scan and the disk breakdown scan. Rules match whole path segments only, are capped at 12 and live in the local settings file.
- **Duplicate files** in Storage headroom: a read-only scan groups files of 1 MB or more by exact size, hashes only size groups with SHA-256, lists the largest groups with copies and wasted bytes, and exports a CSV. Skip folders apply here too and nothing is deleted.
- **Breakdown change** compares each disk breakdown against the last saved snapshot and names the categories that grew or shrank.
- **Large files filter and sort**: the read-only Large files card adds folder chips with counts (`all`, `downloads`, `documents`, `desktop`, `temp`), a `largest`/`oldest`/`name` sort and a count line; **save csv** exports the current view.
- **Startup apps detail**: a read-only list under the setup rows names the startup entries, enabled first, with enabled/disabled badges.
- One confirmed cleanup pass: documented Windows privacy and responsiveness values, temporary and browser cache, memory pressure and network maintenance.
- **Network tune-up backup**: the network pass saves the previous TCP autotuning level, receive-side scaling and adapter power values before changing them, and **restore tune-up** in the adapter audit writes them back.
- Read-only CPU, GPU, RAM, disk, Windows readiness and network facts. The score is a readiness signal, not an FPS test.
- Battery charge, health, cycles and time left; the battery runway estimates the cycles before the 80% line.
- **Save report** on the battery history card writes one plain-text battery report (charge, health, cycles, runway and capacity history, no paths) to Downloads.
- Storage history: one real reading per local day, 14 flat bars and a fill runway with the date the drive is full at the saved rate.
- Authenticode status and SHA-256 of the running build, the last elevation attempts and the last four GitHub builds.
- Startup entries per user and per machine; folder entries move to an app-owned backup and can be restored.
- Browser cache picks in the confirmation dialog: chrome, edge, brave and firefox each switch whether the pass clears that browser cache; the choice is saved on this PC.
- **System temp files** chip in the confirmation dialog: uncheck it to keep user and Windows temp files in place during the pass; the choice is saved on this PC.
- **Save report** writes one plain-text report of the last pass, the week, the score, the setup rows and the saved runs to Downloads.
- **export csv** downloads the saved runs as `ezuryseth-runs-YYYY-MM-DD.csv` (when, profile, status, freed bytes, files, duration).
- **Cleanup reminder** under Last 7 days: pick off, every 3, 7, 14 or 30 days; the line names the next due pass or says the pass is due. The choice is saved in the settings file.
- **Saved passes** under Last 7 days: pass count, all-time freed space, average pass and how the last pass compares with the average; **Save report** repeats it in a History summary section.
- **Recent passes** rows open a saved pass dialog with every saved fact and a **copy line** button; Escape, close or a click outside closes it.
- **Pending restart** row in **Check my setup**: a read-only check of the Windows servicing, update and pending file rename flags; a pending flag reads WARN and names the reason, and no flag reads PASS.
- **Power plan** row in **Check my setup**: the read-only active Windows power plan; power saver reads WARN, balanced, high performance and custom plans read PASS, and an unread or unsupported system reads INFO.
- **Startup apps** row in **Check my setup**: the read-only enabled and disabled counts from the existing startup list; twelve or more enabled entries read WARN, an empty list reads PASS, an unread list reads INFO, and **Run again** refreshes it without changing an entry.
- **Windows build** row in **Check my setup**: a read-only read of the Windows release and build; a Windows 11 release that still gets updates reads PASS with its last update date, an ended release or any Windows 10 build reads WARN, and an unread or unsupported one reads INFO.
- **Drive health** row in **Check my setup**: the read-only HealthStatus, media type and wear percent of the system drive; a healthy drive reads PASS with its wear, a warning status or 80% wear or more reads WARN, and a drive that reports neither reads INFO.
- **Memory** and **Uptime** rows in **Check my setup**: read-only free memory share and how long Windows has been up, from the `os` module. Under ten percent free memory or fourteen days of uptime read WARN; nothing is written and no command runs.
- **Measure cleanup** in the confirmation dialog: one read-only button measures the chosen temp and browser cache folders with the keep list applied, names the bytes and files the pass can free, lists each folder on its own line and names how many entries the keep list leaves in place; nothing is deleted.
- **Keep list** in the confirmation dialog: names, folders or relative paths such as `*.log` or `dev-cache` stay in place during the pass; saved on this PC and counted on the receipt.
- **save json** in Check my setup downloads `ezuryseth-setup-YYYY-MM-DD.json`: the same read-only rows, states and overall summary, with no paths or machine names.
- **save csv** on Large files downloads `ezuryseth-large-files-YYYY-MM-DD.csv`: name, folder area, size, age and modified date, never the full user path.
- **Large files** in Storage headroom: a manual read-only scan lists the top five large or old files in downloads, documents, desktop and user temp and opens one in its folder; nothing is deleted.
- **Create a restore point first** optional toggle in the confirmation dialog: runs `Checkpoint-Computer` before the pass when administrator rights are active, skipped or failed is named on the receipt.
- **PC health week trend**: one score sample per local day, a short seven-day line and the change since last week.
- Three skins from one theme button: dark (default), rgb (dark with a slow moving hue) and light; reduced motion freezes the rgb hue.
- **Themes panel** in Advanced & restore: pick dark, light or rgb directly with the same saved choice as the header toggle. The rgb option runs a short 2.8 s colour strip (transform only) beside the moving accent hue, and both hold still under reduced motion.
- **Installed programs** in Advanced & restore: a read-only scan of the Windows uninstall keys lists the programs by estimated size with version, publisher and install date, a filter and **copy list**. Nothing is uninstalled and no administrator rights are needed.
- **Listening ports** in Advanced & restore: a read-only TCP listener scan lists address, port, process and PID, marks exposed vs loopback with scope chips and a text filter, and copies the visible list; nothing is stopped or changed and no administrator rights are needed.
- **Port copy and open buttons**: each loopback listener that speaks HTTP has `open` and `copy` buttons in the listening ports card; `open` asks the default browser for `http://localhost:<port>`, `copy` copies the same URL and reads `copied` for 900 ms. Exposed listeners and non-web services get neither button.
- **Ports summary line**: above the listening ports list a single line counts the shown rows (`4 ports · 2 exposed · 2 loopback · 4 well known`); it follows the filter, scope and search, rises in 160 ms with transform and opacity only and stays still under reduced motion.
- **Port info**: each listening port row has an `info` button that opens a details card with the process name, pid, owner, executable path, command line, parent process and start time, read through a read-only CIM lookup; `copy path` and `copy command` copy the fields, and a process that already exited shows the reason with no stale rows.
- **Simple and Advanced views**: the title bar has a visible `advanced` / `simple` switch. Simple is the default view (the cleanup pass and the key facts); Advanced shows the full tools panel. The choice is saved in `localStorage` (`ezuryseth-mode`) and restored before the first paint.
- **Update pill only when there is an update**: the header update control and its short changelog appear only when GitHub reports a newer release (available, downloading or downloaded). Up to date, idle and a failed check keep it hidden.

## Command line

The app answers `--help` and `--version` without opening a window. The checks use `--smoke-test`, `--smoke-tweak`, `--minimized` and `--test-offscreen`. `--startup-probe` prints one JSON line and exits. After a portable update the new copy starts with `--updated` and removes the old file.

## Updates

The app checks the latest GitHub release. It downloads the setup or portable exe, checks the SHA-256 digest from the release asset and restarts. A portable build keeps the old exe as `.old` until the next start. The header pill shows `updates`, `new version ready` or `restart to update`. The updates card lists up to three changes from the release under **what's new**, one line each; a release without a list keeps the one-line changelog. Clicking the pill opens a popover with the state, the short changelog and the same action as the card; Escape, close or a click outside closes it.

## What it does not do

It does not detect games, boost FPS, kill processes or touch anti-cheat. It does not clean the registry, uninstall programs or change Defender, firewall, UAC, SmartScreen, BitLocker, memory integrity or GPU drivers. It does not promise lower ping or a faster machine. It is Windows 10/11 x64 only.

Administrator rights are optional. Entries that need elevation are skipped without it.

## Uninstall

Use Settings > Apps > Ezuryseth > Uninstall. `%APPDATA%\Ezuryseth` keeps the settings and the restore snapshots; delete it only when the restore data is no longer needed.

The setup steps and the expected values are in [docs/VERIFY.md](docs/VERIFY.md). Full-page renders at 1920x1080, 1366x768, 1280x800 and 1024x768 live in `docs/renders/` and come from `npm run renders`, which also captures the themes panel at 1366, 1280, 1024 and 390 px. Releases before round 47 were published by GitHub Actions; from round 47, ezurinho publishes each release.
