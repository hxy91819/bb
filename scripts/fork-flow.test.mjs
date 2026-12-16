import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("a retry tags only the validated checkout even after main advances", (t) => {
  const root = mkdtempSync(join(tmpdir(), "bb-release-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  git("init", "-b", "main");
  git("init", "--bare", "remote.git");
  git("remote", "add", "origin", "remote.git");
  const commit = () =>
    git(
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.com",
      "commit",
      "--allow-empty",
      "-m",
      "snapshot",
    );
  commit();
  git("push", "origin", "main");
  const source = git("rev-parse", "HEAD");
  const tag = "fork-v1.0.0-20261217.1";
  const reserve = (sha = source) =>
    execFileSync(
      "bash",
      [new URL("./fork-release/tag.sh", import.meta.url).pathname],
      {
        cwd: root,
        env: { ...process.env, GITHUB_SHA: sha, RELEASE_TAG: tag },
        stdio: "pipe",
      },
    );
  commit();
  git("push", "origin", "main");
  const later = git("rev-parse", "HEAD");
  assert.throws(reserve);
  assert.equal(git("ls-remote", "origin", "refs/tags/*"), "");
  git("checkout", "--detach", source);
  reserve();
  reserve();
  assert.equal(
    git("ls-remote", "origin", "refs/tags/" + tag),
    source + "\trefs/tags/" + tag,
  );
  git("checkout", "--detach", later);
  assert.throws(() => reserve(later));
  assert.equal(
    git("ls-remote", "origin", "refs/heads/main"),
    later + "\trefs/heads/main",
  );
});
