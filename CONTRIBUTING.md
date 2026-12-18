# Contributing

Please direct issues and pull requests to [invclaw/bb](https://github.com/invclaw/bb).
Our [development principles](docs/DEVELOPMENT.md) cover short-lived branches,
plugin compatibility and upstream changes. For a plugin API change, include the
plugins and versions you tested and any migration steps.

## Opening a pull request

Anyone can open a pull request against `main`. Routine fixes, tests and
documentation do not need a linked issue, prior approval or maintainer edits.
For new features and architecture changes, discuss scope in an issue first
and link the discussion in your PR. For bug reports, see [filing issues](docs/filing-issues.md).

Start a short-lived branch from current main. Explain the problem, the behavior
change and how you verified it. Every change, including owner, automation,
security and migration work, goes through a PR with the same lint, applicable
type, behavior and compatibility checks. Missing or failed required checks
block merging. A version bump alone cannot establish plugin compatibility.

Before merging, a maintainer runs a local [agent domain review](.bb/skills/domain-review/SKILL.md) and posts the
reviewed revision, rules, evidence and conclusion under their own identity on the PR. Revisit affected
findings after updates. No second human approval is required. Squash routine
changes and use merge commits for migrations and upstream releases. Merging
does not publish a release.

## When to include a performance report

Include a before-and-after report under **How you verified** in the PR or link
it there when you claim a performance improvement or change any of the following:

- Startup work, initial bundle loading, or dependencies loaded by default.
- Work on frequent interactions such as typing, scrolling, searching, rendering
  thread lists, or processing streamed updates.
- Queries, I/O, subscriptions, polling, or other repeated work whose cost grows
  with workspace size or event rate.

Documentation, tests, and copy-only edits can skip the report unless they
change runtime behavior or make a performance claim.

Measure the affected path. Reuse an existing benchmark where possible, such as
the [sidebar benchmark](apps/app/src/components/sidebar/sidebar.bench.test.tsx)
(enabled with `BB_SIDEBAR_BENCH=1`). Otherwise describe a repeatable scenario.
Compare the PR base and head on the same machine with the same build settings
and representative data. For a new feature, compare the existing path with the
feature off and report the cost of enabling it separately when possible.

Record both commit SHAs, environment, workload, command or steps, and metrics
with units. For timings, repeat the run and give the sample count, median and
spread. Show the change from baseline, explain any regressions or inconclusive
results, and note any gaps in coverage.
