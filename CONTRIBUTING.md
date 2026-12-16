# Contributing

Please direct issues and pull requests to [invclaw/bb](https://github.com/invclaw/bb).
Our [development principles](docs/DEVELOPMENT.md) cover short-lived branches,
plugin compatibility and upstream changes. For a plugin API change, include the
plugins and versions you tested and any migration steps.

## Before You Open A Pull Request

A pull request from outside the bb team must meet all of these:

1. **Approved author.** You are on `.github/APPROVED_CONTRIBUTORS`. See [Contributor Approval](#contributor-approval).
2. **Linked issue.** The description closes an open issue in this repo, for example `Fixes #123`. See [Linked Issue](#linked-issue).
3. **Maintainer edits.** You opened it from your fork with "Allow edits by maintainers" turned on. GitHub offers the setting only on forks owned by a personal account; the gate does not check forks owned by an organization.

The PR gate closes a pull request that misses any of these and comments with what is missing. A closed pull request is not a review of the change.

## Contributor Approval

bb approves new contributors before it reviews their pull requests. Anyone can open an issue. You need no approval for an issue.

1. Open an issue for the change, or find an existing one. Feature requests and UI changes need sign-off first; see below.
2. Open the pull request with `Fixes #<number>` in its description. The gate closes it because you are not approved yet. That is expected.
3. Link the closed pull request in the issue on invclaw/bb and explain what it changes and why. Request approval from this repository's maintainers there.

A maintainer can add your name to `.github/APPROVED_CONTRIBUTORS` and reopen the pull request.

A maintainer can also approve you with `/approve @your-name` on the pull request.

## Linked Issue

Every pull request from outside the bb team must close an open issue in this repo.

The issue tracks the problem even if the implementation changes or the pull request closes.

Write `Fixes #<number>`, `Closes #<number>`, or `Resolves #<number>` in the pull request description. A mention without one of these words does not count.

If the gate closes your pull request only because it has no linked issue, add the line to the description and save it. The pull request reopens on its own.

A maintainer can exempt a pull request from this requirement by adding the `skip-issue-check` label. The gate then reopens it if it meets the other requirements.

## Bugs

If you run into a bug, open an issue with the bug report form. Follow [docs/filing-issues.md](docs/filing-issues.md): versions, minimal copy-pasteable steps, expected vs actual output, evidence, and what you ruled out. A stranger should be able to reproduce it from the issue alone.

If you fix the bug, open a pull request that links the issue as described above.

## Feature Requests And UI Changes

For feature requests and UI changes, open an issue and wait for a maintainer's sign-off before you open a pull request.

Feel free to link changes from your fork as prototypes on the issue, but do not open a pull request against this repo until we are aligned on the feature.
