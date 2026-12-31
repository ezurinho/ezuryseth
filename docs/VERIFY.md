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
2. Read the state line and the seventeen rows. Each row has a PASS, WARN or FAIL
   badge.
3. The account row says it is not needed. The battery row says `Not read yet`
   until you read a capacity report.
4. Press **Run again**. It re-reads the release feed and keeps the panel open.
5. Press **Copy report**. The text starts with `Ezuryseth setup check`, and each
   line starts with `[PASS]`, `[WARN]` or `[FAIL]`.
6. Press Escape. The panel closes and focus returns to the **Check my setup**
   button.

The check reads local data only. It needs no account.

## Memory and uptime rows

1. Open **Check my setup**. The **Memory** row names the free share, for example
   `8.0 GB free of 16 GB (50%).` and reads PASS; under ten percent free it reads
   WARN and starts with `Low memory:`.
2. The **Uptime** row names how long Windows has been up, for example
   `Up for 3 days, 4 hours.` and reads PASS; from fourteen days it reads WARN
   with `Windows has been up for N days.`
3. Both rows read `Not read yet. Open check my setup.` and INFO when the fact
   was not read. **Run again** reads both again.

## Windows build and drive health rows

1. Open **Check my setup**. The **Windows build** row names the release and
   the build, for example `Windows 11 25H2, build 26200.10253. Updates to
   2027-10-12.` and reads PASS. A Windows 11 release past its update date or
   any Windows 10 build reads WARN, for example `Windows 10 22H2, build
   19045.5247. Support ended 2025-10-14; Windows 11 is the current release.`
2. The **Drive health** row names the system drive, its media and its wear,
   for example `Healthy: the C drive is an SSD, 4% wear.` and reads PASS. A
   drive that reports `Warning` or `Unhealthy`, or 80% wear or more, reads
   WARN and names the status or the wear.
3. A row that was not read reads INFO and says so. **Run again** reads both
   again; the storage scan is reused for a minute, so a second press does not
   rescan the same disks.
## Silent install

1. From the repo, run `npm run install:silent`. It builds
   `dist\Ezuryseth-Setup-<version>.exe` when it is missing.
2. The setup runs with `/S`: no wizard, no console window and no popup. The
   command ends with `Installed: <path>`.
3. The default install lands in
   `%LOCALAPPDATA%\Programs\Ezuryseth\Ezuryseth.exe` with no admin prompt.
4. `npm run install:silent -- --dir "D:\Apps\Ezuryseth"` installs in that
   folder and checks `D:\Apps\Ezuryseth\Ezuryseth.exe`.

## Today brief

1. Start the app. The strip under the title bar says `Today · this PC`.
2. **Health** matches the PC health score, **Free** matches the storage card and **Battery** matches the power card. On a desktop, Battery reads `AC power`.
3. The sentence reads `Good condition · 120 GB free.` (or the real values). A score below 85 says `Fair`; below 70 says `Weak`.
4. Press **Copy brief**. Paste into a text editor. The text starts with `Ezuryseth system brief` and lists the version, PC health, free space and battery.
5. Set the window to 390 px. The strip stacks, the three facts stay in one row, and **Copy brief** spans the width. The page does not scroll sideways.
6. Press Tab until **Copy brief** has focus. Press Enter. It copies the same text.
7. Start the page without the secure bridge. The sentence says `Reading this PC…` and the button is disabled.

The brief reads the values already on the page. It makes no new scan and no network call.

## Next step

1. Start the app. Under the Today facts, the strip says `Run Check my setup`
   and the button says `Check setup`.
2. Press **Check setup**. The setup panel opens. The strip now shows the first
   warning or failure. On a laptop with no battery report, it says
   `Read the battery report` and the button says `Open battery report`.
3. Focus **Open battery report** and press Enter. The Capacity history card
   scrolls into view and **Read report** gets focus.
4. If every setup row passes, the strip says `Setup is ready` and hides the
   action.
5. Set the window to 360 px. The next-step button fills the width. The button
   is at least 40 px high and the page does not scroll sideways.
6. Read the health meter under the facts with a screen reader. It reports the
   score from 0 to 100 and the same number is visible as text.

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

## Fill runway (1.40.1)

1. Scroll to **Storage headroom**. Under the bars, **Fill runway** names the
   next question: when does the drive run out at the saved rate?
2. With one saved day, it says `Need two days`. It does not invent a rate.
3. With two or more days that lose space, it shows the rounded days, for
   example `Full in about 42 days`, and the date under the same rate. The value
   turns amber at 90 days or less and at 30 days or less.
4. With a flat or rising drive, it says `No fill trend`. With a last reading
   more than seven days old, it says `Trend is old` and names the date.
5. The dashed amber line in the chart is the 20% watch limit. It is a guide,
   not a measurement of a single bar.
6. Open **Check my setup**. The **Storage trend** row repeats the runway. A
   row with no trend is `INFO`, not a failure, so the next step stays on a real
   warning. The panel also names the pass count, for example `7 of 9 pass`.
7. Set the window to 360 px. The Today strip, the next-step block and the
   setup panel must not overlap. The page must not scroll sideways.

`test/brief.browser.test.js` renders the real page with the bridge stubbed at
360x800 and fails on a horizontal scroll or on an overlap between the next-step
block and the content below. Run it with `EZURYSETH_CAPTURE=1` to write
`docs/screenshots/ezuryseth-360x800.png`. That capture comes from the test, not
from a hand-made mock.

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

The Linux archive after the round 55 build is 1,485,637 bytes. The Windows
archive can differ; run the command above on your build.

On disk:

```bash
wc -c renderer/app.js renderer/storage.js renderer/advanced.js
```

`app.js` is 114,621 bytes, `storage.js` is about 9,000 bytes and
`advanced.js` is about 96,100 bytes. The storage chunk loads after the first
values, so the launch path does not parse it.

## Speed of the brief

The next step reads the existing setup rows. It starts no new scan and makes no
IPC call. It does not add a script chunk. The launch file is 114,621 bytes, up
6,604 bytes from round 54. The Linux archive is 1,485,637 bytes, up 6,604 bytes
(0.45%) from 1,479,033. The storage chunk still loads after the first values;
it does not delay the window.

The Today strip still reads values that are already on the page. It starts no
new scan and makes no IPC call. The free value waits for the existing 9,048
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

## Cleanup receipt (1.40.2)

1. Press **Optimize PC** and confirm. While the pass runs, **Last pass** says
   `Pass running` and the big number is `…`.
2. After a clean pass, the card says `Clean pass` and the big number is the
   measured space freed. The line below names the files deleted, the Windows
   values, the files in use and the seconds.
3. Press **Copy receipt**. The text starts with `Ezuryseth cleanup receipt`, and
   the lines `Result:`, `Freed:`, `Files deleted:` and `Duration:` follow. It has
   no file paths and no account data.
4. Make a pass fail. The card says `Pass did not finish`, the big number is
   `No receipt`, and the line names the reason.
5. Open **Check my setup**. The **Last pass** row repeats the result: PASS for a
   clean pass, WARN for a failed pass, INFO when no pass ran. The row never
   becomes the **Next step**.
6. Set the window to 360 px. The receipt stacks, the big number stays readable
   and the page does not scroll sideways. `test/brief.browser.test.js` renders
   the receipt at 360x800 and fails on a sideways scroll or a wide card.

## Pass week (1.40.3)

1. Press **Optimize PC** and let one pass finish. Under **Last pass**, the
   **Last 7 days** line shows the freed total and the pass count, for example
   `820 MB in 4 passes`, with `3 active days` under it.
2. The seven marks below the line name the last seven local days. A day with a
   pass is solid; a day without a pass stays an empty square. Hover a mark to
   read its date and count.
3. Run a second pass today. The count goes to 2, the freed total adds both
   passes and today stays one active day.
4. A saved pass without a freed number counts in the pass count and adds
   `1 without a number` to the line. It is not added as zero.
5. With no pass in the last seven days the line says `No passes in the last 7
   days` and `The next pass starts this line.`
6. Open **Check my setup**. The **Pass week** row repeats the line. A quiet week
   is INFO, and the row never becomes the **Next step**.
7. Set the window to 360 px. The line stacks above the seven marks and the page
   does not scroll sideways. The title bar keeps the mark, the update dot, the
   Check button and the administrator state on one row, with no overlap.

## This round

Commands run on Linux on 14 December 2026:

```bash
npm run lint
npm test
PLAYWRIGHT_BROWSERS_PATH=<browsers> npm run test:ui
```

Results:

- `npm test`: pass. The suite ran 280 tests: 274 pass and 6 skip. The skips are
  the Windows-only checks on this Linux machine.
