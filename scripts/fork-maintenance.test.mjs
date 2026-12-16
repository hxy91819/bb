import { test } from "node:test";
import { testBatches } from "./fork-tests.mjs";
import assert from "node:assert/strict";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { replacementDropIn } from "./fork-cutover.mjs";
import { latestStable, preflight, readInputs } from "./fork-inputs.mjs";
import { runStage } from "./fork-package-state.mjs";

test("stable selection ignores prereleases and compares version components", () => {
  assert.equal(
    latestStable(
      "desktop-v0.9.8\ndesktop-v0.10.1\ndesktop-v0.10.2-beta.1\ndesktop-v0.10.1^{}\ndesktop-v0.10.0",
    ),
    "desktop-v0.10.1",
  );
  assert.throws(() => latestStable("desktop-v0.11.0-rc.1"), /稳定/);
});

test("preflight reports every upstream conflict without touching worktrees or refs", () => {
  const root = mkdtempSync(join(tmpdir(), "bb-preflight-"));
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
  };
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, env, encoding: "utf8" }).trim();
  try {
    git("init", "-q", "-b", "main");
    git("config", "user.name", "Test");
    git("config", "user.email", "test@example.com");
    git("config", "commit.gpgsign", "false");
    mkdirSync(join(root, ".fork"));
    writeFileSync(
      join(root, ".fork/branches"),
      "base desktop-v1.1.0\nfix/a needs-feedback\nfix/b needs-feedback\nfix/c needs-feedback\n",
    );
    writeFileSync(join(root, "file"), "base\n");
    git("add", ".");
    git("commit", "-qm", "initial");
    const initial = git("rev-parse", "HEAD");
    for (const name of ["a", "b", "c"]) {
      git("checkout", "-qb", `fix/${name}`, initial);
      writeFileSync(
        join(root, name === "c" ? "independent" : "file"),
        `${name}\n`,
      );
      git("add", ".");
      git("commit", "-qm", name);
    }
    git("checkout", "-q", "main");
    writeFileSync(join(root, "file"), "upstream\n");
    git("add", ".");
    git("commit", "-qm", "upstream");
    git("tag", "desktop-v1.1.0");
    git("branch", "fork-tooling");
    git("remote", "add", "origin", ".");
    for (const name of ["fork-tooling", "fix/a", "fix/b", "fix/c"])
      git("update-ref", "refs/remotes/origin/" + name, name);
    const refs = git("show-ref");
    const worktrees = git("worktree", "list", "--porcelain");
    const conflicts = preflight(root, readInputs(root));
    assert.deepEqual(
      conflicts.map(({ name }) => name),
      ["fix/a", "fix/b"],
    );
    assert.equal(git("show-ref"), refs);
    assert.equal(git("worktree", "list", "--porcelain"), worktrees);
    assert.equal(git("status", "--porcelain"), "");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("package stages reuse success, retry failure and invalidate changed commands and sources", async () => {
  const root = mkdtempSync(join(tmpdir(), "bb-package-state-"));
  const path = join(root, "state.json");
  const counter = join(root, "counter");
  const marker = join(root, "ready");
  const command = [
    process.execPath,
    "-e",
    "const fs=require('node:fs'); if(!fs.existsSync(process.argv[2])) process.exit(23); fs.appendFileSync(process.argv[1], 'x');",
    counter,
    marker,
  ];
  try {
    writeFileSync(
      path,
      JSON.stringify({
        source: "a".repeat(40),
        base: "desktop-v1.0.0",
        previous: "b".repeat(40),
        completed: {},
      }),
    );
    await assert.rejects(runStage(path, "tests", root, command), /exit 23/);
    assert.equal(
      JSON.parse(readFileSync(path, "utf8")).completed.tests,
      undefined,
    );
    writeFileSync(marker, "ready");
    await runStage(path, "tests", root, command);
    await runStage(path, "tests", root, command);
    assert.equal(readFileSync(counter, "utf8"), "x");
    await runStage(path, "tests", root, [...command, "changed-filter"]);
    assert.equal(readFileSync(counter, "utf8"), "xx");
    const state = JSON.parse(readFileSync(path, "utf8"));
    state.source = "c".repeat(40);
    writeFileSync(path, JSON.stringify(state));
    await runStage(path, "tests", root, [...command, "changed-filter"]);
    assert.equal(readFileSync(counter, "utf8"), "xxx");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("resuming after a test shard or toolchain change executes the required validation", () => {
  const root = mkdtempSync(join(tmpdir(), "bb-package-env-"));
  const path = join(root, "state.json");
  const counter = join(root, "executed");
  const script = new URL("./fork-package-state.mjs", import.meta.url).pathname;
  const command = [
    process.execPath,
    "-e",
    "require('node:fs').appendFileSync(process.argv[1], JSON.stringify([process.env.BB_CI_TEST_SHARD ?? 'full', process.env.BB_BUILD_TOOLCHAIN]) + '\\n')",
    counter,
  ];
  const env = { ...process.env, BB_BUILD_TOOLCHAIN: "before" };
  delete env.BB_CI_TEST_SHARD;
  const run = (runtimeEnv) =>
    spawnSync(
      process.execPath,
      [script, "run", path, "tests", root, ...command],
      { env: runtimeEnv, encoding: "utf8" },
    );
  try {
    writeFileSync(
      path,
      JSON.stringify({
        source: "a".repeat(40),
        base: "desktop-v1.0.0",
        previous: "b".repeat(40),
        completed: {},
      }),
    );
    for (const runtimeEnv of [
      { ...env, BB_CI_TEST_SHARD: "1/2" },
      env,
      { ...env, BB_BUILD_TOOLCHAIN: "after" },
      { ...env, BB_BUILD_TOOLCHAIN: "after" },
    ]) {
      const result = run(runtimeEnv);
      assert.equal(result.status, 0, result.stderr);
    }
    assert.deepEqual(
      readFileSync(counter, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line)),
      [
        ["1/2", "before"],
        ["full", "before"],
        ["full", "after"],
      ],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("installed cutover changes both pointers and retains data, flags and other directives", () => {
  const oldDirectory = "/opt/old";
  const dropIn =
    "[Service]\nWorkingDirectory=/opt/old\nExecStart=\nExecStart=/opt/old/bin/bb-app --data-dir /opt/old/data --server-port 1234\nEnvironment=HOME=/root\nOOMPolicy=continue\n";
  assert.equal(
    replacementDropIn({
      dropIn,
      oldDirectory,
      target: "/opt/new",
      release: true,
    }),
    "[Service]\nWorkingDirectory=/opt/new\nExecStart=\nExecStart=/opt/new/bin/bb-app --data-dir /opt/old/data --server-port 1234\nEnvironment=HOME=/root\nOOMPolicy=continue\n",
  );
});

test("source cutover retains Node and launcher arguments", () => {
  const dropIn =
    "[Service]\nWorkingDirectory=/src/old\nExecStart=\nExecStart=/usr/bin/node --import tsx /src/old/scripts/start-bb.mjs --data-dir /data/bb\n";
  assert.equal(
    replacementDropIn({
      dropIn,
      oldDirectory: "/src/old",
      target: "/src/new",
      release: false,
    }),
    "[Service]\nWorkingDirectory=/src/new\nExecStart=\nExecStart=/usr/bin/node --import tsx /src/new/scripts/start-bb.mjs --data-dir /data/bb\n",
  );
  assert.throws(
    () =>
      replacementDropIn({
        dropIn,
        oldDirectory: "/src/old",
        target: "/opt/pkg",
        release: true,
      }),
    /must not be mixed/,
  );
});

test("cutover rejects a stale working directory and installed-to-source mismatch", () => {
  const dropIn =
    "[Service]\nWorkingDirectory=/opt/old\nExecStart=\nExecStart=/opt/old/bin/bb-app --data-dir /data/bb\n";
  assert.throws(
    () =>
      replacementDropIn({
        dropIn,
        oldDirectory: "/obsolete",
        target: "/opt/new",
        release: true,
      }),
    /actual WorkingDirectory/,
  );
  assert.throws(
    () =>
      replacementDropIn({
        dropIn,
        oldDirectory: "/opt/old",
        target: "/src/new",
        release: false,
      }),
    /must not be mixed/,
  );
});

for (const dataDirectory of ["/data/bb", "/src/old/data"]) {
  test(`documented relative source launcher preserves ${dataDirectory}`, () => {
    const command = `ExecStart=/usr/bin/node --conditions=source --import tsx packages/bb-app/src/bin/bb-app.ts --data-dir ${dataDirectory}\n`;
    const dropIn = `[Service]\nWorkingDirectory=/src/old\nExecStart=\n${command}`;
    assert.equal(
      replacementDropIn({
        dropIn,
        oldDirectory: "/src/old",
        target: "/src/new",
        release: false,
      }),
      `[Service]\nWorkingDirectory=/src/new\nExecStart=\n${command}`,
    );
  });
}

for (const dirty of ["tracked", "untracked"]) {
  test(`promote refuses ${dirty} roots without changing files or HEAD`, () => {
    const root = mkdtempSync(join(tmpdir(), "bb-promote-"));
    try {
      const env = {
        ...process.env,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
      };
      const git = (...args) =>
        execFileSync("git", args, { cwd: root, env, encoding: "utf8" }).trim();
      git("init", "-q", "-b", "main");
      git("config", "user.name", "Test");
      git("config", "user.email", "test@example.com");
      mkdirSync(join(root, ".fork"));
      writeFileSync(join(root, ".fork/branches"), "base desktop-v1.0.0\n");
      writeFileSync(
        join(root, "AGENTS.md"),
        "<!-- fork-maintenance:start -->\n",
      );
      git("add", ".");
      git("commit", "-qm", "fixture");
      const before = git("rev-parse", "HEAD");
      if (dirty === "tracked")
        writeFileSync(
          join(root, "AGENTS.md"),
          "<!-- fork-maintenance:start -->\ndirty\n",
        );
      if (dirty === "untracked")
        writeFileSync(join(root, "user-work"), "preserve\n");
      const status = git("status", "--porcelain");
      const result = spawnSync(
        "bash",
        [
          new URL("./fork-aggregate", import.meta.url).pathname,
          "--promote-only",
        ],
        { cwd: root, env, encoding: "utf8" },
      );
      assert.equal(result.status, 1);
      assert.match(result.stderr, /未提交或未跟踪/);
      assert.equal(git("rev-parse", "HEAD"), before);
      assert.equal(git("status", "--porcelain"), status);
      if (dirty === "untracked")
        assert.equal(
          readFileSync(join(root, "user-work"), "utf8"),
          "preserve\n",
        );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

for (const pinned of [false, true]) {
  test(`a clean main root promotes the ${pinned ? "explicit" : "staged"} verified SHA to origin/aggregate`, () => {
    const root = mkdtempSync(join(tmpdir(), "bb-promote-clean-"));
    try {
      const env = {
        ...process.env,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
      };
      const git = (...args) =>
        execFileSync("git", args, { cwd: root, env, encoding: "utf8" }).trim();
      git("init", "-q", "-b", "main");
      git("config", "user.name", "Test");
      git("config", "user.email", "test@example.com");
      mkdirSync(join(root, ".fork"));
      writeFileSync(join(root, ".fork/branches"), "base desktop-v1.0.0\n");
      writeFileSync(
        join(root, "AGENTS.md"),
        "<!-- fork-maintenance:start -->\n",
      );
      git("add", ".");
      git("commit", "-qm", "base");
      git("tag", "desktop-v1.0.0");
      git("branch", "fork-tooling");
      git("branch", "fork-base/desktop-v1.0.0");
      git("branch", "local/aggregate");
      const previous = git("rev-parse", "HEAD");
      const remote = join(root, ".git", "remote.git");
      git("init", "--bare", "-q", "-b", "main", remote);
      git("remote", "add", "upstream", remote);
      git("remote", "add", "origin", remote);
      git(
        "push",
        "-q",
        "origin",
        "main",
        "fork-tooling",
        "fork-base/desktop-v1.0.0",
        "local/aggregate",
        "refs/tags/desktop-v1.0.0",
      );
      const next = git(
        "commit-tree",
        "HEAD^{tree}",
        "-p",
        "HEAD",
        "-m",
        "verified candidate",
      );
      git("branch", "aggregate-next", pinned ? previous : next);
      const result = spawnSync(
        "bash",
        [
          new URL("./fork-aggregate", import.meta.url).pathname,
          "--promote-only",
          ...(pinned ? ["--result", next] : []),
        ],
        { cwd: root, env, encoding: "utf8" },
      );
      assert.equal(result.status, 0, result.stderr);
      assert.equal(git("branch", "--show-current"), "main");
      assert.equal(git("rev-parse", "HEAD"), previous);
      assert.equal(
        git("ls-remote", "origin", "refs/heads/aggregate").split("\t")[0],
        next,
      );
      assert.equal(
        git("ls-remote", "origin", "refs/heads/local/aggregate").split("\t")[0],
        previous,
      );
      const clone = join(root, ".git", "clone");
      git("clone", "-q", remote, clone);
      assert.equal(git("-C", clone, "branch", "--show-current"), "main");
      assert.equal(git("-C", clone, "rev-parse", "HEAD"), previous);
      assert.equal(git("status", "--porcelain"), "");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test("SDK source identity rejects wrong SHA, tag and dirty input while allowing ignored build outputs", async () => {
  const { checkSource } = await import("./fork-release/sdk-artifact.mjs");
  const root = mkdtempSync(join(tmpdir(), "bb-sdk-source-"));
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
  };
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, env, encoding: "utf8" }).trim();
  try {
    git("init", "-q");
    git("config", "user.name", "Test");
    git("config", "user.email", "test@example.com");
    git("config", "commit.gpgsign", "false");
    writeFileSync(join(root, ".gitignore"), "dist/\n");
    git("add", ".");
    git("commit", "-qm", "fixture");
    const before = git("rev-parse", "HEAD");
    git("tag", "fork-v1-test");
    git("commit", "--allow-empty", "-qm", "candidate");
    const source = git("rev-parse", "HEAD");
    assert.throws(() => checkSource(root, "fork-v1-candidate", before), /SHA/);
    assert.throws(() => checkSource(root, "fork-v1-test", source), /Tag/);
    mkdirSync(join(root, "dist"));
    writeFileSync(join(root, "dist/generated"), "generated");
    checkSource(root, "fork-v1-candidate", source);
    writeFileSync(join(root, "untracked"), "user work");
    assert.throws(
      () => checkSource(root, "fork-v1-candidate", source),
      /clean/,
    );
    rmSync(join(root, "untracked"));
    writeFileSync(join(root, ".gitignore"), "changed\n");
    assert.throws(
      () => checkSource(root, "fork-v1-candidate", source),
      /clean/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("release publication requires both Linux runtimes and SDK identity and completes drafts without overwriting published assets", async () => {
  const { createHash } = await import("node:crypto");
  const { copyFileSync, chmodSync, readdirSync, symlinkSync } =
    await import("node:fs");
  const root = mkdtempSync(join(tmpdir(), "bb-sdk-publish-"));
  const tag = "fork-v1.0.0-20261030.1";
  const source = "a".repeat(40);
  const digest = (file) =>
    createHash("sha256").update(readFileSync(file)).digest("hex");
  try {
    mkdirSync(join(root, "scripts/fork-release"), { recursive: true });
    mkdirSync(join(root, "packages/plugin-sdk"), { recursive: true });
    mkdirSync(join(root, "package"));
    mkdirSync(join(root, "release"));
    mkdirSync(join(root, "bin"));
    for (const file of [
      "sdk-artifact.mjs",
      "verify-sdk.mjs",
      "publish.sh",
      "windows-desktop.mjs",
    ])
      copyFileSync(
        new URL(`./fork-release/${file}`, import.meta.url),
        join(root, "scripts/fork-release", file),
      );
    const { writeDesktopFixture } =
      await import("./test-fixtures/windows-desktop.mjs");
    writeDesktopFixture(join(root, "release"), tag, source);
    writeFileSync(
      join(root, "scripts/fork-release/publish-windows-feed.mjs"),
      "",
    );
    const pkg = { name: "@get-bb/plugin-sdk", version: "1.0.0" };
    for (const path of [
      "packages/plugin-sdk/package.json",
      "package/package.json",
    ])
      writeFileSync(join(root, path), JSON.stringify(pkg));
    const filename = `bb-plugin-sdk-${tag}.tgz`;
    const archive = join(root, "release", filename);
    execFileSync("tar", ["-czf", archive, "package"], { cwd: root });
    writeFileSync(`${archive}.sha256`, `${digest(archive)}  ${filename}\n`);
    const provenance = {
      tag,
      source,
      package: pkg.name,
      version: pkg.version,
      filename,
      sha256: digest(archive),
    };
    const provenancePath = join(root, "release", `bb-plugin-sdk-${tag}.json`);
    writeFileSync(provenancePath, JSON.stringify(provenance));
    const runtimeName = (arch) => `bb-${tag}-linux-${arch}.tar.gz`;
    const runtimeNames = [runtimeName("x64"), runtimeName("arm64")];
    const writeRuntime = (arch, overrides = {}) => {
      const name = runtimeName(arch);
      const directory = name.slice(0, -".tar.gz".length);
      mkdirSync(join(root, directory), { recursive: true });
      writeFileSync(
        join(root, directory, "release.json"),
        JSON.stringify({
          tag,
          source,
          platform: "linux",
          arch,
          edition: "enhanced",
          version: "1.0.0",
          updateVersion: "1.0.0-fork.20261030.1",
          ...overrides,
        }),
      );
      const path = join(root, "release", name);
      execFileSync("tar", ["-czf", path, directory], { cwd: root });
      writeFileSync(`${path}.sha256`, `${digest(path)}  ${name}\n`);
    };
    writeRuntime("x64");
    writeRuntime("arm64");
    const assets = readdirSync(join(root, "release")).map((name) => ({
      name,
      size: 1,
    }));
    writeFileSync(
      join(root, "bin/git"),
      '#!/bin/sh\nprintf "%s\\trefs/tags/%s\\n" "$GITHUB_SHA" "$RELEASE_TAG"\n',
    );
    writeFileSync(
      join(root, "bin/gh"),
      `#!/bin/sh
printf '%s\\n' "$*" >> "$FIXTURE_ROOT/calls"
if [ "$1 $2" = 'release view' ]; then cat "$FIXTURE_ROOT/state.json"; fi
`,
    );
    for (const bin of ["git", "gh"]) chmodSync(join(root, "bin", bin), 0o755);
    for (const [name, target] of Object.entries({
      bash: "/bin/bash",
      cat: "/bin/cat",
      node: process.execPath,
      gzip: execFileSync("which", ["gzip"], { encoding: "utf8" }).trim(),
      tar: execFileSync("which", ["tar"], { encoding: "utf8" }).trim(),
      awk: execFileSync("which", ["awk"], { encoding: "utf8" }).trim(),
    }))
      symlinkSync(target, join(root, "bin", name));
    const env = {
      ...process.env,
      GH_REPO: "hxy91819/bb",
      RELEASE_TAG: tag,
      GITHUB_SHA: source,
      FIXTURE_ROOT: root,
      PATH: join(root, "bin"),
    };
    const invoke = () =>
      spawnSync("bash", ["scripts/fork-release/publish.sh"], {
        cwd: root,
        env,
        encoding: "utf8",
      });
    const state = (isDraft, expectedAssets = assets) => {
      writeFileSync(
        join(root, "state.json"),
        JSON.stringify({
          isDraft,
          body: `commit ${source}.`,
          assets: expectedAssets,
        }),
      );
      writeFileSync(join(root, "calls"), "");
    };
    state(false);
    let result = invoke();
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(
      readFileSync(join(root, "calls"), "utf8"),
      /release (upload|edit|create)/,
    );
    state(
      false,
      assets.filter((asset) => asset.name !== filename),
    );
    result = invoke();
    assert.notEqual(result.status, 0);
    assert.doesNotMatch(
      readFileSync(join(root, "calls"), "utf8"),
      /release (upload|edit|create)/,
    );
    for (const missing of runtimeNames.flatMap((name) => [
      name,
      `${name}.sha256`,
    ])) {
      state(
        false,
        assets.filter((asset) => asset.name !== missing),
      );
      assert.notEqual(invoke().status, 0);
    }
    state(true);
    result = invoke();
    assert.equal(result.status, 0, result.stderr);
    const calls = readFileSync(join(root, "calls"), "utf8");
    assert.match(calls, /release upload/);
    assert.deepEqual(
      calls.split(/\s+/).filter((arg) => arg.endsWith(".tar.gz")),
      runtimeNames,
    );
    for (const { name } of assets) assert.ok(calls.includes(name));
    assert.match(calls, /--draft=false/);
    for (const change of [
      { source: "b".repeat(40) },
      { tag: "fork-v2-wrong" },
      { sha256: "b".repeat(64) },
      { version: "2.0.0" },
      { package: "other" },
    ]) {
      state(true);
      writeFileSync(
        provenancePath,
        JSON.stringify({ ...provenance, ...change }),
      );
      result = invoke();
      assert.notEqual(result.status, 0, JSON.stringify(change));
      assert.equal(readFileSync(join(root, "calls"), "utf8"), "");
    }
    writeFileSync(provenancePath, JSON.stringify(provenance));
    state(true);
    for (const change of [
      { arch: "x64" },
      { source: "b".repeat(40) },
      { edition: "basic" },
      { version: "2.0.0" },
      { updateVersion: "1.0.0-fork.20261030.2" },
    ]) {
      writeRuntime("arm64", change);
      assert.notEqual(invoke().status, 0, JSON.stringify(change));
      assert.equal(readFileSync(join(root, "calls"), "utf8"), "");
    }
    writeRuntime("arm64");
    const runtimePath = join(root, "release", runtimeName("arm64"));
    writeFileSync(runtimePath, "corrupted runtime");
    assert.notEqual(invoke().status, 0);
    assert.equal(readFileSync(join(root, "calls"), "utf8"), "");
    rmSync(runtimePath);
    assert.notEqual(invoke().status, 0);
    assert.equal(readFileSync(join(root, "calls"), "utf8"), "");
    writeRuntime("arm64");
    writeFileSync(archive, "corrupted");
    assert.notEqual(invoke().status, 0);
    rmSync(archive);
    assert.notEqual(invoke().status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

for (const dirty of [false, true]) {
  test(`fork-base publishes secured main and ${dirty ? "preserves dirty" : "updates clean"} local main`, () => {
    const root = mkdtempSync(join(tmpdir(), "bb-secure-main-"));
    const env = {
      ...process.env,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
    };
    const git = (...args) =>
      execFileSync("git", args, { cwd: root, env, encoding: "utf8" }).trim();
    const script = new URL("./fork-base", import.meta.url).pathname;
    try {
      git("init", "-q", "-b", "main");
      git("config", "user.name", "Test");
      git("config", "user.email", "test@example.com");
      git("config", "commit.gpgsign", "false");
      writeFileSync(join(root, ".gitignore"), ".worktrees/\n");
      writeFileSync(join(root, "lockfile"), "vulnerable\n");
      mkdirSync(join(root, ".fork"));
      writeFileSync(join(root, ".fork/branches"), "base desktop-v1.0.0\n");
      git("add", ".");
      git("commit", "-qm", "stable");
      git("tag", "desktop-v1.0.0");
      git("branch", "fork-tooling");
      git("branch", "fork-base/desktop-v1.0.0");
      git("branch", "security/baseline");
      const initial = git("rev-parse", "HEAD");
      const remote = join(root, ".git/remote.git");
      git("init", "--bare", "-q", "-b", "main", remote);
      git("remote", "add", "origin", remote);
      git("remote", "add", "upstream", remote);
      git(
        "push",
        "-q",
        "origin",
        "main",
        "fork-tooling",
        "security/baseline",
        "fork-base/desktop-v1.0.0",
        "refs/tags/desktop-v1.0.0",
      );
      git("checkout", "-qb", "remote-security");
      writeFileSync(join(root, "lockfile"), "fixed\n");
      git("add", ".");
      git("commit", "-qm", "security");
      const secure = git("rev-parse", "HEAD");
      git(
        "push",
        "-q",
        "origin",
        "HEAD:refs/heads/security/baseline",
        "HEAD:refs/heads/fork-base/desktop-v1.0.0",
      );
      git("checkout", "-q", "main");
      if (dirty) writeFileSync(join(root, "user-work"), "preserve\n");
      const run = () =>
        spawnSync("bash", [script], { cwd: root, env, encoding: "utf8" });
      let result = run();
      assert.equal(result.status, 0, result.stderr);
      assert.equal(
        git("ls-remote", "origin", "refs/heads/main").split("\t")[0],
        secure,
      );
      assert.equal(git("rev-parse", "main"), dirty ? initial : secure);
      assert.equal(git("show", "origin/main:lockfile"), "fixed");
      assert.equal(
        git("symbolic-ref", "refs/remotes/origin/HEAD"),
        "refs/remotes/origin/main",
      );
      if (dirty) {
        assert.equal(
          readFileSync(join(root, "user-work"), "utf8"),
          "preserve\n",
        );
        rmSync(join(root, "user-work"));
      }
      git("checkout", "-q", "main");
      result = spawnSync("bash", [script, "--base", "desktop-v1.1.0"], {
        cwd: root,
        env,
        encoding: "utf8",
      });
      assert.notEqual(result.status, 0);
      assert.equal(
        git("ls-remote", "origin", "refs/heads/main").split("\t")[0],
        secure,
      );
      git("tag", "desktop-v1.1.0", initial);
      git("push", "-q", "upstream", "refs/tags/desktop-v1.1.0");
      result = spawnSync("bash", [script, "--base", "desktop-v1.1.0"], {
        cwd: root,
        env,
        encoding: "utf8",
      });
      assert.equal(result.status, 0, result.stderr);
      const current = git("rev-parse", "main");
      assert.equal(git("rev-parse", "fork-base/desktop-v1.1.0"), current);
      assert.equal(
        git("ls-remote", "origin", "refs/heads/main").split("\t")[0],
        current,
      );
      git("merge-base", "--is-ancestor", secure, current);
      assert.equal(git("status", "--porcelain"), "");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test("aggregate rebuild retains push history while dropping removed product files", () => {
  const root = mkdtempSync(join(tmpdir(), "bb-aggregate-history-"));
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
  };
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, env, encoding: "utf8" }).trim();
  try {
    git("init", "-q", "-b", "main");
    git("config", "user.name", "Test");
    git("config", "user.email", "test@example.com");
    git("config", "commit.gpgsign", "false");
    mkdirSync(join(root, ".fork"));
    writeFileSync(
      join(root, ".fork/branches"),
      "base desktop-v1.0.0\nsecurity/baseline internal\n",
    );
    writeFileSync(join(root, ".gitignore"), ".worktrees/\n");
    git("add", ".");
    git("commit", "-qm", "secured stable");
    const baseline = git("rev-parse", "HEAD");
    git("tag", "desktop-v1.0.0");
    for (const branch of [
      "fork-tooling",
      "security/baseline",
      "fork-base/desktop-v1.0.0",
    ])
      git("branch", branch);
    git("checkout", "-qb", "aggregate");
    writeFileSync(join(root, "removed-product"), "old feature\n");
    git("add", ".");
    git("commit", "-qm", "old aggregate");
    const previous = git("rev-parse", "HEAD");
    git("checkout", "-q", "main");
    const remote = join(root, ".git/remote.git");
    git("init", "--bare", "-q", remote);
    for (const name of ["upstream", "origin"])
      git("remote", "add", name, remote);
    git(
      "push",
      "-q",
      "origin",
      "main",
      "fork-tooling",
      "security/baseline",
      "fork-base/desktop-v1.0.0",
      "aggregate",
      "refs/tags/desktop-v1.0.0",
    );
    const script = new URL("./fork-aggregate", import.meta.url).pathname;
    const run = (...args) =>
      spawnSync("bash", [script, ...args], {
        cwd: root,
        env,
        encoding: "utf8",
      });
    let result = run("--promote");
    assert.equal(result.status, 0, result.stderr);
    const candidate = git("rev-parse", "origin/aggregate");
    git("merge-base", "--is-ancestor", previous, candidate);
    assert.equal(
      git("rev-parse", `${candidate}^{tree}`),
      git("rev-parse", `${baseline}^{tree}`),
    );
    assert.equal(git("rev-parse", "HEAD"), baseline);
    assert.equal(
      git("ls-remote", "origin", "refs/heads/aggregate").split("\t")[0],
      candidate,
    );
    result = run("--promote");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(git("rev-parse", "origin/aggregate"), candidate);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a cutover updates the clean-PATH machine CLI, rejects server drift, and restores the old entries", async (t) => {
  const home = mkdtempSync(join(tmpdir(), "bb-fork-machine-cli-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const dataDir = join(home, ".bb-machines/server");
  const machineBin = join(dataDir, "npm/bin");
  const shimBin = join(home, ".local/bin");
  const target = join(home, "release");
  const targetBin = join(target, "bin");
  for (const dir of [machineBin, shimBin, targetBin])
    mkdirSync(dir, { recursive: true });
  const machine = join(machineBin, "bb");
  const shim = join(shimBin, "bb");
  const oldShim = `#!/bin/sh
PATH='/old/runtime/bin':"$PATH"
export PATH
if [ -x '${machine}' ]; then exec '${machine}' "$@"; fi
printf '%s\n' 'No installed bb machine CLI is available.' >&2
exit 1
`;
  const executable = (path, body) =>
    writeFileSync(path, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  executable(join(machineBin, "old"), "echo 0.46.1");
  symlinkSync("old", machine);
  writeFileSync(shim, oldShim, { mode: 0o755 });
  executable(
    join(targetBin, "bb"),
    `test "$(dirname "$0")" = '${targetBin}' || exit 1; echo 0.49.0`,
  );
  writeFileSync(join(target, "release.json"), '{"version":"0.49.0"}');

  let currentVersion = "0.46.1";
  const server = createServer((request, response) => {
    if (request.url !== "/api/v1/system/version") {
      response.writeHead(404).end();
      return;
    }
    response.end(JSON.stringify({ currentVersion }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const config = join(home, "config.json");
  writeFileSync(
    config,
    JSON.stringify({
      machineCli: { home, dataDir },
      service: { serverPort: server.address().port },
    }),
  );
  const backup = join(home, "previous");
  const script = fileURLToPath(
    new URL("./fork-machine-cli.mjs", import.meta.url),
  );
  const run = (...args) =>
    promisify(execFile)(process.execPath, [script, ...args]);
  const env = { HOME: home, PATH: `${shimBin}:/usr/bin:/bin` };
  const version = () =>
    execFileSync("bb", ["--version"], { env, encoding: "utf8" }).trim();

  assert.equal(version(), "0.46.1");
  await run("check", config, target);
  await run("install", config, target, backup);
  assert.equal(version(), "0.49.0");
  await assert.rejects(
    run("verify", config, target),
    /Server version mismatch/,
  );

  currentVersion = "0.49.0";
  assert.match(
    (await run("verify", config, target)).stdout,
    /Clean PATH bb --version: 0.49.0/,
  );
  await run("restore", config, target, backup);
  assert.equal(readFileSync(shim, "utf8"), oldShim);
  assert.equal(readlinkSync(machine), "old");
  assert.equal(version(), "0.46.1");
  await assert.rejects(run("verify", config, target), /CLI version mismatch/);
});

test("Release CLI cutover detects the app launcher, checks same-version paths and rolls back both entries", async (t) => {
  const home = mkdtempSync(join(tmpdir(), "bb-release-cli-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const dataDir = join(home, "data");
  const shim = join(home, ".local/bin/bb");
  const launcher = join(dataDir, "bin/bb");
  const old = join(home, "previous");
  const target = join(home, "next");
  const backup = join(home, "backup");
  const config = join(home, "config.json");
  const server = createServer((_, response) =>
    response.end('{"currentVersion":"0.52.0"}'),
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  writeFileSync(
    config,
    JSON.stringify({ service: { dataDir, serverPort: server.address().port } }),
  );
  for (const dir of [old, target]) {
    mkdirSync(join(dir, "bin"), { recursive: true });
    mkdirSync(join(dir, "node_modules/bb-app/dist"), { recursive: true });
    writeFileSync(join(dir, "release.json"), '{"version":"0.52.0"}');
    writeFileSync(join(dir, "bin/bb"), "#!/bin/sh\necho 0.52.0\n", {
      mode: 0o755,
    });
    symlinkSync(process.execPath, join(dir, "bin/node"));
    writeFileSync(
      join(dir, "node_modules/bb-app/dist/bb.js"),
      `console.log(process.argv[2] === '--version' ? '0.52.0' : process.env.BB_DATA_DIR);`,
    );
  }
  mkdirSync(join(home, ".local/bin"), { recursive: true });
  mkdirSync(join(dataDir, "bin"), { recursive: true });
  const wrapper = (dir) => `#!/bin/sh\nexec '${dir}/bin/bb' "$@"\n`;
  const auto = (dir) => `#!/bin/sh
# Written by bb: runs the bb command of the bb installed on this computer.
data_dir='${dataDir}'
export BB_DATA_DIR="\${BB_DATA_DIR:-$data_dir}"
runtime='${dir}/bin/node'
entry='${dir}/node_modules/bb-app/dist/bb.js'
exec "$runtime" "$entry" "$@"
`;
  writeFileSync(shim, wrapper(old), { mode: 0o755 });
  writeFileSync(launcher, auto(old), { mode: 0o755 });
  const script = fileURLToPath(
    new URL("./fork-machine-cli.mjs", import.meta.url),
  );
  const run = (action) =>
    promisify(execFile)(
      process.execPath,
      [script, action, config, target, backup],
      { env: { HOME: home, PATH: "/usr/bin:/bin" } },
    );
  await run("check");
  assert.equal(readFileSync(shim, "utf8"), wrapper(old));
  assert.equal(readFileSync(launcher, "utf8"), auto(old));
  await run("install");
  await run("verify");
  assert.equal(readFileSync(shim, "utf8"), wrapper(target));
  assert.equal(readFileSync(launcher, "utf8"), auto(target));
  assert.equal(
    execFileSync(launcher, [], { env: {}, encoding: "utf8" }).trim(),
    dataDir,
  );
  writeFileSync(launcher, auto(old));
  await assert.rejects(run("verify"), /target/i);
  writeFileSync(launcher, auto(target));
  writeFileSync(shim, wrapper(old));
  await assert.rejects(run("verify"), /target/i);
  await run("restore");
  assert.equal(readFileSync(shim, "utf8"), wrapper(old));
  assert.equal(readFileSync(launcher, "utf8"), auto(old));
  await assert.rejects(run("install"), /Backup path already exists/);
  rmSync(backup, { recursive: true });
  writeFileSync(
    join(target, "node_modules/bb-app/dist/bb.js"),
    "console.log('0.51.0');",
  );
  await assert.rejects(run("install"), /CLI version mismatch/);
  assert.equal(readFileSync(shim, "utf8"), wrapper(old));
  assert.equal(readFileSync(launcher, "utf8"), auto(old));
  writeFileSync(shim, "#!/bin/sh\necho custom\n");
  await assert.rejects(run("check"), /shim|wrapper/i);
  writeFileSync(shim, wrapper(old));
  writeFileSync(launcher, "#!/bin/sh\necho unknown\n");
  await assert.rejects(run("check"), /launcher/i);
});

test("package tests keep selected workspaces and cover every large-suite shard once", () => {
  const tasks = ["@bb/server", "@bb/db", "@bb/app"].map((pkg) => ({
    taskId: pkg + "#test",
    package: pkg,
    task: "test",
  }));
  const filters = ["--filter=[abc123]"];
  const [normal, ...shards] = testBatches(tasks, filters);
  assert.deepEqual(normal.filters, [
    ...filters,
    "--filter=!@bb/server",
    "--filter=!@bb/app",
  ]);
  assert.deepEqual(
    shards,
    [
      ["@bb/server", 12],
      ["@bb/app", 8],
    ].flatMap(([pkg, count]) =>
      Array.from({ length: count }, (_, index) => ({
        filters: ["--filter=" + pkg],
        shard: index + 1 + "/" + count,
      })),
    ),
  );
  assert.deepEqual(testBatches([tasks[1]], filters), [{ filters, shard: "" }]);
  assert.deepEqual(testBatches([tasks[0]], filters), shards.slice(0, 12));
});
