## 1.108.0 - 2026-12-29

- **Smarter repo agent**: the repo agent can now add a missing top-level `concurrency` block to a workflow with the new `fix_workflow_concurrency` action (group `${{ github.workflow }}-${{ github.ref }}`, `cancel-in-progress: false`, inserted before `jobs:`), and leaves an empty block for a human. It also checks that every script and style file in `renderer/` is loaded by the page, either in `renderer/index.html` or by name from `renderer/*.js`, so dead chunks do not pile up; the renderer asset check now also checks the scripts that `renderer/*.js` loads by name. A context rate now pulls harder on the score as the context gets more tries (weight `tries / (tries + 2)`), so one lucky result in a new context does not swing the choice.
- **New check, action and sharper rules**: OBSERVE now runs 25 checks (was 24): the new `renderer_files` check joins the existing version, changelog, English, README, icon, docs, package, dependency, renderer, workflow, lint, test, render, memory and memory health checks. `renderer_assets` now checks static and dynamic renderer scripts. The memory schema stays on version 1.
- **Tests and docs**: `test/repo-agent.test.js` now covers the renderer file check, the dynamic renderer asset check, the workflow concurrency action and the context smoothing rule; `docs/research/round-1.108.0.md` lists the sources and `docs/VERIFY.md` has the 1.108.0 steps.
- Version 1.108.0.

## 1.107.0 - 2026-12-29

- **Smarter repo agent**: the repo agent now checks that every GitHub workflow declares a top-level `concurrency` block, so overlapping runs of the same workflow do not race each other. Its permission check now also flags `pull_request_target`, a trigger that runs with the base repo token and needs a human review. The icon check now reads the PNG header and requires a square icon of at least 256x256. Each kind and context in the status now remembers when it last failed (`last_failure`).
- **New checks and sharper rules**: OBSERVE now runs 24 checks (was 23): the new `workflow_concurrency` check joins the existing version, changelog, English, README, icon, docs, package, dependency, renderer, workflow, lint, test, render, memory and memory health checks. `workflow_permissions` flags `pull_request_target` and leaves it for a human, and `icon_assets` rejects a PNG with no IHDR header or a size other than a square 256x256 or larger. The memory schema stays on version 1 and the action list is unchanged.
- **Tests and docs**: `test/repo-agent.test.js` now covers the workflow concurrency check, the `pull_request_target` rule, the icon size rule and the last failure time; `docs/research/round-1.107.0.md` lists the sources and `docs/VERIFY.md` has the 1.107.0 steps.
- Version 1.107.0.

## 1.106.0 - 2026-12-29

- **Smarter repo agent**: the repo agent now checks that every element lookup in `renderer/*.js` matches an id in `renderer/index.html`; the new check found a dead `quickOptimizeBtn` lookup in `renderer/app.js`, which is now removed. It also checks that every `actions/setup-node` step in `.github/workflows` sets `node-version` and that all workflows agree on the same Node version. Its permission check now also flags a workflow that grants `contents: write` at the top level without a push. Fresh outcomes in the recent rate now weigh less as they age (the weight halves every day), so a fresh result moves the score faster than an old one.
- **New checks and sharper rules**: OBSERVE now runs 23 checks (was 21): the new `renderer_ids` and `workflow_node` checks join the existing version, changelog, English, README, icon, docs, package, dependency, renderer, workflow, lint, test, render, memory and memory health checks. `workflow_permissions` now flags `contents: write` without a push and leaves it for a human. The memory schema stays on version 1 and the action list is unchanged.
- **Tests and docs**: `test/repo-agent.test.js` now covers the renderer id check, the workflow Node version check, the `contents: write` rule and the age-weighted recent rate; `docs/research/round-1.106.0.md` lists the sources and `docs/VERIFY.md` has the 1.106.0 steps.
- Version 1.106.0.

## 1.105.0 - 2026-12-29

- **Smarter repo agent**: the repo agent now checks that every GitHub workflow declares a top-level `permissions` block and flags `write-all`, and it can add a least-privilege `permissions: contents: read` block to a workflow that has none with the new `fix_workflow_permissions` action. Its workflow check now also mirrors the repo's own gate: a workflow that runs `check_action_pins.py` must have an actionlint step with a pinned version, not `latest`. The status shows a trend for every kind and context (`up`, `down` or `flat`) from the fresh rate against the long-run rate, a run of four tries with three fresh wins in a row earns high confidence early, and the last observation now remembers the slowest check and how long the observation took.
- **New check, action and sharper rules**: OBSERVE now runs 21 checks (was 20): the new `workflow_permissions` check joins the existing version, changelog, English, README, icon, docs, package, dependency, renderer, workflow, lint, test, render, memory and memory health checks. `fix_workflow_permissions` adds the block before `jobs:` only when it is missing and leaves `write-all` or an empty block for a human. `workflow_hygiene` now also checks the actionlint pin. `status` prints `trend up`, `trend down` or `trend flat` for each kind and context and the slowest check on the `observed:` line. The memory schema stays on version 1.
- **Tests and docs**: `test/repo-agent.test.js` now covers the workflow permissions check and action, the actionlint pin rule, the trend in status, the early high confidence and the slowest check timing; `docs/research/round-1.105.0.md` lists the sources and `docs/VERIFY.md` has the 1.105.0 steps.
- Version 1.105.0.

## 1.104.0 - 2026-12-29

- **Smarter repo agent**: the repo agent now checks that every dependency declared in `package.json` is locked in `package-lock.json`, and that every version named in `README.md` exists in `CHANGELOG.md`. Its workflow check now also flags a checkout that keeps the token in a workflow that does not push. Recent outcomes older than seven days now drop out of the recent rate, so old wins no longer hide a fresh failure.
- **New checks and sharper rules**: OBSERVE now runs 20 checks (was 18): the new `deps_locked` and `readme_history` checks join the existing version, changelog, English, README, icon, docs, package, renderer, workflow, lint, test, render, memory and memory health checks. Each kind and context keeps a `recent_at` timestamp for every recent outcome, and the confidence shown in `status` counts only fresh outcomes. The memory schema stays on version 1 and the action list is unchanged.
- **Tests and docs**: `test/repo-agent.test.js` now covers the dependency lock check, the README history check, the checkout token rule and the seven day recent window; `docs/research/round-1.104.0.md` lists the sources and `docs/VERIFY.md` has the 1.104.0 steps.
- Version 1.104.0.

## 1.103.0 - 2026-12-29

- **Smarter repo agent**: the repo agent now checks that every job in `.github/workflows` sets `timeout-minutes`, and that every `node` script file named in `README.md` exists. It can sort out-of-order `CHANGELOG.md` sections into descending order with the new `sort_changelog_sections` action and leaves duplicate versions for a human. The confidence shown in `status` is now low when three of the last five tries failed, even when the current failure streak is short.
- **New check and sharper rules**: OBSERVE now runs 18 checks (was 17): the new `workflow_hygiene` check joins the existing version, changelog, English, README, icon, docs, package, renderer, workflow, lint, test, render, memory and memory health checks. The `sort_changelog_sections` action only reorders whole version sections, is idempotent, and refuses duplicates or non-version headings. The memory schema stays on version 1.
- **Tests and docs**: `test/repo-agent.test.js` now covers the workflow hygiene check, the changelog sort action, the recency-aware confidence and the README node file check; `docs/research/round-1.103.0.md` lists the sources and `docs/VERIFY.md` has the 1.103.0 steps.
- Version 1.103.0.

## 1.102.0 - 2026-12-29

- **Smarter repo agent**: the repo agent now checks that every GitHub Actions `uses:` line in `.github/workflows` is pinned to a full commit SHA, and that `CHANGELOG.md` versions are unique and listed in descending order. It remembers how long each action took, shows the average time in `status` and picks the faster action when two actions tie on score and base. A clean English copy check is cached in `.agent/english-cache.json` until a copy file changes, so the next observation skips that scan.
- **New checks and sharper rules**: OBSERVE now runs 17 checks (was 15): the new `workflow_pins` and `changelog_order` checks join the existing version, changelog, English, README, icon, docs, package, renderer, workflow, lint, test, render, memory and memory health checks. Both new checks report the gap and never edit workflow files or the changelog. LEARN now saves the average action time per kind and context (`avg_ms`) and the duration of each history record (`duration_ms`). The memory schema stays on version 1 and the action list is unchanged.
- **Tests and docs**: `test/repo-agent.test.js` now covers the workflow pin check, the changelog order check, the learned action durations, the speed tie-break and the English cache; `docs/research/round-1.102.0.md` lists the sources and `docs/VERIFY.md` has the 1.102.0 steps.
- Version 1.102.0.

## 1.101.0 - 2026-12-29

- **Smarter repo agent**: the repo agent now catches broken page assets and workflow links. OBSERVE checks that every local script and stylesheet in `renderer/index.html` exists, and that every `npm run` script, `node` file and `python3` file named in `.github/workflows` exists in the repo. The retry penalty now grows with the failure count (0.85 at two failures, 0.72 at three, 0.61 at four, down to 0.4 at most), so an action that keeps failing waits behind healthy actions for longer, and a failure streak of two drops the confidence shown in `status` to low until a success resets it. A CI result from `gh` is cached in `.agent/ci-cache.json` for two minutes, so repeated observations skip the network call.
- **New checks and sharper rules**: OBSERVE now runs 15 checks (was 13): the new `renderer_assets` and `workflow_targets` checks join the existing version, changelog, English, README, icon, docs, package, lint, test, render, memory and memory health checks. The CLI prints the retry penalty on a post-cooldown retry. The memory schema stays on version 1 and the action list is unchanged.
- **Tests and docs**: `test/repo-agent.test.js` now covers the renderer asset check, the workflow target check, the failure-scaled retry penalty, the streak-aware confidence and the CI cache; `docs/research/round-1.101.0.md` lists the sources and `docs/VERIFY.md` has the 1.101.0 steps.
- Version 1.101.0.

## 1.100.0 - 2026-12-29

- **Smarter repo agent**: the repo agent now backs off further after every failed retry: the 30 minute cooldown doubles with each new failure up to six hours, so a broken action is tried less often over time. Every real cycle saves a small copy of the last observation in `.agent/memory.json` (version, checks passed, failed check names, test counts, CI state and error count) and skips the write when nothing changed, so the agent stays useful when there is nothing to fix. `status` and the CLI show the last observation line.
- **New checks and memory action**: OBSERVE now checks that the current version has a research note in `docs/research/` and a section in `docs/VERIFY.md`, checks that the `main` entry, the `build.files` list and the `node` script targets in `package.json` exist on disk, and checks the memory for stale blocks (cooldown over for more than a day) and records for unknown action kinds. The new `prune_memory` action removes those stale records safely and is idempotent. OBSERVE also times every check and caches a clean lint result in `.agent/lint-cache.json` until a source file changes, so the next observation skips the ESLint run.
- **Tests and docs**: `test/repo-agent.test.js` now covers the new checks, the memory prune action, the cooldown backoff, the saved last observation, the lint cache and the check timings; `docs/research/round-1.100.0.md` lists the sources and `docs/VERIFY.md` has the 1.100.0 steps.
- Version 1.100.0.

## 1.99.0 - 2026-12-29

- **Smarter repo agent**: the repo agent now learns per context and reacts faster. Each action kind keeps a per-context record, a failure streak that resets on success and the last five outcomes, so a recent failure pulls the rate down sooner than the plain Laplace prior. A blocked action now cools down for 30 minutes before it can retry, returns with a small retry penalty, and the next candidate runs while the top action is blocked. `status` shows the confidence (low, medium or high), the streak, the recent rate and the context rates for every kind.
- **New icon action and checks**: OBSERVE now checks the app icon files (`assets/icon.png` and `assets/icon.ico`) against `scripts/make-icon.js`, checks that every local link in `README.md` resolves, flags any single render older than the renderer and adds a failed CI run to the error list. The new `rebuild_icon` action runs `node scripts/make-icon.js` headless and reports honestly when the files already match. The memory file stays on version 1 and upgrades old files from their saved history.
- **Tests and docs**: `test/repo-agent.test.js` now covers context-aware rates, the recency-weighted rate, the failure streak reset, the cooldown and retry penalty, exploration while the top action is blocked, per-kind confidence, the icon action, the README link check, old memory upgrade and the real cycles; `docs/research/round-1.99.0.md` lists the sources and `docs/VERIFY.md` has the 1.99.0 steps. Renders stay in `docs/renders/`.
- Version 1.99.0.

## 1.98.0 - 2026-12-29

- **Repo agent**: Ezuryseth now has its own self-learning repo agent with no LLM. OBSERVE reads the real repo checks: the version across package.json, package-lock.json, README.md and CHANGELOG.md, the English copy check, the README truth check, ESLint, the saved npm test result cache, the page renders and the memory file; DECIDE ranks the safe actions with rules and the learned success rate; ACT syncs a version mismatch, syncs the short changelog, auto-fixes lint findings, repairs a broken memory file, refreshes the test cache or rebuilds the page renders; LEARN saves every decision and outcome in .agent/memory.json, raises the hit rate when actions work and leaves an action alone after two failures in a row. The one-line report reads like agent: refresh the test cache · hit rate 100% (2/2) · 0 blocked.
- **New src/agent.js, IPC agent:status and agent:run, and tools/agent-cli.mjs**: the main process shares the agent with the app and the command line runs the same core with node tools/agent-cli.mjs run, status and reset-memory. preload.js exposes getAgentStatus and runAgent; the app flags --agent-run, --agent-status, --dry-run and --json run the same loop without a window. The PC health panel has a one-line repo agent row with a run button in the app's ink and rose style, dark and light.
- **Tests and docs**: new test/repo-agent.test.js and test/round117.browser.test.js cover the observe, decide, act, learn loop, the 0.5 start rate, the score formula, blocked actions after two failures, a success clearing a block, memory persistence, dry runs, the real checks on this repo, the CLI commands, the memory repair, the IPC wiring and the agent row at 1920, 1440 and 390 px in dark and light; docs/research/round-1.98.0.md lists the sources. Renders docs/renders/ezuryseth-agent-1980-*.png.
- Version 1.98.0.

