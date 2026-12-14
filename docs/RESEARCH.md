# Research for the battery runway

Checked 13 December 2026. The goal is a visible health feature that needs no new scan, no account and no network call.

## Three ideas

1. **Battery runway.** Turn battery health and cycle count into an estimate of the cycles left before 80% health. [System Health Center](https://github.com/unupunct/System-Health-Center) scores battery from full-charge capacity against design capacity and cycle count. [TidyWindow](https://github.com/Cosmos-0118/TidyWindow/blob/main/docs/health-research.md) uses the words Good, Fair, Worn and Unknown, which is a clear model for this card.
2. **Drive headroom.** Show the fixed volume with the least free space and a flat bar. [TidyWindow](https://github.com/Cosmos-0118/TidyWindow/blob/main/docs/health-research.md) puts storage and free space on the main health page. This is useful, but a storage scan is a PowerShell call and would slow the first paint.
3. **Short history.** Draw the last health or score readings as a line. [HardwareVisualizer](https://hardviz.com/) records readings and shows periods from minutes to a year. This needs a local history store that Ezuryseth does not have for battery, so it is a larger change.

## Chosen

Battery runway. The data is already in the battery payload, so it adds no scan and no wait. The formula is linear: `wear per cycle = (100 - health) / cycles`, then `(health - 80) / wear per cycle`. The card labels the result as a rough estimate, not a guarantee. The 80% line is the same threshold the existing health tone uses.
