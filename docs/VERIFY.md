# Verify Ezuryseth

Open Ezuryseth. The title bar shows the installed build.

## Check my setup

1. Press **Check my setup**.
2. Read the seven rows: installed build, latest build, this window, account, battery chart, missing data and last error.
3. The account row must say it is not needed. The check reads local data only.
4. If the latest build is newer, open Build history and read the release row.
5. Press **Copy report** and paste it into a text file. It must carry the same seven rows.

The one real-account step: none. This check uses local data.

## Setup size

1. Open **Build history**.
2. The **Setup size · last builds** bars show the setup file size of the last four builds.
3. The longest bar is the largest setup. Each bar shows its size in MB. The line above the bars shows the average size and the change against the previous build.
4. If the bars are missing, the release list did not load. Press **retry**.

## Battery runway

1. On a laptop, read **Battery runway** under the power card.
2. With health and cycles, it shows `About N cycles to 80%` and a meter. The dark line marks 80%.
3. With no cycle count, it says the runway is unknown. On a desktop it says there is no battery to project.
4. The estimate is linear from the saved health and cycle numbers. It is not a guarantee. No network call is made.

## Battery capacity history

1. On a laptop, find **Capacity history** under the runway card.
2. Press **Read report**. Windows writes `powercfg /batteryreport /xml` to a temporary file. The app reads it, removes the file and draws the daily full charge capacity.
3. The line must use real dates from the report. The dashed line is 80% health. The first and last dates sit under the chart.
4. If Windows returns one reading, the card says so and waits for another day. If the report fails, read the cause, then press **Try again**. The report is read only when you press the button; it is not part of the boot path.
5. Open **Check my setup** after a report. The Battery chart row must match the card.

## Startup budget

1. Scroll to **Startup budget** (section 03).
2. **This launch** shows the renderer mark and the core data mark in milliseconds, the launch bytes and the lazy chunk size.
3. The bars are the last five launches on this PC. Each bar shows its value and date. The line above gives the median and the fastest value.
4. Open **Advanced & restore** once. The **Lazy chunk** value changes from `on open` to a size in KB. The panel must open in the same window, with no reload.
5. Press `Ctrl+R` and open the app again. The new launcher bar replaces the oldest one. The list never grows past five.

The card reads local marks only. It sends nothing and writes only the five numbers to local storage.

## The advanced chunk stays off the launch path

1. Open the app with DevTools (`Ctrl+Shift+I`).
2. Open the Network panel and reload the window.
3. `advanced.js` must not appear in the list until **Advanced & restore** opens.
4. Open the panel. `advanced.js` appears once. Close and open the panel again; the file must not load a second time.

The archive check, after `npm run pack`:

```bash
stat -c '%s' dist/linux-unpacked/resources/app.asar
```

On this machine the archive is about 732,774 bytes. Before round 52 it was 753,112 bytes.

On disk:

```bash
wc -c renderer/app.js renderer/advanced.js
```

`app.js` is about 102,600 bytes and `advanced.js` is about 96,200 bytes. Before round 52 the launch file was 190,896 bytes.

## Measure a cold start

The probe opens an off-screen window, reads the marks and exits. Run it three times and use the median:

```bash
npx electron . --startup-probe --user-data-dir=/tmp/ezuryseth-probe-1
npx electron . --startup-probe --user-data-dir=/tmp/ezuryseth-probe-2
npx electron . --startup-probe --user-data-dir=/tmp/ezuryseth-probe-3
```

Each run prints one `STARTUP_PROBE` JSON line with `totalMs`, `mainLoadedMs`, `requiresMs`, `didFinishLoadMs` and the renderer `marks`. The probe does not change settings, does not show a taskbar entry and exits by itself.

## One real build check

Install the setup, launch the app and confirm the title bar shows the same build as the setup file name. If it does not, send the build number from the title bar and the name of the setup file.
