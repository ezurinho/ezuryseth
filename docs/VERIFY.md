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

## One real build check

Install the setup, launch the app and confirm the title bar shows the same build as the setup file name. If it does not, send the build number from the title bar and the name of the setup file.