- `npm run test:ui` with the shared Chromium: 15 browser tests pass, including
  the ten setup rows at 390 px and the receipt at 360 px.
- Lint is clean. The English gate is clean.
- The packaged check needs a Windows runner, so the Windows workflow runs it;
  the label it reads is `optimize pc` in `renderer/index.html`.

Not tested in this round: a real Windows setup install, the Windows portable
file on a Windows desktop, a real battery report and the packaged window. The
running Linux machine has no Windows registry or battery report.

## Round 64 (Windows, 15 December 2026)

Commands run on the Windows PC with the real repo:

```bash
npm run lint
npm test
npm run test:ui
npm run renders
npm run pack
```

Results:

- `npm run lint`: 0 errors (one existing unused-arg warning in `test/report-export.test.js`).
- `npm test`: 345 tests, 343 pass, 2 skipped (Windows-only checks on this machine), 0 fail.
- `npm run test:ui` with headless Chromium: 22 browser tests pass, including the new `test/round64.browser.test.js` (keep list chips, restore point toggle, large file scan and show in folder, PC health week trend) and the lowercase label checks.
- `npm run renders`: 1920x1080 and 1366x768 pages refreshed with no sideways scroll.
- `npm run pack`: unpacked build written to `dist\win-unpacked`, copied to `Downloads\ezuryseth`, hash verified and packaged smoke test passed.

Not tested: real `Checkpoint-Computer` creation and a real keep-list pass on Windows system folders (unit tests use temporary fixtures and an injected runner).

## Round 65 (Windows, 15 December 2026)

### Pending restart row

1. Open **Check my setup**.
2. The **Pending restart** row reads the Windows servicing, update and pending
   file rename flags. No flag reads `PASS` with `No restart pending.`
3. After Windows installs an update that asks for a restart, **Run again** shows
   `WARN` with `Restart pending: <reason>. Restart to apply.` Restart the PC and
   the row returns to `PASS`.
4. Off Windows the row reads `INFO` with `Not available on this system.`
5. The check is read-only: it runs `reg query` and writes no value.

### Measure cleanup

1. Press **Optimize PC**. In the confirmation dialog, press **Measure cleanup**.
2. The line names the bytes and files the current picks and keep rules would
   free, for example `3 MB in 3 files can be freed by the pass.` Nothing is
   deleted and the pass does not run.
3. Clear a browser pick, switch off system temp or change the keep list. The
   old number is cleared; press **Measure again** to measure the new selection.
4. When the scan reaches its time or entry limit, the line ends with `Partial
   scan; the real total may be higher.`

Commands run on the Windows PC with the real repo:

```bash
npm run lint
npm run test:coverage
npm run test:ui
node tools/check-english.js
npm run renders
npm run pack
npm run test:e2e
```

Results:

- `npm run lint`: 0 errors (one existing unused-arg warning in `test/report-export.test.js`).
- `npm run test:coverage`: 348 tests, 345 pass, 3 skipped (Windows-only checks on this machine), 0 fail.
- `npm run test:ui`: 23 browser tests pass, including the new `test/round65.browser.test.js` (cleanup estimate and pending restart row).
- `npm run renders`: 1920x1080 and 1366x768 pages refreshed with no sideways scroll.
- `npm run pack`: unpacked build written to `dist\win-unpacked`; `npm run test:e2e`: 3 pass, 1 skip (Linux-only check).

Not tested: a real Windows restart cycle with a pending update flag (the unit
and browser tests use an injected registry runner and stub bridge).

## Round 66 (Windows, 15 December 2026)

### Power plan row

1. Open **Check my setup**.
2. The **Power plan** row reads the active Windows power plan with `powercfg
   /getactivescheme`. Balanced, High performance, Ultimate performance or a
   custom plan reads `PASS` and names the plan.
3. With **Power saver** active the row reads `WARN` and says `Power saver is the
   active power plan. Windows caps the CPU to save power.` Switch the plan in
   Windows and press **Run again**; the row returns to `PASS`.
4. When the read fails the row reads `INFO` with `Could not read the active
   power plan.`
5. Off Windows the row reads `INFO` with `Not available on this system.`
6. The check is read-only: it runs `powercfg /getactivescheme` and writes no
   value.

### Measure cleanup breakdown

1. Press **Optimize PC** and press **Measure cleanup**.
2. Each chosen folder with files gets its own line, for example `Browser caches:
   2 MB in 2 files` and `System temp files: 1 MB in 1 file`, and the summary
   adds `N entries kept by the keep list.` when the keep list matched.
3. Change a pick, the keep list or close the dialog. The lines clear; press
   **Measure again** to measure the new selection.

Commands run on the Windows PC with the real repo:

```bash
node tools/check-english.js
npm run lint
npm run test:coverage
npm run test:ui
npm run renders
npm run pack
npm run test:e2e
```

Results:

- `node tools/check-english.js`: 103 files clean.
- `npm run lint`: 0 errors, 0 warnings.
- `npm run test:coverage`: 355 tests, 353 pass, 2 skipped, 0 fail; line 87.38%, branch 74.63%, function 88.38% (thresholds 84 / 74 / 88 pass).
- `npm run test:ui`: 24 browser tests pass, including the new `test/round66.browser.test.js` (cleanup estimate breakdown and power plan row).
- `npm run renders`: 1920x1080 and 1366x768 pages refreshed with no sideways scroll.
- `npm run pack`: unpacked build written to `dist\win-unpacked`, copied to `Downloads\ezuryseth`; packaged smoke test passed.
- `npm run test:e2e`: 3 pass, 1 skip (Linux-only check).

Not tested: a real power saver switch on Windows (the unit and browser tests use
an injected powercfg runner and stub bridge).

### Startup apps row (round 67)

1. Open **Check my setup**. The **Startup apps** row shows `N enabled, M disabled.` from the same startup list **Advanced** reads; it never writes an entry.
2. With twelve or more enabled entries the row reads WARN and says `Many apps start with Windows: N enabled, M disabled. Review them in Advanced.`
3. An empty list reads PASS (`No startup apps found.`); an unread list reads INFO (`Not read yet. Open Advanced and press check startup apps.`).
4. Press **Run again** after changing the list and the row updates. `test/round67.browser.test.js` drives both states at 1366 px and 390 px with no sideways scroll.

### Disk breakdown and skip folders (round 73)

1. Open **Storage headroom** and press **scan breakdown**. The card paints flat bars by type with share and file counts, plus `N files · size · K types · scanned X entries` and **save csv** exports `ezuryseth-storage-breakdown-YYYY-MM-DD.csv`.
2. Under **large files**, type a folder name (`node_modules`, `video-temp` or `Steam/steamapps`) and press **add**. The chip is saved; reload and it stays. Remove it with the chip button.
3. Press **scan large files** and **scan again** on the breakdown: skipped folders are left out and the note reports `N skipped`. Nothing is deleted.
4. `test/scan-skip.test.js`, `test/storage-breakdown.test.js` and `test/round73.browser.test.js` cover the rules, the bounded scans, the CSV exports, persistence and the 1366/390 px layout.

### Duplicate files and breakdown change (round 74)

1. Open **Storage headroom** and press **scan duplicates**. The card lists groups of `size × N copies · size wasted`, names up to three files per group, and shows `N groups · size wasted · hashed M files` plus **save csv**. With no matches the empty line says `no duplicate files of 1 MB or more found...`.
2. Press **save csv**: the download is `ezuryseth-duplicate-files-YYYY-MM-DD.csv` with a header and one row per copy; **show in folder** opens the first file in Explorer. Nothing is deleted.
3. Press **scan breakdown**: the first scan reads `first saved scan · the next scan shows what changed`. Change files in downloads or documents, press **scan again**, and the line becomes `vs last scan (YYYY-MM-DD): +size category · -size category`.
4. Sources compared: WizTree duplicate view (name/size/date, no content hash), WinDirStat duplicate detection with content hashes, and TreeSize duplicate search plus disk usage comparison against saved scans. This card hashes by content and compares only local snapshots already on this PC.
5. `test/duplicates.test.js` and `test/round74.browser.test.js` cover the scan, the CSV, the saved comparison and the 1366/390 px layout with no sideways scroll.

## Listening ports sort chips and CSV (1.46.0)

1. Open the listening ports card. Three chips sit above the rows: `default order`, `exposed first`, `process a-z`. Click one: the rows re-render, the chip shows `aria-pressed="true"` and the order stays chosen after a reload.
2. Click `save csv`: `ezuryseth-listening-ports-YYYY-MM-DD.csv` downloads with the visible rows (process, port, address, pid, scope) in the sorted order. A process name with a comma or quote is quoted.
3. Filter, search and `copy list` all keep the chosen order.

