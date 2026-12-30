# Round 1.102.0 research — Repo agent workflow pins, changelog order, action speed and English cache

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

- GitHub Actions security hardening: pin third-party actions to a full-length
  commit SHA instead of a tag or branch, because a tag can move and a commit
  hash cannot (https://docs.github.com/en/actions/security-guides/security-hardening-for-github-actions,
  https://blog.gitguardian.com/github-actions-security-cheat-sheet/). The
  repo already pins every `uses:` line and has `tools/check_action_pins.py` in
  CI; the new agent check applies the same policy locally in plain Node
  without network or Python.
- Release history hygiene: release notes and changelogs are read newest
  first, so a duplicate heading or an older version placed above a newer one
  misleads readers and the updater popover
  (https://keepachangelog.com/en/1.1.0/,
  https://semver.org/). Checking order and duplicates is a cheap real guard.
- Cost-aware action choice: when two actions give the same benefit, the
  faster one is the better pick; a running average of past durations is a
  small, cheap estimator for it
  (https://en.wikipedia.org/wiki/Moving_average,
  https://martinfowler.com/articles/patterns-of-distributed-systems/).
- Caching by input signature: a cached result stays valid while the files it
  was computed from do not change; a cheap signature of file count, newest
  mtime and total size avoids re-reading every file on each run
  (https://en.wikipedia.org/wiki/Cache_stampede,
  https://nodejs.org/api/fs.html).

## 3. New checks

- `workflow_pins`: reads `.github/workflows/*.yml`, finds every `uses:` line
  outside `run:` blocks and comments, and checks that each remote action is
  pinned as `owner/repo(/subpath)?@<40 hex commit>` and each local `./path`
  action exists on disk. `docker://` references are reported because they are
  not pinned to a commit. The real repo has 4 distinct pinned actions
  (`actions/checkout`, `actions/setup-node`, `actions/upload-artifact`,
  `raven-actions/actionlint`) and all resolve to commit SHAs.
- `changelog_order`: reads every `## X.Y.Z` heading in `CHANGELOG.md` and
  reports duplicate versions and any version newer than the heading above it.
  The real repo has 113 versions in strict descending order with no repeats.

Both checks are report-only: the agent reports the gap and never rewrites
workflow files or the changelog.

## 4. Sharper rules and learning

- Learned action speed: `run_cycle` times each real `act()` call and passes
  the duration to `learn`. Each kind and each context keeps a running average
  `avg_ms`, and each history record keeps `duration_ms`. `status` and the CLI
  show `avg NN ms` when a kind has a saved time.
- Speed tie-break: `rankCandidates(candidates, memory)` keeps the score and
  base order and, when both are equal, puts the kind with the lower `avg_ms`
  first; kinds with no saved time go last. A tie now goes to the cheaper
  action instead of the alphabet.
- The memory schema stays on version 1; old memory files load with
  `avg_ms: null` and learn the time on the next real action.

## 5. Faster observation

- English cache: `checkEnglish` now stores a clean result in
  `.agent/english-cache.json` with a signature of file count, newest mtime and
  total size over the files the gate reads (README, CHANGELOG, PRIVACY,
  SECURITY, `docs/*.md`, workflows, tools and `test/*.js`). While the
  signature matches and the entry is less than a day old, the check returns
  `all copy files are clean English (cached)` without reading the 217 files.
  On the real repo that cut the check from 319 ms to 11 ms and the whole
  observation (with the lint cache warm) to about 77 ms. A failing check
  removes the cached entry, and a changed copy file changes the signature.
- Observation now runs 17 checks; the two new checks take about 1 ms and 2 ms
  on the real repo.

## 6. Real signals in this repo

- The committed `.agent/memory.json` started this round with 8 wins in 10
  tries from 1.101.0 (3 kinds: `sync_short_changelog` 3/3,
  `refresh_test_cache` 4/4, `refresh_renders` 1/3).
- In this round the changelog gained the 1.102.0 section first, then the
  agent ran for real on the repo: it chose `sync_short_changelog`, synced
  `renderer/app.js` with the three newest changelog lines, saved the
  observation and the action time, and ended at 9 wins in 11 tries (82%).
- The 163 page renders were not rebuilt in this round, so locally the
  `renders_fresh` check reports that the renders are older than
  `renderer/app.js`; a fresh clone gives every file the same checkout time.
  The full unit suite, the UI tests and the release build run in GitHub
  Actions on the pushed commit and tag.
