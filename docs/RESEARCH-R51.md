# Research for round 51

Checked 13 December 2026. The goal is a useful laptop view with no account and no invented data.

## Three ideas

1. **Battery capacity history.** Windows can write a battery report as XML with `powercfg /batteryreport /output <file> /xml`. The report has the design capacity, the full charge capacity and one `HistoryEntry` per day. The app can draw the real capacity trend instead of a single number.
   Source: [Microsoft Learn, Powercfg command-line options](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/powercfg-command-line-options).
   Example of the XML shape: [GLPI Agent issue 240](https://github.com/glpi-project/glpi-agent/issues/240).
   Borrow: the `/xml` output, the 14 day window and the 80% replacement line.

2. **A meter, not a picture.** The battery bar carries a number inside a known range. A plain `img` role hides that value from a screen reader. The ARIA range properties expose the minimum, maximum and current value, and the value text can say "90 percent health".
   Source: [W3C WAI-ARIA Authoring Practices, range properties](https://www.w3.org/WAI/ARIA/apg/practices/range-related-properties).
   Borrow: `role="meter"`, `aria-valuemin`, `aria-valuemax`, `aria-valuenow` and `aria-valuetext`.

3. **Keep the slow scan off the boot path.** Electron recommends keeping startup work small and deferring expensive work until it is needed. The battery report starts a Windows process, so it must not run when the window opens.
   Source: [Electron performance guide](https://www.electronjs.org/docs/latest/tutorial/performance).
   Borrow: a visible **Read report** button and one cached result per press. The live battery card still reads at boot; only the history report waits.

## Chosen

The new **Capacity history** card reads the Windows report on demand, draws the daily full charge capacity as a line against the 80% line, and states the change. The existing battery runway becomes a real `meter` for keyboard and screen-reader users. The card has a clear loading, empty and error state, and a test for each.