Pass: `test/listening-ports.test.js` and `test/round75.browser.test.js` cover the chips, the CSV quoting and the sorted copy. Run `npm run lint` and `npm test`.

## Copy ports as a Markdown table (1.47.0)

1. Open the listening ports card and click `copy table`: the clipboard holds a GitHub-flavoured table with the columns `process | port | address | pid | scope`, in the visible order.
2. A process name with a pipe or newline is escaped so the table stays valid.

Pass: `test/listening-ports.test.js` covers the escape and the visible-row selection. Run `npm test`.

## Well-known port tags (1.48.0)

1. Open the listening ports card: common ports show a small tag next to the port (`ssh`, `http`, `https`, `smb`, `rdp`, `postgres`, `redis`, `steam`).
2. A port outside the built-in map shows no tag. No new storage key and no network call.

Pass: `test/listening-ports.test.js` covers the map and the no-tag case. Run `npm test`.

## Ports summary and Simple view (1.49.0)

1. Above the listening ports list one line counts the shown rows: `4 ports - 2 exposed - 2 loopback - 4 well known`, and follows the filter, scope and search.
2. The title bar has a visible `advanced` / `simple` switch. Simple is the default view; Advanced shows the full tools panel. The choice is saved in `localStorage` under `ezuryseth-mode` and restored before the first paint.
3. The header update control and its short changelog appear only when GitHub reports a newer release.

Pass: `test/listening-ports.test.js`, `test/update-state.test.js` and `test/round76.browser.test.js` cover the summary, the view switch and the hidden pill. Run `npm run test:ui`.

## Open a local port in the browser (1.50.0)

1. With a loopback HTTP dev port listed, click `open`: the default browser opens `http://localhost:<port>`.
2. An exposed listener or a non-web service (`ssh`, `dns`, `rpc`, `smb`, `rdp`, database ports, `steam`) shows no `open` button.
3. The main process accepts only `http://localhost` or `http://127.0.0.1` with a port.

Pass: `test/round78.browser.test.js` and the main-process URL check pass. Run `npm run test:ui`.

## Copy a local port URL (1.51.0)

1. On a loopback HTTP port row click `copy`: `http://localhost:<port>` lands on the clipboard, the label reads `copied` for 900 ms and returns to `copy`.
2. Exposed listeners and non-web services show no `copy` button.

Pass: `test/round79.browser.test.js` covers the clipboard call, the label and the fit at 1920, 1440 and 390 px. Run `npm run test:ui`.

## Saved port profiles and report (1.52.0)

1. Save the shown ports as a named profile: its chip counts how many of its ports are running now and marks their rows.
2. Reload the page with one saved port closed: the chip count drops and the closed port is not marked.
3. Press the report button: one plain-text report is written with ports, profiles, battery and performance score. Delete the profile: the chip goes.

Pass: `test/round80.browser.test.js` passes. Run `npm run test:ui`.

## Update stages rail (1.53.0)

1. Force an available update: the update card shows four stages, `download`, `verify`, `ready`, `restart`, with the current step highlighted and done steps checked.
2. While downloading only `download` lights; after download `verify` and `ready` are checked and `restart` lights. Under reduced motion the 1.2 s pulse stays still.

Pass: `test/update-pill.browser.test.js` and `test/update-state.test.js` pass. Run `npm run test:ui`.

## Repair all exposed listeners (1.54.0)

1. With an exposed listener held by an ordinary user process, the listening ports card offers `repair all (N)`.
2. Confirm: only pids still flagged are closed, Windows services, Explorer and the app itself are never touched, cancel stops between processes, and the card re-scans afterwards.
3. The card copy says the button closes exposed listeners held by ordinary user processes, never Windows services.

Pass: `test/round81.browser.test.js` and the main-process repair test pass. Run `npm run test:ui`.

## English-only installer (1.54.1)

1. Run the NSIS setup on a Spanish Windows locale: the wizard buttons and uninstall prompts stay in English.

Pass: `package.json` lists `en_US` as the only installer language. Run `npm run pack`.

## Automatic update checks and watched ports (1.55.0)

1. Open the app: it checks GitHub on open, every 10 minutes and when the window regains focus (at most once a minute). The update pill shows only when a newer release exists.
2. Pin a port from its listening-ports row: a chip reads `watching :3000 - open (node)` or `watching :3000 - closed`.
3. Close or open that port and scan again: a toast fires and the chip changes. The pinned list survives a reload.

Pass: `test/round82.browser.test.js` and the unit tests listed in the changelog pass. Run `npm run test:ui`.

## Process details card (1.56.0)

1. Click `info` on a listening-ports row: the card shows name, pid, owner, exe path, command line, parent process and start time. Nothing is stopped or changed; no administrator rights are needed.
2. A process that already exited shows `That process is no longer running.` with no stale fields.
3. `copy path` and `copy command` copy the field and flash `copied` for 900 ms; a protected process leaves the field disabled.

Pass: `test/round83.browser.test.js` and `test/port-details.test.js` pass. Run `npm run test:ui`.

## Ancestor chain in the process details card (1.57.0)

1. Open the details card on a port owned by a child process: a `chain` row follows `parent` and walks up to five ancestors, for example `node.exe (4321) - pwsh.exe (1200) - explorer.exe (800) - userinit.exe (300)`.
2. Repeats and loops are cut and long names clip at 80 characters. A process without a parent shows no chain row.

Pass: `test/round84.browser.test.js` and `test/port-details.test.js` pass. Run `npm run test:ui`.

## Update install path and download speed (1.58.0-1.58.1)

1. Start an update download: the progress line shows the live rate (`Downloading the update. 42% (48 of 114 MB) - 3.2 MB/s.`), smoothed so a burst of chunks cannot spike it.
2. Drop the connection mid-download: it resumes with a Range request and still passes SHA-256. A stalled stream times out; a slow stream is not killed.
3. Install: one hidden cmd waits two seconds after the app quits, then starts the setup silently in the app folder (`/S /D=<folder>`), or the portable exe with `--updated`. No console shows.

Pass: `test/update-e2e-159.test.js`, `test/round85.test.js` and `test/install-plan.test.js` pass. Run `npm test`.

## Time left and SHA-256 badge on the update card (1.59.0-1.60.0)

1. While downloading, the progress line ends with `- 21s left` (seconds under a minute, then `2 min left`, then `1h 5m left`; unknown total or zero rate adds nothing).
2. After the digest passes, the card reads `Version 1.60.0 is ready (SHA-256 1a2b3c4d. verified). Restart to install it.`

Pass: the `formatEta` and `shortDigest` tests in `test/update-e2e-159.test.js` and `test/app.test.js` pass. Run `npm test`.

## Settings backup (1.61.0)

1. On the last pass card click `copy settings backup`: the clipboard holds a small JSON envelope with `autoOptimize`, `cachePicks`, `tempPick`, `remindDays`, `keepList`, `scanSkip`, `restorePointPick`, `portProfiles` and `portWatch`; saved runs and history are not in it.
2. Change a choice, click `restore settings` with the backup on the clipboard: the choices come back and a toast names the result. Junk on the clipboard changes nothing.
3. The buttons stay disabled until there is a saved pass or valid clipboard text.

Pass: `test/settings-backup.test.js` passes. Run `npm test`.

## Copy digest of saved passes (1.62.0)

1. On the last pass card click `copy digest`: the clipboard holds one short line per saved pass, newest first (up to five): `2026-12-21 - Clean pass - Standard optimization - 700 MB freed - 1,240 files - 2 in use - 8.4 s`.
2. Junk entries are skipped and a missing number never becomes zero; the button stays disabled until there is a saved pass.

Pass: `test/pass-digest.test.js` passes. Run `npm test`.

## Copy the cleanup preview (1.63.0)

1. Press `measure cleanup`, then click `copy preview`: the clipboard holds the summary line (`700 MB in 1,240 files can be freed by the pass.`) followed by one line per folder, biggest first (`Browser cache: 2 MB in 20 files`).
2. The button stays disabled until a measurement found something to clear and the toast reads `Cleanup preview copied.`

Pass: `test/estimate-preview.test.js` passes. Run `npm test`.

## Safer auto-update (1.65.0)

1. Open the app with a newer release on GitHub: the update card shows the version, the short changelog and `download`.
2. Start the download: the card shows the percent, the speed and the time left. A wrong size or digest deletes the file and shows `The update failed the integrity check.` with `retry download`.
3. Close the app after the download and open it again: the card shows `restart & install` without a new download. If the file was changed on disk, the install stops and asks for a new check or download.
4. Press `restart & install`: the card locks in `installing…`, one hidden command starts the setup or the new portable exe, and the app quits. A second click does not start a second installer.