## 1.97.0 - 2026-12-29

- **Accounts card**: PC health now has a read-only `accounts` card that reads the local user accounts on this PC, who is an administrator and the sign-in risks: the built-in Administrator account, the guest account, accounts with no password and the Windows auto sign-in setting. The summary reads like `5 local accounts · 4 enabled · 2 admins · 1 risk.` or `4 local accounts · 2 enabled · 1 admin · no risk.` or `no local account was found.`, the detail line says the check is read-only, four tiles show the accounts, the admins, the enabled and the risks counts, and a `copy summary` button puts plain lines on the clipboard. Each row shows an account with its role, the password age and the last sign-in, or the auto sign-in setting, and the state on the right. An enabled built-in Administrator, an enabled guest account, an enabled account with no password or auto sign-in on turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/accounts-check.js` and IPC `system:accounts-check`**: the check reads the local users with `Get-LocalUser`, the local administrators with `Get-LocalGroupMember -SID S-1-5-32-544` and the `AutoAdminLogon` and `DefaultUserName` values from the Winlogon key with one hidden PowerShell call (no admin rights, no window and no password), leaves out the Windows service accounts, matches admins by SID, sorts risky rows first and stops the list at 8 rows. `preload.js` exposes `getAccountsCheck`.
- **Tests and docs**: new `test/accounts-check.test.js` and `test/round116.browser.test.js` cover the script, the JSON parser, the age format, the SID checks, the service accounts, the real PC shape, a clean shape, the guest, auto sign-in and blank password warnings, the unknown admin list, the name fallback, the empty state, the singular line, the 8-row cap, the copy text, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.97.0.md` lists the sources. Renders `docs/renders/ezuryseth-accounts-1970-*.png`.
- Version 1.97.0.

## 1.96.0 - 2026-12-29

- **Wi-Fi profiles card**: PC health now has a read-only `wi-fi profiles` card that reads the saved Wi-Fi networks on this PC, with the security type and the connection mode. The summary reads like `2 saved networks · 2 secure · 0 weak · 1 auto connect.` or `6 saved networks · 3 secure · 3 weak · 3 auto connect.` or `no saved Wi-Fi network was found.`, the detail line says the check is read-only, four tiles show the saved networks, the secure, the weak and the auto connect counts, and a `copy summary` button puts plain lines on the clipboard. Each row shows a saved network with the security type, the connection mode and the state on the right. An open network, a WEP network or an old WPA network turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/wifi-profiles.js` and IPC `system:wifi-profiles`**: the check reads the saved profiles with one hidden `netsh wlan show profile name=*` call (no admin rights, no window and no key), reads the authentication and cipher values and the connection mode, groups WPA2 and WPA3 as secure, marks open, WEP and old WPA as weak, leaves unknown security calm, sorts weak networks first and stops the list at 8 rows. `preload.js` exposes `getWifiProfiles`.
- **Tests and docs**: new `test/wifi-profiles.test.js` and `test/round115.browser.test.js` cover the netsh parser, the security classifier, the real PC shape, a clean shape, the open, WEP and old WPA warnings, the unknown security shape, the empty state, the singular line, the 8-row cap, the copy text, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.96.0.md` lists the sources. Renders `docs/renders/ezuryseth-wifi-1960-*.png`.
- Version 1.96.0.

## 1.95.0 - 2026-12-29

- **Features card**: PC health now has a read-only `features` card that reads the optional Windows features that are on and groups them by family. The summary reads like `16 features on · 2 legacy · 0 virtual · 2 media.` or `6 features on · 0 legacy · 0 virtual · 0 media.` or `no optional feature is on.`, the detail line says the check is read-only, four tiles show the features on, the legacy, the virtual and the media counts, and a `copy summary` button puts plain lines on the clipboard. Each row shows a feature family with a plain line and the state on the right. A legacy feature such as SMB1, PowerShell 2.0, Telnet, TFTP, DirectPlay, Legacy Components, Internet Explorer 11, an FTP server or the fax service turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/features-check.js` and IPC `system:features-check`**: the check reads the enabled optional features with one hidden PowerShell call to `Win32_OptionalFeature` (no admin rights and no window), groups the parts by family, names the legacy, virtual, media, server and other features, and stops the list at 12 rows. `preload.js` exposes `getFeaturesCheck`.
- **Tests and docs**: new `test/features-check.test.js` and `test/round114.browser.test.js` cover the JSON parser, the family names, the caption fallback, the real PC shape, a clean PC shape, the legacy, virtual and media shapes, the empty state, the singular line, the 12-row cap, the copy text, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.95.0.md` lists the sources. Renders `docs/renders/ezuryseth-features-1950-*.png`.
- Version 1.95.0.

## 1.94.0 - 2026-12-28

- **Path card**: PC health now has a read-only `path` card that reads the user and machine PATH, expands %VAR% references and checks every folder. The summary reads like `12 user entries · 24 machine entries · all folders found.` or `10 user entries · 22 machine entries · 2 missing · 1 duplicate.`, the detail line says the check is read-only, four tiles show the user entries, the machine entries, the missing folders and the duplicates, and a `copy summary` button puts plain lines on the clipboard. Each row shows the user path, the machine path, the missing folders, the duplicates, the quoted entries, the relative entries, the unknown variables and the path length with a plain line and the state on the right. A missing folder, a duplicate, a quoted entry, a relative entry, an unknown variable or a path over 2,047 chars turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/path-check.js` and IPC `system:path-check`**: the check reads the user and machine PATH with two hidden `reg query` calls in parallel (no admin rights and no window), expands `%SystemRoot%` and other variables, strips quotes, compares entries without the trailing slash and counts the merged length against the 2,047 and 4,095 limits. `preload.js` exposes `getPathCheck`.
- **Tests and docs**: new `test/path-check.test.js` and `test/round113.browser.test.js` cover the variable expansion, the split and quote helpers, the absolute check, the entry key, the real PC shape, a clean PC shape, missing folders, duplicates, quoted and relative entries, unknown variables, the long path, the copy text, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.94.0.md` lists the sources. Renders `docs/renders/ezuryseth-path-1940-*.png`.
- Version 1.94.0.

## 1.93.0 - 2026-12-23

- **Services card**: PC health now has a read-only `services` card that reads the state and the start type of twelve key Windows services: windows update, background transfers, delivery optimization, print spooler, windows search, sysmain, windows audio, windows time, dns client, windows firewall, windows event log and telemetry. The summary reads like `6 running · 3 stopped · 3 disabled.` or `8 running · 2 stopped · 2 disabled.` or `9 running · 2 stopped · 1 disabled.`, the detail line says the check is read-only, four tiles show the running, the stopped, the disabled and the auto start counts, and a `copy summary` button puts plain lines on the clipboard. Each row shows the service with a plain line and the state on the right. A core service that is stopped or disabled, or an on-demand service that is disabled, turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/services-check.js` and IPC `system:services-check`**: the check reads the state and the start type with one hidden PowerShell call (no admin rights and no window), names a missing service as not found, and keeps the optional services calm when they are disabled. `preload.js` exposes `getServicesCheck`.
- **Tests and docs**: new `test/services-check.test.js` and `test/round112.browser.test.js` cover the status and start type names, the JSON parser, the real PC shape, a clean PC shape, a stopped core service, a disabled on-demand service, the optional services, the missing service, the unknown values, the copy text, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.93.0.md` lists the sources. Renders `docs/renders/ezuryseth-services-1930-*.png`.
- Version 1.93.0.

## 1.92.0 - 2026-12-23

- **Defender card**: PC health now has a read-only `defender` card that reads the Windows Defender status: the real-time protection, the signatures and their age, the last quick and full scans, the exclusions, the PUA protection and the tamper protection. The summary reads like `real-time off · signatures 1 day ago · 52 exclusions · last scan today.` or `real-time on · signatures today · 0 exclusions · last scan today.` or `real-time unknown · signatures unknown · 0 exclusions · last scan never.`, the detail line says the check is read-only, four tiles show the real-time, the signatures, the exclusions and the last scan, and a `copy summary` button puts plain lines on the clipboard. Each row shows the real-time protection, the signatures, the last quick scan, the last full scan, the exclusions, the PUA protection and the tamper protection with a plain line and the state on the right. Real-time protection off, stale signatures, exclusions, PUA protection off or tamper protection off turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/defender-check.js` and IPC `system:defender-check`**: the check reads the status and the preferences with one hidden PowerShell call (no admin rights and no window), reads the WMI dates, counts the excluded folders, extensions, processes and addresses, and names the signature age and the last scan age as today, one day ago or many days ago. `preload.js` exposes `getDefenderCheck`.
- **Tests and docs**: new `test/defender-check.test.js` and `test/round111.browser.test.js` cover the WMI date parser, the age format, the JSON parser, the real PC shape, a clean PC shape, stale signatures, the exclusion rows, the unknown values, the copy text, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.92.0.md` lists the sources. Renders `docs/renders/ezuryseth-defender-1920-*.png`.
- Version 1.92.0.

## 1.91.0 - 2026-12-23

- **Privacy card**: PC health now has a read-only `privacy` card that reads the main Windows privacy switches: the telemetry level, the advertising id, the activity history, the location, the tailored experiences and the suggested apps. The summary reads like `telemetry security · advertising id off · activity history off · location off.` or `telemetry default · advertising id default · activity history default · location default.` or `telemetry basic · advertising id on · activity history on · location on.`, the detail line says the check is read-only, four tiles show the telemetry, the advertising id, the activity history and the location, and a `copy summary` button puts plain lines on the clipboard. Each row shows the telemetry, the advertising id, the activity history, the location, the tailored experiences and the suggested apps with a plain line and the state on the right. A switch that is on or left on the default turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/privacy-check.js` and IPC `system:privacy-check`**: the check reads the six switches with hidden reg queries in parallel (no admin rights and no window), reads the telemetry level from the user key and falls back to the policy and machine keys, reads the location as allow or deny, and names a missing value as the Windows default. `preload.js` exposes `getPrivacyCheck`.
- **Tests and docs**: new `test/privacy-check.test.js` and `test/round110.browser.test.js` cover the telemetry levels, the location states, the real PC shape, a default Windows shape, a mixed shape, the enhanced and full levels, the unknown values, the copy text, the runner calls, the telemetry fallbacks, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.91.0.md` lists the sources. Renders `docs/renders/ezuryseth-privacy-1910-*.png`.
- Version 1.91.0.

## 1.90.0 - 2026-12-23

- **Power card**: PC health now has a read-only `power` card that reads the active power plan and the main power settings: the display timeout, the hard disk timeout, the CPU state range, USB selective suspend and PCIe link power management. The summary reads like `power plan ultimate performance · display off never · cpu max 100% · usb suspend off.` or `power plan balanced · display off 10 min · cpu max 100% · usb suspend on.` or `power plan balanced · display off 10 min · cpu max 80% · usb suspend on.`, the detail line says the check is read-only, four tiles show the power plan, the display off, the cpu max and the usb suspend, and a `copy summary` button puts plain lines on the clipboard. Each row shows the power plan, the display off, the disk off, the cpu max, the cpu min, the usb suspend and the pcie link with a plain line and the state on the right. A power saver plan, a screen that never turns off, a capped CPU or a CPU pinned at 100% on AC turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/power-check.js` and IPC `system:power-check`**: the check reads the active plan and the settings with one hidden `powercfg /q SCHEME_CURRENT` call (no admin rights and no window), reads the plan by its GUID and its name, reads the display, disk, CPU, USB and PCIe settings by their GUIDs so the language does not matter, and names the timeouts as never, minutes or hours. `preload.js` exposes `getPowerCheck`.
- **Tests and docs**: new `test/power-check.test.js` and `test/round109.browser.test.js` cover the plan classifier, the scheme parser, the real PC shape, a balanced laptop, a capped CPU, a power saver plan, a custom plan, the unknown values, the timeout rows, the USB and PCIe rows, the copy text, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.90.0.md` lists the sources. Renders `docs/renders/ezuryseth-power-1900-*.png`.
- Version 1.90.0.

## 1.89.0 - 2026-12-23

- **Crash dump card**: PC health now has a read-only `crash dump` card that reads what Windows does when the PC blue screens: the dump type, the auto restart switch, the minidump folder, the dump file and the overwrite switch. The summary reads like `crash dump small · auto restart on · 0 minidumps · dump file none.` or `crash dump automatic · auto restart off · 3 minidumps · dump file 1.2 GB.` or `crash dump none · auto restart on · 0 minidumps · dump file none.`, the detail line says the check is read-only, four tiles show the dump type, the auto restart, the minidumps and the dump file, and a `copy summary` button puts plain lines on the clipboard. Each row shows the dump type, the auto restart, the minidumps, the dump file and the overwrite with a plain line and the state on the right. No dump type turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/crash-dump-check.js` and IPC `system:crash-dump-check`**: the check reads the `CrashControl` key with one hidden `reg query` (no admin rights and no window), expands `%SystemRoot%` in the dump file and the minidump folder, counts the `.dmp` files in the minidump folder with the newest date, reads the size and date of the full dump and names the dump type as none, small, automatic, kernel or complete. `preload.js` exposes `getCrashDumpCheck`.
- **Tests and docs**: new `test/crash-dump-check.test.js` and `test/round108.browser.test.js` cover the registry number parser, the path expansion, the crash control parser, the age format, the real PC shape, saved minidumps and a full dump, one minidump and a missing folder, no dump type, the unknown values, the real folder and file readers, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.89.0.md` lists the sources. Renders `docs/renders/ezuryseth-crashdump-1890-*.png`.
- Version 1.89.0.

