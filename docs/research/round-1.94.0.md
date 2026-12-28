# Round 1.94.0 research — path card

What I looked at on the web before building this round, and what came out of it.

## 1. How Windows stores and builds the PATH

- Microsoft Learn, "Windows registry information for advanced users" —
  https://learn.microsoft.com/en-us/troubleshoot/windows-server/performance/windows-registry-advanced-users
  `REG_EXPAND_SZ` is an expandable string value: the variables inside it are
  resolved when a program or service reads the value. The PATH entries can
  hold `%SystemRoot%`, `%USERPROFILE%` and other variables, so a check that
  only looks at the raw text would call `%SystemRoot%\system32` a missing
  folder.
- Microsoft Q&A, "Using REG to add a variable to User variable Path" —
  https://learn.microsoft.com/en-us/answers/questions/925013/using-reg-to-add-a-variable-to-user-variable-path
  The user PATH lives in `HKCU\Environment` as `Path` (`REG_EXPAND_SZ`); the
  machine PATH lives in
  `HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment` as
  `Path`. `reg query <key> /v Path` reads both without admin rights.
- What shipped: `src/path-check.js` runs two hidden `reg query` calls in
  parallel (`USER_PATH_KEY`, `MACHINE_PATH_KEY`), reads the value with the
  shared `parseRegValue` helper, expands `%VAR%` names against the current
  environment (case-insensitive, unknown names stay as they are) and splits
  the entries on `;`. A missing user PATH (the key has no `Path` value) is
  read as zero user entries; only when both queries fail does the check
  throw `Windows did not return the PATH values.`

## 2. What goes wrong in a real PATH

- Stack Overflow, "What is the reason for X is not recognized as an internal
  or external command" —
  https://stackoverflow.com/questions/41454769/what-is-the-reason-for-x-is-not-recognized-as-an-internal-or-external-command
  Installers that edit PATH without checking first grow the value until it
  reaches the length limits. The system PATH is cut at 4,095 characters
  before and after variable expansion, and a user PATH longer than 4,095
  characters is ignored completely. The merged PATH that `cmd.exe` and
  Explorer build is limited to about 2,047 characters on older shells.
- Stack Overflow, "Duplicates in windows environment path" —
  https://stackoverflow.com/questions/39367459/duplicates-in-windows-environment-path
  Duplicates inside one scope are safe to remove; they only make every
  lookup search the same folder twice. The usual cause is an installer that
  appends a folder that is already there.
- "Straight and Narrow Code For Safe Windows Path Updates" —
  https://missionimpossiblecode.io/straight-and-narrow-code-for-safe-windows-path-updates
  A path added with and without a trailing slash is the same folder, and
  reading the merged, expanded PATH and writing it back moves user folders
  into the machine PATH. The check compares entries without the trailing
  slash and without case, and never writes anything back.
- DevCentr, "Windows PATH truncation in AI harnesses" —
  https://docs.devcentr.org/general-knowledge/reference/windows-path-truncation/
  Explorer and the legacy shell rebuild cut the merged PATH around 2,047
  characters and silently drop entries after that.
- What shipped: `buildPathReport` lists missing folders (the expanded folder
  does not exist), duplicates (same key across both scopes, shown as
  `C:\Tools\bin (2×)`), quoted entries (`"C:\Program Files\App"` — the quotes
  become part of the folder name for some tools), relative entries (`bin`,
  `.\tools`), unknown variables (`%NOPE%\x`) and the path length against the
  2,047 soft limit and the 4,095 hard limit. The summary reads like
  `6 user entries · 5 machine entries · 2 missing · 1 duplicate · 1 quoted · 1 relative · 1 unknown variable.`
  or `2 user entries · 3 machine entries · all folders found.` and the four
  tiles show the user entries, the machine entries, the missing folders and
  the duplicates. Nothing is written, no admin rights are needed and no
  window is shown.

## 3. Card and tests

- The card follows the services card from 1.93.0: `#pathCard` sits under
  `#servicesCard` in PC health, with `#pathLoad` (`check path` / `check
  again`), `#pathCopy` (`copy summary`), the four tiles `#pathUser`,
  `#pathMachine`, `#pathMissing`, `#pathDuplicates`, the list `#pathList`
  and the note `#pathNote`. `renderer/path.js` paints the report and copies
  `Ezuryseth path` plus the summary, the detail line and one line per row.
- `test/path-check.test.js` covers the variable expansion, the split, quote,
  absolute and key helpers, the real PC shape, a clean PC shape, the singular
  and empty cases, the 2,047 and 4,095 limits, the four-item list cap, the
  copy text, the two runner calls, the missing user key, the failing and
  non-Windows paths.
- `test/round113.browser.test.js` drives the real page with a stubbed bridge
  at 1920, 1440 and 390 px: idle state, the warn shape, the clean shape, the
  long path, the error path, the copy button, the card order and the layout
  inside the PC health card.
