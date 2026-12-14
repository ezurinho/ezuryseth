# Round 56 research: when the drive runs out

Date: 2026-12-14

The storage card says how much space is left. It does not say how fast the space
goes. A single percentage cannot answer "do I have a week or a year?". This
round turns the saved daily readings into one plain number and keeps the setup
check in step with it.

## Sources

- [Storage settings in Windows](https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/storage-settings-in-windows)
  shows the drive use by category and puts Storage Sense and cleanup
  recommendations on the same screen. The important number belongs on one
  screen, before the detail.
- [Free up drive space in Windows](https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/free-up-drive-space-in-windows)
  asks the reader to act before updates fail. It names the 20 GB range that a
  Windows update needs, which matches the 20% watch line in this card.
- [ONS: showing uncertainty in charts](https://service-manual.ons.gov.uk/data-visualisation/guidance/showing-uncertainty-in-charts)
  says a simple estimate must not look like a measurement. Round the number and
  say what it is based on.
- [Plotly: dashboard design mistakes](https://plotly.com/blog/dashboard-design-mistakes)
  warns about false precision. A projection needs a label, a rounded value and
  a clear start point.
- [Windows design principles](https://learn.microsoft.com/en-us/windows/apps/design/design-principles)
  ask for one clear focus and a short hierarchy. The runway is one number, not
  a second chart.
- [WCAG 2.2 status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)
  requires a polite live region for a value that changes without focus. The
  runway uses one.

## Three ideas

1. **Fill runway. Shipped.** Under the saved bars, show the days left before
   the drive is full at the saved rate, the date and a short word for the
   state. One reading says `Need two days`. A trend older than a week says
   `Trend is old`. A flat or rising drive says `No fill trend`. No new scan and
   no network call; it reads the samples the card already keeps.
2. **Cleanup receipt. Not shipped.** After one optimization pass, show the
   bytes freed, the duration and the items that changed, with a copy button.
   It needs the pass to return its measured before and after values. That
   changes the engine result shape, so it stays for round 57.
3. **One setup score in the panel head. Shipped as polish.** `Check my setup`
   now says how many checks pass, for example `6 of 8 pass`, beside the state
   sentence. The row count is visible in the same place as the verdict.

## What this round uses

- `renderer/storage.js` owns `storageRunway` and the runway block.
- `renderer/app.js` adds the `Storage trend` row to **Check my setup**.
- `renderer/flat.css` holds the 20% watch line, the runway type and the compact
  rules.
- `test/storage.test.js` covers the rate, the soon and watch states, the old
  trend and the one-reading case. `test/doctor.test.js` covers the row.
- `test/brief.browser.test.js` captures the real page at 360x800 and fails on a
  horizontal scroll or on an overlap with the content below.

## What this round did not test

- The runway reads saved local days, so a fresh install says `Need two days`
  until the second day. The browser test uses the stub data and does not wait
  for a real day.
- The Windows installer was built by the release workflow. This Linux machine
  did not start the `.exe`.
