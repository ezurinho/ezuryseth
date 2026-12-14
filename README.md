# Ezuryseth

Ezuryseth is a local Windows maintenance utility for people who want a small, reversible cleanup pass and a read-only view of the machine, without an account or a cloud service.

Release [1.40.3](https://github.com/ezurinho/ezuryseth/releases/tag/v1.40.3) (2026-12-14) carries `Ezuryseth-Setup-1.40.3.exe`, `Ezuryseth-Portable-1.40.3.exe`, `SHA256SUMS.txt`, `RELEASE_NOTES.txt`, `LICENSE`, `SECURITY.md`, `PRIVACY.md` and `docs/RELEASE.md`. The portable file is a self-extracting executable, not a raw application binary. Run the setup and launch Ezuryseth from the Start menu, or double-click the portable file. Both builds are unsigned, so SmartScreen may warn. The PC health card shows the Authenticode status and SHA-256 hash of the running build. The copy button puts the full hash on the clipboard. The card also lists the last elevation attempts with their time, result and reason. The build history marks the installed release, counts the newer builds and shows the setup file size, how many times it was downloaded and how old each build is, the setup size of the last four builds, their average size and the change against the previous build. The Capacity history card reads the Windows battery report when you press **Read report**, draws the real daily full charge capacity against the 80% line and names the change. The scan stays off the boot path. **Storage headroom** reads the system drive, saves one real reading per local day and draws the last 14 days as flat bars. It turns amber below 20% or 25 GB and red below 10% or 15 GB. **Check my setup** shows a PASS, WARN or FAIL badge on each row, an overall state and a **Run again** button; the copied report carries the same states. If the window does not paint, a six-second fallback shows it, and a boot strip explains a failed start instead of leaving a blank window. A **Today** strip shows the health score, free space and battery at the top, and **Copy brief** puts the same facts on the clipboard.

The **Next step** strip reads the first warning or failure from **Check my setup** and offers one action: open the battery report, open the build history, or review the setup. A flat health meter under the Today facts shows the health score. Both fit 360 px and keep the keyboard focus ring.

The **Fill runway** in Storage headroom turns the saved daily readings into one number: about how many days remain before the drive is full, the date at the saved rate and a plain state word. One reading says `Need two days`, an old trend says `Trend is old`, and a flat drive says `No fill trend`. The dashed amber line in the chart is the 20% watch limit. **Check my setup** adds a **Storage trend** row and names how many rows pass. The layout keeps the title bar, the Today strip and the setup panel at their real height, so the next-step block cannot overlap the content below at 360 px.

The **Last pass** receipt under the quick card keeps the result of the last optimization. The big number is the measured space freed, and the line below names the files deleted, the Windows values, the files in use and the duration. **Copy receipt** writes the same facts as plain text. A pass that fails shows `No receipt` and the reason. **Check my setup** adds a **Last pass** row: a clean pass is PASS, a failed pass is WARN, and no pass is INFO. The row never becomes the next step.

The **Startup budget** card shows this launch and the last four. It reads the renderer and core marks, the launch bytes and the Advanced lazy chunk size, and draws the five launches as bars with the median. The Advanced and restore code loads on first open, and the storage card is a second lazy chunk of about 9 KB. The launch file stays near 111 KB instead of 191 KB. The round 52 Linux archive was 732,774 bytes, down from 753,112 bytes. The flat visual layer is hand written in `renderer/flat.css`; the extra palette file is gone. The footer keeps the `made by ezur` credit.

## Screenshots

| Desktop 1440x900 | Narrow 390x844 |
|---|---|
| ![Ezuryseth desktop](docs/screenshots/ezuryseth-1440x900.png) | ![Ezuryseth narrow](docs/screenshots/ezuryseth-390x844.png) |
| **Storage headroom** | **Check my setup** |
| ![Storage headroom](docs/screenshots/storage-headroom-1440x900.png) | ![Check my setup](docs/screenshots/doctor-states-390x844.png) |

The 360x800 capture of the Today strip comes from `test/brief.browser.test.js` with `EZURYSETH_CAPTURE=1`: [docs/screenshots/ezuryseth-360x800.png](docs/screenshots/ezuryseth-360x800.png). The same test writes the receipt capture: [docs/screenshots/ezuryseth-receipt-360x800.png](docs/screenshots/ezuryseth-receipt-360x800.png).

## Run from source

```bash
npm ci
npm start
```

The app opens as a desktop window. `npm test` runs the unit and integration suite; `npm run check` adds the English gate, ESLint and the packaged check. `npm run pack` builds an unpacked Windows app in `dist\win-unpacked` and publishes it locally; `npm run test:e2e` runs the packaged smoke test. `npm run check:e2e` builds the unpacked app when it is missing and runs the same tests on it. On a Linux machine without a screen the packaged step prints one skip line and exits 0; `xvfb-run -a npm run check` runs it for real.

On Linux the check builds `dist/linux-unpacked/ezuryseth` and proves that the window, the version, the layout and the five score categories load from the package. The full pass stays locked there, because the Windows checks are missing.

## Command line

The app answers `--help` and `--version` without opening the window. The automated checks use `--smoke-test`, `--smoke-tweak`, `--minimized` and `--test-offscreen`. `--startup-probe` prints one JSON line with the launch marks and exits; it uses an off-screen window. After a portable update, the new copy starts with `--updated` and removes the old file.

## Updates

The app checks the latest GitHub release. It downloads the setup or portable
exe, checks the SHA-256 digest from the GitHub asset and then restarts. A
portable build keeps the old exe as `.old` until the next start. A setup build
runs the new installer. The update needs no account and no separate feed. The
header pill shows the state from any page (`updates`, `v1.39.0 ready`,
`restart to update`); its tooltip and the updates card carry a short changelog
from the release body.

## What it does

- Runs one confirmed optimization pass: documented Windows privacy and responsiveness values, temporary and browser cache cleanup, a memory-pressure check and network maintenance. It saves the registry values and active power plan before the first change and offers a restore path in Advanced.
- Shows read-only CPU, GPU, RAM, disk, Windows readiness and network information. The score is a readiness signal, not an FPS benchmark.
- Shows battery charge, capacity health, cycle count and time left on laptops. It reads the design capacity and the full charge capacity; a desktop shows AC power. The battery runway card turns health and cycles into a rough linear estimate of the cycles left before the 80% replacement line, with an accessible meter and no extra scan. Capacity history reads the Windows `powercfg /batteryreport /xml` output only when you ask, then plots the daily full charge capacity and the 80% line.
- Shows free space on the system drive, saves one reading per local day and draws the last 14 days. It marks watch below 20% or 25 GB and low below 10% or 15 GB. The history stays on this PC.
- Shows whether the running Windows build has a valid Authenticode signature. An unsigned preview says so, and SmartScreen may warn.
- Lists the last four GitHub builds with their date, setup sha256 and setup size. The size bars also show the average and the change against the previous build, so a reader can compare the running build with the feed.
- Lists per-user and per-machine startup entries and can disable folder entries by moving the file into an app-owned backup.

## What it does not do

- It does not detect games, boost FPS, kill processes or interact with anti-cheat.
- It does not clean the registry, uninstall programs or change Defender, firewall, UAC, SmartScreen, BitLocker, memory integrity or GPU drivers.
- It does not guarantee lower ping, more FPS or a faster machine.
- It is Windows 10/11 x64 only and does not run on macOS or Linux.

Administrator rights are optional. Some entries require elevation and are skipped without it.

## Uninstall

Use Settings > Apps > Ezuryseth > Uninstall. The uninstaller removes the app. `%APPDATA%\Ezuryseth` holds settings and the restore snapshots, so it is kept by default; delete that folder only after you no longer need the restore data.

To check a setup or read the setup sizes, read [docs/VERIFY.md](docs/VERIFY.md). The three ideas and their sources for the battery runway are in [docs/RESEARCH.md](docs/RESEARCH.md); the round 51 ideas and sources are in [docs/RESEARCH-R51.md](docs/RESEARCH-R51.md); the round 52 split and measurement sources are in [docs/RESEARCH-R52.md](docs/RESEARCH-R52.md); the round 53 startup, storage and doctor sources are in [docs/RESEARCH-R53.md](docs/RESEARCH-R53.md); the round 54 brief and type sources are in [docs/RESEARCH-54.md](docs/RESEARCH-54.md); the round 55 next-step sources are in [docs/ROUND55.md](docs/ROUND55.md); the round 57 receipt sources are in [docs/ROUND57.md](docs/ROUND57.md).

Releases before round 47 were published by GitHub Actions. From round 47, ezurinho publishes each release.