## 1.88.0 - 2026-12-23

- **Time card**: PC health now has a read-only `time` card that reads how this PC keeps time: the time zone, the daylight saving state, the time sync type, the time server, the Windows Time service and the BIOS clock. The summary reads like `time zone utc-06:00 central standard time · daylight saving on · time sync ntp · server 0.pool.ntp.org.` or `time zone utc+01:00 w. europe standard time · daylight saving off · time sync domain · server domain.` or `time zone unknown · daylight saving unknown · time sync unknown · server unknown.`, the detail line says the check is read-only, four tiles show the time zone, the daylight saving, the time sync and the server, and a `copy summary` button puts plain lines on the clipboard. Each row shows the time zone, the daylight saving, the time sync, the time server, the time service and the bios clock with a plain line and the state on the right. Time sync off, a disabled time service or ntp with no server turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/time-check.js` and IPC `system:time-check`**: the check reads the `TimeZoneInformation` key (zone name, bias, daylight saving switch, daylight start and `RealTimeIsUniversal`), the `W32Time` `Parameters` key (sync type and server list) and the `w32time` service start type with hidden calls (no admin rights and no window), turns the bias into a `utc-06:00` offset, strips the server flags and names the sync type as ntp, domain, all or off. `preload.js` exposes `getTimeCheck`.
- **Tests and docs**: new `test/time-check.test.js` and `test/round107.browser.test.js` cover the registry number parser, the UTC offset format, the time zone parser, the time service parser, the W32Time parser, the real PC shape, time sync off, a disabled time service, ntp with no server, a domain clock, a UTC zone with the bios clock on UTC, the unknown values, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.88.0.md` lists the sources. Renders `docs/renders/ezuryseth-time-1880-*.png`.
- Version 1.88.0.

## 1.87.0 - 2026-12-23

- **Sleep card**: PC health now has a read-only `sleep` card that reads how this PC sleeps and wakes: the sleep states Windows reports, hibernation, fast startup, the sleep timeout, the wake timers and the devices that can wake the PC. The summary reads like `sleep s3 · hibernate off · fast startup off · wake timers on.` or `sleep s0 · hibernate on · fast startup on · wake timers off.` or `sleep none · hibernate off · fast startup off · wake timers off.`, the detail line says the check is read-only, four tiles show the sleep state, the hibernate, the fast startup and the wake timers, and a `copy summary` button puts plain lines on the clipboard. Each row shows the sleep states, the hibernate, the fast startup, the sleep after, the wake timers and the wake devices with a plain line and the state on the right. Wake timers on or no standby sleep state turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/sleep-check.js` and IPC `system:sleep-check`**: the check reads `powercfg /a`, `powercfg /q SCHEME_CURRENT SUB_SLEEP`, `powercfg /devicequery wake_armed` and two registry values (`HibernateEnabled` and `HiberbootEnabled`) in parallel with hidden calls (no admin rights and no window), reads the sleep states by their S0 to S3 codes and the sleep timeout and wake timers by their setting GUIDs so the language does not matter, and names the wake devices. `preload.js` exposes `getSleepCheck`.
- **Tests and docs**: new `test/sleep-check.test.js` and `test/round106.browser.test.js` cover the sleep states parser, the power settings parser, the wake devices parser, the registry number parser, the duration format, the real PC shape, a modern standby laptop, important wake timers, the unknown values, no standby state, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.87.0.md` lists the sources. Renders `docs/renders/ezuryseth-sleep-1870-*.png`.
- Version 1.87.0.

## 1.86.0 - 2026-12-23

- **Sharing card**: PC health now has a read-only `sharing` card that reads how other devices can reach this PC: the Remote Desktop switch, the shared folders and the old SMB1 file sharing. The summary reads like `remote desktop is off · no shared folder · smb1 is off.` or `remote desktop is on · 1 shared folder: Documents · smb1 is on.` or `remote desktop is off · no shared folder · smb1 is not installed.`, the detail line says the check is read-only, four tiles show the remote desktop, the shared folders, the smb1 and the status, and a `copy summary` button puts plain lines on the clipboard. Each row shows the remote desktop, the shared folders and the smb1 with a plain line and the state on the right. Remote desktop on, a shared folder or smb1 on turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/sharing-check.js` and IPC `system:sharing-check`**: the check reads `fDenyTSConnections` with `reg query`, the shared folders with `net share` and the `SMB1Protocol` optional feature with one hidden PowerShell call (no admin rights and no window), leaves out the hidden admin shares and names the SMB1 state as on, off, not installed or unknown. `preload.js` exposes `getSharingCheck`.
- **Tests and docs**: new `test/sharing-check.test.js` and `test/round105.browser.test.js` cover the remote desktop value parser, the share list parser, the SMB1 state parser, the real PC shape, remote desktop on, one and many shared folders, smb1 on and not installed, the unknown values, all three warnings together, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.86.0.md` lists the sources. Renders `docs/renders/ezuryseth-sharing-1860-*.png`.
- Version 1.86.0.

## 1.85.0 - 2026-12-23

- **Page file card**: PC health now has a read-only `page file` card that reads the page file size, the current use, the peak use and how Windows sets the size. The summary reads like `page file 48 GB · 3.7 GB in use · peak 13.6 GB · custom size from 48 GB to 96 GB.` or `page file 16 GB · 2.1 GB in use · peak 4 GB · windows manages the size.` or `no page file is set.`, the detail line says the check is read-only, four tiles show the size, the in use, the peak and the managed state, and a `copy summary` button puts plain lines on the clipboard. Each row shows the page file, the in use, the peak and the managed by with a plain line and the state on the right. A page file that is 80% in use or more or no page file turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/page-file.js` and IPC `system:page-file`**: the check reads `Win32_ComputerSystem`, `Win32_PageFileUsage` and `Win32_PageFileSetting` through one hidden PowerShell call (no admin rights and no window), turns megabytes into GB or MB, reads the custom size range and names the managed state as windows or custom. `preload.js` exposes `getPageFile`.
- **Tests and docs**: new `test/page-file.test.js` and `test/round104.browser.test.js` cover the PowerShell query, the size format, the page file parser, the real PC shape, the Windows managed page file, the one bound custom sizes, the zero setting, the almost full page file, the no page file state, the more than one page file rows, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.85.0.md` lists the sources. Renders `docs/renders/ezuryseth-pagefile-1850-*.png`.
- Version 1.85.0.

## 1.84.0 - 2026-12-23

- **Network card**: PC health now has a read-only `network` card that reads the active adapter, the IPv4 address, the gateway, the DNS servers, the network profile and the Wi-Fi state from Windows. The summary reads like `ethernet 4 · 1 Gbps · 10.0.0.189 · gateway 10.0.0.1 · dns 1.1.1.1, 1.0.0.1.` or `wi-fi · 866.7 Mbps · 192.168.1.24 · gateway 192.168.1.1 · dns 192.168.1.1 · signal 28% (weak).` or `no network connection was found.`, the detail line says the check is read-only, four tiles show the adapter, the speed, the address and the gateway, and a `copy summary` button puts plain lines on the clipboard. Each row shows the adapter, the address, the DNS servers, the network profile and the Wi-Fi state with a plain line and the state on the right. A missing DNS server, a weak Wi-Fi signal or no connection turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/network-info.js` and IPC `system:network-info`**: the check reads `Win32_NetworkAdapterConfiguration`, `Win32_NetworkAdapter` and `Get-NetConnectionProfile` through one hidden PowerShell call and the Wi-Fi state through `netsh wlan show interfaces` (no admin rights and no window), turns the link speed into Gbps or Mbps, turns the subnet mask into a prefix and names the profile as private, public or domain. `preload.js` exposes `getNetworkInfo`.
- **Tests and docs**: new `test/network-info.test.js` and `test/round103.browser.test.js` cover the PowerShell query, the link speed and mask formats, the adapter parser, the Wi-Fi parser, the real PC shape, the connected Wi-Fi, the weak signal, the missing DNS server, the static address, the domain and unnamed profiles, the missing and disconnected Wi-Fi adapter, the no-connection state, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.84.0.md` lists the sources. Renders `docs/renders/ezuryseth-network-1840-*.png`.
- Version 1.84.0.

## 1.83.0 - 2026-12-23

- **Proxy card**: PC health now has a read-only `proxy` card that reads the Windows internet settings: the proxy switch, the proxy server, the setup script and the bypass list. The summary reads like `no proxy is set on this PC.` or `a proxy is set: 10.0.0.5:8080 · a setup script is set: http://proxy.example.com/pac.` or `a proxy is turned on but no server is named.`, the detail line says the check is read-only, four tiles show the proxy, the script, the bypass list and the status, and a `copy summary` button puts plain lines on the clipboard. Each row shows the proxy, the setup script and the bypass list with a plain line and the state on the right. A proxy that is on or a setup script that is set turns the card amber and shows the state in amber, and nothing is changed on the PC.
- **New `src/proxy-settings.js` and IPC `system:proxy-settings`**: the check reads `HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings` with `reg query` (no admin rights and no window), reads `ProxyEnable`, `ProxyServer`, `ProxyOverride` and `AutoConfigURL`, and reuses the registry value parser from the pending restart check. `preload.js` exposes `getProxySettings`.
- **Tests and docs**: new `test/proxy-settings.test.js` and `test/round102.browser.test.js` cover the registry value parser, the clean real PC shape, the proxy with a server, the setup script, both together, the switch with no server, the saved server with the proxy off, the missing and long bypass list, the empty output, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.83.0.md` lists the sources. Renders `docs/renders/ezuryseth-proxy-1830-*.png`.
- Version 1.83.0.

## 1.82.0 - 2026-12-23

- **Firmware card**: PC health now has a read-only `firmware` card that reads the board, the BIOS version and date and the PC type from Windows. The summary reads like `board Gigabyte Z790 AORUS ELITE AX · bios FHc from 2023-11-09 (3 years old) · desktop.` or `board ASRock B650M.` or `no firmware records were found.`, the detail line names the BIOS maker, four tiles show the BIOS, the BIOS date, the board and the PC type, and a `copy summary` button puts plain lines on the clipboard. Each row shows the board, the BIOS and the PC type with the maker, version and family. A BIOS 3 years or older turns the card amber and shows the date in amber, and nothing is changed on the PC.
- **New `src/firmware-info.js` and IPC `system:firmware-info`**: the check reads `Win32_BIOS`, `Win32_BaseBoard` and `Win32_ComputerSystem` through one hidden PowerShell call (no admin rights and no window), reads the BIOS date from `ReleaseDate`, names the PC type from `PCSystemTypeEx` with `PCSystemType` as fallback and shortens the maker names. `preload.js` exposes `getFirmwareInfo`.
- **Tests and docs**: new `test/firmware-info.test.js` and `test/round101.browser.test.js` cover the PowerShell script, the short maker names, the firmware parser, the real PC shape, the recent BIOS, the laptop and tablet types, the missing pieces, the empty state, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.82.0.md` lists the sources. Renders `docs/renders/ezuryseth-firmware-1820-*.png`.
- Version 1.82.0.

## 1.81.0 - 2026-12-23

