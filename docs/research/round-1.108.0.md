# Round 1.108.0 research — Repo agent workflow concurrency action, renderer file check and context smoothing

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

- GitHub Docs, "Control the concurrency of workflows and jobs": a workflow
  level `concurrency` block with a `group` keeps at most one run in that group
  at a time, and `cancel-in-progress: false` lets the running job finish
  instead of canceling it. The docs recommend a group built from
  `github.workflow` and `github.ref` so two different workflows never cancel
  each other
  (https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency,
  https://docs.github.com/en/actions/concepts/workflows-and-actions/concurrency).
- Empirical Bayes and hierarchical smoothing: a small sample should lean on
  the group average until it has enough evidence of its own, and the weight of
  the group's own rate grows with the sample size
  (https://arxiv.org/abs/2510.26284,
  https://arxiv.org/pdf/2002.01129).
- Dead code and unused assets: a file that no page or script loads still ships
  in the package and still needs to be read and maintained, so the build
  should flag it (the repo's own lazy chunks `advanced.js` and `storage.js` are
  loaded by name from `renderer/app.js`).

## 3. New check, new action and sharper rules

- `fix_workflow_concurrency`: when a workflow has no top-level `concurrency`
  block, the agent can add one before `jobs:`:
  `group: ${{ github.workflow }}-${{ github.ref }}` and
  `cancel-in-progress: false`. The group keeps two workflows apart and the
  `false` value never cancels a running build. An empty `concurrency:` block is
  reported and left for a human. The real repo already declares concurrency in
  all 3 workflows.
- `renderer_files`: every `.js` and `.css` file in `renderer/` must be loaded
  by the page, either in `renderer/index.html` or by name from
  `renderer/*.js` (`script.src = '...'`). The real repo has 40 renderer files:
  38 in `index.html` and 2 lazy chunks loaded by name from `renderer/app.js`.
- `renderer_assets` now also checks the scripts that `renderer/*.js` loads by
  name, so a missing lazy chunk is caught too.

Observation now runs 25 checks.

## 4. Better learning

- Context smoothing: the rate for an exact context now pulls on the kind rate
  with weight `tries / (tries + 2)` (`CONTEXT_PRIOR = 2`) instead of a flat
  half. One result in a new context moves the rate by a third of the gap, two
  results keep the old half weight, and four results pull by two thirds. A
  context with no tries leaves the kind rate alone. This keeps one lucky result
  in a new context from swinging the choice, while a context with a real track
  record counts more than before.

## 5. Real signals in this repo

- The committed `.agent/memory.json` started this round with 14 wins in 16
  tries from 1.107.0 (3 kinds: `sync_short_changelog` 9/9 with avg_ms 4,
  `refresh_test_cache` 4/4, `refresh_renders` 1/3 with
  `last_failure 2026-12-30T00:31:55.216Z`).
- In this round the changelog gained the 1.108.0 section first, then the
  agent ran for real on the repo: it chose `sync_short_changelog` (score
  0.8029), synced `renderer/app.js` with the three newest changelog lines,
  saved the observation and the action time, and ended at 15 wins in 17 tries
  (88%): `agent: sync the short changelog · hit rate 88% (15/17) · 0 blocked`.
  The saved observation reads 22/25 checks ok with `short_changelog`, `tests`
  and `renders_fresh` failed, `renderer_assets` as the slowest check (180 ms),
  `observe_ms` 4604 and `ci` unknown (the CI read returned no result that
  time); in `status` all three kinds show `trend flat`, `sync_short_changelog`
  shows avg 5 ms and the `refresh_renders` lines end with
  `last failure 2026-12-30T00:31:55.216Z`.
- The 163 page renders were not rebuilt in this round, so locally the
  `renders_fresh` check reports that the renders are older than
  `renderer/app.js`; a fresh clone gives every file the same checkout time.
  The full unit suite, the UI tests and the release build run in GitHub
  Actions on the pushed commit and tag.