Pass: `test/auto-update-flow.test.js`, `test/github-update.test.js`, `test/update-state.test.js`, `test/round85.test.js` and `test/renderer-update.test.js` pass. Run `npm test`.

## Device check, Windows updates and app crashes (1.68.0)

1. Open PC health. The **devices** card reads `not read yet` and `copy summary` is disabled.
2. Press **check devices**. The card names the present devices with a problem code, for example `1 device needs attention · code 10.` and `checked 221 devices · 1 needs attention.` The list shows the device name, its class, the code and the plain meaning, for example `This device cannot start.` A disabled device (code 22) is named as disabled and does not turn the card amber. A device that is not connected (code 45) is left out.
3. Press **copy summary**. The clipboard starts with `Ezuryseth device check` and has one line per device.
4. Press **check updates**. The card shows `last update: KB... on ...` and the detail line names the update count, the security update count and the restart state (`no restart pending` or `restart pending: ...`). The list shows the recent KB updates, newest first. Press **copy summary**: the clipboard starts with `Ezuryseth Windows update check`.
5. Press **check stability**. The detail line now ends with the app crash count and the top apps, for example `2 app crashes in the last 7 days · top: AOT3.exe (1), test-common.exe (1).` The event list adds rows like `app crash: AOT3.exe (nvwgf2umx.dll)` and the copy text carries them too.
6. A failed read shows a plain retry line and keeps `copy summary` disabled. Nothing is changed on the PC.

Pass: `test/device-problems.test.js`, `test/update-history.test.js`, `test/stability-report.test.js` and `test/round88.browser.test.js` pass. Run `npm test`.

## UI polish (1.69.0)

1. Open the app in dark, light and rgb themes. The section nav is a floating pill bar with a solid active tab, the brief facts are tiles, and the next step is a tinted callout with one pill button. The simple/advanced pill in the header is easy to see; simple hides the advanced panel and the advanced nav link, advanced shows them, and a reload keeps the choice.
2. Hover and press the main action, the copy brief button, the nav tabs and the tool buttons: each has a short colour or lift change and a visible focus ring with the keyboard.
3. Open PC health. The stability, devices and Windows updates cards show a dashed `nothing read yet` box until you press their button. The bottleneck strip and the storage fill runway show a coloured left edge for their state.
4. Scroll the storage card: the large files, disk breakdown, duplicate files and recycle bin blocks sit in their own panels, and the free space chart shows one bar per day with rounded tops.
5. Turn on reduced motion in Windows: the new transitions and the bar and gauge easing stop.
6. Nothing in the app logic changed: the pass, the cards, the copy buttons and the setup check work as before.

Pass: `test/style.test.js`, `test/redesign.test.js`, `test/theme.test.js`, the browser suite and `npm run renders` pass. Run `npm test` and `npm run test:ui`.

## System space block (1.70.0)

1. Open **storage headroom**. The `system space` block sits above large files with a `scan system space` button, `copy summary` hidden and no list yet.
2. Press **scan system space**. The button reads `scan again`, the summary line reads like `18 GB counted · 8 items · 1 not present · 2 not counted`, and each row shows the name, one plain guidance line and the size or state (`not present`, `not counted`, `could not read` or `partial`).
3. The biggest counted item is first; WinSxS and System Restore points sit at the end as `not counted` with a plain reason. Nothing on the PC is deleted or changed.
4. Press **copy summary**. The clipboard starts with `Ezuryseth system space`, then `Drive: C:`, one line per item and `Total counted: ...`.
5. Set the window to 390 px. The block stays inside the storage card and the page does not scroll sideways.
6. If the scan fails, the block shows `the scan could not finish. try again.`, hides the list and the copy button, and a toast names the error.

Pass: `test/system-space.test.js` and `test/round89.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Logon tasks card (1.71.0)

1. Open **startup budget**. The `logon tasks` card sits under the boot card with `not read yet`, `check logon tasks`, `copy summary` disabled and four tiles at `—`.
2. Press **check logon tasks**. The card reads like `5 logon tasks · 4 enabled · 1 disabled · 1 hidden.` and the detail line names how many task files were read and how many built-in tasks were left out.
3. Each row shows the task path, the trigger (`at logon`, `at boot` or `at logon and boot`), the command and the state (`enabled`, `disabled` or `hidden`). Hidden enabled tasks are amber. Enabled tasks come first.
4. Press **copy summary**. The clipboard starts with `Ezuryseth logon tasks`, then the summary, the detail line and one line per task.
5. Set the window to 390 px. The card stays inside the startup section and the page does not scroll sideways.
6. If the check fails, the card shows `windows did not return the task list. try again.`, hides the list and keeps `copy summary` disabled.

Pass: `test/logon-tasks.test.js` and `test/round90.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Security card (1.72.0)

1. Open **PC health**. The `security` card sits under the Windows updates card with `not read yet`, `check security`, `copy summary` disabled and no list yet.
2. Press **check security**. The card reads like `4 of 6 checks are on · 2 need a look.` or `all 6 security checks are on.` and the detail line reads `read 6 Windows security settings · read-only. nothing is changed.`
3. Each row shows the setting name, one plain guidance line and the state (`on`, `off`, `partial`, `unknown` or `not supported`). Settings that are off or partial come first and turn the card amber.
4. Press **copy summary**. The clipboard starts with `Ezuryseth security check`, then the summary, the detail line and one line per setting.
5. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways.
6. If the check fails, the card shows `windows did not return the security settings. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/security-check.test.js` and `test/round91.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Windows settings card (1.73.0)

1. Open **PC health**. The `windows settings` card sits under the security card with `not read yet`, `check settings`, `copy summary` disabled and no list yet.
2. Press **check settings**. The card reads like `6 settings · 3 on · 2 off · 1 paused.` or `6 settings · all on.` and the detail line reads `read 6 Windows settings · read-only. nothing is changed.`
3. Each row shows the setting name, one plain guidance line and the state (`on`, `off`, `paused until ...`, `activated`, `not activated` or `unknown`). A paused update or a Windows that is not activated turns the card amber.
4. Press **copy summary**. The clipboard starts with `Ezuryseth Windows settings`, then the summary, the detail line and one line per setting.
5. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways.
6. If the check fails, the card shows `windows did not return the settings. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/windows-settings.test.js` and `test/round92.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Restore points card (1.74.0)

1. Open **PC health**. The `restore points` card sits under the windows settings card with `not read yet`, `check restore points`, `copy summary` disabled and no list yet.
2. Press **check restore points**. The card reads like `2 restore points · latest 2026-12-22 21:33 (Windows Update).` and the detail line reads `read 2 restore points · read-only. nothing is changed.`
3. Each row shows the description, the date and type (`windows update`, `settings change`, `driver install`, `application install`, `application uninstall` or `cancelled operation`) and the restore point number. Newest comes first.
4. Press **copy summary**. The clipboard starts with `Ezuryseth restore points`, then the summary, the detail line and one line per restore point.
5. With no restore points the card reads `no restore points found.`, turns amber and names System Protection.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the restore points. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/restore-points.test.js` and `test/round93.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Driver dates card (1.75.0)

1. Open **PC health**. The `driver dates` card sits under the restore points card with `not read yet`, `check drivers`, `copy summary` disabled and no list yet.
2. Press **check drivers**. The card reads like `26 third-party drivers · 2 older than 5 years · oldest 2020-05-27 (AMD Special Tools Driver).` and the detail line reads `read 26 third-party drivers · the 12 oldest are shown · read-only. nothing is changed.`
3. Each row shows the device name, the maker, the version and the date. The oldest driver comes first and dates older than 5 years are amber. Microsoft drivers are left out.
4. Press **copy summary**. The clipboard starts with `Ezuryseth driver dates`, then the summary, the detail line and one line per driver.
5. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways.
6. If the check fails, the card shows `windows did not return the driver list. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/driver-dates.test.js` and `test/round94.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Recovery and repair card (1.76.0)

1. Open **PC health**. The `recovery and repair` card sits under the driver dates card with `not read yet`, `check recovery`, `copy steps` disabled and no list yet.
2. Press **check recovery**. The card reads like `recovery environment is on · windows reset and repair tools are ready.` or `recovery environment is off · windows reset and repair tools may not work.` and the detail line reads `read from ReAgent.xml · read-only. nothing is changed.`
3. The list shows the four repair steps in order: `DISM /Online /Cleanup-Image /RestoreHealth`, `sfc /scannow`, `chkdsk C: /scan` and `chkdsk C: /f /r`, each with a plain note and its own `copy` button. When the recovery environment is off or not found, the card turns amber and puts `reagentc /enable` first.
4. Press **copy steps**. The clipboard starts with `Ezuryseth recovery and repair`, then the summary, the detail line and the numbered steps. Press a row `copy` button to copy just that command.
5. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways.
6. If the check fails, the card shows `windows did not return the recovery state. try again.`, hides the list and keeps `copy steps` disabled. Nothing on the PC is run or changed.

Pass: `test/recovery-repair.test.js` and `test/round95.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Hosts file card (1.77.0)

