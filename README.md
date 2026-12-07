# Ezuryseth

A local, reversible Windows 10/11 maintenance utility for desktops and laptops. No account, no telemetry, no game-detection layer.

Ezuryseth is a **PC-care tool**, not an FPS benchmark or a registry cleaner. It shows what it can read, keeps a restore path for what it changes, and skips steps that do not apply to the machine.

## What it does

- **One confirmed optimization pass.** Applies the documented Windows privacy and responsiveness values that match the installed OS, cleans temporary and browser cache files, performs a memory-pressure check, and runs network maintenance. Administrator rights are optional; the result lists anything that was skipped.
- **Read-only PC health.** CPU, GPU, RAM, disk space, Windows readiness, network quality and a live CPU/GPU sample. The score is a readiness signal, not a benchmark or an FPS claim.
- **Windows rollback.** The first Windows change saves the current per-user registry values and active power plan. Restore is available in Advanced.
- **A complete startup manager.** Lists both per-user and per-machine `Run` keys and both Windows Startup folders (`%APPDATA%` and `%ProgramData%`). Disabling a folder entry moves the exact file into an app-owned backup; Enable moves it back. All-users entries require elevation.
- **Storage health, not guesses.** The drive scan reports media type, free space, Windows health status, operational status, temperature, wear, power-on hours and I/O error counters when the hardware exposes them. SSD ReTrim is explicit, needs administrator rights, and is maintenance, not a speed boost.
- **Advanced, opt-in tools.** Taskbar layout backup/restore, optional services, TCP profile, DNS benchmark, USB/PCIe power, memory processes and graphics-cache repair. Each one has a backup or is clearly marked as a one-off diagnostic.

## What it deliberately does not do

- No game detection, game boost, game profiles, anti-cheat interaction or process killing.
- No generic registry cleaning. It writes only the specific values it shows, and only after a snapshot.
- No automatic uninstalls.
- No changes to Defender, firewall, UAC, SmartScreen, memory integrity, BitLocker, HAGS or GPU drivers.
- No FPS, ping or latency guarantees. Cache, RAM and network changes can help, but the result depends on the machine and the workload.

## Safety model

- A Windows snapshot is written before the first Windows change.
- Services, TCP, DNS, USB/PCIe, taskbar and startup-folder changes have their own backup or restore path.
- A taskbar restore first saves the current layout and restarts Explorer after confirmation.
- Cache cleanup removes cache files only; cookies, passwords, profiles and personal files are left alone.
- Startup-folder backups live under `%APPDATA%\Ezuryseth\startup-disabled`; nothing is uploaded.
- Everything runs locally. See [PRIVACY.md](PRIVACY.md) for local files and network calls.

## Requirements

- Windows 10 or 11, x64.
- Node.js 22 and npm for development.
- Administrator rights are optional, not required.

The app is Windows-only. It does not run on macOS or Linux.

## Download for Windows

GitHub Releases carries `Ezuryseth-Setup-*.exe` and
`Ezuryseth-Portable-*.exe`, plus `SHA256SUMS.txt`. The portable build is a
self-extracting executable that runs without an install step; it is not a raw
application binary. Run the setup, then launch Ezuryseth from the Start menu, or
double-click the portable executable. They are unsigned preview builds: Windows SmartScreen can
warn because no trusted certificate is configured. The signed stable process
remains in [docs/RELEASE.md](docs/RELEASE.md).

### Upgrade and rollback

Automatic updates stay disabled until a trusted signing certificate and a
public HTTPS feed exist. To upgrade an unsigned build, download the newer
`Ezuryseth-Setup-*.exe`, run it over the installed copy, and keep the existing
settings (they live in `%APPDATA%\Ezuryseth\settings.json`). The portable build
is replaced by running the newer portable executable; it does not install over
the old one. Back up `%APPDATA%\Ezuryseth` before a version jump.

To roll back, stop Ezuryseth, download the previous release and run its setup
(or portable executable). If the installer refuses to downgrade, uninstall the
current version first; `%APPDATA%\Ezuryseth` is not removed by the uninstaller.
The automatic updater is not a rollback path. The maintainer's rollback is to
unpublish the bad release in GitHub, keep the previous signed installer and
feed on the server, and point the feed's `latest.yml` back to that version.


## Run from source

```bash
npm ci
npm start
```

## Test and build

```bash
npm test              # unit and integration suite
npm run test:coverage # the same suite with CI's 84/74/88 coverage floors
npm run lint          # ESLint
npm run pack          # unpacked Windows build, packaged smoke test, local copy refresh
npm run test:e2e      # DOM/layout test of the packaged app
```

`npm run pack` is the project's full local packaging check. It writes the unpacked build to `%USERPROFILE%\Downloads\ezuryseth` after the packaged smoke test passes. To build without refreshing that local copy, run `npx electron-builder --dir` after `npm run icon`.

The source does not ship a trusted public installer. Release signing and an optional generic HTTPS update feed are documented in [docs/RELEASE.md](docs/RELEASE.md); this repository does not publish a public feed.

## Project layout

```text
main.js                 Electron main process, IPC and window lifecycle
preload.js              Context-isolated renderer bridge
src/                    Windows reads, reversible changes, backups and scoring
renderer/               Local HTML, CSS and renderer logic
test/                   Node test suite and packaged-app E2E harness
scripts/                Icon, local publish, release and verification tools
docs/                   Release and tweak-audit documentation
```

## Documentation

- [docs/TWEAK-AUDIT.md](docs/TWEAK-AUDIT.md): the Windows values and their evidence.
- [docs/RELEASE.md](docs/RELEASE.md): signing, update feed and release checklist.
- [SECURITY.md](SECURITY.md): vulnerability reporting and security boundaries.
- [PRIVACY.md](PRIVACY.md): local data and network calls.
- [CHANGELOG.md](CHANGELOG.md): current changes and release notes.

## License

MIT. See [LICENSE](LICENSE).