- **Memory card**: PC health now has a read-only `memory` card that reads the memory sticks, speed, channels and slots from Windows. The summary reads like `32 GB of memory · 4 sticks · 3200 MT/s · dual channel · 4 of 4 slots used.` or `8 GB of memory · 1 stick · 2400 MT/s · single channel · 1 of 2 slots used.` or `no memory sticks were found.`, the detail line names the slots used and the max memory, four tiles show the total, the stick count, the speed and the slots, and a `copy summary` button puts plain lines on the clipboard. Each row shows the stick size, the type and form, the channel, the slot, the maker and part, and the speed on the right. A stick that runs below its rated speed or two sticks in one channel turn the card amber, the list stops at 8 rows and nothing is changed on the PC.
- **New `src/memory-info.js` and IPC `system:memory-info`**: the check reads `Win32_PhysicalMemory` and `Win32_PhysicalMemoryArray` through one hidden PowerShell call (no admin rights and no window), names the memory type from `SMBIOSMemoryType` with `MemoryType` as fallback, counts the channels from the bank labels, and reads the slot count and the max memory from the memory array. `preload.js` exposes `getMemoryInfo`.
- **Tests and docs**: new `test/memory-info.test.js` and `test/round100.browser.test.js` cover the PowerShell script, the stick parser, the real PC shape, the single stick laptop, the slow stick, the shared channel, the missing labels and slot array, the empty state, the 8-row cap, the DDR5 and fallback types, the size and speed formats, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.81.0.md` lists the sources. Renders `docs/renders/ezuryseth-memory-1810-*.png`.
- Version 1.81.0.

## 1.80.0 - 2026-12-23

- **Shutdown impact card**: startup budget now has a read-only `shutdown impact` card that reads the last Windows shutdown time and the services that slowed it down. The summary reads like `last shutdown 10.2 s · windows flagged it as slow · 1 item logged: GameInputSvc (1.0 s added).` or `last shutdown 8.0 s · no slow shutdown item was logged.` or `no shutdown records were found.`, the detail line names the shutdown day and time, four tiles show the last shutdown, the average, the slowest and the slow item count, and a `copy summary` button puts plain lines on the clipboard. Rows with 0.5 s or more added show the added time in amber, the card turns amber when Windows flagged the shutdown as slow or the items added 5 s or more, the list stops at 6 rows and nothing is changed on the PC.
- **New `src/shutdown-impact.js` and IPC `system:shutdown-impact`**: the check reads the Diagnostics-Performance event 200 and event 203 logs through `wevtutil` (no admin rights and no window), keeps the newest shutdown, matches the items to it by start time, drops duplicate names keeping the largest added time, sorts by the added time and names the slowest item. `preload.js` exposes `getShutdownImpact`.
- **Tests and docs**: new `test/shutdown-impact.test.js` and `test/round99.browser.test.js` cover the event filters, the newest shutdown group, the duplicate filter, the sort, the calm and plural lines, the empty state, items with no record, the 6-row cap, the wevtutil args, the failing runner and the card at 1920, 1440 and 390 px; `docs/research/round-1.80.0.md` lists the sources. Renders `docs/renders/ezuryseth-shutdown-impact-1800-*.png`.
- Version 1.80.0.

## 1.79.0 - 2026-12-23

- **Pending restart card**: PC health now has a read-only `pending restart` card that reads the flags Windows sets when it wants a restart: a Windows update, a servicing package, file changes queued for the next start and a computer rename. Each row shows the flag, a plain line and the state (`waiting`, `clear` or `could not read`); waiting rows come first and show the state in amber. The summary reads like `2 restart flags are set: file changes and computer name.` or `no restart flag is set right now.`, the detail line says the check is read-only, and a `copy summary` button puts plain lines on the clipboard. Nothing is changed on the PC.
- **New `src/pending-restart.js` and IPC `system:pending-restart`**: the check reads the Windows Update `RebootRequired` key, the servicing `RebootPending` and `PackagesPending` keys, the `WinSxS\pending.xml` file and the computer name pair with `reg query` (no admin rights and no window), and reads the file rename list with one small PowerShell read that returns only the count and three file names. `preload.js` exposes `getPendingRestart`.
- **Tests and docs**: new `test/pending-restart.test.js` and `test/round98.browser.test.js` cover the count format, the registry value parser, the rename list parser, the waiting-first order, the clean state, the singular lines, the servicing package and `pending.xml` cases, the unknown flags, the runner calls, the non-Windows and failing runner paths and the card at 1920, 1440 and 390 px; `docs/research/round-1.79.0.md` lists the sources. Renders `docs/renders/ezuryseth-pending-restart-1790-*.png`.
- Version 1.79.0.

## 1.78.0 - 2026-12-23

- **Startup impact card**: startup budget now has a read-only `startup impact` card that reads the slow start items Windows logged at the last start and lists them, slowest first, with the app or service name, the friendly name, the total time to start and how much longer it took than usual. Items that took 5 s or more longer than usual show the added time in amber. The summary reads like `4 items logged at the last start · 3 took over 5 s longer than usual · slowest MsMpEng.exe (77.3 s longer).` or `no slow startup items were logged.`, the detail line names the start day and time, and a `copy summary` button puts plain lines on the clipboard. The newest start is read, duplicates by name keep the largest added time, the list stops at 8 rows and nothing is changed on the PC.
- **New `src/startup-impact.js` and IPC `system:startup-impact`**: the check reads the Diagnostics-Performance event 101 log through `wevtutil` (no admin rights and no window), keeps event 101 from that provider only, groups events by the start time, drops duplicate names, sorts by the added time and names the slowest item. `preload.js` exposes `getStartupImpact`.
- **Tests and docs**: new `test/startup-impact.test.js` and `test/round97.browser.test.js` cover the time format, the event filter, the newest start group, the duplicate filter, the sort, the 5 s amber line, the singular and plural summaries, the empty state, the 8-row cap, the StartTime fallback, the IPC wiring and the card at 1920, 1440 and 390 px; `docs/research/round-1.78.0.md` lists the sources. Renders `docs/renders/ezuryseth-startup-impact-1780-*.png`.
- Version 1.78.0.

## 1.77.0 - 2026-12-23

- **Hosts file card**: PC health now has a read-only `hosts file` card that reads the Windows hosts file and lists the custom lines that change where site names go. Lines that point at `0.0.0.0`, `127.0.0.1`, `::` or `::1` are named `blocked` and stay calm; lines that point at any other address are named `redirected`, come first and turn the card amber. The summary reads like `no custom entries in the hosts file.` or `3 custom entries · 2 blocked · 1 redirected.`, the detail line names the day the file changed, and a `copy summary` button puts plain lines on the clipboard. Comments, blank lines, junk lines and the `localhost` lines are left out, and the list stops at 12 rows. Nothing is edited on the PC.
- **New `src/hosts-file.js` and IPC `system:hosts-file`**: the check reads `C:\Windows\System32\drivers\etc\hosts` with plain Node file reads (no PowerShell, no admin rights and no window), reads IPv4 and IPv6 addresses and sorts redirected lines first. `preload.js` exposes `getHostsFile`.
- **Tests and docs**: new `test/hosts-file.test.js` and `test/round96.browser.test.js` cover the address checks, the parser, the three-name cap, the clean state, the custom report, the 12-row cap with a late redirect, the missing and unreadable states, the summary, the detail line, the copy text, the IPC wiring and the card at 1920, 1440 and 390 px; `docs/research/round-1.77.0.md` lists the sources. Renders `docs/renders/ezuryseth-hosts-file-1770-*.png`.
- **Empty check boxes**: an empty PC health list now says `reading…` while the check runs and `nothing to list` when the check finished with no rows, instead of `nothing read yet`.
- Version 1.77.0.

## 1.76.0 - 2026-12-23

- **Recovery and repair card**: PC health now has a read-only `recovery and repair` card that reads the Windows Recovery Environment state and lists the four repair steps in order: `DISM /Online /Cleanup-Image /RestoreHealth`, `sfc /scannow`, `chkdsk C: /scan` and `chkdsk C: /f /r`. The summary reads like `recovery environment is on · windows reset and repair tools are ready.` or `recovery environment is off · windows reset and repair tools may not work.`, with a `check recovery` button, a `copy steps` button that puts the plain guide on the clipboard and a `copy` button on every step that copies just that command. When the recovery environment is off or not found, the card turns amber and puts `reagentc /enable` first. Nothing is run or changed on the PC.
- **New `src/recovery-repair.js` and IPC `system:recovery-repair`**: the check reads `C:\Windows\System32\Recovery\ReAgent.xml` with no PowerShell, no admin rights and no window, reads the BCD id, the recovery location and the install state, and names the state `on`, `off`, `not found` or `unknown`. `preload.js` exposes `getRecoveryRepair`.
- **Tests and docs**: new `test/recovery-repair.test.js` and `test/round95.browser.test.js` cover the XML attribute reader, the enabled and disabled ReAgent.xml states, the four repair steps, the off and missing states with the `reagentc /enable` step first, the summary, the detail line, the copy text, the per-step copy button, the IPC wiring and the card at 1920, 1440 and 390 px; `docs/research/round-1.76.0.md` lists the sources. Renders `docs/renders/ezuryseth-recovery-repair-1760-*.png`.
- Version 1.76.0.

## 1.75.0 - 2026-12-23

- **Driver dates card**: PC health now has a read-only `driver dates` card that lists the third-party drivers on this PC, oldest first, with the device name, the maker, the version and the date. The summary reads like `26 third-party drivers · 2 older than 5 years · oldest 2020-05-27 (AMD Special Tools Driver).` or `no third-party drivers were found.`, with a `check drivers` button and a `copy summary` button that puts plain lines on the clipboard. Drivers older than 5 years show their date in amber, Microsoft drivers are left out, and nothing is installed or changed on the PC.
- **New `src/driver-dates.js` and IPC `system:driver-dates`**: the check asks `Win32_PnPSignedDriver` through PowerShell, keeps the drivers that do not come from Microsoft, drops duplicates, sorts oldest first and shows the 12 oldest. `preload.js` exposes `getDriverDates`.
- **Tests and docs**: new `test/driver-dates.test.js` and `test/round94.browser.test.js` cover the WMI date parser, the Microsoft filter, the duplicate filter, the sort, the summary, the detail line, the copy text, the 12-row cap, the IPC wiring and the card at 1920, 1440 and 390 px; `docs/research/round-1.75.0.md` lists the sources. Renders `docs/renders/ezuryseth-driver-dates-1750-*.png`.
- Version 1.75.0.

## 1.74.0 - 2026-12-23

- **Restore points card**: PC health now has a read-only `restore points` card that lists the System Restore points on this PC, newest first, with the date, the description and the type (`windows update`, `settings change`, `driver install`, `application install`, `application uninstall` or `cancelled operation`). The summary reads like `2 restore points · latest 2026-12-22 21:33 (Windows Update).` or `no restore points found.`, with a `check restore points` button and a `copy summary` button that puts plain lines on the clipboard. When there are no restore points the card turns amber and names System Protection, and nothing is created or changed on the PC.
- **New `src/restore-points.js` and IPC `system:restore-points`**: the check runs `Get-ComputerRestorePoint` through PowerShell, reads the sequence number, description, creation time and type, sorts newest first and caps the list at 20 rows. `preload.js` exposes `getRestorePoints`.
- **Tests and docs**: new `test/restore-points.test.js` and `test/round93.browser.test.js` cover the WMI date parser, the type labels, the sort, the summary, the detail line, the copy text, the empty state, the IPC wiring and the card at 1920, 1440 and 390 px; `docs/research/round-1.74.0.md` lists the sources. Renders `docs/renders/ezuryseth-restore-points-1740-*.png`.
- Version 1.74.0.

## 1.73.0 - 2026-12-23

- **Windows settings card**: PC health now has a read-only `windows settings` card that reads six Windows settings: fast startup, hibernation, storage sense, reserved storage, the Windows Update pause and Windows activation. Each row shows the setting, a plain guidance line and the state (`on`, `off`, `paused until ...`, `activated`, `not activated` or `unknown`), with a summary like `6 settings · 3 on · 2 off · 1 paused.` or `6 settings · all on.`, a `check settings` button and a `copy summary` button that puts plain lines on the clipboard. A paused update or a Windows that is not activated turns the card amber, and nothing is changed on the PC.
- **New `src/windows-settings.js` and IPC `system:windows-settings`**: five settings come from `reg query` (no admin rights, no PowerShell) and Windows activation comes from `SoftwareLicensingProduct` through PowerShell CIM; a value that cannot be read is named `unknown`. `preload.js` exposes `getWindowsSettings`.
- **Tests and docs**: new `test/windows-settings.test.js` and `test/round92.browser.test.js` cover the parser, the states, the summary, the detail line, the copy text, the IPC wiring and the card at 1920, 1440 and 390 px; `docs/research/round-1.73.0.md` lists the sources. Renders `docs/renders/ezuryseth-windows-settings-1730-*.png`.
- Version 1.73.0.

## 1.72.0 - 2026-12-23

- **Security card**: PC health now has a read-only `security` card that checks six Windows security settings: firewall (domain, private and public profiles), real-time protection, secure boot, memory integrity, user account control and smartscreen. Each row shows the setting, a plain guidance line and the state (`on`, `off`, `partial`, `unknown` or `not supported`), with a summary like `4 of 6 checks are on · 2 need a look.` or `all 6 security checks are on.`, a `check security` button and a `copy summary` button that puts plain lines on the clipboard. Settings that are off or partial come first and turn the card amber, and nothing is changed on the PC.
- **New `src/security-check.js` and IPC `system:security-check`**: the check reads six registry values with `reg query`, needs no admin rights and no PowerShell, and returns `unknown` when a value cannot be read and `not supported` when the PC does not report Secure Boot. `preload.js` exposes `getSecurityCheck`.
- **Tests and docs**: new `test/security-check.test.js` and `test/round91.browser.test.js` cover the parser, the states, the summary, the detail line, the copy text, the IPC wiring and the card at 1920, 1440 and 390 px; `docs/research/round-1.72.0.md` lists the sources. Renders `docs/renders/ezuryseth-security-1720-*.png`.
- Version 1.72.0.

## 1.71.0 - 2026-12-23

- **Logon tasks card**: the startup budget section now has a read-only `logon tasks` card that lists the third-party scheduled tasks that run at logon or boot, which Task Manager startup apps do not show. Each row shows the task path, the trigger (`at logon`, `at boot` or `at logon and boot`), the command and the state (`enabled`, `disabled` or `hidden`), with four tiles for tasks, at logon, at boot and disabled, and a `copy summary` button that puts plain lines on the clipboard. Microsoft tasks are counted and left out, hidden enabled tasks are marked in amber, and nothing is changed on the PC.
- **New `src/logon-tasks.js` and IPC `system:logon-tasks`**: the scan reads the task files in `Windows\System32\Tasks` with a time budget, a depth limit of 6 and a file cap, decodes UTF-16 LE, UTF-16 BE and UTF-8 task files, reads the URI, triggers, enabled and hidden settings and the first command, and returns a summary like `5 logon tasks · 4 enabled · 1 disabled · 1 hidden.`. `preload.js` exposes `getLogonTasks`.
- **Tests and docs**: new `test/logon-tasks.test.js` and `test/round90.browser.test.js` cover the parser, the encodings, the built-in filter, the states, the summary, the copy text, the IPC wiring and the card at 1920, 1440 and 390 px; `docs/research/round-1.71.0.md` lists the sources. Renders `docs/renders/ezuryseth-logon-tasks-1710-*.png`.
- Version 1.71.0.

## 1.70.0 - 2026-12-22

- **System space block**: the storage card now has a read-only `system space` block that measures the big Windows files and folders that Windows Storage hides under "System & reserved": hibernation file, page file, swap file, previous Windows install, Windows Update cache, Delivery Optimization cache, Windows Installer cache, crash dumps, Windows temp, plus WinSxS and System Restore points named as not counted. Each row shows its size and plain guidance (for example `powercfg /h off` for hibernation and `DISM /Online /Cleanup-Image /StartComponentCleanup` for WinSxS), missing and unreadable items are named, and a `copy summary` button puts the lines on the clipboard. Nothing is deleted, no admin rights are needed and every folder walk is bounded by time, depth and entry count.
- **New `src/system-space.js` and IPC `storage:system-space`**: the scan reads only file sizes on the system drive, sorts the biggest counted item first, marks a folder walk that hit its budget as `partial`, and returns a summary like `18 GB counted · 8 items · 1 not present · 2 not counted`. `preload.js` exposes `getSystemSpace`.
- **Tests and docs**: new `test/system-space.test.js` and `test/round89.browser.test.js` cover the scan, the states, the summary, the copy text, the IPC wiring and the block at 1920, 1440 and 390 px; `docs/research/round-1.70.0.md` lists the sources. Renders `docs/renders/ezuryseth-system-space-1700-*.png`.
- Version 1.70.0.

## 1.69.0 - 2026-12-22

- **New look for the whole app**: the Ink & Rose layer now has a clearer surface scale, a floating pill section navigator with a solid active tab, tile-style brief facts, a tinted next-step callout that changes colour with its state, and a larger display headline on the main card, and a clearer simple/advanced pill in the header that keeps its saved choice. All boxes stay flat: no gradients, no coloured shadows and no glow.
- **Clearer health and storage cards**: the score gauge has rounded ends, the bottleneck strip and the storage runway use a coloured left edge for their state, the stability, devices and Windows updates cards show a dashed `nothing read yet` box until you press the button, and the large files, disk breakdown, duplicate files and recycle bin blocks sit in their own panels.
- **Calmer motion and states**: hover, press and focus states are consistent across buttons, rows and chips, bars and the score gauge ease to their new value, the quick action arrow slides on hover, and every new transition stops under reduced motion. The quick facts no longer fade in on load.
- **Tests and docs**: `test/style.test.js`, `test/redesign.test.js` and `test/theme.test.js` still pass; the full browser suite and `tools/render-pages.js` cover the new layout at 1920, 1440 and 390 px. Research note `docs/research/round-1.69.0.md` lists the references.
- Version 1.69.0.

## 1.68.0 - 2026-12-22

- **Device check card**: PC health now lists present Windows devices with a problem code, with the plain meaning of each code from the Microsoft Learn Device Manager table (for example code 10 "This device cannot start." and code 28 "The drivers for this device are not installed."). Disabled devices are named as disabled, devices that are not connected are left out, and a `copy summary` button puts the plain lines on the clipboard. Read-only, no admin rights, off the boot path.
- **Windows updates card**: PC health now shows the last installed update, the recent KB updates with their dates, how many are security updates and whether Windows asked for a restart. It reads `Win32_QuickFixEngineering` and the existing restart flags, and a `copy summary` button puts the lines on the clipboard. Read-only, no admin rights, off the boot path.
- **App crashes in the stability card**: the stability card now also reads Application Error events (Event ID 1000) from the Application log, names the top apps that crashed in the last 7 days and the module that failed, and adds them to the event list and the copy text.
- **New `src/device-problems.js`, `src/update-history.js` and `src/stability-report.js` app crash parser**: IPC `system:device-problems` and `system:update-history` through `preload.js`; the stability card runs a third `wevtutil` query on the Application log and still shows restarts and errors if that log cannot be read.
- **Tests and docs**: new `test/device-problems.test.js`, `test/update-history.test.js` and `test/round88.browser.test.js` cover the parsers, the plain lines, the copy text, the IPC wiring and both cards at 1920, 1440 and 390 px; `docs/research/round-1.68.0.md` lists the sources. Renders `docs/renders/ezuryseth-devices-1680-*.png` and `docs/renders/ezuryseth-win-updates-1680-*.png`.
- Version 1.68.0.

## 1.67.0 - 2026-12-22

- **Temp age rule**: the cleanup pass now keeps temp files newer than 24 hours in the user temp folder and Windows Temp. Old files are cleared as before, browser caches and shader caches have no age rule, and the cleanup estimate shows how many recent items were kept. The temp chip note names the rule.
- **Setup check split**: the setup check, its history, the HTML and JSON export and the next step strip now live in `renderer/doctor.js` instead of the 6,300-line `renderer/app.js`. The page loads `doctor.js` after `app.js`, both share the global scope, and the tests read them as one source.
- **One byte formatter**: the five copies of `formatBytes` in `src/` now share `src/format-bytes.js` with the same rounding rules, and the single-instance lock is restored (or the app quits) when an elevation request fails.
- **Tests and docs**: new `test/format-bytes.test.js`, `test/temp-age.test.js` and `test/doctor-split.test.js` cover the shared formatter, the 24-hour temp rule, the estimate, the split script order and the lock restore; `docs/research/round-1.67.0.md` lists the sources.
- Version 1.67.0.

## 1.66.0 - 2026-12-22

- **Stability card**: the PC health section reads the Windows System event log on demand and shows unexpected restarts (Kernel-Power 41 and EventLog 6008, last 30 days), blue screens with the stop code (BugCheck 1001 and the code inside Kernel-Power 41), and the top system error sources of the last 7 days. One crash logged by several events counts once. A `copy summary` button puts the plain lines on the clipboard. Read-only, no admin rights, off the boot path.
- **Windows boot card**: the startup budget section reads the last five Windows starts from the Diagnostics-Performance log (event 100) and shows the total boot time, the average, the slowest start, how many starts Windows flagged as slow, and one bar per start. A slow average adds a plain hint to review startup apps. Read-only, no admin rights, off the boot path.
- **New `src/event-log.js`, `src/stability-report.js` and `src/boot-times.js`**: both cards read the event log through `wevtutil.exe` with no shell and no PowerShell, parse the XML field names that are the same on every Windows language, and merge the 41, 6008 and 1001 records of one crash. IPC `system:stability` and `system:boot-times` through `preload.js`.
- Research note `docs/research/round-1.66.0.md` compares Event Viewer, Reliability Monitor, WhoCrashed, BlueScreenView and BootRacer; the event log history was the shared gap.
- New tests `test/stability-report.test.js`, `test/boot-times.test.js` and `test/round87.browser.test.js` cover the parsers, the summaries, the copy text, the IPC wiring and both cards at 1920, 1440 and 390 px. Renders `docs/renders/ezuryseth-stability-1660-*.png` and `docs/renders/ezuryseth-boot-1660-*.png`.
- Version 1.66.0.

## 1.65.0 - 2026-12-22

- **Safer auto-update**: the app checks the release tag, the exact asset name, its size, its SHA-256 digest and its GitHub download URL before it downloads anything. A restored update is checked again right before the swap, a wrong size or digest is dropped, and a failed re-check keeps the update that is already available.
- **No double install**: the update card locks in an `installing…` state before the hidden command starts, so a second click cannot start a second installer.
- **Recycle Bin card from 1.64.0**: storage headroom shows how many files and bytes Windows keeps in the Recycle Bin, the largest item and a two-click empty button; the 1.64.0 release is now part of `main`.
- New offline tests in `test/auto-update-flow.test.js` and `test/github-update.test.js` cover the whole check, download, verify and install path with local mocks; `src/github-update.js` adds `releaseVersion`, `isSecureDownloadUrl` and the size check in `verifySha256`. The live release check is opt-in with `EZURYSETH_LIVE_FEED=1`, so `npm test` stays offline.
- Version 1.65.0.

## 1.64.0 - 2026-12-22

- **Recycle Bin card**: storage headroom now shows how many files and how many bytes Windows keeps in the Recycle Bin (largest item named), with a two-click empty button: the first click explains that deleting is permanent, the second clears the bin and reports the space freed. The card sits under duplicate files in Simple and Advanced, reads through the Windows shell namespace (`Shell.Application.NameSpace(10)`), and nothing is deleted on the first click, on cancel or on scan.
- **New `src/recycle-bin.js`** (`parseRecycleSummary`, `recycleSummaryText`, `recycleConfirmText`, `measureRecycleBin`, `emptyRecycleBin`), IPC `storage:recycle` / `storage:recycle-empty` through `preload.js`, a card checked at 1920, 1440 and 390 px, and `test/recycle-bin.test.js`.
- Research note `docs/research/round-1.64.0.md` compares Microsoft PC Manager, BleachBit, CCleaner, Wise Disk Cleaner, PrivaZer, Glary Utilities, O&O ShutUp10++ and privacy.sexy; the Recycle Bin was the shared gap.
- README rewritten shorter with install and download buttons; version 1.64.0.

## 1.63.0 - 2026-12-21

- **Copy the cleanup preview**: after `measure cleanup`, a new `copy preview` button puts the read-only preview of the next pass on the clipboard: the summary line (`700 MB in 1,240 files can be freed by the pass.`) followed by one line per folder, biggest first (`Browser cache: 2 MB in 20 files`). The button stays disabled until a measurement found something to clear, and a toast names the result (`Cleanup preview copied.`).
- New `src/estimate-preview.js` (`estimatePreviewText`, `estimateSummary`, `estimateGroups`, `formatBytes`), IPC `cleanup:preview` through `preload.js`, and `test/estimate-preview.test.js`.
- Version 1.63.0.

## 1.62.0 - 2026-12-21

- **Copy digest of the saved passes**: new `copy digest` button in the last pass card actions. It puts a plain-text digest on the clipboard, one short line per saved pass, newest first (up to five): `2026-12-21 · Clean pass · Standard optimization · 700 MB freed · 1,240 files · 2 in use · 8.4 s`. Junk entries are skipped and a missing number never becomes zero; the button stays disabled until there is a saved pass, and a toast names the result (`Pass digest copied.`).
- New `src/pass-digest.js` (`passDigest`, `passDigestLine`, `formatBytes`, `formatSeconds`, `formatDay`, `statusLabel`), IPC `passes:digest` through `preload.js`, and `test/pass-digest.test.js`.
- Version 1.62.0.

## 1.61.0 - 2026-12-21

- **Settings backup on the last pass card**: two new buttons, `copy settings backup` and `restore settings`. The backup is a small JSON envelope on the clipboard with the choices a person makes (`autoOptimize`, `cachePicks`, `tempPick`, `remindDays`, `keepList`, `scanSkip`, `restorePointPick`, `portProfiles`, `portWatch`); saved runs and history stay where they are. Restore reads the clipboard, validates the text, rejects junk with a short reason, passes the same sanitizing as a normal save, and reloads the window so every switch shows the restored value.
- New `src/settings-backup.js` (`backupText`, `parseBackup`, `pickSettings`), IPC `settings:export` / `settings:restore` and one shared `applyPreferences` save path; `test/settings-backup.test.js` covers the envelope, junk rejection, a store round trip that keeps history, and the wiring.
- Version 1.61.0.

## 1.60.0 - 2026-12-21

- **Verified SHA-256 badge on the update card**: once the download passes the SHA-256 check, the card reads `Version 1.60.0 is ready (SHA-256 1a2b3c4d… verified). Restart to install it.` New pure helper `shortDigest(digest)` in `src/update-feed.js` (first 8 hex characters of the digest, from `sha256:<hex>` or a bare hash, empty for junk); `main.js` appends the badge only when the asset carries a digest.
- `test/update-e2e-159.test.js`: new `shortDigest` checks (prefixed, bare, upper case, junk, short hash) and the main.js wiring.
- Version 1.60.0.

## 1.59.0 - 2026-12-21

- **Time left on the update card**: the progress line now ends with the estimate from the remaining bytes and the smoothed rate: `Downloading the update… 42% (48 of 114 MB) · 3.2 MB/s · 21s left.` Under a minute it reads seconds (`12s left`), then `2 min left`, then `1h 5m left`; unknown total or zero rate adds nothing. New pure helper `formatEta(remainingBytes, bytesPerSecond)` in `src/update-feed.js`, covered in `test/update-e2e-159.test.js`.
- Version 1.59.0.

## 1.58.1 - 2026-12-20

- **Download speed on the update card**: the progress line now shows the live rate (`Downloading the update… 42% (48 of 114 MB) · 3.2 MB/s.`) from a smoothed byte sample; slow lines read in KB/s and a burst of chunks cannot spike the number.
- **Update path proven end to end**: `test/update-e2e-159.test.js` covers a dropped connection resuming with a Range request and passing SHA-256, a slow stream that is not killed (idle-only timeout, no 120 s whole-file abort), the 1.57.0 setup plan (`/S /D=` last and unquoted, hidden cmd, quit after spawn) and the real latest release feed whose API SHA-256 matches `SHA256SUMS.txt`.

## 1.58.0 - 2026-12-20

- **Update install path fixed**: the setup used to start while the old app was still quitting, so it saw the old process and the new app could hit the single-instance lock and exit. Now one hidden cmd waits two seconds after the old app quits and then starts the installer silently in the folder the app already lives in (`/S /D=<folder>`), or the new portable exe with `--updated`; no console shows. SHA-256 is verified again right before the swap and settings stay in `%APPDATA%`.
- **Round 85 tests for the update install path**: `test/round85.test.js` checks that the install leaves through one hidden cmd that waits and starts the installer (or the portable exe with `--updated`), that SHA-256 is verified again before the swap, and that the app quits only after the command is spawned.
- **Unit tests**: `test/install-plan.test.js` covers the portable and setup plans, the `/D=` rule (last and unquoted), spaces in the folder, the delay bounds and the hidden command line.

## 1.57.0 - 2026-12-19

- **Ancestor chain in the process details card**: one read-only Windows CIM lookup now walks the parent chain from the port's process upward (up to five ancestors, loops and repeated pids cut, names clipped to 80 characters). The card shows a `chain` row right after `parent` — `node.exe (4321) ← pwsh.exe (1200) ← explorer.exe (800) ← userinit.exe (300)` — so it answers what started the process that holds the port. Rows without a chain (older builds, protected processes) keep the seven rows they had before. Nothing is stopped, started or changed.
- **Round 84 browser test and renders**: `test/round84.browser.test.js` opens the card in Chromium at 1920, 1440 and 390 px, checks the chain row, its order and its wrapping, and a row without a chain; `tools/render-pages.js` writes `ezuryseth-port-chain-1570-{1920x1080,1440x900,390x844}.png`. `test/port-details.test.js` covers the chain parser (single object, repeats, bad pids, cap, long names) and the bounded script.

## 1.56.0 - 2026-12-19

- **Process details card for listening ports**: every row in the listening ports card has an `info` button that reads the process behind the port (name, pid, owner, exe path, command line, parent process and start time) with a read-only Windows CIM lookup; nothing is stopped or changed and no administrator rights are needed. A process that already exited shows the reason (`That process is no longer running.`) with no stale rows, and the card fits at 1920, 1440 and 390 px.
- **Copy path and command line buttons**: the details card has `copy path` and `copy command` buttons that copy the executable path or the full command line and flash `copied` for 900 ms; they stay disabled when Windows hides the field for a protected process.
- **Round 83 browser test and renders**: `test/round83.browser.test.js` opens the card in Chromium at three widths, checks the rows, the copy buttons, the finished-process message and no sideways scroll; `tools/render-pages.js` writes `ezuryseth-port-details-1560-{1920x1080,1440x900,390x844}.png`. `test/port-details.test.js` covers the parser, the pid validation and the PowerShell failures.

## 1.55.0 - 2026-12-19

- **Automatic update checks**: the app checks GitHub when it opens, every 10 minutes while it stays open, and when the window regains focus (at most once a minute). The update pill shows only when a newer release exists, with the short changelog.
- **Watched ports**: the listening ports card can pin a port from its row; chips show `watching :3000 · open (node)` or `watching :3000 · closed`, and a later scan that opens or closes a watched port raises a toast. The list is saved in settings.
- **Round 82 browser test and renders**: watched ports pinned, restored from prefs, opened and closed toasts at 1920, 1440 and 390 px.

## 1.54.1 - 2026-12-19

- **English-only installer and uninstaller**: the NSIS setup now lists only English (US) as its language, so the wizard, buttons and uninstall prompts never follow a Spanish Windows locale.
- **Round 75 browser test matches the new ports copy**: the ports card now says Repair all closes exposed listeners held by ordinary user processes, never Windows services; the test expected the old sentence.
- **CI green end to end**: the lockfile integrity fix plus this test repair let the full CI and the Windows release workflow pass and publish 1.54.1.

## 1.54.0 - 2026-12-19

- **Repair all button**: the listening ports card now counts the exposed listeners held by ordinary user processes and offers `repair all (N)`. The main process scans the ports again, accepts only pids that are still flagged and never touches Windows services, Explorer or the app itself; cancel stops between processes; a result line and a toast say what closed, failed or got skipped, and the card re-scans afterwards.
- **Lockfile integrity fix**: the 1.53.0 bump had rewritten `mime-db` to 1.53.0 with the wrong integrity hash, so `npm ci` failed in CI and the 1.53.0 release never published; `mime-db` is back at 1.52.0 with its real hash.
- **Round 81 browser test and renders**: `repair all` end to end in Chromium at 1920, 1440 and 390 px, including cancel and a failed repair that keeps the page alive.

## 1.53.0 - 2026-12-19

- **Update stages rail**: the update card now shows the four real stages of an update (`download`, `verify`, `ready`, `restart`) with the current step highlighted and done steps checked. It follows the live status: available/downloading lights download, downloaded checks download, verify and ready and lights restart. A 1.2 s pulse marks the current step and stops under reduced motion.
- **Repaired the one red browser test**: `test/round75.browser.test.js` expected the loopback `node :3000` row without the `open`/`copy` buttons added in 1.50 and 1.51. The expectation now matches the real card; all browser tests pass.
- **Pack and release**: `npm run check` (English gate, lint, 429 tests, e2e) and `npm run test:ui` pass; `npm run renders` writes the new `ezuryseth-update-steps-1530-{1920x1080,1440x900,390x844}.png`; `npm run pack` builds the 1.53.0 unpacked app and the release publishes the NSIS installer, portable exe and `SHA256SUMS.txt`.

## 1.52.0 - 2026-12-18

- **Robust update download**: downloads retry and resume from the saved bytes with a Range request, the 2-minute total timeout is gone (only silence between chunks times out), the progress bar updates at most every 150 ms, and a stalled or failed download shows "retry download" without breaking the window.
- **Saved port profiles and report**: the listening ports card can save the shown ports as a named profile; the chip counts how many of its ports are running now and marks their rows; the report button writes one plain-text report with ports, profiles, battery and performance score.
- **Round 80 browser test and renders at three widths**: `test/round80.browser.test.js` saves a profile, reloads the page with postgres closed, checks the chip and marked rows, the report file and delete; `tools/render-pages.js` writes `ezuryseth-port-profile-1052-{1920x1080,1440x900,390x844}.png`.

## 1.51.0 - 2026-12-18

- **Copy a local port URL**: each loopback listener that speaks HTTP now has a `copy` button next to `open` in the listening ports card. It copies `http://localhost:<port>` with the Electron clipboard and falls back to the browser clipboard, shows `copied` for 900 ms, then returns to `copy`. Hover and press use a 160 ms transform and opacity transition, off under reduce motion.
- **Copy only on loopback http ports**: exposed listeners and non-web services (`ssh`, `dns`, `rpc`, `smb`, `rdp`, database ports, `steam`) get no copy button.
- **Round 79 browser test and renders at three widths**: `test/round79.browser.test.js` clicks `copy` on a loopback dev port, checks the clipboard call, the `copied` label and the return to `copy`, and that the button stays inside the frame at 1920, 1440 and 390 px; `tools/render-pages.js` writes `ezuryseth-port-copy-1051-{1920x1080,1440x900,390x844}.png`.
- Docs: README lists the new button.

