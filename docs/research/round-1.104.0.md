# Round 1.104.0 research — Repo agent dependency lock, README history, checkout tokens and a time-aware recent window

What I looked at before improving the repo agent in this round. The notes mix
the shared agent spec, the repo code, a few short web searches and the
installed skills for code quality, testing and releases.

## 1. What the round asks for

- Esteban's note and the shared spec's "Every round after the first" section:
  each round adds at least one real new action or check, sharpens the rules,
  improves the learning and makes observation faster or more useful, then runs
  the agent for real on the repo and tests it.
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

- `npm ci` installs from the lock file only and fails when `package.json` and
  `package-lock.json` disagree, so a declared dependency that is missing from
  the lock is a real break waiting for the next CI run
  (https://docs.npmjs.com/cli/v11/commands/npm-ci,
  https://docs.npmjs.com/cli/v11/configuring-npm/package-lock-json).
- GitHub Actions security hardening: a checkout keeps the repository token in
  the git config by default; a workflow that does not push should set
  `persist-credentials: false` so later steps cannot use the token
  (https://docs.github.com/en/actions/security-guides/security-hardening-for-github-actions).
  The repo already enforces this in `tools/check_workflow_hygiene.py`; the
  agent check now mirrors that rule in plain Node.
- Release notes truth: a version named in the README history that has no
  changelog section is a broken promise to the reader; checking it is the
  same "docs that lie" idea as the README truth check
  (https://keepachangelog.com/en/1.1.0/,
  https://semver.org/).
- Time-aware recency: a moving window that also expires old outcomes reacts
  to fresh failures instead of letting wins from weeks ago dominate the
  recent estimate (https://en.wikipedia.org/wiki/Moving_average,
  https://en.wikipedia.org/wiki/Exponential_smoothing).

## 3. New checks and sharper check

- `deps_locked`: every dependency in `package.json` (`dependencies` and
  `devDependencies`) must exist in `package-lock.json` under
  `packages["node_modules/<name>"]`. The real repo has 9 declared
  dependencies and all are locked.
- `readme_history`: every `X.Y.Z` version named in `README.md` must exist as a
  `## X.Y.Z` heading in `CHANGELOG.md`. The real repo names 42 versions and
  all match.
- `workflow_hygiene` now also checks the checkout token rule: in a workflow
  that does not push (`git push`, `gh release create`, `gh release upload`,
  `npm publish`, `git tag`), every `actions/checkout` step must set
  `persist-credentials:` within its next lines. The real repo has 5 checkouts
  and all drop the token.

Observation now runs 20 checks.

## 4. Better learning

- Time-aware recent window: each kind and context keeps `recent_at`, one ISO
  timestamp per entry in `recent`. `recentRateFor(entry, nowMs)` drops
  outcomes older than seven days (`RECENT_WINDOW_MS`), and the recency-aware
  confidence counts only the fresh outcomes. A kind with five wins from ten
  days ago and one fresh loss now shows a recent rate of 1/3 instead of 5/7.
  The Laplace prior still counts every outcome, so long-run experience is
  kept. Old memory files and manual entries without `recent_at` keep counting
  every saved outcome, so nothing breaks on load.
- `decide` and `status` pass their `now` into the rate and the summary, so a
  caller can ask what the memory looked like at another time.

## 5. Real signals in this repo

- The committed `.agent/memory.json` started this round with 10 wins in 12
  tries from 1.103.0 (3 kinds: `sync_short_changelog` 5/5 with avg_ms 2,
  `refresh_test_cache` 4/4, `refresh_renders` 1/3).
- In this round the changelog gained the 1.104.0 section first, then the
  agent ran for real on the repo: it chose `sync_short_changelog`, synced
  `renderer/app.js` with the three newest changelog lines, saved the
  observation and the action time, and ended at 11 wins in 13 tries (85%).
- The 163 page renders were not rebuilt in this round, so locally the
  `renders_fresh` check reports that the renders are older than
  `renderer/app.js`; a fresh clone gives every file the same checkout time.
  The full unit suite, the UI tests and the release build run in GitHub
  Actions on the pushed commit and tag.
