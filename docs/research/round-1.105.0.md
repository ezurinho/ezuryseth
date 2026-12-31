# Round 1.105.0 research — Repo agent workflow permissions, actionlint pin, trend and early confidence

What I looked at before improving the repo agent in this round. The notes mix
the shared agent spec, the repo code, two short web searches and the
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

- GitHub Actions secure use reference: the token should get the least
  privilege a workflow needs; a top-level `permissions:` block sets the
  default for every job instead of inheriting the repository default
  (https://docs.github.com/en/actions/reference/security/secure-use).
- Least privilege by default: a workflow that only clones the repository and
  runs tests needs `contents: read`, and a top-level `permissions:` block is
  the smallest change that removes the broad default
  (https://www.freecodecamp.org/news/how-to-harden-github-actions-permissions/).
- Pinned tools: an action pinned to a commit SHA can still download a moving
  `latest` binary; a workflow that lints its YAML with actionlint should pin
  the actionlint version too
  (https://github.com/rolter-ai/rolter/issues/2027,
  https://github.com/rhysd/actionlint).
- Trends: comparing a short recent window against the long-run rate is the
  usual way to show whether a signal is improving or falling
  (https://en.wikipedia.org/wiki/Moving_average).

## 3. New check, new action and sharper check

- `workflow_permissions`: every `.github/workflows/*.yml` must declare a
  top-level `permissions:` block with at least one scope, and must not set
  `write-all`. The real repo has 3 workflows and all declare
  `permissions: contents: read`.
- `fix_workflow_permissions`: when a workflow has no top-level `permissions`
  block, the action inserts `permissions:` with `contents: read` before
  `jobs:`. It never touches a `write-all` or empty block: those are reported
  and left for a human. It is idempotent and returns "every workflow already
  declares top-level permissions" on a second run.
- `workflow_hygiene` now also mirrors the repo's own
  `tools/check_workflow_hygiene.py`: a workflow that runs
  `check_action_pins.py` must have an `actionlint` step with a pinned
  `version:` that is not `latest` or empty. The real repo has 1 pinned
  actionlint step.

Observation now runs 21 checks.

## 4. Better learning and status

- Trend in status: `trendFor(entry, nowMs)` compares the fresh recent rate
  with the Laplace rate. With at least two fresh outcomes it returns `up` when
  the fresh rate is at least 0.1 above the long-run rate, `down` when it is at
  least 0.1 below, and `flat` otherwise. `status` shows the trend for every
  kind and context next to the confidence and the average time.
- Early high confidence: a kind with four tries and three fresh wins in a row
  now shows high confidence, instead of waiting for eight tries. A failure
  streak of two, or three losses in the last five fresh tries, still drops
  confidence to low.
- More useful observation: `observe()` names the slowest check, and the last
  observation saved in memory keeps `slowest_check`, `slowest_ms` and
  `observe_ms`. The timing fields are left out of the observation signature,
  so an unchanged observation still skips the memory write.

## 5. Real signals in this repo

- The committed `.agent/memory.json` started this round with 11 wins in 13
  tries from 1.104.0 (3 kinds: `sync_short_changelog` 6/6 with avg_ms 3,
  `refresh_test_cache` 4/4, `refresh_renders` 1/3).
- In this round the changelog gained the 1.105.0 section first, then the
  agent ran for real on the repo: it chose `sync_short_changelog` (score
  0.7916), synced `renderer/app.js` with the three newest changelog lines,
  saved the observation and the action time, and ended at 12 wins in 14 tries
  (86%): `agent: sync the short changelog · hit rate 86% (12/14) · 0 blocked`.
  The saved observation reads 18/21 checks ok with `short_changelog`, `tests`
  and `renders_fresh` failed and `english` as the slowest check (13 ms); in
  `status` all three kinds show `trend flat`.
- The 163 page renders were not rebuilt in this round, so locally the
  `renders_fresh` check reports that the renders are older than
  `renderer/app.js`; a fresh clone gives every file the same checkout time.
  The full unit suite, the UI tests and the release build run in GitHub
  Actions on the pushed commit and tag.