1. Open **PC health**. The `hosts file` card sits under the recovery and repair card with `not read yet`, `check hosts`, `copy summary` disabled and no list yet. The empty box reads `nothing read yet`.
2. Press **check hosts**. The card reads like `no custom entries in the hosts file.` or `3 custom entries · 2 blocked · 1 redirected.` and the detail line reads like `read 3 custom entries · file changed 2026-12-20 · read-only. nothing is changed.`
3. Each row shows the names, the plain words `blocked on this PC` or `redirected to a fixed address` and the address on the right. Redirected lines come first and turn the card amber; blocked lines stay calm. Comments, blank lines, junk lines and the `localhost` lines are left out, and the list stops at 12 rows.
4. Press **copy summary**. The clipboard starts with `Ezuryseth hosts file`, then the summary, the detail line and one line per entry.
5. With the default hosts file the card reads `no custom entries in the hosts file.`, the list is hidden and the empty box reads `nothing to list`.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the hosts file. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/hosts-file.test.js` and `test/round96.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Startup impact card (1.78.0)

1. Open **Startup budget**. The `startup impact` card sits between the Windows boot card and the logon tasks card with `not read yet`, `check startup impact`, `copy summary` disabled and no list yet.
2. Press **check startup impact**. The card reads like `4 items logged at the last start · 3 took over 5 s longer than usual · slowest MsMpEng.exe (77.3 s longer).` or `no slow startup items were logged.`, and the detail line names the start day and time. The tiles show the item count, the count over 5 s, the slowest added time and the last start day.
3. Each row shows the app or service, the friendly name, the total time to start and the added time on the right. Rows with 5 s or more added show `+77.3 s` in amber; the other rows stay calm. The newest start is read, repeated names keep the largest added time, and the list stops at 8 rows.
4. Press **copy summary**. The clipboard starts with `Ezuryseth startup impact`, then the summary, the detail line and one line per item.
5. With no logged items the card reads `no slow startup items were logged.`, the list is hidden and the empty box reads `no slow startup items were logged.`
6. Set the window to 390 px. The card stays inside the startup section and the page does not scroll sideways. If the check fails, the card shows `windows did not return the startup log. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/startup-impact.test.js` and `test/round97.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Pending restart card (1.79.0)

1. Open **PC health**. The `pending restart` card sits under the hosts file card with `not read yet`, `check restart flags`, `copy summary` disabled and no list yet.
2. Press **check restart flags**. The card reads like `2 restart flags are set: file changes and computer name.` or `no restart flag is set right now.`, and the detail line reads `read from the Windows restart flags · read-only. nothing is changed.`
3. Each row shows the flag name, a plain line and the state on the right (`waiting`, `clear` or `could not read`). Waiting rows come first and show the state in amber; clear rows stay calm. A file change row names the count and two file names, and a computer rename row names the next name and the current name.
4. Press **copy summary**. The clipboard starts with `Ezuryseth pending restart`, then the summary, the detail line and one line per flag.
5. On a clean PC the card reads `no restart flag is set right now.`, all four rows read `clear` and the card stays calm.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the restart flags. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/pending-restart.test.js` and `test/round98.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Shutdown impact card (1.80.0)

1. Open **Startup budget**. The `shutdown impact` card sits between the startup impact card and the logon tasks card with `not read yet`, `check shutdown impact`, `copy summary` disabled and no list yet.
2. Press **check shutdown impact**. The card reads like `last shutdown 10.2 s · windows flagged it as slow · 1 item logged: GameInputSvc (1.0 s added).` or `last shutdown 8.0 s · no slow shutdown item was logged.` or `no shutdown records were found.`, and the detail line names the shutdown day and time. The tiles show the last shutdown, the average, the slowest and the slow item count.
3. Each row shows the service name, the friendly name, the time to stop and the added time on the right. Rows with 0.5 s or more added show `+1.0 s` in amber; the other rows stay calm. The card turns amber when Windows flagged the shutdown as slow or the items added 5 s or more, and the list stops at 6 rows.
4. Press **copy summary**. The clipboard starts with `Ezuryseth shutdown impact`, then the summary, the detail line and one line per item.
5. With no shutdown records the card reads `no shutdown records were found.`, the list is hidden and the empty box reads `no slow shutdown items were logged.`
6. Set the window to 390 px. The card stays inside the startup section and the page does not scroll sideways. If the check fails, the card shows `windows did not return the shutdown log. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/shutdown-impact.test.js` and `test/round99.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Memory card (1.81.0)

1. Open **PC health**. The `memory` card sits under the pending restart card with `not read yet`, `check memory`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check memory**. The card reads like `32 GB of memory · 4 sticks · 3200 MT/s · dual channel · 4 of 4 slots used.` or `8 GB of memory · 1 stick · 2400 MT/s · single channel · 1 of 2 slots used.` or `no memory sticks were found.`, and the detail line reads like `read from the Windows memory records · 4 of 4 slots used · max 128 GB · read-only. nothing is changed.` The tiles show the total, the stick count, the speed and the slots.
3. Each row shows the stick size, type and form, the channel, the slot, the maker and part, and the speed on the right. A stick that runs below its rated speed shows its speed in amber and turns the card amber; two sticks in one channel turn the card amber too. The list stops at 8 rows.
4. Press **copy summary**. The clipboard starts with `Ezuryseth memory`, then the summary, the detail line and one line per stick.
5. With no sticks the card reads `no memory sticks were found.`, the list is hidden and the tiles read `—`.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the memory list. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/memory-info.test.js` and `test/round100.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Firmware card (1.82.0)

1. Open **PC health**. The `firmware` card sits under the memory card with `not read yet`, `check firmware`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check firmware**. The card reads like `board Gigabyte Z790 AORUS ELITE AX · bios FHc from 2023-11-09 (3 years old) · desktop.` or `board ASRock B650M.` or `no firmware records were found.`, and the detail line names the BIOS maker. The tiles show the BIOS, the BIOS date, the board and the PC type.
3. Each row shows the board, the BIOS and the PC type with the maker, version and family. A BIOS 3 years or older shows the date in amber and turns the card amber; a recent BIOS stays calm.
4. Press **copy summary**. The clipboard starts with `Ezuryseth firmware`, then the summary, the detail line and one line per row.
5. With no firmware records the card reads `no firmware records were found.`, the list is hidden and the tiles read `—`.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the firmware list. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/firmware-info.test.js` and `test/round101.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Proxy card (1.83.0)

1. Open **PC health**. The `proxy` card sits under the firmware card with `not read yet`, `check proxy`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check proxy**. On a clean PC the card reads `no proxy is set on this PC.` and the detail line reads `read from the Windows internet settings · read-only. nothing is changed.` With a proxy or a setup script the card reads like `a proxy is set: 10.0.0.5:8080 · a setup script is set: http://proxy.example.com/pac.` or `a proxy is turned on but no server is named.` The tiles show the proxy, the script, the bypass list and the status.
3. Each row shows the proxy, the setup script and the bypass list with a plain line and the state on the right (`off` or `on`, `none` or `set`, the bypass list or `none`). A proxy that is on or a setup script that is set shows the state in amber and turns the card amber.
4. Press **copy summary**. The clipboard starts with `Ezuryseth proxy`, then the summary, the detail line and one line per row.
5. With no proxy values the card reads `no proxy is set on this PC.`, the bypass row reads `no bypass list is set.` and the card stays calm.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the proxy settings. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/proxy-settings.test.js` and `test/round102.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Network card (1.84.0)

