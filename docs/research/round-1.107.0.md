# Round 1.107.0 research — Repo agent workflow concurrency check, pull_request_target rule, icon size rule and last failure time

What I looked at before improving the repo agent in this round. The notes mix
the shared agent spec, the repo code, three short web searches and the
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

- GitHub Docs, "Control the concurrency of workflows and jobs": without
  `concurrency`, GitHub Actions lets several runs of the same workflow run at
  the same time; a workflow-level `concurrency` block with a `group` keeps at
  most one run in that group, and `cancel-in-progress` decides whether the
  older run is canceled
  (https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency,
  https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax).
- GitHub Docs, "Securely using pull_request_target": workflows triggered by
  `pull_request_target` run with the base repository's `GITHUB_TOKEN` and
  access to repository and organization secrets, so they need a careful human
  review (https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target).
  GitHub also started blocking `pull_request_target` by default in affected
  public repositories on December 2, 2026
  (https://blog.github.com/changelog/2026-12-02-github-actions-will-block-pull-request-target-by-default-in-affected-public-repo/).
- PNG specification, IHDR chunk: right after the 8-byte signature comes the
  4-byte chunk length, the 4-byte type `IHDR`, then a 4-byte width and a
  4-byte height, so the size of a PNG sits at bytes 16 and 20 of the file
  (https://www.w3.org/TR/REC-png-961001,
  https://www.libpng.org/pub/png/spec/1.2/PNG-Chunks.html).
- Remembering the last failure time: keeping the time of the last failed try
  next to the streak and the recent window makes the status line show when a
  kind or context last went wrong without reading the whole history
  (https://en.wikipedia.org/wiki/Moving_average).

## 3. New checks and sharper rules

- `workflow_concurrency`: every workflow file in `.github/workflows` must
  declare a top-level `concurrency:` block with at least one setting such as
  `group:`. A missing block or an empty block is reported. The real repo has 3
  workflow files and all declare concurrency. The check is report-only, so no
  candidate is proposed and the existing workflow actions keep their order.
- `workflow_permissions` now also flags a workflow that uses the
  `pull_request_target` trigger and leaves it for a human. The
  `fix_workflow_permissions` action never patches such a workflow, even when
  its top-level permissions block is also missing.
- `icon_assets` now reads the PNG header: the file must have an IHDR chunk and
  a square size of at least 256x256 (the real `assets/icon.png` is 256x256).
  The ok line now names the size: `assets/icon.png (256x256) and
  assets/icon.ico match scripts/make-icon.js`.

Observation now runs 24 checks.

## 4. Better learning and status

- Every kind and every context now saves `last_failure`, the timestamp of its
  last failed try. A later success keeps it, a later failure moves it, and a
  memory file without the field fills it from the saved history on load (the
  newest failed record for that kind or context). The memory schema stays on
  version 1.
- `status` includes `last_failure` per kind and per context, and the CLI
  prints `last failure <time>` at the end of the `kind:` and `context` lines
  when the kind has failed.

## 5. Real signals in this repo

- The committed `.agent/memory.json` started this round with 13 wins in 15
  tries from 1.106.0 (3 kinds: `sync_short_changelog` 8/8 with avg_ms 3,
  `refresh_test_cache` 4/4, `refresh_renders` 1/3) and no `last_failure`
  field. The first load filled `last_failure` from history: the
  `refresh_renders` kind and its `docs/renders` context got
  `2026-12-30T00:31:55.216Z`, the newest failed record in the saved history.
- In this round the changelog gained the 1.107.0 section first, then the
  agent ran for real on the repo: it chose `sync_short_changelog` (score
  0.7999), synced `renderer/app.js` with the three newest changelog lines,
  saved the observation and the action time, and ended at 14 wins in 16 tries
  (88%): `agent: sync the short changelog · hit rate 88% (14/16) · 0 blocked`.
  The saved observation reads 21/24 checks ok with `short_changelog`, `tests`
  and `renders_fresh` failed, `renderer_ids` as the slowest check (545 ms) and
  `observe_ms` 2349; in `status` all three kinds show `trend flat` and the
  `refresh_renders` lines end with `last failure 2026-12-30T00:31:55.216Z`.
- The 163 page renders were not rebuilt in this round, so locally the
  `renders_fresh` check reports that the renders are older than
  `renderer/app.js`; a fresh clone gives every file the same checkout time.
  The full unit suite, the UI tests and the release build run in GitHub
  Actions on the pushed commit and tag.
