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
