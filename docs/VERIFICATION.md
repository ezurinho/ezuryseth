# what is verified, and how

This file separates the checks that run on any machine from the ones that need
an elevated session or change the desktop. It exists so a green test run is not
read as proof of more than it covers.

## fake runner, runs in `npm test`

- the exact `reg add`, `reg delete`, `reg import` and `powercfg /setactive`
  command lines, compared as strings
- an HKLM snapshot refused before any command when the app is not elevated
- an elevated HKLM write or delete that Windows still refuses: each is named,
  `ok` stays false and the snapshot is not deleted
- an invalid saved power plan: named before `powercfg` runs
- a refused `reg delete`, a refused power-plan restore and a failed taskbar
  import: each is reported and no later step pretends to have run
- the taskbar rollback: the undo `.reg` and the old `.lnk` files go back when
  the import or the copy fails after a partial restore
- the Explorer restart command, including its failure reason, without running
  PowerShell
- the 24-hour temp rule: old temp files are removed, recent files and folders
  stay, the estimate counts the same files and names recent items, and browser
  and shader caches have no age rule
- the shared byte formatter and the split setup check script order
  (`app.js` then `doctor.js`, both read as one source by the tests)
- the single-instance lock restore after a failed elevation request

## live, opt-in

- `EZURYSETH_LIVE_REG=1 node --test test/live-registry.test.js` writes and
  deletes a temporary value under `HKCU\Software\EzurysethTest` with the real
  `reg.exe`, then removes the key. It does not touch HKLM.

## not tested on this machine

- restoring an HKLM snapshot in an elevated session
- `powercfg /setactive` against the live power service
- the Explorer restart itself: it closes the desktop for a moment, so it is
  never run by the suite

Those three need an elevated Windows session and a user who accepts the desktop
restart. The code paths are covered with the fake runner above.