## 1.50.0 - 2026-12-18

- **Open a local port in the browser**: each loopback listener that speaks HTTP (for example a dev server on 3000) now has an `open` button in the listening ports card. It asks the main process to open `http://localhost:<port>` in the default browser; the main process accepts only `http://localhost` or `http://127.0.0.1` with a port.
- **Open button on loopback http ports only**: exposed listeners and non-web services (`ssh`, `dns`, `rpc`, `smb`, `rdp`, database ports, `steam`) get no button. The button has a 160 ms transform/opacity hover, off under reduce motion.
- **Round 78 browser test and renders at three widths**: `test/round78.browser.test.js` checks the button on a loopback dev port, its absence on an exposed port and on postgres, the URL sent to the main process, and that the row fits at 1920, 1440 and 390 px; `tools/render-pages.js` writes `docs/renders/ezuryseth-port-open-1050-{1920x1080,1440x900,390x844}.png`.

## 1.49.0 - 2026-12-18

- **Ports summary line**: above the listening ports list a single line counts the shown rows (`4 ports · 2 exposed · 2 loopback · 4 well known`); it follows the filter, scope and search, rises in 160 ms with transform and opacity only and stays still under reduced motion.
- **Simple and Advanced views**: the title bar has a visible `advanced` / `simple` switch. Simple is the default view (the cleanup pass and the key facts); Advanced shows the full tools panel. The choice is saved in `localStorage` (`ezuryseth-mode`) and restored before the first paint.
- **Update pill only when there is an update**: the header update control and its short changelog appear only when GitHub reports a newer release (available, downloading or downloaded); up to date, idle and a failed check keep it hidden.
- `test/round76.browser.test.js` checks the summary line at 1920, 1440 and 390 px; `test/round77.browser.test.js` clicks the Simple/Advanced switch, reloads to prove the choice is remembered and checks the update pill in its four states.