1. Open **PC health**. The `network` card sits under the proxy card with `not read yet`, `check network`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check network**. On a wired PC the card reads like `ethernet 4 · 1 Gbps · 10.0.0.189 · gateway 10.0.0.1 · dns 1.1.1.1, 1.0.0.1.` and the detail line reads `read from the Windows network settings · read-only. nothing is changed.` On Wi-Fi the summary names the adapter, the speed, the address, the gateway, the DNS servers and the signal. The tiles show the adapter, the speed, the address and the gateway.
3. Each row shows the adapter, the address, the DNS servers, the network profile and the Wi-Fi state with a plain line and the state on the right (`1 Gbps`, `dhcp` or `static`, the DNS servers or `none`, `private`, `public` or `domain`, the signal or `off` or `none`). A missing DNS server, a weak Wi-Fi signal (under 40%) or no connection shows the state in amber and turns the card amber.
4. Press **copy summary**. The clipboard starts with `Ezuryseth network`, then the summary, the detail line and one line per row.
5. With no connection the card reads `no network connection was found.`, the tiles read `—` and one row says `no adapter has a default route. check the cable, the wi-fi or the router.`
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the network settings. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/network-info.test.js` and `test/round103.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Page file card (1.85.0)

1. Open **PC health**. The `page file` card sits under the network card with `not read yet`, `check page file`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check page file**. On a PC with a custom page file the card reads like `page file 48 GB · 3.7 GB in use · peak 13.6 GB · custom size from 48 GB to 96 GB.` and the detail line reads `read from the Windows page file settings · read-only. nothing is changed.` On a Windows managed page file the summary ends `windows manages the size.` The tiles show the size, the in use, the peak and the managed state.
3. Each row shows the page file, the in use, the peak and the managed by with a plain line and the state on the right (`48 GB`, `8%`, `13.6 GB`, `custom` or `windows`). A page file that is 80% in use or more shows the in use state in amber, adds `almost full` to the summary and turns the card amber.
4. Press **copy summary**. The clipboard starts with `Ezuryseth page file`, then the summary, the detail line and one line per row.
5. With no page file the card reads `no page file is set.`, the tiles read `—` and `off`, and one row says `windows has no page file on this pc. some apps and crash dumps need one.`
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the page file settings. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/page-file.test.js` and `test/round104.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Sharing card (1.86.0)

1. Open **PC health**. The `sharing` card sits under the page file card with `not read yet`, `check sharing`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check sharing**. On a PC with Remote Desktop off, no shared folder and SMB1 off the card reads `remote desktop is off · no shared folder · smb1 is off.` and the detail line reads `read from the Windows sharing settings · read-only. nothing is changed.` On a PC with SMB1 not installed the summary ends `smb1 is not installed.` The tiles show the remote desktop, the shared folders, the smb1 and the status.
3. Each row shows the remote desktop, the shared folders and the smb1 with a plain line and the state on the right (`off`, `on`, `unknown`, `none` or the folder count). Remote Desktop on, a shared folder or SMB1 on shows the state in amber and turns the card amber.
4. Press **copy summary**. The clipboard starts with `Ezuryseth sharing`, then the summary, the detail line and one line per row.
5. With one shared folder the card reads like `remote desktop is on · 1 shared folder: Documents · smb1 is on.` and the shared folders row says `1 folder is shared: Documents.` Hidden admin shares are left out.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the sharing settings. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/sharing-check.test.js` and `test/round105.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Sleep card (1.87.0)

1. Open **PC health**. The `sleep` card sits under the sharing card with `not read yet`, `check sleep`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check sleep**. On a PC with standby S3, hibernation off, fast startup off and wake timers on the card reads `sleep s3 · hibernate off · fast startup off · wake timers on.` and the detail line reads `read from the Windows sleep settings · read-only. nothing is changed.` On a modern standby laptop the summary reads like `sleep s0 · hibernate on · fast startup on · wake timers off.` The tiles show the sleep state, the hibernate, the fast startup and the wake timers.
3. Each row shows the sleep states, the hibernate, the fast startup, the sleep after, the wake timers and the wake devices with a plain line and the state on the right (`s3`, `s0`, `none`, `on`, `off`, `important`, `never`, `30 min`, `8`). Wake timers on or no standby sleep state shows the state in amber and turns the card amber.
4. Press **copy summary**. The clipboard starts with `Ezuryseth sleep`, then the summary, the detail line and one line per row.
5. With wake timers off and a sleep timeout the card reads like `sleep s0 · hibernate on · fast startup on · wake timers off.` and the sleep after row says `the pc goes to sleep after 30 min on ac and 15 min on battery.`
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the sleep settings. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/sleep-check.test.js` and `test/round106.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Time card (1.88.0)

1. Open **PC health**. The `time` card sits under the sleep card with `not read yet`, `check time`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check time**. On a PC with the Central time zone, daylight saving on, NTP sync and the pool servers the card reads `time zone utc-06:00 central standard time · daylight saving on · time sync ntp · server 0.pool.ntp.org.` and the detail line reads `read from the Windows time settings · read-only. nothing is changed.` On a domain PC the summary reads like `time zone utc+01:00 w. europe standard time · daylight saving off · time sync domain · server domain.` The tiles show the time zone, the daylight saving, the time sync and the server.
3. Each row shows the time zone, the daylight saving, the time sync, the time server, the time service and the bios clock with a plain line and the state on the right (`utc-06:00`, `on`, `off`, `ntp`, `domain`, `all`, `4`, `none`, `auto`, `demand`, `disabled`). Time sync off, a disabled time service or ntp with no server shows the state in amber and turns the card amber.
4. Press **copy summary**. The clipboard starts with `Ezuryseth time`, then the summary, the detail line and one line per row.
5. With the BIOS clock on UTC the bios clock row says `the bios clock uses utc · good for dual boot with linux.` and the state reads `on`.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the time settings. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/time-check.test.js` and `test/round107.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Crash dump card (1.89.0)

1. Open **PC health**. The `crash dump` card sits under the time card with `not read yet`, `check crash dump`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check crash dump**. On a PC with the small dump type, auto restart on and no minidump yet the card reads `crash dump small · auto restart on · 0 minidumps · dump file none.` and the detail line reads `read from the Windows crash dump settings · read-only. nothing is changed.` On a PC with saved dumps the summary reads like `crash dump automatic · auto restart off · 3 minidumps · dump file 1.2 GB.` The tiles show the dump type, the auto restart, the minidumps and the dump file.
3. Each row shows the dump type, the auto restart, the minidumps, the dump file and the overwrite with a plain line and the state on the right (`small`, `automatic`, `kernel`, `complete`, `none`, `on`, `off`, `0`, `3`, `1.2 GB`, `unknown`). No dump type shows the state in amber and turns the card amber.
4. Press **copy summary**. The clipboard starts with `Ezuryseth crash dump`, then the summary, the detail line and one line per row.
5. With saved minidumps the minidumps row says `3 minidumps are saved in c:\windows\minidump · newest 2 days ago.` and the dump file row says `the full dump is at c:\windows\memory.dmp · 1.2 GB from 3 days ago.`
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the crash dump settings. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/crash-dump-check.test.js` and `test/round108.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Power card (1.90.0)

1. Open **PC health**. The `power` card sits under the crash dump card with `not read yet`, `check power`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check power**. On a PC with the Ultimate Performance plan, the screen never off and the CPU pinned at 100% on AC the card reads `power plan ultimate performance · display off never · cpu max 100% · usb suspend off.` and the detail line reads `read from the Windows power settings · read-only. nothing is changed.` On a balanced laptop the summary reads like `power plan balanced · display off 10 min · cpu max 100% · usb suspend on.` The tiles show the power plan, the display off, the cpu max and the usb suspend.
3. Each row shows the power plan, the display off, the disk off, the cpu max, the cpu min, the usb suspend and the pcie link with a plain line and the state on the right (`ultimate performance`, `balanced`, `power saver`, `custom`, `never`, `10 min`, `20 min`, `100%`, `80%`, `5%`, `on`, `off`, `moderate`, `maximum`, `unknown`). A power saver plan, a screen that never turns off, a capped CPU or a CPU pinned at 100% on AC shows the state in amber and turns the card amber.
4. Press **copy summary**. The clipboard starts with `Ezuryseth power`, then the summary, the detail line and one line per row.
5. With the display off at 10 min on AC and 5 min on battery the display off row says `the screen turns off after 10 min on ac and 5 min on battery.` and the state reads `10 min`.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the power settings. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/power-check.test.js` and `test/round109.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Privacy card (1.91.0)

