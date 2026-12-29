# Round 1.98.0 research — Repo agent

What I looked at before building this round, and what came out of it. The web
search quota was spent until 2026-12-30 00:00 UTC, so the notes come from the
shared agent spec, the repo code and known engineering practice for simple
rule-based learning agents.

## 1. What the agent has to be

- Esteban's brief (2026-12-29 19:26Z and 19:28Z): every repo gets one
  autonomous agent with the same pattern as the ezur-bot research agent:
  OBSERVE, DECIDE with rules, ACT (fix, update, bump), LEARN from memory.
  No LLM, not a chatbot. The same interface in every repo: an agent module
  plus one line in the panel and the README.
- The shared spec `agent_spec.md` fixes the contract: `observe()`, `decide()`,
  `act()`, `learn()`, `run_cycle()`, `status()`; memory schema version 1 with
  `stats`, `blocked` and `history`; the score formula
  `score = base * (0.25 + 0.75 * rate(kind))`; the Laplace prior
  `rate(kind) = (wins + 1) / (wins + losses + 2)` that starts at 0.5; the
  blocked rule after two failures for the same kind and context; and the
  one-line report `agent: <chosen title or "nothing to do"> · hit rate NN%
  (wins/tries) · N blocked`.
- Known practice behind the formula: a Beta(1, 1) prior (Laplace smoothing)
  is the standard way to avoid a cold-start bias in a multi-armed bandit or a
  rule ranker. With one win and no loss the rate moves to 2/3, with one loss
  to 1/3, so a good rule climbs and a broken rule falls without ever reaching
  zero or one. Blocking a rule after two failures in a row is the simplest
  guard against loops on a broken action; a later success clears the block.

## 2. Real signals in this repo

- Version lives in several places: `package.json`, `package-lock.json`
  (`version` and `packages[""].version`), `README.md` (current build, release
  tag link, setup and portable artifact names), `CHANGELOG.md` (newest
  heading) and the short changelog in `renderer/app.js` that the update
  popover shows. `test/readme.test.js`, `test/release-version.test.js` and
  `test/changelog.test.js` already enforce the same rules; the agent reads
  the same facts without launching Electron.
- English copy: `tools/check-english.js` reads README, CHANGELOG, PRIVACY,
  SECURITY, `docs/*.md`, the workflows, `tools/*.js` and the test titles and
  comments. The agent calls its exported `check(root)` directly: about 0.3 s
  for 215 files.
- README truth: `tools/check-readme.js` runs the Electron `--help` and
  `--version` flags. For a cheap cycle the agent parses the help block in
  `main.js` and compares the flags, the npm scripts, the `%APPDATA%` folder
  and `SHA256SUMS.txt` against the README and `package.json`.
- ESLint: `npm run lint` runs ESLint 9 over 337 files and takes about 12 s on
  Windows. The agent runs the same CLI with `--format json` and a cache file
  in the OS temp folder (not the repo, so a dry run writes nothing in the
  checkout). The second run takes about 0.8 s.
- Tests: `npm test` runs 860 unit tests and takes about 60 s. The agent keeps
  the last result in `.agent/test-cache.json` (gitignored) and reads it in
  observe. The cache is stale when a source or test file is newer than the
  cache or when it is older than 24 hours; the `refresh_test_cache` action
  runs `node --test --test-reporter=tap` over the same file list as
  `scripts/run-tests.mjs` and parses the TAP summary.
- Renders: `tools/render-pages.js` writes 169 PNG files in `docs/renders`.
  The freshness check compares the newest render with the newest file in
  `renderer/` and `tools/render-pages.js` with a 60 s tolerance, because a
  fresh git checkout writes all files within a few seconds. The
  `refresh_renders` action runs the render script hidden and passes
  `CHROMIUM_PATH` when the default Playwright browser is not installed.
- Memory: `.agent/memory.json` is committed. A broken file (bad JSON or bad
  shape) fails the `memory_valid` check and the `repair_memory_file` action
  archives it to `.agent/memory.archive-<timestamp>.json` and starts fresh.
- CI: the workflow files are listed from `.github/workflows`. When `gh` is on
  the path and the package names a GitHub repository, `gh run list --limit 1`
  reads the last run (about 1 s); otherwise the state is `unknown`.

## 3. Actions and what they change

- `sync_version_consistency` (context `package-lock.json` or `README.md`):
  writes the `package.json` version into the lock file or the README current
  build line, release link and setup and portable artifact names. The
  `CHANGELOG.md` mismatch is reported but has no auto action: the agent does
  not invent release notes.
- `sync_short_changelog`: rebuilds `CURRENT_CHANGELOG` in `renderer/app.js`
  from the newest CHANGELOG bullets with the same normalization that
  `test/changelog.test.js` uses.
- `fix_lint_issues`: runs ESLint with `--fix`; ok only when no errors remain.
- `repair_memory_file`: archives a broken memory file and writes a fresh one.
- `refresh_test_cache`: runs the unit suite hidden, saves the counts and the
  failed test names, and returns ok only when every test passes.
- `refresh_renders`: runs the headless render script hidden; ok when the
  renders are fresh afterwards.
- Every action is idempotent: a second run returns `changed: false` and the
  same state. A dry run computes the result without writing files or memory.

## 4. App panel and CLI

- `src/agent.js` is CommonJS with no Electron import, so the main process and
  the CLI share it. `main.js` exposes `agent:status` (reads the memory
  summary) and `agent:run` (requires `{ run: true }` and runs
  `tools/agent-cli.mjs run --json` as a hidden child process with
  `ELECTRON_RUN_AS_NODE=1`, so the window stays responsive). The packaged app
  ships `.agent/memory.json` and refuses to run the cycle, because the asar
  is read-only and has no checkout.
- The renderer row in PC health uses the app's ink and rose tokens, so the
  light theme works from the same CSS. The line is monospace and wraps on
  narrow windows; the dot blinks only while a cycle is running and respects
  reduced motion.
- The CLI commands are `run [--dry-run] [--json]`, `status [--json]` and
  `reset-memory`, plus `--root <folder>` for tests. The app binary also
  answers `--agent-run`, `--agent-status`, `--dry-run` and `--json` before
  any window opens.

## 5. Tests and what they prove

- `test/repo-agent.test.js` builds small temp checkouts and a temp copy of
  this repo. It proves the 0.5 start rate and the score formula, that
  successes raise the rate and change the chosen action, that two failures
  for the same kind and context block the action and let the next candidate
  run, that a success clears the block, that memory survives a reload, that
  a dry run writes nothing and leaves memory unchanged, that history is
  capped at 200, that version sync, short changelog sync, lint fix, memory
  repair and reset-memory work and are idempotent, that the CLI prints the
  same line and JSON, and that a real cycle on a copy of this repo writes
  `.agent/memory.json`.
- `test/round117.browser.test.js` drives the real page with a stubbed bridge
  at 1920, 1440 and 390 px: idle line, saved memory line, blocked warning,
  the run button, the error path, the light theme colors and the layout
  inside the PC health card.
- `tools/render-pages.js` adds `docs/renders/ezuryseth-agent-1980-*.png` at
  three widths from the real row.