## 1.48.0 - 2026-12-17

- **Well-known port tags on listening ports**: each row of the read-only ports card now shows a small tag next to the port when it is a common service (for example `ssh`, `http`, `https`, `smb`, `rdp`, `postgres`, `redis`, `steam`). The map is small and built in; a port outside it shows no tag. The tag rises in 160 ms with transform and opacity only, off under reduce motion; no new storage key and no network.
- `test/round76.browser.test.js` checks the `port-service` tags on every row at 1920, 1440 and 390 px (three of four stubbed ports are known, `3000` is tagged `dev`).
- Docs: README lists the new tags.

## 1.47.0 - 2026-12-17

- **Copy ports as a Markdown table**: the listening ports card adds a `copy table` button next to `copy list` and `save csv`. It copies the visible rows (filter, scope and sort applied) as a GitHub-flavoured table with the columns `process | port | address | pid | scope`, escaping pipes and newlines so a process with a weird name cannot break the table.
- `test/round76.browser.test.js` clicks `copy table` at 1920, 1440 and 390 px and checks the header, the separator row, the four rows in the current sort order and the copied count toast.
- Docs: README lists the new button.

## 1.46.0 - 2026-12-17

- **Listening ports sort chips**: the read-only ports card adds `default order`, `exposed first` and `process a–z` chips; the rows re-render with a 160 ms ease-in slide (disabled with reduced motion), the chips report `aria-pressed`, and the filter, `copy list` and the new export keep the chosen order.
- **Save ports CSV**: a `save csv` button downloads `ezuryseth-listening-ports-YYYY-MM-DD.csv` with the visible rows (process, port, address, pid, scope) in the sorted order, quoted when a process name has a comma or quote.
- `test/round76.browser.test.js` drives the sort chips, the copied list and the CSV at 1920, 1440 and 390 px with no sideways scroll; `npm run renders` adds `ezuryseth-ports-sort-1920x1080.png`, `-1440x900.png` and `-390x844.png`.

## 1.45.0 - 2026-12-17

- **Update popover shows the last check**: the header pill opens a popover that now prints when the last check ran and what it found (`last checked 5 min ago · update 1.45.0`), next to the short changelog and the download action. `main.js` records `checkedAt` and the release page link on every check; `renderer/app.js` paints the line; `src/github-update.js` adds `updateCheckSummary`, `rememberedCheck`, `pickRelease` and `releasePageUrl` with `test/last-check.test.js`.
- `npm run renders` adds `ezuryseth-update-pill-1920x1080.png`, `-1440x900.png` and `-390x844.png` with the pill and the changelog popover inside the frame.

## 1.44.0 - 2026-12-16

- **Listening ports** in Advanced & restore: a read-only TCP listener scan from `Get-NetTCPConnection` lists address, port, process and PID, marks exposed vs loopback with filter chips and a text filter, and has a **copy list** button; nothing is changed and no administrator rights are needed. `src/listening-ports.js`, IPC `system:listening-ports`, `test/listening-ports.test.js` and `test/round75.browser.test.js` cover it.
- **Disk breakdown** in Storage headroom: a read-only scan adds real file sizes by type (videos, images, audio, documents, archives, installers, other) across downloads, documents, desktop and user temp, painted as flat bars with share, file counts and a **save csv** export; every walk is bounded by time, depth and entry count. `src/storage-breakdown.js`, IPC `storage:breakdown` and `test/storage-breakdown.test.js`.
- **Skip folders** in Storage headroom: saved folder names or relative paths stay out of the large file scan and the disk breakdown scan, shown as removable chips and stored in preferences; a rule matches whole path segments only and never deletes anything. `src/scan-skip.js`, IPC payload `skip`, `test/scan-skip.test.js`.
- `test/round73.browser.test.js` drives both scans, the skip chips and the CSV exports at 1366 and 390 px with no sideways scroll, and `npm run renders` adds the breakdown card at 1920, 1440 and 390 px.
- **Duplicate files** in Storage headroom: a read-only scan groups files of 1 MB or more by exact byte size, hashes only groups with two or more candidates with SHA-256, and lists the biggest groups with copies, wasted bytes and file names. Every walk, hash and group list is bounded; a **save csv** exports `ezuryseth-duplicate-files-YYYY-MM-DD.csv` and **show in folder** opens the first copy, while nothing is ever deleted. `src/duplicates.js`, IPC `storage:duplicates` and `test/duplicates.test.js`.
- **Breakdown change since last scan**: the disk breakdown saves its category snapshot in local storage and compares the next scan against it, printing a short line such as `vs last scan (2026-12-16): +1 GB videos · -512 MB archives`; the first scan says `first saved scan · the next scan shows what changed`. Pure `compareBreakdown` in `src/storage-breakdown.js` and `test/duplicates.test.js`.
- `test/round74.browser.test.js` drives both scans, the CSV export, the saved comparison and the 1366/390 px layout, and `npm run renders` adds `ezuryseth-duplicate-files-1920x1080.png`, `-1440x900.png` and `-390x844.png`.
- `npm run renders` adds `ezuryseth-ports-1920x1080.png`, `ezuryseth-ports-1440x900.png` and `ezuryseth-ports-390x844.png` for the ports card.

## 1.43.0 - 2026-12-16

