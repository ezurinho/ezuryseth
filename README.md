# Ezuryseth

Ezuryseth is a local Windows 10/11 maintenance tool. It runs one reversible cleanup pass, shows read-only system facts and keeps the history on this PC.

[![Download the latest release](https://img.shields.io/badge/Download-Ezuryseth%20Setup-2ea44f?style=for-the-badge&logo=github)](https://github.com/ezurinho/ezuryseth/releases/latest)
[![Install](https://img.shields.io/badge/Install-Releases-2ea44f?style=for-the-badge&logo=github)](https://github.com/ezurinho/ezuryseth/releases/latest)
[![License](https://img.shields.io/badge/License-MIT-0B1118?style=for-the-badge)](LICENSE)

Current local build: **1.64.0**. The latest published release is [1.64.0](https://github.com/ezurinho/ezuryseth/releases/tag/v1.64.0) (2026-12-22): storage headroom gains a **recycle bin** card that shows how many files and how many bytes Windows still keeps in the Recycle Bin, the largest item by name, and an empty button that asks twice before it clears the bin and reports the space freed. Under it: read-only scans for large files, disk breakdown and duplicate files, and the pasteable pass digest and cleanup preview from 1.62.0 and 1.63.0.

## Install

Download one of these files from the [releases page](https://github.com/ezurinho/ezuryseth/releases/latest) and verify it against `SHA256SUMS.txt` from the same release:

- `Ezuryseth-Setup-1.64.0.exe` - installs for the current user and adds Start menu and desktop shortcuts.
- `Ezuryseth-Portable-1.64.0.exe` - one file, no install.

No account and no network call are needed for the main screen. Settings and restore snapshots stay in `%APPDATA%\Ezuryseth`.

From source:

```bash
npm ci
npm start
```

`npm test` runs the unit suite. `npm run check` adds the English gate, ESLint and the packaged check. `npm run pack` builds an unpacked app in `dist\win-unpacked`; `npm run test:e2e` runs the packaged smoke test. `npm run renders` rebuilds the full-page screenshots in `docs/renders`.

## Use

1. Press **optimize pc**, choose which browser caches the pass clears and confirm the pass.
2. Read **check my setup** and the **next step** strip.
3. Open **storage headroom** to check the Recycle Bin, large files, disk breakdown or duplicate files (all read-only until you confirm an action).

**Advanced** shows the full tools panel: TCP, power, DNS, services, startup apps, taskbar layout, rollback and themes. The pass saves registry values and the active power plan before the first change, and rollback restores them.

## Features

- Reversible cleanup pass: documented Windows privacy and responsiveness values, temp files and browser caches.
- Recycle Bin card: read-only count, size and largest item; two-click empty with a plain warning; reports freed bytes.
- Simple and Advanced views, dark and light themes, an RGB accent option, 120-220 ms motion with reduced-motion support, checked from 390 px to 1920 px.
- Read-only facts: CPU, GPU, RAM, disk, battery health, drive health, network audit, listening ports and startup entries.
- Check my setup: PASS/WARN/FAIL rows, history, comparison with the previous check and a standalone HTML report.
- Storage headroom: large files, disk breakdown, duplicate files, skip folders and the Recycle Bin card.
- Pass history: saved passes, weekly summary, pass digest, cleanup preview and reports.
- Updates only appear when a newer release exists; the pill shows a short changelog and the build checks the SHA-256 of the downloaded file before install.

## Command line

The app answers `--help` and `--version` without opening a window. The checks use `--smoke-test`, `--smoke-tweak`, `--minimized`, `--test-offscreen` and `--startup-probe`. After a portable update the new copy starts with `--updated` and removes the old file.

## What it does not do

It does not detect games, boost FPS, kill processes or touch anti-cheat. It does not clean the registry, uninstall programs or change Defender, firewall, UAC, SmartScreen, BitLocker, memory integrity or GPU drivers. Administrator rights are optional; entries that need elevation are skipped without it.

## Uninstall

Use Settings > Apps > Ezuryseth > Uninstall. `%APPDATA%\Ezuryseth` keeps the settings and the restore snapshots; delete it only when the restore data is no longer needed.

Docs: [docs/VERIFY.md](docs/VERIFY.md), [docs/renders/](docs/renders/), [PRIVACY.md](PRIVACY.md), [SECURITY.md](SECURITY.md). Research notes live in [docs/research/](docs/research/).