1. Open **PC health**. The `privacy` card sits under the power card with `not read yet`, `check privacy`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check privacy**. On a PC with every switch off the card reads `telemetry security · advertising id off · activity history off · location off.` and the detail line reads `read from the Windows privacy settings · read-only. nothing is changed.` On a PC left on the Windows defaults the summary reads like `telemetry default · advertising id default · activity history default · location default.` The tiles show the telemetry, the advertising id, the activity history and the location.
3. Each row shows the telemetry, the advertising id, the activity history, the location, the tailored experiences and the suggested apps with a plain line and the state on the right (`security`, `basic`, `enhanced`, `full`, `default`, `on`, `off`, `unknown`). A switch that is on or left on the default shows the state in amber and turns the card amber.
4. Press **copy summary**. The clipboard starts with `Ezuryseth privacy`, then the summary, the detail line and one line per row.
5. With the telemetry on basic and the advertising id on the summary reads `telemetry basic · advertising id on · activity history on · location on.` and the rows name each on switch.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the privacy settings. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/privacy-check.test.js` and `test/round110.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Defender card (1.92.0)

1. Open **PC health**. The `defender` card sits under the privacy card with `not read yet`, `check defender`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check defender**. On a PC with real-time protection off and 52 exclusions the card reads `real-time off · signatures 1 day ago · 52 exclusions · last scan today.` and the detail line reads `read from the Windows Defender status · read-only. nothing is changed.` On a clean PC the summary reads like `real-time on · signatures today · 0 exclusions · last scan today.` The tiles show the real-time, the signatures, the exclusions and the last scan.
3. Each row shows the real-time protection, the signatures, the last quick scan, the last full scan, the exclusions, the pua protection and the tamper protection with a plain line and the state on the right (`on`, `off`, `today`, `1 day ago`, `10 days ago`, `never`, `0`, `52`, `unknown`). Real-time protection off, stale signatures, exclusions, PUA protection off or tamper protection off shows the state in amber and turns the card amber.
4. Press **copy summary**. The clipboard starts with `Ezuryseth defender`, then the summary, the detail line and one line per row.
5. With 21 folders, 1 extension, 29 processes and 1 address excluded the exclusions row says `52 items are excluded from Defender: 21 folders, 1 extension, 29 processes and 1 address.` and the state reads `52`.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the Defender status. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/defender-check.test.js` and `test/round111.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Services card (1.93.0)

1. Open **PC health**. The `services` card sits under the defender card with `not read yet`, `check services`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check services**. On this PC the card reads `5 running · 4 stopped · 3 disabled.` and the detail line reads `read from the Windows services · read-only. nothing is changed.` On a PC with every service running the summary reads `12 running · 0 stopped · 0 disabled.` The tiles show the running, the stopped, the disabled and the auto start counts.
3. Each row shows the service (windows update, background transfers, delivery optimization, print spooler, windows search, sysmain, windows audio, windows time, dns client, windows firewall, windows event log and telemetry) with a plain line and the state on the right (`running`, `stopped`, `disabled`, `paused`, `pending`, `not found`, `unknown`). A core service that is stopped or disabled, or an on-demand service that is disabled, shows the state in amber and turns the card amber. A disabled optional service (windows search, sysmain, delivery optimization, telemetry) stays calm.
4. Press **copy summary**. The clipboard starts with `Ezuryseth services`, then the summary, the detail line and one line per row.
5. With the print spooler disabled the spooler row says `disabled · does not start. sends print jobs to your printers.` and the state reads `disabled` in amber.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the service status. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/services-check.test.js` and `test/round112.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Path card (1.94.0)

1. Open **PC health**. The `path` card sits under the services card with `not read yet`, `check path`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check path**. The card reads the user and machine PATH from the registry, expands `%SystemRoot%` and other variables and checks every folder. On a clean PC the summary reads `12 user entries · 24 machine entries · all folders found.` and the detail line reads `read from the user and machine PATH · read-only. nothing is changed.` The tiles show the user entries, the machine entries, the missing folders and the duplicates.
3. Each row shows the user path, the machine path, the missing folders, the duplicates, the quoted entries, the relative entries, the unknown variables and the path length with a plain line and the state on the right (`ok`, `check`, `missing`, `duplicate`, `quoted`, `relative`, `unknown`, `long`). A missing folder, a duplicate, a quoted entry, a relative entry, an unknown variable or a path over 2,047 chars shows the state in amber and turns the card amber. A path over 4,095 chars names the hard limit.
4. Press **copy summary**. The clipboard starts with `Ezuryseth path`, then the summary, the detail line and one line per row.
5. With `C:\Tools\bin` twice and `C:\Gone\Old` missing the duplicates row says `C:\Tools\bin (2×)` and the missing folders row names `C:\Gone\Old`.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the PATH values. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/path-check.test.js` and `test/round113.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Features card (1.95.0)

1. Open **PC health**. The `features` card sits under the path card with `not read yet`, `check features`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check features**. The card reads the optional Windows features that are on through `Win32_OptionalFeature`, groups them by family and names the legacy ones. On this PC the summary reads `16 features on · 2 legacy · 0 virtual · 2 media.` and the detail line reads `read from the Windows optional features · read-only. nothing is changed.` The tiles show the features on, the legacy, the virtual and the media counts.
3. Each row shows a feature family with a plain line and the state on the right (`legacy`, `virtual`, `media`, `server`, `on`). A legacy feature such as SMB1, PowerShell 2.0, Telnet, TFTP, DirectPlay, Legacy Components, Internet Explorer 11, an FTP server or the fax service shows the state in amber and turns the card amber. A virtual, media, server or other feature stays calm.
4. Press **copy summary**. The clipboard starts with `Ezuryseth features`, then the summary, the detail line and one line per row.
5. With SMB1 and the SMB1 client on the smb1 row says `the old file sharing protocol. windows 11 does not install it by default. 2 parts are on.` and the state reads `legacy` in amber.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the optional features. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/features-check.test.js` and `test/round114.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Wi-Fi profiles card (1.96.0)

1. Open **PC health**. The `wi-fi profiles` card sits under the features card with `not read yet`, `check wi-fi`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check wi-fi**. The card reads the saved Wi-Fi networks through `netsh wlan show profile name=*`, names the security type and the connection mode and marks the weak ones. On this PC the summary reads `2 saved networks · 2 secure · 0 weak · 1 auto connect.` and the detail line reads `read from the saved Wi-Fi profiles · read-only. nothing is changed.` The tiles show the saved networks, the secure, the weak and the auto connect counts.
3. Each row shows a saved network with its security type and connection mode and the state on the right (`secure`, `open`, `wep`, `old wpa`, `unknown`). An open network, a WEP network or an old WPA network shows the state in amber and turns the card amber. Unknown security stays calm.
4. Press **copy summary**. The clipboard starts with `Ezuryseth wi-fi profiles`, then the summary, the detail line and one line per row.
5. With `Coffee Shop` open and set to connect automatically the open row says `open · no password · connects automatically.` and the state reads `open` in amber.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the saved Wi-Fi profiles. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed.