- **Themes panel** in Advanced & restore: pick dark, light or rgb directly instead of only walking the header toggle, with the same saved choice and the badge and radio state kept in step with the toggle. The rgb pick runs the moving accent hue plus a short 2.8 s transform strip, and both hold still under `prefers-reduced-motion: reduce`. `renderer/theme.js` gains `set()`, `renderer/flat.css` holds the strip, and `test/theme.test.js` covers the picks and the strip rules.
- **Installed programs** in Advanced & restore: a read-only scan of the Windows uninstall keys lists programs by estimated size with version, publisher and install date, a filter and **copy list**; the badge and status name the count, the sized total and any truncation, and nothing is uninstalled. `src/installed-apps.js`, IPC `system:installed-apps`, `test/installed-apps.test.js` and `test/round72.browser.test.js` cover it.
- `test/round72.browser.test.js` drives both cards at 1366, 1280, 1024 and 360 px with no sideways scroll and no row outside the window, and `npm run renders` adds the themes panel at 1366, 1280, 1024 and 390 px.
- **Setup HTML report** download in **Check my setup**: a `save html` button writes a standalone, print-friendly `ezuryseth-setup-YYYY-MM-DD.html` with the overall state, summary line, all checks, the comparison with the previous check and the startup app names. No scripts, no external requests, no paths or machine names, and every value is escaped. `doctorHtmlText`, `escapeHtml` and `downloadDoctorHtml` in `renderer/app.js`.
- **Large files filter by folder and sort by size, age or name**: the read-only scan now keeps up to 20 files and the card adds folder chips with counts (`all`, `downloads`, `documents`, `desktop`, `temp`), a `largest`/`oldest`/`name` sort and a count line; the list shows ten rows and `save csv` exports the current filtered, sorted view. `largeFilesView`, `paintLargeFiles` in `renderer/app.js` and `storage:large-files` in `main.js`.
- **Startup apps detail list in Check my setup**: a read-only disclosure under the rows lists the startup app names, enabled first, with an enabled/disabled badge, capped at twelve with a `showing X of Y` count. Names only, no entry is changed. `renderDoctorStartup` in `renderer/app.js`.


## 1.42.0 - 2026-12-16

- **Windows build** row in **Check my setup**: a read-only read of the Windows release from the `CurrentVersion` registry key (build, revision, display version, edition). A Windows 11 release that still gets updates reads PASS with its last update date, a release past that date or any Windows 10 build reads WARN and names the date, a build outside the release table reads INFO, and a system without the probe reads INFO. `src/windows-version.js`, IPC `system:windows-version`, `test/windows-version.test.js` and `test/doctor.test.js` cover it.
- **Drive health** row in **Check my setup**: a read-only digest of the storage reliability counters the scan already reads — HealthStatus, media type and wear percent of the system drive. A healthy drive reads PASS with its wear, a `Warning` or `Unhealthy` status or 80% wear or more reads WARN, and a drive that reports neither reads INFO. The scan answer is reused for a minute, so **Run again** does not rescan the same disks. `src/drive-health.js`, IPC `system:drive-health` and `test/drive-health.test.js` cover it.
- The setup probes now run together when the panel opens, so the drive scan and the registry reads no longer wait for each other. A warning from either new row joins the setup summary line, the JSON export and **Next step**.
- `npm run renders` adds 1280x800 and 1024x768 full pages and a 1280 and 1024 shot of the setup panel, and checks the two rows are in the panel at every width. `test/round70.browser.test.js` drives both rows and **Run again** at 1366, 1280, 1024 and 360 px with no sideways scroll and no overlapping row.
- **Setup summary line**: **Check my setup** prints one flat line with the overall state, pass count, pass share, warn/fail counts and up to three checks that need attention, with a **copy line** button beside it and the same `summaryLine` in **save json**. No paths or machine names are included. `doctorSummaryLine` and `copyDoctorLine` in `renderer/app.js`.
- **Setup comparison vs previous check**: the setup history now saves each row's state and shows **vs previous check** under the bars with improved/regressed/changed rows (`term: pass → warn`) and the pass share delta; old history entries without row detail say so and still show the points delta. `setupHistoryChanges`, `renderSetupComparison` in `renderer/app.js`, flat CSS and reduced-motion support.
- **Setup history trend in Check my setup**: every completed read-only check is saved on this PC (last 14, eight flat bars) with the overall state, pass share, how many checks each state has and the points changed since the previous check; each bar names the date, state and pass count, and **clear** empties the saved trend. `setupHistoryEntry`, `setupHistorySummary` and `renderSetupHistory` in `renderer/app.js` with flat CSS and reduced-motion support.
- **Setup history JSON export and clear**: **save json** now includes the saved `history` array (time, overall state, pass/warn/fail/info counts and score) next to the 17 checks, with no paths or machine names; `test/round69.browser.test.js` drives the trend, reload persistence, JSON export and clear at 1366 and 390 px.

## 1.41.0 - 2026-12-16

- **Memory** row in **Check my setup**: a read-only check of the free memory share from the `os` module. Under ten percent free reads WARN and names the gigabytes, an unread system reads INFO, and it never runs a command or writes a value. `src/system-facts.js`, IPC `system:facts` and `test/system-facts.test.js` cover it.
- **Uptime** row in **Check my setup**: a read-only check of how long Windows has been up. Fourteen days or more reads WARN and suggests a restart, shorter reads PASS with days and hours, and an unread system reads INFO. `test/doctor.test.js` and `test/round68.browser.test.js` cover the states and the Run again refresh at desktop and 360 px widths.
- **install:silent** script: `npm run install:silent` builds the NSIS setup when `dist` has none, runs it headless with `/S` (no wizard, no console window, no popup), and checks the installed exe in the per-user folder. `--dir <folder>` installs elsewhere and `--no-build` uses the existing setup. `scripts/silent-install.js` and `test/silent-install.test.js` cover it.
- **Startup apps** row in **Check my setup**: a read-only summary of the existing startup app list with how many entries are enabled and disabled; twelve or more enabled entries read WARN and name the count, an empty list reads PASS, and an unread list reads INFO. The row refreshes on **Run again** and never changes an entry. `test/doctor.test.js` and `test/round67.browser.test.js` cover the states, the warning and the refresh at desktop and phone widths.
- **Power plan** row in **Check my setup**: a read-only check of the active Windows power plan. A power saver plan reads WARN and names the cap, a balanced, high performance or custom plan reads PASS with its name, and an unread or unsupported system reads INFO. `src/power-plan.js`, IPC `system:power-plan` and `test/round66.test.js` cover it.
- **Measure cleanup** now lists each chosen folder on its own line with its bytes and files, and names how many entries the keep list leaves in place (`N kept by the keep list`). The confirmation dialog clears the breakdown when a pick, the keep list or the dialog closes; `test/round66.test.js` and `test/round66.browser.test.js` cover the tally, the lines and the clear.
- **Pending restart** row in **Check my setup**: a read-only check of the Windows servicing, update and pending file rename flags. A pending flag reads WARN and names the reason; no flag reads PASS; a system without the check reads INFO. `src/reboot-pending.js`, IPC `system:reboot-pending` and `test/round65.test.js` cover it.
- **Measure cleanup** in the confirmation dialog: one read-only button measures the chosen temp and browser cache folders with the keep list applied and names the bytes and files the pass can free; nothing is deleted. `src/cleanup-estimate.js`, IPC `cleanup:estimate` and `test/round65.test.js` cover it.
- **Keep list** in the confirmation dialog: add names, folders or relative paths (`*.log`, `dev-cache`, `docs/keep`) and the pass leaves matching files and folders in place. Rules are saved on this PC and the receipt and summary count them as `N kept`. `src/keep-list.js`, `purgeDirectory` and `measureTree` in `src/optimizer.js`, `test/round64.test.js` cover it.
- **Large files** card in Storage headroom: a manual scan looks in downloads, documents, desktop and user temp with a time and depth cap, lists the top five files with size and age and opens one in its folder. Read-only, nothing is deleted. `src/large-files.js`, IPC `storage:large-files` and `storage:show-file`.
- **Create a restore point first** opt-in toggle in the confirmation dialog: when on and the app runs as administrator it runs `Checkpoint-Computer` before the pass, and the receipt names created, skipped or failed. Default off, saved on this PC. `src/restore-point.js`.
- **PC health week trend** under the score: one score sample per local day (last 30 kept) and a line like `+3 since last week` when a sample from about a week ago exists; an honest empty state otherwise.
- Lowercase sweep of visible labels, buttons, dialog text and aria labels across the page, plus the remaining dynamic button labels. `test/round64.browser.test.js` drives the keep list chips, restore point toggle, large file scan and week trend in a real headless page and is part of `npm run test:ui`.
- The Last pass card adds a **saved passes** strip: pass count, all-time freed space, the average measured pass and how the newest pass compares with that average (for example `71% above average`). Saved runs without a freed number count as passes and are not averaged as zero. **Save report** adds the same numbers as a `History summary` section. `historySummary`, `historyDeltaText` and `historySummaryLine` in `renderer/app.js`, covered by `test/pass-history.test.js`.
- **Recent passes** under the strip lists up to three saved passes; clicking one opens a dark saved pass dialog with the facts (when, profile, status, freed, files deleted, files in use, duration), one copyable line and **copy line**. Escape, the close button, the done button or a click outside closes it and returns focus to the row. The dialog joins the renders in `docs/renders/`; `test/round63.browser.test.js` drives every button in a real page.
- The Last pass card now has a **cleanup reminder**: pick off, every 3, 7, 14 or 30 days. The line under Last 7 days names the next due pass or says the pass is due with how old the last pass is. The interval is saved on this PC in `remindDays` (`src/reminder.js`, `normalizeRemindDays` in main and the store).
- **export csv** next to Save report downloads `ezuryseth-runs-YYYY-MM-DD.csv` with one quoted row per saved pass: when, profile, status, freed bytes, deleted files, files in use and duration. It stays disabled until one pass is saved. `test/reminder.test.js`, `test/reminder-ui.test.js` and `test/round62.browser.test.js` cover the states, the save, the reload and the download.
- The confirmation dialog shows **system temp files** next to the browser cache picks: user and Windows temp files are cleared by default, unchecking the chip keeps them in place for the pass, and the choice is saved on this PC. `normalizeTempPick` in `src/cache-picks.js`, `tempPick` in the optimizer and store, `test/temp-pick.test.js` and the round 61 browser test cover the filter, the store, the chip and the reload.
- **Save report** on the battery history card writes `ezuryseth-battery-YYYY-MM-DD.txt` to Downloads: charge, health, cycles, time left, the runway estimate and the capacity history summary, with no file paths. The button turns on once Windows battery data is read and the report text lives in `batteryReportText`; `test/battery-export.test.js` and the round 61 browser test cover the text and the real download.
- The theme button now walks three skins: dark, rgb, then light. The rgb skin is a dark skin whose accent hue moves slowly across the title, the mark, the frame and the highlights; with reduced motion the hue stays on one fixed value. `renderer/rgb.css` and `renderer/theme.js` hold it.
- The update pill opens a popover with the state, up to three short changelog lines (GitHub release body first, the build changelog as fallback) and the same action as the card. Escape, the close button or a click outside closes it and returns focus to the pill. The update state is also read at startup, not only after Advanced opens.
- Save report writes `ezuryseth-report-YYYY-MM-DD.txt` to Downloads: last pass, last 7 days, PC health score, the setup rows and the saved runs, with no file paths. `test/report-export.test.js` and `test/round60.browser.test.js` cover the text and the real download.
- Interface: purple tokens replaced by blue and cyan, button labels in lowercase, button press transitions move 1 px in 160 ms and stop under reduced motion.
- The confirmation dialog shows **browser caches to clear**: chrome, edge, brave and firefox each switch whether the pass clears that browser cache. The choice is saved and comes back on the next start; an older settings file with no picks clears every browser, like before. `src/cache-picks.js`, `test/cache-picks.test.js` and `test/cache-picks.browser.test.js` cover the filter, the store and the dialog; `docs/renders/ezuryseth-dialog-1366x768.png` shows it.
- A failed Windows pass now restores the rollback snapshot by itself and names the result in the report; a failed restore is reported next to the Windows error. `test/full-optimization.test.js` covers both paths.
- The release workflow signs the installer and the portable build when `CSC_LINK` and `CSC_KEY_PASSWORD` are set, and verifies the Authenticode signature before the assets are uploaded. Without the secrets the unsigned preview is built and the step says so.
- Add `npm run renders`: full-page renders at 1920x1080 and 1366x768 in `docs/renders/`, with a sideways-scroll and overflow check.

- **save json** in **Check my setup** writes `ezuryseth-setup-YYYY-MM-DD.json` to Downloads with the same read-only rows, PASS/WARN/FAIL states and overall summary, with no file paths or machine names.
- **save csv** on **Large files** writes `ezuryseth-large-files-YYYY-MM-DD.csv` to Downloads with name, folder area (downloads, documents, desktop, temp), size, age and modified date; full user paths stay out of the file.
- Both exports use the existing local blob download: they write only to Downloads, make no network call and never change or delete a file.

## 1.40.3 - 2026-12-14

- Add **Last 7 days** under the cleanup receipt: the freed total, the pass count and how many days ran a pass. A saved pass without a freed number counts as a pass and is named in the note; it is never added as zero.
- Add a **Pass week** row to **Check my setup**. A week with no pass is information, not a failure, and the row never becomes the next step.
- Stack the setup rows below 400 px and raise the setup button to a 40 px target, so ten rows read at 360 px without a sideways scroll.
- Fix the title bar at 360 px: the update pill lost its label there and the app name ran under the controls. Below 381 px the mark stands alone, the update pill keeps its dot and its `Check for updates` name, and the ten-row setup panel stays inside the window.
- Fix the quick action label after the lowercase pass: the button and its score note now read `optimize pc`, which the packaged check also reads.
- test: add `test/weekly.test.js` for the empty week, an unmeasured pass, the seven-day edge, a future row and a bad date; extend the doctor, brief and battery tests to ten rows.

## 1.40.2 - 2026-12-14

- Add a flat **Last pass** receipt under the quick card: the measured space freed, files deleted, Windows values, files in use and duration. **Copy receipt** writes plain text with no file paths. A failed pass shows `No receipt` and the reason.
- Add a **Last pass** row to **Check my setup**: PASS for a clean pass, WARN for a failed pass, INFO when no pass ran. The row never becomes the next step, so a failed pass cannot hide a setup warning.
- The receipt keeps the flat rules: solid lines, tabular numbers, and a stacked layout at 360 px.
- test: add `test/receipt.test.js`, extend the doctor test to nine rows, and render the receipt at 360x800 in the browser suite.

