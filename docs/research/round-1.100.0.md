# Round 1.100.0 research — Repo agent backoff, memory health and faster observation

What I looked at before improving the repo agent in this round. The web search
quota was back, so the notes mix the shared agent spec, the repo code, two
short web searches and the installed skills for code quality, testing and
releases.

## 1. What the round asks for

- Esteban's note (2026-12-29 20:28Z): the repo agents must work really well,
  and each round keeps improving them so they learn better and better and
  never sit idle. Each round adds at least one real new action or check,
  sharpens the rules, improves the learning and makes observation faster or
  more useful.
- The shared spec keeps the core contract fixed: `observe()`, `decide()`,
  `act()`, `learn()`, `run_cycle()`, `status()`, the Laplace prior, the
  two-failure block, the score formula `base * (0.25 + 0.75 * rate)` and the
  one-line report `agent: <last decision> · hit rate NN% (wins/tries) · N
  blocked`. It also says the agent should never sit idle: when nothing is
  broken it still observes and keeps the observation in memory, or picks a
  useful low-priority action such as docs freshness or memory health.
- Skills read and followed this round: `anti-slop-code` and `clean-code`
  (small focused functions, no dead code, match the surrounding style),
  `agent-memory` (memory that is earned and easy to inspect, no hidden
  state), `06-test` (tests check behavior, not implementation details),
  `03-release-tag` (bump, tag, release with notes) and `changelog-writing`
  (write for users, match the existing changelog pattern).

## 2. Sources from the web

- Retry and backoff practice: retries should not repeat at a fixed interval
  forever; exponential backoff spreads retries out so a broken call is tried
  less and less often, and a cap keeps the wait bounded
  (https://dilankam.medium.com/understanding-retries-exponential-backoffs-and-circuit-breakers-in-distributed-systems-4355db103505,
  https://designgurus.substack.com/p/a-beginners-guide-to-retry-circuit,
  https://dev.to/serifcolakel/go-retries-backoff-jitter-and-best-practices-1klf).
- Bandit learning with recency: sliding-window and discounted bandit
  algorithms react faster when the environment changes than a full-history
  average (https://proceedings.mlr.press/v306/braverman26a.html), and a
  discount plus sliding window is a common way to handle non-stationary
  rewards (https://pmc.ncbi.nlm.nih.gov/articles/PMC8004723/). This matches
  the last-five window added in 1.99.0 and supports keeping the kind rate,
  the recent rate and the context rate blended.

## 3. How the learning changed

- The memory file stays on schema version 1 with the same top-level keys
  (`version`, `stats`, `blocked`, `history`) and gains one optional key,
  `last_observation`. Old files without it load the same way, and files
  written by `learn()` alone still have only the four original keys.
- Cooldown backoff: the first block after two failures still waits 30
  minutes. Each failed retry now doubles the cooldown: 1 hour, 2 hours,
  4 hours, then 6 hours at most (`cooldownForFailures`). A success clears the
  block and the streak, so the next block starts again at 30 minutes.
- Every real cycle (a chosen action or an idle "nothing to do" cycle) saves
  a small summary of the observation: `timestamp`, `version`,
  `checks_total`, `checks_ok`, `failed` (check names), `tests` counts, `ci`
  state and the error count. The write is skipped when the summary is the
  same as the saved one, so a clean repo does not change the file on every
  run. Dry runs still write nothing.
- `status()` and `agent-cli.mjs status` show the saved observation line:
  `observed: <time> · N/M checks ok · failed: ...` or `all checks ok`.

## 4. New checks and action

- `docs_freshness`: the current version in `package.json` must have a
  non-empty `docs/research/round-<version>.md` note and a heading with
  `(<version>)` in `docs/VERIFY.md`. This is the docs freshness signal from
  the spec; the agent reports a gap but does not invent docs.
- `package_files`: checks that `main`, every `build.files` entry (directory
  globs are checked by their folder) and every `node <file>` script target
  in `package.json` exists on disk. A renamed script or a missing packaged
  file shows up before a release build.
- `memory_health`: flags stale blocks (cooldown ended more than a day ago)
  and records in `stats`, `blocked` or `history` for action kinds that are
  no longer known. The new `prune_memory` action removes those stale records
  safely, supports `--dry-run`, is idempotent and refuses to run on a broken
  memory file (the repair action handles that first). Its base priority is
  0.3, so it only runs when nothing more important is waiting.

## 5. Faster and more useful observation

- Every check in `observe()` now carries `duration_ms` and the observation
  carries the total `duration_ms`, so the slow check is easy to spot. On
  this PC the first observation took about 4.3 seconds and almost all of it
  was ESLint (4.2 seconds); the other checks took a few milliseconds each.
- A clean lint result is cached in `.agent/lint-cache.json` together with
  the newest source mtime and the file count. The next observation returns
  `eslint is clean (cached)` in about 8 ms when no lint source changed, and
  lints again when a file is edited, added or removed or after 24 hours. A
  failing lint run deletes the cache. The cache file is gitignored like the
  test cache.
- `newestMtime` now returns the file count too, which makes the cache check
  safe when a source file is deleted.

## 6. Real signals in this repo

- The committed `.agent/memory.json` started this round with 6 wins in 8
  tries from 1.99.0 (3 kinds: `sync_short_changelog` 1/1,
  `refresh_test_cache` 4/4, `refresh_renders` 1/3).
- In this round the changelog gained the 1.100.0 section first, then the
  agent ran for real on the repo: it chose `sync_short_changelog`, synced
  `renderer/app.js` with the three newest changelog lines, saved the
  observation and ended at 7 wins in 9 tries (78%).
- Under the Roblox and Rocket League rule the full unit suite, the Electron
  app, the browser tests and the 163 page renders were not run on this PC
  in this round; the agent unit tests (`test/repo-agent.test.js`) run
  headless and the full suite, the UI tests and the release build run in
  GitHub Actions on the pushed tag.
