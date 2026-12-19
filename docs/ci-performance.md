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

## Local CI parity and adaptive scheduling

Local CI and GitHub Actions share one logical check definition in
`scripts/lib/ci-checks.mjs`. Local execution resolves it directly; workflows run
it through `scripts/ci-check-runner.mjs` after their own checkout, setup, cache,
artifact and matrix steps. `scripts/ci-parity.mjs --verify` runs in CI and fails
when a workflow omits a check, invokes an unknown one, or removes a job from the
required aggregation. Platform-only and host-only definitions stay explicit and
are reported as unverified locally instead of silently skipped.

Preview scope and scheduling before a long run:

```sh
node scripts/local-ci.mjs --base origin/main --dry-run
node scripts/local-ci.mjs --base origin/main --dry-run --json
```

The preview shows selection reasons, Docker mode and image identity, the
effective CPU/memory budget, queue position and reusable receipts. It never
acquires a queue slot or starts a container.

Docker is the default Linux execution mode. It uses the image built from the
shared `docker/local-ci/Dockerfile` and its digest-pinned base, runs as the host
non-root UID/GID (`1000:1000` on a root host) with a clean HOME, a controlled
environment, bounded CPU/memory/swap/PIDs and isolated outputs, while sharing
pnpm and Turbo caches. Local builds are fully identical only when
`docker/local-ci/image.json` records a published image digest; without one they
share the Dockerfile and base digest, and receipts bind the locally built image
ID. `--native-diagnostics` runs on the host for investigation and is
reported separately; it is not equivalent coverage. `docker/local-ci/README.md`
documents the reproducible build and shared-digest update process.

Heavy runs reserve capacity through `scripts/ci-queue.mjs`, a host-wide queue
shared by all worktrees. A capable host may admit up to two Docker verification
jobs; native verification owns the single fixed `bb-local-verification` scope,
waits for any current owner instead of interrupting it, and is exclusive. A small host starts with one heavy slot in either mode. Package
scopes remain serialized as a single host-wide job. Lightweight checks may use
remaining capacity, and an older request that cannot fit is bypassed at
most twice before the next fitting slot is reserved for it. Capacity comes from
effective CPU, memory and ancestor limits and never treats an unknown limit as
unlimited. Cancellation and crashed owners release reservations; a surviving
container keeps its reservation until it exits. `node scripts/ci-queue.mjs
status` shows the queue and measured reservations.

Use the current wrapper in every worktree. Admission waits for an already
populated legacy native scope. An older wrapper that starts later cannot see
Docker reservations and can overlap them. Check the scope during measurements
and record any overlap before attributing changes to concurrency.

Retries reuse validated stage receipts only for checks marked resumable
(for example fork checks and MCP gateway conformance). Receipts
bind the revision, base, tree, lockfile, image, execution mode, check definition,
effective worker configuration and declared outputs. Turbo remains the first
recovery mechanism for its own tasks; receipts do not duplicate it. A dirty
checkout cannot produce reusable clean evidence, and changed inputs or missing or
modified outputs invalidate the receipt. `--no-resume` forces execution.

Report selection reasons, execution mode, image identity, revisions, logical
coverage, queue and run durations, measured resource peaks when the container
cgroup exposes them, and reused stages. A local
Docker pass does not establish that GitHub-hosted execution passed; record real
Actions runs separately when they are available. Tune concurrency from measured
queue wait and peak usage, not from a fixed assumption about the host.

### Docker build measurements

On a 32-CPU, 62 GiB Linux host at `2beaa96002`, one warm-up and six measured
`--full --docker --only build --no-resume` requests passed. Each used a private
cache seeded with the pnpm store and executed 73 of 79 Turbo tasks. We cleared
Turbo caches between batches and sampled container memory every 200 ms.

| Submissions | Concurrent builds | Wall (s) | Builds/min | Mean latency (s) | Longest wait (s) | Peak GiB including install |
| ----------- | ----------------- | -------- | ---------- | ---------------- | ---------------- | -------------------------- |
| 1           | 1                 | 213.9    | 0.280      | 213.9            | 0.075            | 9.56                       |
| 2           | 2                 | 274.0    | 0.438      | 273.3            | 0.074            | 12.71                      |
| 3           | 2                 | 815.6    | 0.221      | 453.5            | 582.675          | 13.48                      |

The queue capped simultaneous builds at two. Legacy native tasks overlapped
nearly the entire two-build phase and delayed the third admission. These single
batches support keeping the two-slot ceiling on this host. Repeat on an idle
host before estimating the speedup or raising the ceiling.
