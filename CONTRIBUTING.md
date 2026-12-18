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
