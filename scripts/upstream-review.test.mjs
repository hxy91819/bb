import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("pinned upstream facts are reproducible across clones without ref changes", (t) => {
  const root = mkdtempSync(join(tmpdir(), "bb-review-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (cwd, ...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  git(root, "init", "-q", "-b", "main");
  git(root, "config", "user.name", "Fixture");
  git(root, "config", "user.email", "test@example.org");
  const domain = "packages/domain/src/index.ts";
  mkdirSync(join(root, "packages/domain/src"), { recursive: true });
  const api = "packages/plugin-sdk/src/index.ts";
  const contract = "packages/server-contract/src/index.ts";
  mkdirSync(join(root, "packages/server-contract/src"), { recursive: true });
  mkdirSync(join(root, "packages/plugin-sdk/src"), { recursive: true });
  function commit(value, subject) {
    writeFileSync(join(root, domain), `export type Status = "${value}";`);
    writeFileSync(join(root, contract), value);
    writeFileSync(join(root, api), `export type Mode = "${value}";\n`);
    git(root, "add", ".");
    git(root, "commit", "-qm", subject);
    return git(root, "rev-parse", "HEAD");
  }
  commit("base", "base");
  git(root, "switch", "-qc", "stable");
  const release = commit("new", "fix(sdk): support new mode");
  const tag = "desktop-v1.0.0";
  git(root, "tag", "-a", tag, "-m", "stable");
  git(root, "switch", "-q", "main");
  const project = commit("local", "custom mode");
  const outputs = ["one", "two"].map((name) => {
    const cwd = join(root, name);
    git(root, "clone", "-q", "--no-local", root, cwd);
    git(cwd, "config", "diff.noprefix", name === "one" ? "true" : "false");
    const refs = () =>
      git(cwd, "for-each-ref", "--format=%(refname) %(objectname)");
    const before = refs();
    const run = (version, pin, revision = project) =>
      execFileSync(
        process.execPath,
        [import.meta.dirname + "/upstream-review.mjs", revision, version, pin],
        { cwd, encoding: "utf8", stdio: "pipe" },
      );
    assert.throws(() => run(tag, project), /pin mismatch/);
    assert.throws(() => run("v1.0.0-beta", release), /stable/);
    assert.throws(
      () => run(tag, release, git(cwd, "rev-parse", tag)),
      /project commit/,
    );
    const output = run(tag, release);
    assert.equal(refs(), before);
    return output;
  });
  assert.equal(outputs[0], outputs[1]);
  const facts = JSON.parse(outputs[0]);
  assert.deepEqual(facts.conflicts, [domain, api, contract]);
  assert.deepEqual(facts.overlap, [domain, api, contract]);
  assert.match(facts.localApiDiff, /\+export type Mode = "local"/);
  assert.ok(facts.apiDiff.includes(contract));
  assert.ok(facts.apiDiff.includes(domain));
  assert.match(facts.apiDiff, /\+export type Mode = "new"/);
  assert.deepEqual(facts.candidateFixes, [
    { commit: release, subject: "fix(sdk): support new mode" },
  ]);
});
