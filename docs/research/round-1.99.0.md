# Round 1.99.0 research — Repo agent learning and checks

What I looked at before improving the repo agent in this round. The web search
quota was spent until 2026-12-30 00:00 UTC, so the notes come from the shared
agent spec, the repo code and known engineering practice for small rule-based
learning agents.

## 1. What the round asks for

- Esteban's note (2026-12-29 20:28Z): the repo agents must work really well,
  and each round keeps improving them so they learn better and better. Each
  round on a repo that already has the agent adds at least one real action or
  check, sharpens the rules and improves the learning. Examples named in the
  shared spec: context-aware success rates, a failure streak that resets on
  success, a recency-weighted rate, exploring a lower-ranked action while the
  top one is blocked, a cooldown before retrying a blocked action and per-kind
  confidence in `status`.
- The same spec also keeps the core contract fixed: `observe()`, `decide()`,
  `act()`, `learn()`, `run_cycle()`, `status()`, the Laplace prior, the
  two-failure block, the score formula `base * (0.25 + 0.75 * rate)` and the
  one-line report `agent: <last decision> · hit rate NN% (wins/tries) · N
  blocked`.
- Known practice behind the changes: a multi-armed bandit with a Beta(1, 1)
  prior is stable but slow to react after a long winning streak, so a short
  moving window is blended in. A hierarchical estimate that blends the kind
  rate with the exact context rate lets a working file or command rank above a
  broken one of the same kind. A fixed cooldown plus a small retry penalty is
  the simplest way to stop a broken action from looping while still letting it
  recover when the environment changes. Confidence from the number of tries
  (low under 3, medium under 8, high from 8) keeps the status honest about how
  much evidence the rate has.

## 2. How the learning changed

- The memory file stays on schema version 1 with the same top-level keys
  (`version`, `stats`, `blocked`, `history`), so the app panel, the CLI and the
  existing tests keep the same interface.
- Each `stats[kind]` entry now also stores `streak` (consecutive losses that
  reset to 0 on a win), `recent` (the last five outcomes) and `contexts` (the
  same counters for each kind and context pair).
- `rate(kind, context)` is the average of the Laplace rate and the recent
  window rate for the kind, blended with the same value for the exact context
  when that context has data. With five or fewer tries the recent window
  equals the full history, so the rate matches the original Laplace formula
  exactly; after that, recent outcomes move it faster. The exported
  `rateFor(stats, kind)` still returns the plain Laplace rate.
- A failure raises the kind streak and the context streak; a success resets
  both to 0 and clears any block for that pair. Two failures in a row for the
  same kind and context add a block with `until` set 30 minutes ahead.
- While a block is active, `run_cycle` skips it and runs the next candidate
  (`explored: true` in the report and CLI output). After the cooldown the
  action is eligible again with its score multiplied by 0.85, so a healthy
  lower-ranked action can still go first. A failed retry raises the failure
  count and starts a new cooldown; a successful retry clears the block.
- Old memory files without the new fields are upgraded on load from their
  saved `history`: the recent window, the trailing failure streak and the
  per-context counts are rebuilt, and old blocks without `until` use `since`
  plus the 30 minute cooldown.
- `status()` and `agent-cli.mjs status` now show the confidence, streak and
  recent rate for every kind, one line per context and the retry time for
  every block.

## 3. New checks and action

- `readme_links`: parses every markdown link in `README.md`, skips external
  links and anchors, strips the anchor and query from local targets and checks
  that the file or folder exists. The real README has 5 local links and all
  resolve. A broken link is reported in the observation; the agent does not
  invent missing files.
- `icon_assets`: checks that `assets/icon.png` has the PNG signature, that
  `assets/icon.ico` has the ICO header, and that both files are not older than
  `scripts/make-icon.js` (60 s tolerance, the same rule as the renders check).
- `rebuild_icon`: runs `node scripts/make-icon.js` hidden (`windowsHide` and
  `ELECTRON_RUN_AS_NODE` inside Electron), then re-checks the files. The icon
  script is pure Node (zlib PNG and ICO writer), so it takes a moment and
  never opens a window. The action reports `changed: false` when the bytes
  already match, so running it twice is idempotent.
- `observe` now adds a failed CI run to `errors` (`ci: <workflow> failed`), so
  the error list is more useful without an extra network call.

## 4. Real signals in this repo

- Unit tests run with `node --test --test-reporter=tap` over the same file
  list as `scripts/run-tests.mjs`; the result is cached in
  `.agent/test-cache.json` (gitignored) and the cache is stale when a source
  file changes or after 24 hours.
- Renders live in `docs/renders` and are compared against `renderer/` and
  `tools/render-pages.js`; a change to `renderer/app.js` makes them stale
  until the agent runs `refresh_renders`. The check now reads the oldest
  render instead of only the newest one, so a partial rebuild stays stale and
  is finished on the next cycle.
- ESLint runs with a cache in the OS temp folder; the second run takes about a
  second. The English gate and the README truth check read the repo directly
  without launching Electron.
- The committed `.agent/memory.json` starts this round with 2 wins in 2 tries
  from 1.98.0. The real cycles in this round refresh the test cache and the
  renders. The first render try hit the old 15 minute timeout and the second
  found nine old renders that the script no longer writes; that pair blocked
  the action for 30 minutes. The nine orphans were removed, the timeout was
  raised to 45 minutes, and the retry after the cooldown rebuilt all 163
  renders, cleared the block and ended at 6 wins in 8 tries (75%).
