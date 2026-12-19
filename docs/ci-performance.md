# CI selection and timing

Open **CI → Select CI checks → Summary** to see the comparison base, selection reason, filters and shards. The PR merge commit is compared with its first parent when its second parent matches the PR head. Superseded PR runs are canceled. The eight protected checks still report on every PR, including drafts and automated changes.

- Known prose and the daily security and upstream review scripts get formatting, maintenance fixtures and repository checks. Documentation used by executable contracts stays outside the prose list. Mixed changes retain the code checks.
- Turbo supplies affected workspace tasks. UI changes retain rendering checks where applicable. Safari and both version checks run independently. Public plugin SDK changes also exercise plugin builds and packaging. Global or unrecognized paths retain the full test matrix. Failed comparisons or unreadable task data fall back to full checks.
- The four bb box jobs skip setup only when a verified PR merge diff shows no change to `bb-box/` or its workflow. Missing comparison evidence keeps the work enabled.
- Main pushes run integration checks, including repository rules and maintenance fixtures. At 19:17 UTC daily, CI checks the main SHA against successful scheduled and manual CI history. A previously covered SHA gets integration checks only. Failure or unavailable history leaves full regression enabled. PR and push successes never count. Release validation remains separate.

## Request full coverage

Choose **Actions → CI → Run workflow** on the branch to verify, or run `gh workflow run ci.yml --ref main`. Manual dispatch always requests the full cross-platform matrix. It does not replace required PR results. For a failed daily regression, fix the failure and dispatch CI or let the next schedule retry. To diagnose a selection locally, run `pnpm exec turbo query affected --base BASE_SHA --head HEAD > affected.json` and `node scripts/plan-ci.mjs --base BASE_SHA --affected affected.json` from the checkout. Compare with `node scripts/plan-ci.mjs --full`.

## Measure feedback time

Record the head SHA, run URL and attempt for each workflow on a representative PR. Use `gh run view RUN_ID --json createdAt,startedAt,updatedAt,jobs` and the job step timestamps. Report queue delay separately. Sum job execution durations for runner-minutes. For feedback time, follow the longest dependency chain of required jobs and sum execution durations, excluding waits for runners. Count jobs that install dependencies, compile, package or run suites, excluding no-op contexts. Keep retries and canceled work separate.