## 1.40.1 - 2026-12-14

- Add **Fill runway** to Storage headroom. The saved days become one number: about how many days remain before the drive is full, with the date and the saved rate. One reading says `Need two days`; a trend older than a week says `Trend is old`; a flat or rising drive says `No fill trend`.
- Add a dashed 20% watch line to the storage chart, so the amber limit is visible without a label on every bar.
- **Check my setup** now says how many rows pass, for example `6 of 8 pass`, and adds a **Storage trend** row that reads the runway. A row with no trend is information, not a failure.
- Fix the 360 px layout: the title bar, the Today strip and the setup panel keep their height, so the next-step block cannot overlap the content below.
- test: cover the runway rate, the soon and watch states, the old trend, the one-reading case and the doctor row. Add a real 360x800 capture and an overlap check to the browser suite.

## 1.40.0 - 2026-12-14

- Add the **Next step** strip: the first WARN or FAIL row from **Check my setup** becomes one action. It can open the battery report, open the build history or review the setup. The strip starts with a safe run-check action and adds no scan or network call.
- Add a flat health meter under the Today facts. It shows the same score in text and uses `aria-valuenow`, so colour is not the only signal.
- The next-step button has a 40 px minimum target and a polite live region. At 360 px it spans the width and the page does not scroll sideways.
- test: cover the row priority, the battery and build actions, the ready state, the health meter, keyboard focus and the 360 px layout.

## 1.39.0 - 2026-12-14

- Add **Today**: a flat strip at the top with PC health, free space and battery. **Copy brief** copies a short plain-text summary for support.
- Raise the section headings to 16 px and give the sections more space. Metrics use tabular numbers, so a value does not move when its digits change.
- test: cover the brief text, the copy action, the disabled state and the 390 px layout. Add the case to `npm run test:ui`.

## 1.38.51 - 2026-12-13

- Add **Storage headroom**: read the real system drive, save one sample per local day and draw the last 14 days as flat bars. The bar turns amber below 20% or 25 GB and red below 10% or 15 GB.
- Check my setup now shows a PASS, WARN or FAIL badge on each row, an overall state and a **Run again** button. The copied report carries the same states.
- If the window does not paint, a six-second fallback shows it. A static boot strip stays visible when the secure bridge fails, with a clear error instead of a blank window.
- test: cover the free-space limits, the daily history, the chart model, the doctor states, the boot error and the 390 px card.

## 1.38.50 - 2026-12-13

- Split the renderer: the Advanced and restore panel now lives in `renderer/advanced.js` and loads on first open. The launch file drops from 190,896 to 100,323 bytes; the lazy chunk is 96,137 bytes.
- Add **Startup budget**: five launch bars, the median, the renderer and core marks, the launch bytes and the lazy chunk size. It reads local marks only.
- Add `--startup-probe`, which prints one JSON line with the process, main module, window and renderer marks, then exits.
- Start the privilege check while the window loads, so the first core read does not wait for a later call. In the same-session A/B the renderer mark stayed at 9-10 ms and the total stayed in its usual 2.2-2.3 s band. The measured win is the launch path (191 KB to 103 KB) and the archive (753,112 to 732,774 bytes), not wall-clock seconds on this fast machine.
- New hand-written flat layer in `renderer/flat.css`. The extra palette file is gone, and 47 KB of rules that only styled the permanently hidden legacy panels are removed. The app archive drops from 753,112 to 732,774 bytes.
- test: a browser test proves the chunk is absent before open, loads once, and the startup card reads real marks.

## 1.38.49 - 2026-12-13

- Add Capacity history: read the Windows `powercfg /batteryreport /xml` report on demand and draw the real daily full charge capacity against the 80% line.
- The battery runway is now an accessible meter with its value in text. The top bar keeps a compact Check button at 390 px.
- Check my setup copies a plain seven-row report that includes the battery chart state.
- test: cover the report parser, a successful run, a timeout, a bad report, the empty state, the chart, the meter and the doctor copy.

## 1.38.48 - 2026-12-13

- Add Battery runway: a flat estimate of the cycles left before 80% health, from the battery health and cycle count.
- The estimate needs no new scan, account or network call, and says when the cycle count is missing.
- test: cover the estimate, the 80% line and the desktop empty state in the real page.

## 1.38.47 - 2026-12-13

- Check my setup reports a failed GitHub build feed as the last error, with the cause and the retry step.
- Build history shows the average setup size and the change against the previous build.
- test: cover the build-feed error in the doctor and the size summary in the real page.

## 1.38.46 - 2026-12-13

- Add Check my setup, a local doctor for version, release, window, account data and the last error.
- Show a setup-size bar for the last four builds in Build history.

## 1.38.45 - 2026-12-12

- Show the age of each build in Build history. It uses the release time from GitHub.

# Changelog

## 1.38.44 - 2026-12-12

- Show the setup file size in Build history.
- The release workflow uploads a workflow artifact. It cannot create a release.

## 1.38.43 - 2026-12-12

- Show the setup download count in Build history.

## 1.38.42 - 2026-12-12

- feat: retry the build history after a failed GitHub feed
- The build history card shows a flat retry button only after a failed load
- test: include main.js in the coverage gate and exercise the startup wiring
- test: fail the feed once, click retry and check the real Chromium card

## 1.38.41 - 2026-12-12

- feat: mark the installed build in the history card and count the newer builds
- The rows carry a flat installed or newer tag; the update card keeps its own check
- test: load main.js with a fake IPC bus and check the full release-history handler retries a 503
- test: paint the current and newer states in Chromium at 390 px

## 1.38.40 - 2026-12-12

- feat: copy the SHA-256 hash of the running build from the PC health card
- The card shows the first 12 characters and keeps the full hash in the tooltip
- fix: retry the GitHub release feed after a failed load instead of caching the error
- test: cover copy success, a denied clipboard, the hash format and the retry

## 1.38.39 - 2026-12-12

- feat: list the last four GitHub builds with version, date and setup sha256 in the PC health card
- A build without a setup hash says so; a failed feed does not invent rows
- test: cover release mapping, HTTP errors, browser rows and the 390 px layout

## 1.38.38 - 2026-12-12

- feat: show the Authenticode status of the running Windows build in the PC health card
- An unsigned preview says Unsigned and explains the SmartScreen warning
- test: cover valid, missing, broken and untrusted signatures plus the browser card

## 1.38.37 - 2026-12-12

- feat: show battery charge, capacity health, cycles and time left in the PC health card
- A desktop without a battery shows AC power and leaves the battery numbers empty
- test: cover capacity health, charging, no battery and the browser card at 390 px

## 1.38.36 - 2026-12-11

- feat: show the elevation history with time, result and reason
- test: cover an empty history and a failed elevation

## 1.38.33 - 2026-12-11

- Show the elevation state in words: full access, limited mode or the open UAC prompt.
- The pending state stays visible until Windows returns, so a second prompt is not hidden.

## 1.38.32 - 2026-12-11

- The updater accepts only the setup or portable file that matches the release tag. A stale asset from another version is rejected with a clear error.

## 1.38.31 - 2026-12-11

- The admin test runs in its own process, so the coverage gate measures the code the unit suite really loads.

## 1.38.30 - 2026-12-11

- A status refresh cannot re-enable the shield while a UAC prompt is pending. A second click no longer opens a second prompt.

## 1.38.29 - 2026-12-11

- The admin action stays at 390 px as a shield button. It no longer disappears when the title bar is narrow.

## 1.38.28 - 2026-12-11

- The title bar fits a 390 px window. The brand, the state and the three window controls stay inside.
- On a system that is not Windows, the settings card says the data is read on Windows. It no longer shows a read error.

## 1.38.27 - 2026-12-11

- Every renderer sheet is flat: no gradient, box shadow or text shadow.
- Focus and state use a solid outline or border.
- The README shows the real desktop and narrow screenshots.

## 1.38.26 - 2026-12-11

- Remove the decorative shadows from the panels and cards.

## 1.38.25 - 2026-12-11

- Update from the latest GitHub release and check the SHA-256 digest before
  the new file runs. The portable build keeps the old exe until the next start.
- Add the flat `made by ezur` line to the footer.

## 1.38.24 - 2026-12-11

- The RAM tile and the memory score stop at 99% while any memory is free.
  A read with no free memory still shows 100%.

## 1.38.23 - 2026-12-09

- The update progress stays below 100% until the file is ready, so a download
  that is still running no longer looks stuck at full.
- The byte formatter carries a rounded size into the next unit, and RAM and
  network figures stay whole numbers.
- Test titles and comments are English only, and the release check covers the
  README and the portable executable.

## 1.38.22 - 2026-12-09

- The optimizer's byte formatter rounds sub-kilobyte counts, so it no longer
  shows `10.5 B` beside the renderer's whole number.
- The release checksum covers every published asset, not only the two `.exe`
  files.

## 1.38.21 - 2026-12-09

- The smoke banner now reads the IPC envelope, so the captured window shows
  the transparency value. The app restores the first value after 20 seconds.

## 1.38.20 - 2026-12-09

- The packaged app accepts `--smoke-tweak` for its Windows smoke: it turns
  transparency off through the same HKCU value the optimizer writes, shows
  the applied value in the window, and restores the first value after 60
  seconds or on quit.

## 1.38.19 - 2026-12-09

- A volume with no Windows label now falls back to the local disk name
  instead of repeating its drive letter.

## 1.38.18 - 2026-12-09

- The action card's detail wraps at the 1000 px minimum instead of cutting
  `RAM check unavailable` to `RAM ch...`.
- Remove the two remaining icon glows; the style test now rejects any
  `drop-shadow` in a loaded sheet.

## 1.38.17 - 2026-12-09

- Both byte formatters round: the optimizer's count and the health card
  no longer disagree on the same size.

## 1.38.16 - 2026-12-09

- The health card prints whole sizes: `2 KB`, not `1.5 KB`; `1 GB`, not
  `1.3 GB`. One formatter rounded, the other did not.

## 1.38.15 - 2026-12-09

- Drop the pressed profile card's coloured halo; the accent fill and border
  mark the choice without a shadow.
- The style test reads a multi-line `box-shadow` declaration as one value,
  so a halo on the next line can no longer pass.

## 1.38.14 - 2026-12-09

- Remove the last coloured halo shadows: status dots, chips, update buttons and pressed cards are flat now.
- The style test fails on a coloured shadow behind a control and still allows a flat ring, an inset highlight and a black shadow.

## 1.38.13 - 2026-12-09

- Flatten every colour gradient in the loaded sheets: the last gradients on panels, buttons and bars are flat colours now.
- The style test reads all three sheets and fails on any colour gradient; it allows a mask, which uses a gradient as geometry.
- The simple action ring is a plain border instead of a spinning gradient.

## 1.38.12 - 2026-12-09

- Finish the glow removal: the body, stat cards, action bar and quick card now use flat colors.
- Add a style test that fails if the `--shadow-glow` token or those gradients come back.
- The English gate reads `docs/`, the workflows and the tool headers; a Spanish
  sentence in one of them fails the check instead of shipping next to English
  release notes. The tweak audit, the workflow comments and the tool docstrings
  are translated.

## 1.38.11 - 2026-12-08

- Reuse the GPU load sample for 15 seconds; the dashboard no longer starts a driver or PowerShell probe every five seconds.
- Say "Settings could not be read; defaults restored." once when the settings file is corrupt, and keep the app usable.

## 1.38.10 - 2026-12-08

- Say "Windows 10/11 · RAM check unavailable" when the hardware read fails.
- Remove the decorative body, card and network glows.

## 1.38.7 - 2026-12-08

- Wrap the score labels instead of clipping them at narrow widths.

## 1.38.6 - 2026-12-08

- Show latency deltas, jitter and loss as whole numbers.
- Keep the optimization report duration in whole seconds.


## 1.38.5 - 2026-12-07

- The footer and update card now fall back to the shipped version instead of a stale 1.38.0 string when the IPC status has not arrived yet.
- The release checklist derives the installer name from `package.json` instead of naming an old build.

## 1.38.4 - 2026-12-06

- Replace the "Windows, cared for." heading with "Windows maintenance" and remove the hidden duplicate hero.
- Correct the current tweak counts and purpose lists in `docs/TWEAK-AUDIT.md`.

- The optimization confirmation now names the detected device (laptop on battery, laptop plugged in, desktop or unknown), so the power-policy choice is visible before anything runs. The read happens when the dialog opens, not on the boot path.

- The startup manager now covers both per-user and per-machine `Run` keys and both Windows Startup folders. Folder entries are moved to an app-owned backup instead of deleted; all-users entries require elevation.
- The storage scan now reports Windows disk health, operational status, temperature, wear, power-on hours and I/O error counters. A health warning is surfaced without blocking maintenance. A failed scan now shows the real error and keeps TRIM disabled instead of looking like an empty disk list; the last successful scan time is shown too.
- Fixed the startup list so a registry toggle also returns the current folder entries instead of dropping them from the panel, and a Startup folder path containing the app name no longer hides its valid entries.

## 1.38.0

- Removed the remaining game workflow: game detection, Boost game, Game Focus, pause-background apps and game-specific profiles are gone.
- The main screen is a single **OPTIMIZE PC** action for a general Windows 10/11 desktop or laptop.
- Expanded the reversible Windows privacy and UI pass. It now covers 70 values on Windows 11 and 61 on Windows 10.
- Added a taskbar layout backup and restore: it saves the pinned shortcuts and the `Taskband` order, keeps a pre-restore copy, and restarts Explorer after confirmation.
- Kept the safety model: Windows values are snapshotted before the first change, and cache, network, service, TCP and RAM steps remain reversible or opt-in.
- Added the current visual layer and the custom Ezuryseth mark.

Older release notes are in the repository history. The current behavior is documented in `README.md`.
