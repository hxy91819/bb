import { releaseCheckout } from "./test-fixtures/release-checkout.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

await test("a retry tags only the validated checkout even after main advances", (t) => {
  const root = mkdtempSync(join(tmpdir(), "bb-release-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const { git, source, later } = releaseCheckout(root);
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
  git("checkout", "--detach", later);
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