Pass: `test/wifi-profiles.test.js` and `test/round115.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Accounts card (1.97.0)

1. Open **PC health**. The `accounts` card sits under the Wi-Fi profiles card with `not read yet`, `check accounts`, `copy summary` disabled, four tiles reading `—` and no list yet.
2. Press **check accounts**. The card reads the local user accounts, the local administrators and the Winlogon auto sign-in values with one hidden PowerShell call. On this PC the summary reads `5 local accounts · 4 enabled · 2 admins · 1 risk.` and the detail line reads `read from the local user accounts and sign-in settings · read-only. nothing is changed.` The tiles show the accounts, the admins, the enabled and the risks counts.
3. Each row shows an account with its role, the password age and the last sign-in, or the auto sign-in setting, and the state on the right (`admin`, `user`, `off`, `guest`, `on`). An enabled built-in Administrator, an enabled guest account, an enabled account with no password or auto sign-in on shows the state in amber and turns the card amber. A standard account, a disabled account and auto sign-in off stay calm.
4. Press **copy summary**. The clipboard starts with `Ezuryseth accounts`, then the summary, the detail line and one line per row.
5. With `Administrator` (built-in) enabled the row says `built-in administrator · password set 6 months ago · last sign-in 1 day ago.` and the state reads `admin` in amber. With the Guest account on the row says `guest account · anyone can sign in with no password.` and the state reads `guest` in amber.
6. Set the window to 390 px. The card stays inside the PC health card and the page does not scroll sideways. If the check fails, the card shows `windows did not return the local accounts. try again.`, hides the list and keeps `copy summary` disabled. Nothing on the PC is changed and no password is read.

Pass: `test/accounts-check.test.js` and `test/round116.browser.test.js` pass. Run `npm test` and `npm run test:ui`.

## Repo agent (1.108.0)

1. Run `node tools/agent-cli.mjs status` and check the line `agent: ... · hit rate NN% (wins/tries) · N blocked`. With no memory yet it reads `agent: nothing to do · hit rate 0% (0/0) · 0 blocked`. Each kind line shows the confidence (`low`, `medium` or `high`), the failure streak, the recent rate, the average action time (`avg NN ms`), the trend (`trend up`, `trend down` or `trend flat`) and the last failure time (`last failure <time>`) when the kind has failed, and one line per context with its own confidence, trend and last failure time, and the `observed:` line shows the last saved observation with the checks passed, the failed check names and the slowest check with its time. A kind with a failure streak of two or more, or with three failures in its last five fresh tries, shows confidence `low` until the recent results improve; four tries with three fresh wins in a row show confidence `high`.
2. Run `node tools/agent-cli.mjs run --dry-run --json`. The report names the chosen action, the result says what it would change, every check carries its `duration_ms` and the observation names its `slowest` check. Check that `.agent/memory.json` did not change.
3. Run `node tools/agent-cli.mjs run`. The agent acts on the best action, saves one history record (with `duration_ms`) and the last observation (with `slowest_check`, `slowest_ms` and `observe_ms`) in `.agent/memory.json`, updates the hit rate, the average action time, the last failure time and the context stats and prints the same line as the panel. Run it again on a clean repo: it reads `agent: nothing to do · hit rate ...`, saves the new observation only when something changed and prints `all checks ok` when every check passes.
4. Add a dependency to `package.json` without updating `package-lock.json`, name a version in `README.md` that is not in `CHANGELOG.md`, remove `timeout-minutes` from a workflow job or drop `persist-credentials: false` from a checkout in a workflow that does not push, remove the top-level `permissions` block from a workflow, grant `contents: write` without a push or add a `pull_request_target` trigger, run `check_action_pins.py` in a workflow without an actionlint step or set its `version: latest`, remove `node-version` from a `setup-node` step or use two different Node versions in two workflows, remove the top-level `concurrency` block from a workflow or leave it empty, replace `assets/icon.png` with a PNG that has no IHDR header or is not a square of at least 256x256, change an id in `renderer/index.html` so a `$('#id')` lookup in `renderer/*.js` has no element, add a `renderer/extra.js` file that no page script loads or point `script.src` at a missing renderer file, move an older `CHANGELOG.md` section above a newer one, change a `uses:` line to a tag such as `actions/checkout@v7`, remove a script file named in `renderer/index.html`, rename a script named in `.github/workflows`, delete `assets/icon.ico` or remove `docs/research/round-<version>.md` and run `node tools/agent-cli.mjs run --dry-run`. The new dependency shows in `check failed: deps_locked`, the unknown version in `check failed: readme_history`, the missing timeout or kept token in `check failed: workflow_hygiene`, the actionlint gap in `check failed: workflow_hygiene`, the missing permissions block, `contents: write` or `pull_request_target` in `check failed: workflow_permissions`, the Node version gap in `check failed: workflow_node`, the missing or empty concurrency block in `check failed: workflow_concurrency`, the bad icon size in `check failed: icon_assets`, the missing element id in `check failed: renderer_ids`, the unused renderer file in `check failed: renderer_files`, the missing renderer script in `check failed: renderer_assets`, the out of order changelog in `check failed: changelog_order`, the tag in `check failed: workflow_pins`, the missing page file in `check failed: renderer_assets`, the missing workflow target in `check failed: workflow_targets`, the missing research note or VERIFY section in `check failed: docs_freshness`, and a missing or bad icon is fixed by the `rebuild_icon` action, which runs `node scripts/make-icon.js` without a window.
5. With a workflow that has no top-level `permissions` block, run `node tools/agent-cli.mjs run`: the agent picks `fix_workflow_permissions`, prints `added top-level permissions to 1 workflow file(s)`, writes `permissions:` with `contents: read` before `jobs:`, and the next observation shows `workflow_permissions` ok. Run it again: `every workflow already declares top-level permissions` and nothing changes. A workflow with `permissions: write-all`, an empty `permissions:` block, `contents: write` without a push or a `pull_request_target` trigger is reported and left for a human.
6. With a workflow that has no top-level `concurrency` block, run `node tools/agent-cli.mjs run`: the agent picks `fix_workflow_concurrency`, prints `added top-level concurrency to 1 workflow file(s)`, writes `concurrency:` with `group: ${{ github.workflow }}-${{ github.ref }}` and `cancel-in-progress: false` before `jobs:`, and the next observation shows `workflow_concurrency` ok. Run it again: `every workflow already declares top-level concurrency` and nothing changes. A workflow with an empty `concurrency:` block is reported and left for a human.
7. With the changelog out of order and no duplicates, run `node tools/agent-cli.mjs run`: the agent picks `sort_changelog_sections`, prints `sorted N CHANGELOG section(s) into descending order`, and the next observation shows `changelog_order` ok. Run it again: `CHANGELOG.md is already in descending order` and nothing changes. Add a duplicate version: `changelog_order` reports it, no candidate is proposed and `act` refuses with `duplicate version X needs a manual fix`.
8. Let an action fail twice in a row: it shows as `blocked` with a `retry after` time 30 minutes ahead, and while it is blocked the next candidate runs (`explored:` in the CLI output). Each failed retry doubles the cooldown (30 minutes, 1 hour, 2 hours, 4 hours, then 6 hours at most). After the cooldown the action returns with a retry penalty that grows with the failure count (0.85 at two failures, 0.72 at three, 0.61 at four, down to 0.4 at most); the CLI prints `retry after cooldown (penalty ...)`. A success clears the block and the streak.
9. Add a stale block (its `until` is more than a day ago) or a record for an unknown action kind to `.agent/memory.json` and run `node tools/agent-cli.mjs run`. `check failed: memory_health` names the stale records and the `prune_memory` action removes them; a second run reports `memory is already tidy`.
10. Run `node tools/agent-cli.mjs run --json` twice within two minutes with no changes: the English check reads `all copy files are clean English (cached)`, the lint check reads `eslint is clean (cached)` and the CI detail ends with `(cached)` from `.agent/ci-cache.json`. Edit any copy file and the next run checks the English copy again; edit any source file and the next run lints again; after two minutes the CI result is read from `gh` again. `node tools/agent-cli.mjs reset-memory` archives the old memory file to `.agent/memory.archive-<timestamp>.json` and starts fresh with hit rate 0% (0/0).
11. Check the recent window, the age weight, the trend, the last failure time and the context weight: in `.agent/memory.json` give one kind five old outcomes with `recent_at` timestamps ten days ago and one fresh failure; `status` counts only the fresh outcome in `recent_rate`, the confidence uses the fresh outcomes and the trend reads `flat` until there are two fresh outcomes. Give a kind a loss two days ago and a win today: the loss weighs a quarter and the recent rate reads `2 / 3.25`. Give a kind several old losses and three fresh wins: `status` shows `trend up`. Let a kind fail and then succeed: `last_failure` keeps the time of the failure and the `kind:` and `context` lines end with `last failure <time>`; a memory file without `last_failure` gets it from its saved history on load. Give a kind a 1 win 3 loss record and two contexts with winning records: the context with one try pulls the rate by a third of the gap and the context with four tries pulls it by two thirds (weight `tries / (tries + 2)`). A memory file without `recent_at` keeps counting every saved outcome, so old files behave as before. Open the app in dark and light: the one-line repo agent row sits in PC health under the build history card, reads `agent: <last decision> · hit rate NN% (wins/tries) · N blocked` and has a `run` button. Set the window to 390 px: the line wraps inside the row and the page does not scroll sideways.
12. Run `npm test` and `npm run test:ui`. The agent tests cover the loop, the score formula, context-aware and recency-weighted rates, the seven day recent window, the age-weighted recent rate, the context smoothing weight, the failure streak reset, the two-failure block, the cooldown backoff and retry penalty, the failure-scaled retry penalty, the streak-aware and recency-aware confidence, the early high confidence after three fresh wins in a row, the trend in status, the last failure time per kind and context, the learned action durations and speed tie-break, the English cache, the changelog sort action, the workflow permissions check and action, the `contents: write` rule, the `pull_request_target` rule, the workflow concurrency check and action, the actionlint pin rule, the workflow Node version check, the renderer id check, the renderer file check, the dynamic renderer asset check, the icon size rule, exploration while the top action is blocked, per-kind confidence, the icon action, the README link, node file and version history checks, the docs freshness, package files, dependency lock, memory health, renderer assets, workflow targets, workflow pins, workflow hygiene and changelog order checks, the memory prune action, the saved last observation with the slowest check, the lint cache, the CI cache, the check timings, the dry run and the real repo checks.

Pass: `test/repo-agent.test.js` and `test/round117.browser.test.js` pass. Run `npm test` and `npm run test:ui`.
