import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { needsSafariScan, resolveNodeModulesDir } from "./staged.mjs";

await test("skips Safari scan for docs, workflows, and server-only staged files", () => {
  assert.equal(needsSafariScan(["docs/ROADMAP.md", "AGENTS.md"]), false);
  assert.equal(needsSafariScan([".github/workflows/ci.yml"]), false);
  assert.equal(
    needsSafariScan(["apps/server/src/routes/threads/base.ts"]),
    false,
  );
});

await test("runs Safari scan for app, package, plugin, and safari script changes", () => {
  assert.equal(needsSafariScan(["apps/app/src/main.tsx"]), true);
  assert.equal(needsSafariScan(["packages/shared-ui/src/button.tsx"]), true);
  assert.equal(needsSafariScan(["plugins/thread-list/app/index.tsx"]), true);
  assert.equal(needsSafariScan(["scripts/safari/rule.mjs"]), true);
});

await test("falls back to main worktree node_modules when a fresh worktree has no local install", () => {
  const dir = mkdtempSync(join(tmpdir(), "bb-staged-nm-"));
  try {
    const mainRepo = join(dir, "main");
    const commonGitDir = join(mainRepo, ".git");
    const worktree = join(dir, "wt");
    mkdirSync(join(mainRepo, "node_modules", "oxfmt", "bin"), {
      recursive: true,
    });
    writeFileSync(join(mainRepo, "node_modules", "oxfmt", "bin", "oxfmt"), "");
    mkdirSync(commonGitDir, { recursive: true });
    mkdirSync(worktree, { recursive: true });

    assert.equal(
      resolveNodeModulesDir(worktree, commonGitDir),
      join(mainRepo, "node_modules"),
    );
    assert.equal(
      resolveNodeModulesDir(worktree, join(dir, "empty/.git")),
      null,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