The primary CI run for [#78](https://github.com/invclaw/bb/actions/runs/49962631429) took 53 minutes including waits and 184 successful runner-minutes. The new targets exclude queues. Aim for 1–2 heavy jobs in 1–3 minutes for prose, 2–4 in 3–5 minutes for maintenance, and 4–8 in 5–10 minutes for a localized change. Local plans predict selected jobs only. Report hosted timings separately and investigate misses before changing coverage.

## Staged verification and rollout

The blocking PR plan remains incremental until the designated host has demonstrated
successful cumulative and nightly runs. The Actions plan summary also prints the
advisory fast selection from the same base and Turbo query. Keep Required PR
checks, safari, both version checks, bb box, domain review and stable plugin
compatibility evidence. Skipping a hook never exempts a PR. Roll back a future
switch by selecting incremental again. Compare plans from a clean, installed
checkout with a pinned ancestor in BASE.

```sh
BASE=$(git merge-base origin/main HEAD)
node scripts/local-ci.mjs --base "$BASE" --stage fast --dry-run --json
node scripts/local-ci.mjs --base "$BASE" --stage incremental --dry-run --json
node scripts/local-ci.mjs --base "$BASE" --stage full --dry-run --json
node scripts/verify-ci-inputs.mjs
```

Remove `--dry-run --json` and add `--report-file /absolute/path/run.json`
for execution. On Linux prefix actual runs with
`scripts/run-resource-isolated --profile package --`. Full runs need a frozen
install in bb-box as well as the root and Xvfb. Full regression retains ordinary
integration tests and recorded provider fixtures. It does not exercise live models. The input probe uses the Git index and real Turbo dry runs.
Fast preview limits standalone tests and ordinary client or plugin leaf edits
to their owner. Helpers, shared packages, mixed edits and risk paths retain
affected coverage. Missing evidence expands coverage or stops planning.
Compare the selected commands with subsequent incremental and full reports
before enabling any lighter gate.

### Optional live provider checks

When a change warrants live verification, for example before shipping a provider
change, run the following separately on the candidate revision with configured
providers. Release and nightly verification do not require this run.

```sh
VITEST_MAX_WORKERS=1 scripts/run-resource-isolated --profile package -- \
  pnpm exec turbo run test:integration --filter=@bb/integration-tests --concurrency=2 --force
```

This includes the agent runtime provider tests. Record the revision, provider and
outcome separately. A green nightly report makes no claim about live providers.
The optional `live_provider_probe` input on a manual GitHub CI run only checks
Claude Code model listing when credentials are available.

### Designated Linux host

Use a persistent checkout of merged main with origin pointing at the fork,
a user systemd manager, and pnpm and Node on its PATH. No contributor install enables the timer.
From that checkout run the following one-shot checks before activation.

```sh
scripts/ci-schedule incremental
scripts/ci-schedule incremental
scripts/ci-schedule full
scripts/ci-schedule status
```

After verification use `scripts/ci-schedule enable` to install and start the
user timer. Use `scripts/ci-schedule disable` to prevent future starts while
allowing the current run to finish. Refresh the persistent checkout when
upgrading the scheduler. Inspect `journalctl --user -u bb-ci-regression.service`
and `${XDG_STATE_HOME:-$HOME/.local/state}/bb-ci/linux`. Keep this state outside
any checkout. Each attempt records its range, candidate commit subjects, plan,
results and prior green SHA. A running record without a live job indicates an
interruption. Inspect failed step tails and retries in the report. A missing
poll for over an hour or a missing Shanghai nightly slot appears in status.
A failed setup may leave only the attempt record and journal.

The half-hourly timer fetches main, pins a disposable clone and drains changes
arriving during a pass. An unchanged green revision skips incremental execution.
Absent or divergent history requires a full baseline. The first tick after
02:00 Asia/Shanghai catches up a missed nightly, including after initial setup.
Sunday slots set TURBO_FORCE=true. Manual full runs leave the nightly slot due.
A lock prevents concurrent batches. Nice 15, idle I/O and per-check resource
scopes let foreground jobs start between checks. A busy scope fails the attempt and the
next tick retries. Local CI retries a failed check once and records the first
failure. Incomplete results cannot advance green. To rebuild coverage after
state loss, run incremental again.

Only a matching Linux SHA and completed scope count locally. A successful
nightly also covers incremental through that SHA. GitHub's scheduled workflow
retains Windows, macOS, Linux and Node compatibility checks. It can reuse its
own successful full run on the same SHA. Local evidence cannot replace those
jobs, so Linux overlap remains during rollout. Release verification must still
run for the exact release SHA on every required platform.

### Measurement fixtures

Use one commit per case on each benchmark revision. Append prose to
`docs/ROADMAP.md`, add a test to `packages/text-utils/test/utf16.test.ts`,
change `apps/app/src/views/root-compose-initial-prompt.ts`, and exercise a stable API change in
`packages/plugin-sdk/src` as a blocking control. Include the GitHub issue and
PR templates for the mixed documentation case. From each checkout run the
staged hook before committing, then feed the outgoing range to the push hook.

```sh
git hook run pre-commit
printf 'refs/heads/topic %s refs/heads/topic %s\n' "$(git rev-parse HEAD)" "$BASE" | node scripts/safari/push.mjs
```

Record setup and hosted runs separately. Use an empty TURBO_CACHE_DIR for cold
runs and share that directory only across matching warm trials. Repeat warm
trials at least three times in the same and a second worktree. Report median,
range, platform, SHA, worker limits, wall and execution times, queue delay,
cache summaries, selections, actual checks and failures. This native scope
rejects contention instead of queueing. Record refusals separately. Check the
10 s commit, 30 s push and 180 s PR targets against actual successful runs.
