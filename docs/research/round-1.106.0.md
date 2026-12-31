# Round 1.106.0 research — Repo agent renderer id check, workflow Node versions, contents: write rule and age-weighted recent rate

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

- MDN: `getElementById()` returns the element whose `id` matches, or `null`
  when no element has that id; ids are case-sensitive and should be unique.
  A literal `$('#id')` lookup that matches no element in the page is a dead
  reference that silently returns `null`
  (https://developer.mozilla.org/en-US/docs/Web/API/Document/getElementById).
- `actions/setup-node`: the `node-version` input picks the Node.js version for
  the job; without it the action uses whatever Node.js is on the runner PATH,
  and the docs recommend always naming a version so every runner agrees
  (https://github.com/actions/setup-node,
  https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs).
- Least privilege for the workflow token: a workflow that only reads the
  repository should not grant `contents: write` at the top level; the secure
  use reference asks for the least privilege a workflow needs
  (https://docs.github.com/en/actions/reference/security/secure-use).
- Time-weighted recent rates: weighting each outcome by how old it is (for
  example halving the weight every day) lets a new result move the estimate
  faster than an old one, while the seven day window still drops stale
  outcomes (https://en.wikipedia.org/wiki/Moving_average).

## 3. New checks and sharper check

- `renderer_ids`: every `$('#id')` and `getElementById('id')` lookup in
  `renderer/*.js` must match an `id` in `renderer/index.html`. The check found
  one dead reference in this repo: `quickOptimizeBtn` in `renderer/app.js` had
  no element after the button was renamed, so the three guarded lines were
  removed. The real repo now has 740 element references and all match.
- `workflow_node`: every `actions/setup-node` step in `.github/workflows` must
  set `node-version`, and all workflows must agree on one version. The real
  repo has 3 setup-node steps and all use Node 22.
- `workflow_permissions` now also flags a workflow that grants
  `contents: write` at the top level without a push (the push patterns are the
  same ones `workflow_hygiene` uses). A `write-all`, empty or write-without-push
  block is reported and left for a human; the action only adds a missing
  `contents: read` block.

Observation now runs 23 checks.

## 4. Better learning

- Age-weighted recent rate: each fresh outcome in the last five now has a
  weight that halves every day (`RECENT_HALF_LIFE_MS = 24h`). Outcomes from the
  same day keep weight 1, so the old exact numbers hold; a loss from two days
  ago weighs 0.25 and a win from today weighs 1, so the recent rate reads
  `(1 + 1) / (1 + 0.25 + 2)` instead of the unweighted `2 / 4`. Outcomes older
  than seven days still drop out, and entries without timestamps keep weight
  1. `rate()` now takes an optional `now` so callers can ask for the rate at a
  given time.

## 5. Real signals in this repo

- The committed `.agent/memory.json` started this round with 12 wins in 14
  tries from 1.105.0 (3 kinds: `sync_short_changelog` 7/7 with avg_ms 3,
  `refresh_test_cache` 4/4, `refresh_renders` 1/3).
- In this round the changelog gained the 1.106.0 section first, then the
  agent ran for real on the repo: it chose `sync_short_changelog` (score
  0.7962), synced `renderer/app.js` with the three newest changelog lines,
  saved the observation and the action time, and ended at 13 wins in 15 tries
  (87%): `agent: sync the short changelog · hit rate 87% (13/15) · 0 blocked`.
  The saved observation reads 20/23 checks ok with `short_changelog`, `tests`
  and `renders_fresh` failed and `english` as the slowest check (19 ms); in
  `status` all three kinds show `trend flat`.
- The 163 page renders were not rebuilt in this round, so locally the
  `renders_fresh` check reports that the renders are older than
  `renderer/app.js`; a fresh clone gives every file the same checkout time.
  The full unit suite, the UI tests and the release build run in GitHub
  Actions on the pushed commit and tag.
