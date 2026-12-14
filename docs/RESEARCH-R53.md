# Research for round 53

Checked 13 December 2026. The goal is a window that always appears, a real
storage trend, and a setup check that says pass or fail at a glance.

## Three ideas

1. **Reveal the window on a bounded signal, not a blind wait.** Electron says
   `ready-to-show` shows the window without a visual flash, and it recommends a
   `backgroundColor` that matches the app shell. The event can fail to arrive
   when the renderer never paints. A fallback timer that shows the window after
   six seconds, plus a static boot strip in the page, gives the user a visible
   state instead of a hidden or blank window.
   Source: [Electron, BrowserWindow](https://www.electronjs.org/docs/latest/api/browser-window).

2. **Keep a free-space history from real readings.** The Microsoft update
   troubleshooter says the system disk should have at least 20 GB free. The
   Teams Rooms health signal marks a disk unhealthy below 18 percent and 15 GB.
   The app already reads the system drive for the score. Saving one real
   `statfs` reading per local day and drawing the last 14 days turns that single
   number into a trend, and the two Microsoft limits give the warning a reason.
   Source: [Microsoft Learn, Windows Update error 0x80070070](https://learn.microsoft.com/en-us/troubleshoot/windows-server/installing-updates-features-roles/troubleshoot-windows-update-error-0x80070070).
   Source: [Microsoft Learn, Teams Rooms disk space unhealthy](https://learn.microsoft.com/en-us/troubleshoot/microsoftteams/teams-rooms-and-devices/disk-space-status-unhealthy).

3. **Give every doctor row a state and a text report.** A screen reader treats
   an element with `role="img"` as one image, so the label or description must
   carry the values. W3C asks for a short description and a longer text
   alternative for charts. The same rule fits the doctor: each row gets PASS,
   WARN or FAIL, and **Copy report** writes the same states as plain text.
   Source: [MDN, ARIA img role](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Roles/img_role).
   Source: [W3C WAI, Complex images](https://www.w3.org/WAI/tutorials/images/complex).

## Chosen

- `main.js` keeps `ready-to-show`, adds a six-second fallback, and matches the
  window background to the flat shell. A static boot strip stays visible if
  `app.js` cannot start, and the renderer replaces it with a clear error.
- A new **Storage headroom** card reads the real system drive, saves one sample
  per local day in `localStorage`, and draws the last 14 days as flat bars. It
  warns below 20 percent or 25 GB and marks low space below 10 percent or 15 GB.
- **Check my setup** gets a state line, a PASS/WARN/FAIL badge per row, a
  **Run again** button, and a text report that carries the same states.
- No gradients, no shadows, no new dependency. The footer keeps `made by ezur`.
