# Round 1.103.0 research — Repo agent workflow timeouts, changelog sort action and recency-aware confidence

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

- GitHub Actions job timeouts: a job without `timeout-minutes` can hang for
  the default six hours, so every job should set a limit
  (https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions#jobsjob_idtimeout-minutes,
  https://docs.github.com/en/actions/security-guides/security-hardening-for-github-actions).
  The repo already enforces this in `tools/check_workflow_hygiene.py`; the
  new agent check applies the same rule locally in plain Node.
- Documentation truth: a README command that names a file that does not
  exist sends readers to a dead end; checking the named files is the same
  "docs that lie" idea as the README truth check
  (https://diataxis.fr/how-to-guides/,
  https://keepachangelog.com/en/1.1.0/).
- Recency-aware estimates: a long record of wins should not hide a recent
  cluster of failures; looking at the last few outcomes as well as the
  current streak is the same idea as the recent window in the rate
  (https://en.wikipedia.org/wiki/Moving_average,
  https://en.wikipedia.org/wiki/Exponential_smoothing).
- Sorting instead of inventing: when a list is only out of order, a stable
  sort of whole items is a safe, idempotent repair; duplicates or unknown
  items need a human (https://en.wikipedia.org/wiki/Sorting,
  https://semver.org/).

## 3. New check

- `workflow_hygiene`: reads `.github/workflows/*.yml`, splits each file into
  jobs by indentation like `tools/check_workflow_hygiene.py`, and checks that
  every job sets `timeout-minutes` to a positive number. The real repo has 6
  jobs across 3 workflows and all set a timeout.
- `readme_truth` now also checks that every `node <file>` command named in
  `README.md` points to a file that exists. The real README names
  `tools/agent-cli.mjs`, which exists.

Observation now runs 18 checks.

## 4. New action and sharper rules

- `sort_changelog_sections`: a new safe action that reorders whole
  `CHANGELOG.md` sections into descending semver order. It keeps the preamble
  (for example `# Changelog`), moves complete sections with their text
  unchanged, is idempotent (a sorted file returns `changed: false`), and
  refuses with an honest detail when a version appears twice or when a `## `
  section is not a version heading. The decision rule only proposes it when
  `changelog_order` reports an out-of-order version and no duplicate, so
  duplicates stay a manual fix instead of a failing action.
- Recency-aware confidence: `confidenceFor(tries, streak, recent)` now returns
  `low` when the failure streak is two or more or when three of the last five
  tries failed. A kind with many wins but a recent cluster of failures no
  longer shows high confidence; `status` and the CLI show the same number.

## 5. Learning and observation

- The memory schema stays on version 1. Kinds and contexts still keep
  `avg_ms`, and each history record keeps `duration_ms`.
- `status` prints the average action time, the streak, the recent rate and
  the context lines. On the real repo, the cached English check takes about
  11 ms and the full observation about 77 ms with the lint cache warm.

## 6. Real signals in this repo

- The committed `.agent/memory.json` started this round with 9 wins in 11
  tries from 1.102.0 (3 kinds: `sync_short_changelog` 4/4 with avg_ms 2,
  `refresh_test_cache` 4/4, `refresh_renders` 1/3).
- In this round the changelog gained the 1.103.0 section first, then the
  agent ran for real on the repo: it chose `sync_short_changelog`, synced
  `renderer/app.js` with the three newest changelog lines, saved the
  observation and the action time, and ended at 10 wins in 12 tries (83%).
- The 163 page renders were not rebuilt in this round, so locally the
  `renders_fresh` check reports that the renders are older than
  `renderer/app.js`; a fresh clone gives every file the same checkout time.
  The full unit suite, the UI tests and the release build run in GitHub
  Actions on the pushed commit and tag.
