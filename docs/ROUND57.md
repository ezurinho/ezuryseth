# Round 57 research: a receipt for the pass

Date: 2026-12-14

The optimization pass ends with a toast and a log line. The user cannot keep
the result, and the setup check cannot read it. This round turns the last pass
into one flat receipt with a number, a copy button and a setup row.

## Sources

- [BleachBit command line interface](https://docs.bleachbit.org/doc/command-line-interface)
  writes one line per cleaner with the files examined and the bytes freed, and
  a final total. The total is the fact a reader wants after the run.
- [SD Maid 2/SE stats and history](http://sdmse.darken.eu/stats) keeps deleted
  files, freed space and a result for each cleanup. A result that is not saved
  cannot answer "what did the last pass do?".
- [Windows Storage settings](https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/storage-settings-in-windows)
  puts the important number and the action on one screen, before the detail.
- [Disk Cleanup measured on Windows 11](https://www.itechtics.com/disk-cleanup-windows-11/)
  shows that an estimate is not a measurement: the tool said 577 MB and the
  drive gained 3.10 GB. A receipt must report the measured change, not a guess.
- [WCAG 2.2 status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)
  asks for a polite status region when a value changes without focus.
- [Nielsen Norman Group: empty states](https://www.nngroup.com/articles/empty-state-interface-design)
  asks an empty state to say what will appear and what to do next.

## Three ideas

1. **Cleanup receipt. Shipped.** After a pass, one flat card shows the freed
   bytes as the big number, the files deleted, the Windows values, the files in
   use and the duration. A **Copy receipt** button writes plain text. An error
   pass says `No receipt` and the reason. The card is a polite status region.
   It reads the report that the pass already returns.
2. **Pass total for the last seven days. Not shipped.** A small line could add
   the freed bytes of the last seven saved runs. The history rows do not keep
   the freed bytes yet, so this needs a stored field and a migration. It stays
   for a later round.
3. **Receipt row in Check my setup. Shipped.** The setup panel gets a **Last
   pass** row. A clean pass is PASS, a warning or an error is WARN, and no pass
   is INFO. The row never becomes the next step, so a failed pass cannot hide a
   real setup warning.

## What this round uses

- `renderer/app.js` owns `receiptModel`, `renderReceipt`, `copyReceipt` and the
  `Last pass` doctor row.
- `renderer/index.html` holds the flat card under the quick card.
- `renderer/flat.css` holds the card rules and the 360 px stack.
- `test/receipt.test.js` covers clean, quiet, warning, error and empty passes.
  `test/doctor.test.js` covers the new row. `test/brief.browser.test.js`
  renders the receipt at 360 px and fails on a sideways scroll or a wide card.

## What this round did not test

- The freed number comes from the report of a real pass. The tests use a
  fixture report; the Windows workflow runs the unit suite and the packaged
  smoke test, not a full optimization on a real drive.
- The seven-day pass total is not built, because the history rows do not store
  the freed bytes.
