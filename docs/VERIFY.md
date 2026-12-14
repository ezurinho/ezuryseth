# Verify Ezuryseth

Open Ezuryseth. The title bar shows the installed build.

## First start

1. Start the setup or the portable file. The window must appear within six
   seconds. If the page paints late, the fallback shows the window.
2. The boot strip says `Starting Ezuryseth…` and then disappears. If the secure
   bridge fails, it stays red and says `The secure bridge did not load. Close the
   app and start it again.`
3. The window background is `#0b0d11`; there is no white or black flash.
4. Start a second copy. The first window comes to the front and the second copy
   exits.
5. The footer says `made by ezur`.

## Check my setup

1. Press **Check my setup**.
2. Read the state line and the seven rows. Each row has a PASS, WARN or FAIL
   badge.
3. The account row says it is not needed. The battery row says `Not read yet`
   until you read a capacity report.
4. Press **Run again**. It re-reads the release feed and keeps the panel open.
5. Press **Copy report**. The text starts with `Ezuryseth setup check`, and each
   line starts with `[PASS]`, `[WARN]` or `[FAIL]`.
6. Press Escape. The panel closes and focus returns to the **Check my setup**
   button.

The check reads local data only. It needs no account.

## Today brief

1. Start the app. The strip under the title bar says `Today · this PC`.
2. **Health** matches the PC health score, **Free** matches the storage card and **Battery** matches the power card. On a desktop, Battery reads `AC power`.
3. The sentence reads `Good condition · 120 GB free.` (or the real values). A score below 85 says `Fair`; below 70 says `Weak`.
4. Press **Copy brief**. Paste into a text editor. The text starts with `Ezuryseth system brief` and lists the version, PC health, free space and battery.
5. Set the window to 390 px. The strip stacks, the three facts stay in one row, and **Copy brief** spans the width. The page does not scroll sideways.
6. Press Tab until **Copy brief** has focus. Press Enter. It copies the same text.
7. Start the page without the secure bridge. The sentence says `Reading this PC…` and the button is disabled.

The brief reads the values already on the page. It makes no new scan and no network call.

## Storage headroom

1. Scroll to section 04.
2. **Free**, **Total** and **Free share** show the real system drive.
3. The first launch shows one bar. Each new local day adds one bar. A second
   reading on the same day replaces the first. The list keeps 14 days.
4. The bar is green above 20% and 25 GB free, amber below either limit, and red
   below 10% or 15 GB.
5. If the read fails, the card says `Free space is unknown` and shows the cause.
   It does not invent a number.
6. On Windows, compare the value with File Explorer > This PC > Local disk (C:).

The samples stay in local storage on this PC. The card makes no network call.

## Setup size

1. Open **Build history**.
2. The **Setup size · last builds** bars show the setup file size of the last
   four builds.
3. The longest bar is the largest setup. Each bar shows its size in MB. The line
   above the bars shows the average size and the change against the previous
   build.
4. If the bars are missing, the release list did not load. Press **retry**.

## Battery runway

1. On a laptop, read **Battery runway** under the power card.
2. With health and cycles, it shows `About N cycles to 80%` and a meter. The dark
   line marks 80%.
3. With no cycle count, it says the runway is unknown. On a desktop it says there
   is no battery to project.
4. The estimate is linear from the saved health and cycle numbers. It is not a
   guarantee. No network call is made.

## Battery capacity history

1. On a laptop, find **Capacity history** under the runway card.
2. Press **Read report**. Windows writes `powercfg /batteryreport /xml` to a
   temporary file. The app reads it, removes the file and draws the daily full
   charge capacity.
3. The line must use real dates from the report. The dashed line is 80% health.
   The first and last dates sit under the chart.
4. If Windows returns one reading, the card says so and waits for another day. If
   the report fails, read the cause, then press **Try again**. The report is read
   only when you press the button; it is not part of the boot path.
5. Open **Check my setup** after a report. The Battery chart row must match the
   card.

## Startup budget

1. Scroll to **Startup budget** (section 03).
2. **This launch** shows the renderer mark and the core data mark in
   milliseconds, the launch bytes and the lazy chunk size.
3. The bars are the last five launches on this PC. Each bar shows its value and
   date. The line above gives the median and the fastest value.
4. Open **Advanced & restore** once. The **Lazy chunk** value changes from `on
   open` to a size in KB. The panel must open in the same window, with no reload.
5. Press `Ctrl+R` and open the app again. The new launcher bar replaces the
   oldest one. The list never grows past five.

The card reads local marks only. It sends nothing and writes only the five
numbers to local storage.

## The advanced chunk stays off the launch path

1. Open the app with DevTools (`Ctrl+Shift+I`).
2. Open the Network panel and reload the window.
3. `advanced.js` must not appear in the list until **Advanced & restore** opens.
4. Open the panel. `advanced.js` appears once. Close and open the panel again;
   the file must not load a second time.

The archive check, after `npm run pack`:

```bash
stat -c '%s' dist/linux-unpacked/resources/app.asar
```

The Linux archive after the round 53 build is 1,472,540 bytes. The Windows
archive can differ; run the command above on your build.

On disk:

```bash
wc -c renderer/app.js renderer/storage.js renderer/advanced.js
```

`app.js` is about 108,000 bytes, `storage.js` is about 9,000 bytes and
`advanced.js` is about 96,100 bytes. The storage chunk loads after the first
values, so the launch path does not parse it.

## Speed of the brief

The brief reads values that are already on the page. It starts no new scan and
makes no IPC call. It does not add a script chunk. The launch file is 111,361
bytes (about 108,000 in round 53). The Linux archive is 1,479,033 bytes, up
6,493 bytes (0.4%) from 1,472,540. The free value waits for the existing 9,048
byte storage chunk; it does not delay the window.

## Measure a cold start

The probe opens an off-screen window, reads the marks and exits. Run it three
times and use the median:

```bash
npx electron . --startup-probe --user-data-dir=/tmp/ezuryseth-probe-1
npx electron . --startup-probe --user-data-dir=/tmp/ezuryseth-probe-2
npx electron . --startup-probe --user-data-dir=/tmp/ezuryseth-probe-3
```

Each run prints one `STARTUP_PROBE` JSON line with `totalMs`, `mainLoadedMs`,
`requiresMs`, `didFinishLoadMs` and the renderer `marks`. The probe does not
change settings, does not show a taskbar entry and exits by itself.

## One real build check

Install the setup, launch the app and confirm the title bar shows the same build
as the setup file name. If it does not, send the build number from the title bar
and the name of the setup file.

## This round

Commands run on Linux on 13 December 2026:

```bash
npm test
npm run lint
CHROMIUM_PATH=<chrome> npm run test:ui
node tools/check-english.js
node scripts/release.js --check
```

Results:

- `npm test`: 220 tests, 216 pass, 4 skipped.
- `npm run lint`: clean.
- `npm run test:ui`: 14 browser tests pass at 1280 and 390 px.
- `node tools/check-english.js`: 58 files clean.
- `npm run check`: pass. `check:e2e` runs 4 packaged tests, 2 pass and 2 skip
  (Windows-only). The Linux package opens and passes `--smoke-test`.
- `npm run pack`: built `dist/linux-unpacked` at 1.39.0. The post-step
  `publish-local.js` stopped because it expects `dist/win-unpacked`; that step is
  Windows-only. The Windows workflow builds both `.exe` files.

Not tested in this round: a real Windows setup install, the Windows portable
file on a Windows desktop and a real battery report. The running Linux package
has no Windows registry or battery report. The Windows workflow builds both
`.exe` files and runs the packaged app on a clean profile.
