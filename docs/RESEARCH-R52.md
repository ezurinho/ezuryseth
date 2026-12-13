# Research for round 52

Checked 13 December 2026. The goal is a smaller launch path and an honest
measurement of it.

## Three ideas

1. **Load the advanced panel code only when it opens.** Electron reports that
   loading and running code too soon is a common startup mistake, and that a
   module which is not needed yet should be loaded later. The app already kept
   the advanced scans off the boot path, but the code for those scans was still
   parsed at launch.
   Source: [Electron performance guide](https://www.electronjs.org/docs/latest/tutorial/performance).

2. **Use a classic script chunk, not an ES module, on `file://`.** Chromium
   loads module requests with CORS, and `file://` pages have an opaque origin,
   so a module import from a local file fails. A plain `<script src>` injected
   on first use has no such limit and still keeps the file out of the first
   parse.
   Source: [MDN, using modules on the web](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules/Modules_on_the_web).
   Source: [MDN, script type module](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/script/type).

3. **Measure with named marks, then report the median.** The User Timing API
   records named marks during the launch, and `performance.measure()` gives the
   time between two of them. Three runs with a median are less misleading than
   one hand-picked run. The app already had boot marks; this round adds a probe
   that prints them from the main process.
   Source: [MDN, User timing](https://developer.mozilla.org/en-US/docs/Web/API/Performance_API/User_timing).
   Source: [MDN, performance.mark()](https://developer.mozilla.org/en-US/docs/Web/API/Performance/mark).

## Chosen

- `renderer/app.js` keeps the launch path. `renderer/advanced.js` holds the
  advanced and restore panel: tweak audit, network, DNS, storage, power,
  services, processes, startup apps, taskbar and Windows rollback. The panel
  loads the chunk on its first open and keeps it after that.
- The first renderer file drops from 190,896 bytes to about 100,300 bytes. The
  lazy chunk is about 96,100 bytes. The launch path no longer parses it.
- `main.js --startup-probe` prints process start, main module load, window load,
  renderer ready and core data ready. It shows the window off-screen and exits.
- The unused `mauve.css` layer is gone. The flat look lives in `flat.css` on top
  of the existing layout sheet.
- A new **Startup budget** card shows the last five launches as bars, the
  median, the current marks and the launch bytes. It uses only local data.
