import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";

function git(repoPath, ...args) {
  return execFileSync("git", ["-C", repoPath, ...args], {
    encoding: "utf8",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 15_000,
  }).trim();
}

export function verifyPackageSource({ repoPath, expectedSource }) {
  const root = git(repoPath, "rev-parse", "--show-toplevel");
  if (realpathSync(root) !== realpathSync(repoPath)) {
    throw new Error("--repo must name the checkout root");
  }
  if (git(repoPath, "status", "--porcelain", "--untracked-files=all")) {
    throw new Error("package source is not clean");
  }
  const sourceCommit = git(repoPath, "rev-parse", "HEAD");
  if (sourceCommit !== expectedSource)
    throw new Error("Checkout source mismatch");
  git(repoPath, "fetch", "--no-tags", "origin", "refs/heads/main");
  if (git(repoPath, "merge-base", sourceCommit, "FETCH_HEAD") !== sourceCommit)
    throw new Error("Selected source is outside main");
  return { sourceCommit };
}
