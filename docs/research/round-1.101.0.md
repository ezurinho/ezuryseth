# Round 1.101.0 research — Repo agent asset checks, scaled retry penalty and CI cache

What I looked at before improving the repo agent in this round. The notes mix
the shared agent spec, the repo code, two short web searches and the installed
skills for code quality, testing and releases.

## 1. What the round asks for

- Esteban's note (2026-12-29 20:28Z) and the shared spec's "Every round after
  the first" section: each round adds at least one real new action or check,
  sharpens the rules, improves the learning and makes observation faster or
  more useful, then runs the agent for real on the repo and tests it.
- The core contract stays the same: `observe()`, `decide()`, `act()`,
  `learn()`, `run_cycle()`, `status()`, the Laplace prior, the two-failure
  block, `score = base * (0.25 + 0.75 * rate)` and the one-line report
  `agent: <last decision> · hit rate NN% (wins/tries) · N blocked`.
- Skills read and followed: `anti-slop-code` and `clean-code` (small focused
  functions, match the surrounding style), `06-test` (behavior tests, not
  implementation details), `agent-memory` (visible, earned state),
  `03-release-tag` (bump, tag, release notes) and `changelog-writing` (write
  for users, match the existing changelog shape).

## 2. Sources from the web

- Retry and backoff practice: an action that keeps failing should be tried
  less often and with a smaller chance of winning the next decision than a
  healthy one; exponential backoff and a cap keep retries bounded
  (https://dilankam.medium.com/understanding-retries-exponential-backoffs-and-circuit-breakers-in-distributed-systems-4355db103505,
  https://dev.to/serifcolakel/go-retries-backoff-jitter-and-best-practices-1klf).
- Confidence and evidence: a rate based on few tries is not trustworthy, and
  a recent failure streak is evidence that the rate is stale right now
  (https://proceedings.mlr.press/v306/braverman26a.html,
  https://pmc.ncbi.nlm.nih.gov/articles/PMC8004723/). This supports dropping
  the confidence level while a failure streak is active and keeping the
  last-five window.
- Observation cost: caching a slow external check (the CI lookup) for a short
  time is the same idea as the lint cache from 1.100.0 — reuse a recent result
  until the inputs or the short time window change.

## 3. New checks

- `renderer_assets`: reads `renderer/index.html`, takes every local
  `<script src>` and `<link href>`, strips the query and anchor, and checks
  that the file exists in `renderer/`. Remote URLs, protocol-relative URLs and
  anchors are skipped and duplicates are counted once. The real app has 38
  local script and style files and all resolve. A missing page script or
  stylesheet would break the window, so this is a real app-integrity check.
- `workflow_targets`: reads `.github/workflows/*.yml`, finds every
  `npm run <script>` and every `node <file>` / `python3 <file>` command, and
  checks the script name in `package.json` or the file on disk. The real repo
  has 11 distinct workflow commands and all point to real scripts and files.
  A renamed npm script or tool file would break CI before the next push.

Both checks are report-only, like `english`, `readme_truth` and
`readme_links`: the agent reports the gap honestly and does not invent a
missing file or script.

## 4. Sharper rules and learning

- Failure-scaled retry penalty: after a block cools down, the candidate comes
  back with a score multiplied by `retryPenaltyFor(failures)`, which is
  `0.85 ** (failures - 1)` with a floor of 0.4: 0.85 at two failures (same as
  before), 0.7225 at three, 0.6141 at four, 0.522 at five, 0.4437 at six and
  0.4 from seven failures on. Combined with the doubling cooldown from
  1.100.0, an action that keeps failing falls further behind healthy actions,
  while a first retry after two failures keeps the old small penalty. The
  candidate carries `retry_penalty` and the CLI prints it on a retry.
- Streak-aware confidence: `confidenceFor(tries, streak)` returns `low` while
  the failure streak is two or more, even when the kind has many tries; a
  success resets the streak and the confidence returns to the tries-based
  level. `status` and the CLI already print confidence and streak, so the
  number is now honest about a kind that is failing right now.

## 5. Faster observation

- CI result cache: when `gh` returns the last workflow run, the result is
  saved in `.agent/ci-cache.json` with the repo slug and a timestamp. The next
  observation within two minutes (`CI_CACHE_TTL_MS`) returns the cached state
  and detail with `(cached)` and does not spawn `gh`, which saves about one to
  four seconds per observation when `gh` is installed. A different slug or an
  older timestamp runs `gh` again. The file is gitignored like the lint and
  test caches, and `--ci` is still skipped with `ci: false`.
- Observation now runs 15 checks; on this repo the new checks take a few
  milliseconds each and the cached lint check takes about 8 ms.

## 6. Real signals in this repo

- The committed `.agent/memory.json` started this round with 7 wins in 9
  tries from 1.100.0 (3 kinds: `sync_short_changelog` 2/2,
  `refresh_test_cache` 4/4, `refresh_renders` 1/3).
- In this round the changelog gained the 1.101.0 section first, then the
  agent ran for real on the repo: it chose `sync_short_changelog`, synced
  `renderer/app.js` with the three newest changelog lines, saved the
  observation and ended at 8 wins in 10 tries (80%).
- The 163 page renders were not rebuilt in this round, so locally the
  `renders_fresh` check reports that the renders are older than
  `renderer/app.js`; a fresh clone gives every file the same checkout time.
  The full unit suite, the UI tests and the release build run in GitHub
  Actions on the pushed commit and tag.
