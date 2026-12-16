import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { verifyPackageSource } from "./verify-package-source.mjs";

function git(repoPath, ...args) {
  return execFileSync("git", ["-C", repoPath, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function withRepository(run) {
  const repoPath = mkdtempSync(join(tmpdir(), "bb-package-source-"));
  const forkPath = mkdtempSync(join(tmpdir(), "bb-package-fork-"));
  try {
    git(forkPath, "init", "-q", "--bare");
    git(repoPath, "init", "-q", "-b", "main");
    git(repoPath, "config", "user.email", "test@example.com");
    git(repoPath, "config", "user.name", "Test");
    writeFileSync(join(repoPath, "source.txt"), "first\n");
    git(repoPath, "add", "source.txt");
    git(repoPath, "commit", "-q", "-m", "revision");
    git(repoPath, "remote", "add", "origin", forkPath);
    git(repoPath, "push", "-q", "origin", "HEAD:refs/heads/main");
    run(repoPath, git(repoPath, "rev-parse", "HEAD"));
  } finally {
    rmSync(repoPath, { recursive: true, force: true });
    rmSync(forkPath, { recursive: true, force: true });
  }
}

test("accepts a clean checkout of the published revision", () => {
  withRepository((repoPath, expectedSource) => {
    const source = verifyPackageSource({ repoPath, expectedSource });
    assert.equal(source.sourceCommit, git(repoPath, "rev-parse", "HEAD"));
  });
});

test("accepts a detached checkout of the published revision", () => {
  withRepository((repoPath, expectedSource) => {
    git(repoPath, "commit", "--allow-empty", "-m", "main advances");
    git(repoPath, "push", "origin", "main");
    git(repoPath, "switch", "-q", "--detach", expectedSource);
    assert.doesNotThrow(() =>
      verifyPackageSource({ repoPath, expectedSource }),
    );
  });
});

test("rejects a checkout that differs from the selected revision", () => {
  withRepository((repoPath, expectedSource) => {
    writeFileSync(join(repoPath, "source.txt"), "second\n");
    git(repoPath, "commit", "-q", "-am", "unpublished revision");
    assert.throws(
      () => verifyPackageSource({ repoPath, expectedSource }),
      /source mismatch/u,
    );
  });
});

test("rejects tracked changes", () => {
  withRepository((repoPath, expectedSource) => {
    writeFileSync(join(repoPath, "source.txt"), "changed\n");
    assert.throws(
      () => verifyPackageSource({ repoPath, expectedSource }),
      /not clean/u,
    );
  });
});

test("rejects untracked files that could enter the package", () => {
  withRepository((repoPath, expectedSource) => {
    writeFileSync(
      join(repoPath, "untracked.ts"),
      "export const changed = true;\n",
    );
    assert.throws(
      () => verifyPackageSource({ repoPath, expectedSource }),
      /not clean/u,
    );
  });
});

test("rejects a selected commit outside main", () => {
  withRepository((repoPath) => {
    git(repoPath, "commit", "--allow-empty", "-m", "unmerged");
    const expectedSource = git(repoPath, "rev-parse", "HEAD");
    assert.throws(
      () => verifyPackageSource({ repoPath, expectedSource }),
      /outside main/,
    );
  });
});
