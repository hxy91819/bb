---
name: local-ci
description: Run local equivalent CI for an invclaw/bb branch or PR using scripts/local-ci.mjs and publish SHA-bound verification evidence.
disable-model-invocation: true
---

# Local equivalent CI

Run this manually when GitHub Actions is unavailable or when running full PR-equivalent verification locally before merging into `invclaw/bb:main`.

## Steps

1. **Sync worktree and inspect scope**:
   - Work in the branch's dedicated git worktree (keep the root checkout on `main`).
   - Run `git fetch origin` and confirm the branch is clean and based on current `origin/main` (rebase with `--no-autostash` if behind or conflicting).
   - Preview the exact check plan first if helpful:
     ```sh
     node scripts/local-ci.mjs --base origin/main --dry-run
     ```
2. **Execute local equivalent CI**:
   ```sh
   node scripts/local-ci.mjs --base origin/main
   ```
   - `scripts/local-ci.mjs` reuses `turbo query affected` and `scripts/plan-ci.mjs` as the single source of truth for affected checks, covers all five main-ruleset gates (`Check bb-app and desktop versions`, `Check plugin SDK version bump`, `safari`, `bb box`, and `Required PR checks`), and runs heavy builds/tests through `scripts/run-resource-isolated`.
   - When any check fails, inspect the printed failing log path, fix the issue in the branch, commit, and rerun `node scripts/local-ci.mjs --base origin/main` until every check passes on the exact `HEAD` commit.
   - Pass `--full` only when verifying a release candidate or overriding affected-only selection.
3. **Domain review and SHA-bound PR evidence**:
   - If the change targets a PR that does not yet have a maintainer review for the current `HEAD` SHA, invoke the `domain-review` skill by name for that PR.
   - Push the verified `HEAD` commit, then post the SHA-bound local CI evidence to the PR:
     ```sh
     node scripts/local-ci.mjs --base origin/main --post-pr <pr-number>
     ```
     (`--post-pr` refuses to post if the working tree is dirty or if the remote PR head differs from local `HEAD`.)
4. **Merge (when requested/authorized)**:
   - Report any `Unverified Platform Coverage` items (Windows or macOS native checks that cannot run on Linux) clearly before merging platform-touching changes.
   - When Actions is unavailable and merging the user's own verified PR is requested, merge using the repository admin bypass instead of disabling branch protection:
     ```sh
     gh pr merge <pr-number> -R invclaw/bb --squash --admin --delete-branch
     ```
   - After merge, fast-forward the root checkout on `main`, remove the temporary worktree with `git worktree remove` (without `--force`), and prune the merged local branch.
