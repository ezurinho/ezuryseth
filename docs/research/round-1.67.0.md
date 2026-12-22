# Round 1.67.0 - temp age rule, setup check split and one byte formatter

Date: 2026-12-22.

This round closes the open "Para 10/10" items from the HOME-6 audit: the temp
age filter, the split of `renderer/app.js`, the shared byte formatter and the
single-instance lock after a failed elevation request.

## Temp files: keep the last 24 hours

- Microsoft Storage Sense deletes temp files based on the modified date and
  has a setting called "Delete temporary files that my apps aren't using".
  The Windows temp folder and the user temp folder are both covered.
  Sources: https://support.microsoft.com/en-us/windows/manage-drive-space-with-storage-sense-654f6ada-7b8c-45c2-96e8-7a2c1e5b0f5f and
  https://learn.microsoft.com/en-us/answers/questions/3275637/storage-sense-configuration-for-deleting-temporary
- CCleaner keeps files in the Windows Temp folder that are less than 24 hours
  old by default ("Only delete files in Windows Temp folders older than 24
  hours"). Its scripting option `DelayTemp` can raise that to 48 hours.
  Sources: https://community.ccleaner.com/t/only-delete-files-older-than-24-hours-risk-of-unchecking-this/46724 and
  https://support.ccleaner.com/s/article/scripting-ccleaner-business-edition-settings
- BleachBit users asked for the same age filter. The lead developer agreed
  that files still in use must not be deleted.
  Source: https://www.bleachbit.org/forum/only-clean-temp-files-older-then-set-amount-time
- Superuser advice for `AppData\Local\Temp` is to delete only files older than
  24 hours, because some programs keep files there across a reboot.
  Source: https://superuser.com/questions/571901/is-it-safe-to-delete-appdata-local-temp

Decision: temp targets get `minAgeMs = 24 * 60 * 60 * 1000`. The pass and the
cleanup estimate check the entry time with `lstat` (no symlink follow). A
recent folder is skipped whole, so a fresh app folder is never removed. A deep
tree with the age rule walks instead of calling `rm -r`, so a recent file below
depth 18 cannot be deleted. Browser caches and shader caches keep no age rule:
they are safe to clear at any age.

## Split `renderer/app.js`

- The renderer is a set of classic scripts that share the global scope.
  `tools/renderer-source.js` already reads them as one source so a function
  keeps the same test after it moves to another file.
  Source: https://developer.mozilla.org/en-US/docs/Web/HTML/Element/script
- The setup check, its history, the HTML/JSON export and the next step strip
  moved to `renderer/doctor.js` (about 780 lines). `index.html` loads it after
  `app.js` and before `DOMContentLoaded` fires, so the start hook still finds
  every function. `app.js` dropped from 6,345 to about 5,560 lines.

## One byte formatter

- The backend had five copies of `formatBytes`: two whole-number styles
  (`optimizer.js`, `installed-apps.js`) and three decimal styles
  (`estimate-preview.js`, `pass-digest.js`, `recycle-bin.js`). They now share
  `src/format-bytes.js` with `formatBytes` and `formatBytesWhole`. The rounding
  rules are unchanged, so every existing card and clipboard line keeps its
  text.

## Single-instance lock after a failed elevation

- Electron `app.requestSingleInstanceLock()` returns `false` when another copy
  already holds the lock. The app must quit in that case. The old code called
  `requestSingleInstanceLock()` again after a failed elevation and ignored the
  result, so the window could keep running without the lock.
  Source: https://www.electronjs.org/docs/latest/api/app#apprequestsingleinstancelockadditionaldata
- New helper `restoreSingleInstanceLock()` calls `app.quit()` when the lock
  does not come back. The `app:relaunch-admin` catch block uses it.
