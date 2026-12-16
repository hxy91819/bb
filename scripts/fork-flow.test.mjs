import { receipt, validReceipt } from "./fork-stage-receipts.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  statSync,
  utimesSync,
  renameSync,
  symlinkSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { snapshot, preflight } from "./fork-inputs.mjs";
import {
  cleanupEmpty,
  inspectOwner,
  killOwned,
  managerEnv,
  ownerDirectory,
  queryUnits,
  readOwner,
} from "./fork-cgroup.mjs";
import { runStage } from "./fork-package-state.mjs";

const aggregate = new URL("./fork-aggregate", import.meta.url).pathname;
const execution = new URL("./fork-execution.mjs", import.meta.url).pathname;
const stateTool = new URL("./fork-package-state.mjs", import.meta.url).pathname;

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "bb-flow-"));
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
  };
  for (const key of [
    "BB_FORK_INPUT_SNAPSHOT",
    "BB_FORK_EXECUTION_TOKEN",
    "BB_FORK_EXECUTION_ACTIVE",
  ])
    delete env[key];
  for (const key of Object.keys(env))
    if (key.startsWith("BB_RESOURCE_") || key === "VITEST_MAX_WORKERS")
      delete env[key];
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: root,
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const commit = (message) => {
    git("add", ".");
    git("commit", "-qm", message);
    return git("rev-parse", "HEAD");
  };
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.com");
  git("config", "commit.gpgsign", "false");
  mkdirSync(join(root, ".fork"));
  writeFileSync(
    join(root, ".fork/branches"),
    "base desktop-v1.0.0\nfix/a internal\nfix/b internal\n",
  );
  writeFileSync(join(root, ".fork/repo"), "invclaw/bb\n");
  writeFileSync(
    join(root, ".gitignore"),
    ".worktrees/\nnode_modules/\ndist/\n",
  );
  writeFileSync(join(root, "file"), "base\n");
  const base = commit("base");
  git("tag", "desktop-v1.0.0");
  for (const branch of [
    "fork-tooling",
    "security/baseline",
    "fork-base/desktop-v1.0.0",
    "fix/a",
    "fix/b",
  ])
    git("branch", branch);
  const remote = join(root, ".git/remote.git");
  git("init", "--bare", "-q", "-b", "main", remote);
  for (const name of ["origin", "upstream"]) git("remote", "add", name, remote);
  git(
    "push",
    "-q",
    "origin",
    "main",
    "fork-tooling",
    "security/baseline",
    "fork-base/desktop-v1.0.0",
    "fix/a",
    "fix/b",
    "HEAD:refs/heads/aggregate",
    "refs/tags/desktop-v1.0.0",
  );
  const run = (...args) =>
    spawnSync("bash", [aggregate, ...args], {
      cwd: root,
      env,
      encoding: "utf8",
    });
  const microbin = join(root, ".git/microbin");
  mkdirSync(microbin);
  const systemdRun = execFileSync("bash", ["-c", "command -v systemd-run"], {
    encoding: "utf8",
  }).trim();
  writeFileSync(
    join(microbin, "systemd-run"),
    `#!/bin/sh\nfor arg do\n  case "$arg" in OOMPolicy=*) printf 'Unknown assignment: %s\\n' "$arg" >&2; exit 1;; esac\ndone\nfor arg do\n  case "$arg" in RuntimeMaxSec=*|RuntimeMaxUSec=*) exec '${systemdRun}' "$@";; esac\ndone\nexec '${systemdRun}' --property=RuntimeMaxSec=20s "$@"\n`,
  );
  chmodSync(join(microbin, "systemd-run"), 0o755);
  env.PATH = `${microbin}:${env.PATH}`;
  return {
    root,
    env,
    git,
    commit,
    base,
    run,
    cleanup: () => {
      for (const file of readdirSync(join(root, ".git")).filter((name) =>
        name.endsWith(".lock.owner.json"),
      )) {
        const owner = readOwner(join(root, ".git", file.slice(0, -11)));
        killOwned(owner);
        cleanupEmpty(owner);
      }
      rmSync(root, { recursive: true, force: true });
    },
  };
}

test("fresh remote tips win over stale local manifest, base, security and feature branches", () => {
  const f = fixture();
  const { git, root, commit } = f;
  try {
    git("checkout", "-q", "fix/a");
    writeFileSync(join(root, "feature"), "published");
    commit("remote");
    git("push", "-q", "origin", "fix/a");
    git("update-ref", "refs/remotes/origin/fix/a", f.base);
    writeFileSync(join(root, "feature"), "unpublished");
    writeFileSync(
      join(root, ".fork/branches"),
      "base desktop-v1.0.0\nfix/local internal\n",
    );
    const stale = commit("local");
    git("checkout", "-q", "main");
    for (const name of [
      "fork-tooling",
      "security/baseline",
      "fork-base/desktop-v1.0.0",
    ])
      git("branch", "-f", name, stale);
    const result = f.run();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(git("show", "aggregate-next:feature"), "published");
    git("remote", "rename", "origin", "fork");
    git("remote", "rename", "upstream", "origin");
    const second = f.run("--promote");
    assert.equal(second.status, 0, second.stderr);
    assert.equal(git("show", "fork/aggregate:feature"), "published");
    git("push", "-q", "fork", "--delete", "fix/a");
    const missing = f.run();
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /fix\/a/);
  } finally {
    f.cleanup();
  }
});

test("generated SDK conflicts pass preflight and produce one fresh catalog commit after all merges", () => {
  const f = fixture();
  const { git, root, commit } = f;
  const catalog = "plugins/bb-harness/src/generated/sdk-catalog.snapshot.json";
  try {
    git("checkout", "-q", "fork-base/desktop-v1.0.0");
    mkdirSync(join(root, "plugins/bb-harness/src/generated"), {
      recursive: true,
    });
    mkdirSync(join(root, "plugins/bb-harness/scripts"));
    writeFileSync(
      join(root, "plugins/bb-harness/scripts/generate-sdk-catalog.mjs"),
      "",
    );
    mkdirSync(join(root, "scripts"));
    writeFileSync(
      join(root, "scripts/run-resource-isolated"),
      '#!/bin/sh\nshift 3\nexec "$@"\n',
      { mode: 0o755 },
    );
    writeFileSync(
      join(root, ".git/microbin/pnpm"),
      `#!/bin/sh
set -eu
case "$*" in
  *install*) mkdir -p node_modules ;;
  *build:types*) cat a b > node_modules/types ;;
  *generate:sdk*) cat node_modules/types > ${catalog} ;;
  *) exit 1 ;;
esac
`,
      { mode: 0o755 },
    );
    for (const branch of ["fork-base/desktop-v1.0.0", "fix/a", "fix/b"]) {
      git("checkout", "-q", branch);
      mkdirSync(join(root, "plugins/bb-harness/src/generated"), {
        recursive: true,
      });
      writeFileSync(join(root, catalog), branch);
      if (branch.startsWith("fix/"))
        writeFileSync(join(root, branch.slice(4)), branch + "\n");
      commit(branch);
      git("push", "-q", "origin", branch);
    }
    git("checkout", "-q", "main");
    const result = f.run();
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(git("show", "aggregate-next:" + catalog), "fix/a\nfix/b");
    assert.equal(
      git("log", "-1", "--format=%s", "aggregate-next"),
      "Regenerate aggregate SDK catalog",
    );
    assert.equal(
      git("diff", "--name-only", "aggregate-next^", "aggregate-next"),
      catalog,
    );
    assert.equal(
      git("log", "-1", "--format=%s", "aggregate-next^"),
      "Merge fix/b",
    );
  } finally {
    f.cleanup();
  }
});

test("preflight snapshot pins branch, tooling, security, base and previous through merge and promotion", () => {
  const f = fixture();
  const { root, git, env, commit, base } = f;
  try {
    git("checkout", "-q", "fix/a");
    writeFileSync(join(root, "feature"), "frozen\n");
    const tip = commit("feature");
    git("push", "-q", "origin", "HEAD");
    git("checkout", "-q", "main");
    const inputs = snapshot(root);
    assert.equal(preflight(root, inputs).length, 0);
    const path = join(root, ".git/inputs.json");
    writeFileSync(path, JSON.stringify(inputs));
    env.BB_FORK_INPUT_SNAPSHOT = path;
    git("checkout", "-q", "fix/a");
    writeFileSync(join(root, "feature"), "moved\n");
    const moved = commit("move all refs");
    git("checkout", "-q", "main");
    for (const ref of [
      "fork-tooling",
      "security/baseline",
      "fork-base/desktop-v1.0.0",
    ])
      git("update-ref", `refs/heads/${ref}`, moved);
    git("update-ref", "refs/remotes/origin/aggregate", moved);
    let result = f.run();
    assert.equal(result.status, 0, result.stderr);
    const candidate = git("rev-parse", "aggregate-next");
    assert.equal(git("show", `${candidate}:feature`), "frozen");
    git("merge-base", "--is-ancestor", tip, candidate);
    assert.notEqual(candidate, moved);
    result = f.run("--promote-only", "--result", candidate);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      git("ls-remote", "origin", "refs/heads/aggregate").split("\t")[0],
      candidate,
    );
    const concurrent = git(
      "commit-tree",
      `${base}^{tree}`,
      "-p",
      base,
      "-m",
      "another promoter",
    );
    git(
      "push",
      "-q",
      "origin",
      `${concurrent}:refs/heads/aggregate`,
      "--force",
    );
    result = f.run("--promote-only", "--result", candidate);
    assert.notEqual(result.status, 0);
    assert.equal(
      git("ls-remote", "origin", "refs/heads/aggregate").split("\t")[0],
      concurrent,
    );
    assert.equal(git("branch", "--show-current"), "main");
  } finally {
    f.cleanup();
  }
});

test("interbranch conflicts retain both intentions and rerere replays the recorded resolution", () => {
  const f = fixture();
  const { root, git, commit } = f;
  try {
    for (const name of ["a", "b"]) {
      git("checkout", "-q", `fix/${name}`);
      writeFileSync(join(root, "file"), `${name}\n`);
      commit(name);
      git("push", "-q", "origin", "HEAD");
    }
    git("checkout", "-q", "main");
    let result = f.run();
    assert.notEqual(result.status, 0);
    assert.match(result.stdout, /fork 分支之间的冲突/);
    const wt = join(root, ".worktrees/aggregate-next");
    writeFileSync(join(wt, "file"), "a\nb\n");
    git("-C", wt, "add", "file");
    git("-C", wt, "commit", "-qm", "resolve both");
    result = f.run();
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /rerere\s+fix\/b/);
    assert.equal(git("show", "aggregate-next:file"), "a\nb");
    git("push", "-q", "origin", "aggregate-next:aggregate");
    rmSync(join(root, ".git/rr-cache"), { recursive: true, force: true });
    result = f.run();
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(git("show", "aggregate-next:file"), "a\nb");
    rmSync(join(root, ".git/rr-cache"), { recursive: true, force: true });
    git("checkout", "-q", "fix/a");
    writeFileSync(join(root, "file"), "new intent\n");
    commit("different conflict");
    git("push", "-q", "origin", "fix/a");
    git("checkout", "-q", "main");
    result = f.run();
    assert.notEqual(result.status, 0);
    assert.match(result.stdout, /CONFLICT fix\/b/);
  } finally {
    f.cleanup();
  }
});

test("missing or corrupt outputs, replaced tools and dependency reruns invalidate downstream successes", async () => {
  const f = fixture();
  const { root } = f;
  const path = join(root, ".git/state.json");
  const tool = join(root, ".git/tool");
  const count = join(root, ".git/count");
  const writeTool = (suffix) => {
    writeFileSync(
      tool,
      `#!/bin/sh\nprintf x >> '${count}'\nmkdir -p dist\nprintf '${suffix}' > dist/payload\n`,
    );
    chmodSync(tool, 0o755);
  };
  const install = [
    process.execPath,
    "-e",
    "const f=require('node:fs');f.mkdirSync('node_modules',{recursive:true});f.writeFileSync('node_modules/.modules.yaml','installed');f.writeFileSync('node_modules/dependency','correct');",
  ];
  const downstream = [
    process.execPath,
    "-e",
    "require('node:fs').appendFileSync('.git/downstream','x')",
  ];
  const run = (name, command) => runStage(path, name, root, command);
  try {
    writeFileSync(
      path,
      JSON.stringify({
        source: f.base,
        base: "desktop-v1.0.0",
        previous: f.base,
        filters: ["full"],
        completed: {},
      }),
    );
    writeTool("correct");
    await run("install", install);
    await run("tests", [tool]);
    await run("runtime", downstream);
    await run("install", install);
    await run("tests", [tool]);
    assert.equal(readFileSync(count, "utf8"), "x");
    rmSync(join(root, "dist/payload"));
    await run("tests", [tool]);
    await run("runtime", downstream);
    assert.equal(readFileSync(join(root, ".git/downstream"), "utf8"), "xx");
    writeFileSync(join(root, "dist/payload"), "corrupt");
    await run("tests", [tool]);
    writeTool("new tool");
    await run("tests", [tool]);
    assert.equal(readFileSync(join(root, "dist/payload"), "utf8"), "new tool");
    writeFileSync(join(root, "node_modules/dependency"), "broken");
    await run("install", install);
    await run("tests", [tool]);
    assert.equal(readFileSync(count, "utf8"), "xxxxx");
    await assert.rejects(
      run("tests", [process.execPath, "-e", "process.exit(29)"]),
      /exit 29/,
    );
    const failed = JSON.parse(readFileSync(path, "utf8"));
    assert.equal(failed.completed.tests, undefined);
    assert.equal(failed.completed.runtime, undefined);
    assert.equal(failed.events.at(-1).status, "failed");
    await run("tests", [tool]);
    const state = JSON.parse(readFileSync(path, "utf8"));
    state.filters = ["partial"];
    writeFileSync(path, JSON.stringify(state));
    await run("tests", [tool]);
    assert.equal(readFileSync(count, "utf8"), "xxxxxxx");
  } finally {
    f.cleanup();
  }
});

async function waitFor(predicate) {
  for (let i = 0; i < 200; i++) {
    if (predicate()) return;
    await new Promise((accept) => setTimeout(accept, 25));
  }
  throw new Error("fixture timed out");
}

function completed(child) {
  return new Promise((accept) =>
    child.once("close", (code, signal) => accept({ code, signal })),
  );
}

test("execution mutex spans Git and nested commands without deadlocking or releasing on contender failure", async () => {
  const f = fixture();
  const { root, env } = f;
  const script = join(root, ".git/hold.sh");
  let child;
  try {
    writeFileSync(
      script,
      `#!/bin/bash\nset -e\nbash '${aggregate}' --preflight\ntouch '${root}/.git/ready'\nwhile [ ! -f '${root}/.git/release' ]; do sleep .05; done\n`,
    );
    child = spawn(process.execPath, [execution, script], {
      cwd: root,
      env,
      stdio: "ignore",
    });
    const done = completed(child);
    await waitFor(() => existsSync(join(root, ".git/ready")));
    for (let i = 0; i < 2; i++) {
      const result = f.run("--preflight");
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /另一个 fork 执行/);
    }
    writeFileSync(join(root, ".git/release"), "release");
    assert.equal((await done).code, 0);
    assert.equal(f.run("--preflight").status, 0);
  } finally {
    child?.kill("SIGKILL");
    f.cleanup();
  }
});

test("interrupted stage terminates its child process tree and resume retries instead of reusing success", async () => {
  const f = fixture();
  const path = join(f.root, ".git/state.json");
  const pidFile = join(f.root, ".git/pid");
  let child;
  try {
    writeFileSync(path, JSON.stringify({ source: f.base, completed: {} }));
    const program =
      "const {spawn}=require('node:child_process');const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});require('node:fs').writeFileSync(process.argv[1],String(c.pid));setInterval(()=>{},1000)";
    child = spawn(
      process.execPath,
      [
        stateTool,
        "run",
        path,
        "tests",
        f.root,
        process.execPath,
        "-e",
        program,
        pidFile,
      ],
      { cwd: f.root, env: f.env, stdio: "ignore" },
    );
    const done = completed(child);
    await waitFor(() => existsSync(pidFile));
    const descendant = Number(readFileSync(pidFile, "utf8"));
    const contender = spawnSync(
      process.execPath,
      [
        stateTool,
        "run",
        path,
        "tests",
        f.root,
        process.execPath,
        "-e",
        "process.exit(0)",
      ],
      { cwd: f.root, env: f.env, encoding: "utf8" },
    );
    assert.notEqual(contender.status, 0);
    assert.match(contender.stderr, /阶段执行仍持有/);
    child.kill("SIGTERM");
    assert.equal((await done).code, 1);
    const state = JSON.parse(readFileSync(path, "utf8"));
    assert.equal(state.events.at(-1).status, "interrupted");
    assert.equal(state.completed.tests, undefined);
    await waitFor(() => {
      try {
        return (
          readFileSync(`/proc/${descendant}/stat`, "utf8").split(" ")[2] === "Z"
        );
      } catch {
        return true;
      }
    });
    await runStage(path, "tests", f.root, [
      process.execPath,
      "-e",
      "require('node:fs').writeFileSync('.git/retried','yes')",
    ]);
    assert.equal(readFileSync(join(f.root, ".git/retried"), "utf8"), "yes");
  } finally {
    child?.kill("SIGKILL");
    f.cleanup();
  }
});

test("run records preserve their own coverage and distinguish tag publication from Release and installation", () => {
  const f = fixture();
  const path = join(f.root, ".git/state.json");
  const record = join(f.root, ".git/run.json");
  const command = (...args) =>
    execFileSync(process.execPath, [stateTool, ...args], {
      cwd: f.root,
      env: f.env,
      encoding: "utf8",
    });
  try {
    command("init", path, f.base, "desktop-v1.0.0", f.base, f.root, "full");
    command("begin", path, "0", "1", "1");
    command("journal", record, "verification");
    command("result", path, "verification", "completed");
    command("result", path, "tag", "fork-v1.0.0-fixture");
    command("journal", record, "success", path, "0");
    const completed = JSON.parse(readFileSync(record, "utf8"));
    assert.equal(completed.result.delivery.verification, "completed");
    assert.equal(completed.result.delivery.tag, "fork-v1.0.0-fixture");
    assert.equal(completed.result.delivery.release, "not-observed");
    assert.equal(completed.result.delivery.installation, "not-observed");
    assert.deepEqual(completed.result.filters, ["full"]);
    command(
      "init",
      path,
      f.base,
      "desktop-v1.0.0",
      "b".repeat(40),
      f.root,
      "partial",
    );
    command("begin", path, "1", "0", "0");
    const next = JSON.parse(readFileSync(path, "utf8"));
    assert.equal(next.previous, "b".repeat(40));
    assert.deepEqual(next.filters, ["partial"]);
    assert.equal(next.delivery.verification, "pending");
    assert.equal(next.delivery.promotion, "skipped");
    assert.deepEqual(JSON.parse(readFileSync(record, "utf8")), completed);
  } finally {
    f.cleanup();
  }
});

test("a signal during a successful fetch interrupts the package run and its current phase", () => {
  const f = fixture();
  try {
    const git = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
    writeFileSync(
      join(f.root, ".git/microbin/git"),
      `#!/bin/bash\nif [[ $1 == fetch ]]; then kill -TERM "$PPID"; exit 0; fi\nexec "${git}" "$@"\n`,
      { mode: 0o755 },
    );
    const result = spawnSync(
      "bash",
      [new URL("./fork-package", import.meta.url).pathname, "--verify-only"],
      { cwd: f.root, env: f.env, encoding: "utf8", timeout: 20000 },
    );
    assert.notEqual(result.status, 0, result.stderr);
    const runs = join(f.root, ".git/fork-package/runs");
    const [record] = readdirSync(runs);
    const run = JSON.parse(readFileSync(join(runs, record), "utf8"));
    assert.equal(run.status, "interrupted");
    assert.equal(run.exitCode, 143);
    assert.equal(run.phases.at(-1).status, "interrupted");
    assert.match(run.reason, /SIGTERM/);
    assert.equal(run.running, undefined);
  } finally {
    f.cleanup();
  }
});

for (const target of ["PACKAGE_SHELL", "PACKAGE_STAGE"]) {
  test(`TERM sent only to ${target} interrupts both the install receipt and run journal`, () => {
    const f = fixture();
    const { git, root, commit, env } = f;
    try {
      git("checkout", "-q", "fix/a");
      mkdirSync(join(root, "scripts"));
      writeFileSync(
        join(root, "scripts/run-resource-isolated"),
        `#!/bin/bash\nset -eu\nkill -TERM "$${target}"\nsleep 3\n`,
        { mode: 0o755 },
      );
      commit("signal during install");
      git("push", "-q", "origin", "HEAD");
      git("checkout", "-q", "main");
      writeFileSync(
        join(root, ".git/microbin/node"),
        `#!/bin/bash\nif [[ $2 == run && $4 == install ]]; then export PACKAGE_SHELL=$PPID PACKAGE_STAGE=$$; fi\nexec '${process.execPath}' "$@"\n`,
        { mode: 0o755 },
      );
      const result = spawnSync(
        "bash",
        [new URL("./fork-package", import.meta.url).pathname, "--verify-only"],
        { cwd: root, env, encoding: "utf8", timeout: 20000 },
      );
      const path = result.stdout.match(/本轮结果：([^；\n]+)/)?.[1];
      assert.ok(path, result.stderr);
      const run = JSON.parse(readFileSync(path, "utf8"));
      assert.equal(run.status, "interrupted");
      assert.match(run.reason, /SIGTERM/);
      assert.equal(run.exitCode, result.status);
      assert.notEqual(run.exitCode, 0);
      assert.equal(run.phases.at(-1).status, "interrupted");
      assert.equal(run.result.delivery.verification, "interrupted");
      const state = JSON.parse(readFileSync(run.verificationState, "utf8"));
      assert.equal(state.completed.install, undefined);
      assert.equal(state.events.at(-1).status, "interrupted");
    } finally {
      f.cleanup();
    }
  });
}

test("upgrade tests use predictable fixture modes under a restrictive service umask", () => {
  const f = fixture();
  try {
    const directory = join(f.root, "packages/db/test");
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "migrate.test.ts"), "");
    writeFileSync(
      join(f.root, ".git/microbin/pnpm"),
      "#!/bin/sh\nmkdir generated\ntouch generated/fixture\n",
      { mode: 0o755 },
    );
    execFileSync(
      "bash",
      [
        "-c",
        'umask 0077; exec node "$1" --upgrade-check',
        "bash",
        new URL("./fork-tests.mjs", import.meta.url).pathname,
      ],
      { cwd: f.root, env: f.env, stdio: "pipe" },
    );
    assert.equal(statSync(join(f.root, "generated")).mode & 0o777, 0o755);
    assert.equal(
      statSync(join(f.root, "generated/fixture")).mode & 0o777,
      0o644,
    );
  } finally {
    f.cleanup();
  }
});

test("quick checks select changed areas, include untracked sources and stop at the first failure", () => {
  const f = fixture();
  try {
    const tool = new URL("./fork-tests.mjs", import.meta.url).pathname;
    const check = (extra = {}) =>
      spawnSync(process.execPath, [tool, "--quick", f.base], {
        cwd: f.root,
        env: { ...f.env, ...extra },
        encoding: "utf8",
      });
    writeFileSync(
      join(f.root, ".git/microbin/pnpm"),
      '#!/bin/sh\necho "$@"\nexit "${TEST_EXIT:-0}"\n',
      { mode: 0o755 },
    );
    writeFileSync(join(f.root, "README.md"), "docs");
    const docs = check();
    assert.equal(docs.status, 0, docs.stderr);
    assert.doesNotMatch(docs.stdout, /turbo/);
    mkdirSync(join(f.root, "apps/cli/src"), { recursive: true });
    writeFileSync(join(f.root, "apps/cli/src/main.ts"), "");
    const cli = check();
    assert.equal(cli.status, 0, cli.stderr);
    assert.match(
      cli.stdout,
      /turbo run test .*--filter=.\/apps\/cli -- .*startup-graph.test.ts/,
    );
    assert.doesNotMatch(cli.stdout, /apps\/server|updates.test/);
    mkdirSync(join(f.root, "packages/config/src"), { recursive: true });
    writeFileSync(join(f.root, "packages/config/src/linux-fork.ts"), "");
    f.commit("shared update contract");
    const failure = check({ TEST_EXIT: "23" });
    assert.equal(failure.status, 23);
    assert.doesNotMatch(failure.stdout, /packages\/bb-app/);
    const shared = check();
    assert.equal(shared.status, 0, shared.stderr);
    assert.equal(shared.stdout.match(/turbo run test/g).length, 4);
    for (const name of [
      "updates.test.ts",
      "app-update-npm-revision.test.ts",
      "restart-resume.test.ts",
      "UpdatesSettingsSection.test.tsx",
    ])
      assert.ok(shared.stdout.includes(name));
  } finally {
    f.cleanup();
  }
});

test("only an upgrade with default coverage runs compatibility checks before full verification", () => {
  const f = fixture();
  const { root, git, commit, env } = f;
  try {
    git("checkout", "-q", "fix/a");
    mkdirSync(join(root, "scripts"));
    writeFileSync(
      join(root, "scripts/run-resource-isolated"),
      `#!/bin/bash\nif [[ $* == *--upgrade-check* ]]; then exit 23; fi\nif [[ $4 == pnpm ]]; then cd /tmp && [[ $(pnpm --version) == 12.26.0 ]] || exit 42; fi\n`,
      { mode: 0o755 },
    );
    writeFileSync(join(root, ".gitignore"), ".turbo/\n", { flag: "a" });
    commit("fixture package runner");
    git("push", "-q", "origin", "HEAD");
    git("checkout", "-q", "main");
    writeFileSync(
      join(root, ".git/microbin/pnpm"),
      `#!/bin/sh\necho '${root}/.git/microbin/pnpm-native'\n`,
      { mode: 0o755 },
    );
    writeFileSync(
      join(root, ".git/microbin/pnpm-native"),
      "#!/bin/sh\necho 12.26.0\n",
      { mode: 0o755 },
    );
    const verify = (...args) => {
      const result = spawnSync(
        "bash",
        [
          new URL("./fork-package", import.meta.url).pathname,
          "--verify-only",
          ...args,
        ],
        { cwd: root, env, encoding: "utf8", timeout: 30000 },
      );
      const path = result.stdout.match(/本轮结果：([^；\n]+)/)?.[1];
      assert.ok(path, result.stderr);
      const record = JSON.parse(readFileSync(path, "utf8"));
      assert.equal(record.exitCode, result.status, result.stderr);
      assert.ok(record.result, result.stderr);
      return record;
    };
    const current = verify();
    assert.equal(current.status, "success");
    assert.equal(current.result.delivery.verification, "completed");
    const next = git(
      "commit-tree",
      `${f.base}^{tree}`,
      "-p",
      f.base,
      "-m",
      "new stable",
    );
    git("tag", "desktop-v1.1.0", next);
    git("branch", "fork-base/desktop-v1.1.0", next);
    git(
      "push",
      "-q",
      "origin",
      "fork-base/desktop-v1.1.0",
      "refs/tags/desktop-v1.1.0",
    );
    const upgrade = verify("--base", "desktop-v1.1.0");
    assert.equal(upgrade.status, "failed");
    assert.equal(upgrade.result.delivery.verification, "failed");
    const state = JSON.parse(readFileSync(upgrade.verificationState, "utf8"));
    assert.equal(state.events.at(-1).name, "upgrade-check");
    assert.equal(state.completed.tests, undefined);
    const limited = verify(
      "--base",
      "desktop-v1.1.0",
      "--test-filter",
      "@bb/db",
    );
    assert.equal(limited.status, "success");
    assert.deepEqual(limited.result.filters, ["@bb/db"]);
  } finally {
    f.cleanup();
  }
});

test("package entry synchronizes once and seals its snapshot before a missing build runner fails verification", () => {
  const f = fixture();
  try {
    const trace = join(f.root, ".git/trace.jsonl");
    const result = spawnSync(
      "bash",
      [new URL("./fork-package", import.meta.url).pathname, "--verify-only"],
      {
        cwd: f.root,
        env: { ...f.env, GIT_TRACE2_EVENT: trace },
        encoding: "utf8",
        timeout: 20000,
      },
    );
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /ENOENT/);
    const events = readFileSync(trace, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const fetches = events.filter(
      (event) => event.event === "start" && event.argv?.[1] === "fetch",
    );
    assert.equal(fetches.length, 2);
    const recordPath = result.stdout.match(/本轮结果：([^；\n]+)/)?.[1];
    assert.ok(recordPath, result.stdout);
    const record = JSON.parse(readFileSync(recordPath, "utf8"));
    assert.equal(record.status, "failed");
    assert.equal(record.result.delivery.verification, "failed", result.stderr);
    assert.equal(record.result.delivery.promotion, "skipped");
    const inputs = JSON.parse(readFileSync(record.result.snapshot, "utf8"));
    assert.equal(inputs.baseSha, f.base);
    assert.equal(
      inputs.baseRef,
      "refs/remotes/origin/fork-base/desktop-v1.0.0",
    );
    assert.equal(inputs.security, f.base);
    const state = JSON.parse(readFileSync(record.verificationState, "utf8"));
    assert.equal(state.completed.install, undefined);
    assert.equal(state.events.at(-1).status, "failed");
  } finally {
    f.cleanup();
  }
});

test("execution metadata changes reuse validation while unknown environment changes invalidate it", () => {
  const f = fixture();
  const path = join(f.root, ".git/state.json");
  const command = [
    process.execPath,
    "-e",
    "require('node:fs').appendFileSync('.git/counter','x')",
  ];
  try {
    writeFileSync(path, JSON.stringify({ source: f.base, completed: {} }));
    for (const [token, unknown] of [
      ["first", "same"],
      ["second", "same"],
      ["third", "changed"],
    ]) {
      const result = spawnSync(
        process.execPath,
        [stateTool, "run", path, "tests", f.root, ...command],
        {
          cwd: f.root,
          env: {
            ...f.env,
            BB_FORK_EXECUTION_TOKEN: token,
            BB_FORK_INPUT_SNAPSHOT: token,
            SHLVL: token,
            FLOW_UNKNOWN_ENV: unknown,
          },
          encoding: "utf8",
        },
      );
      assert.equal(result.status, 0, result.stderr);
    }
    assert.equal(readFileSync(join(f.root, ".git/counter"), "utf8"), "xx");
  } finally {
    f.cleanup();
  }
});

function alive(pid) {
  try {
    if (readFileSync(`/proc/${pid}/stat`, "utf8").split(" ")[2] === "Z")
      return false;
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitForKernelRelease(path) {
  await waitFor(() => {
    const result = spawnSync(
      "perl",
      [
        "-MFcntl=:flock",
        "-e",
        "open(my $file, '+<', $ARGV[0]) or die $!; flock($file, LOCK_EX|LOCK_NB) or exit 75",
        path,
      ],
      { encoding: "utf8" },
    );
    if (result.status === 75) return false;
    assert.equal(result.status, 0, result.stderr);
    return true;
  });
}

for (const signal of ["SIGKILL", "SIGTERM"]) {
  test(`execution ${signal} recovery retains inherited writers and admits only one new owner`, async () => {
    const f = fixture();
    const { root, env } = f;
    const script = join(root, ".git/writer.sh");
    const grandScript = join(root, ".git/grand.sh");
    const marker = join(root, ".git/owner-ready");
    const runs = join(root, ".git/fork-package/runs");
    mkdirSync(runs, { recursive: true });
    const record = join(runs, "run.crashed");
    const partial = join(runs, "run.partial");
    let owner;
    const descendants = [];
    const contenders = [];
    try {
      writeFileSync(
        grandScript,
        `#!/bin/bash\necho $$ > '${root}/.git/grand-pid'\nwhile [ ! -f '${root}/.git/leave' ]; do sleep .05; done\n`,
      );
      writeFileSync(
        script,
        `#!/bin/bash\n'${process.execPath}' '${stateTool}' journal '${record}' tests\n: > '${partial}'\necho $$ > '${root}/.git/shell-pid'\nbash '${grandScript}' &\ntouch '${marker}'\nwait\n`,
      );
      owner = spawn(process.execPath, [execution, script], {
        cwd: root,
        env,
        stdio: "ignore",
      });
      const exited = completed(owner);
      await waitFor(
        () => existsSync(marker) && existsSync(join(root, ".git/grand-pid")),
      );
      const shell = Number(readFileSync(join(root, ".git/shell-pid"), "utf8"));
      const grand = Number(readFileSync(join(root, ".git/grand-pid"), "utf8"));
      descendants.push(shell, grand);
      owner.kill(signal);
      assert.notEqual((await exited).code, 0);
      if (signal === "SIGKILL") {
        assert.equal(alive(grand), true);
        assert.equal(
          JSON.parse(readFileSync(record, "utf8")).status,
          undefined,
        );
        assert.match(f.run("--preflight").stderr, /仍持有/);
        process.kill(shell, "SIGKILL");
        await waitFor(() => !alive(shell));
        assert.match(f.run("--preflight").stderr, /仍持有/);
        process.kill(grand, "SIGTERM");
      }
      await waitFor(() => !alive(shell) && !alive(grand));
      await waitForKernelRelease(join(root, ".git/fork-execution.lock"));
      const gate = join(root, ".git/new-ready");
      writeFileSync(
        script,
        `#!/bin/bash\necho x >> '${root}/.git/owners'\ntouch '${gate}'\nwhile [ ! -f '${root}/.git/release-new' ]; do sleep .05; done\n`,
      );
      const endings = [];
      for (let i = 0; i < 2; i++) {
        const next = spawn(process.execPath, [execution, script], {
          cwd: root,
          env,
          stdio: "ignore",
        });
        contenders.push(next);
        endings.push(completed(next));
      }
      await waitFor(() => existsSync(gate));
      assert.equal((await Promise.race(endings)).code, 1);
      assert.equal(readFileSync(join(root, ".git/owners"), "utf8"), "x\n");
      assert.match(f.run("--preflight").stderr, /仍持有/);
      writeFileSync(join(root, ".git/release-new"), "release");
      assert.deepEqual(
        (await Promise.all(endings)).map(({ code }) => code).sort(),
        [0, 1],
      );
      assert.equal(f.run("--preflight").status, 0);
      const recovered = JSON.parse(readFileSync(record, "utf8"));
      assert.equal(recovered.status, "interrupted");
      assert.equal(recovered.phases.at(-1).status, "interrupted");
      assert.equal(
        JSON.parse(readFileSync(partial, "utf8")).status,
        "interrupted",
      );
    } finally {
      owner?.kill("SIGKILL");
      for (const child of contenders) child.kill("SIGKILL");
      for (const pid of descendants) {
        if (alive(pid)) {
          try {
            process.kill(pid, "SIGKILL");
          } catch {}
        }
      }
      f.cleanup();
    }
  });
}

test("SIGKILL stage recovery waits for its writer, preserves interruption and retries without accepting partial success", async () => {
  const f = fixture();
  const path = join(f.root, ".git/state.json");
  const writerFile = join(f.root, ".git/writer-pid");
  let runner;
  let writer;
  try {
    writeFileSync(path, JSON.stringify({ source: f.base, completed: {} }));
    const command = [
      "bash",
      "-c",
      `echo $$ > '${writerFile}'; while [ ! -f '${f.root}/.git/leave' ]; do sleep .05; done`,
    ];
    runner = spawn(
      process.execPath,
      [stateTool, "run", path, "tests", f.root, ...command],
      { cwd: f.root, env: f.env, stdio: "ignore" },
    );
    const exited = completed(runner);
    await waitFor(() => existsSync(writerFile));
    writer = Number(readFileSync(writerFile, "utf8"));
    runner.kill("SIGKILL");
    assert.equal((await exited).signal, "SIGKILL");
    assert.equal(alive(writer), true);
    const retry = () =>
      spawnSync(
        process.execPath,
        [
          stateTool,
          "run",
          path,
          "tests",
          f.root,
          process.execPath,
          "-e",
          "require('node:fs').appendFileSync('.git/retried','x')",
        ],
        { cwd: f.root, env: f.env, encoding: "utf8" },
      );
    const busy = retry();
    assert.equal(busy.status, 1);
    assert.match(busy.stderr, /仍持有/);
    assert.equal(
      JSON.parse(readFileSync(path, "utf8")).completed.tests,
      undefined,
    );
    writeFileSync(join(f.root, ".git/leave"), "leave");
    await waitFor(() => !alive(writer));
    await waitForKernelRelease(`${path}.lock`);
    const result = retry();
    assert.equal(result.status, 0, result.stderr);
    const state = JSON.parse(readFileSync(path, "utf8"));
    assert.equal(state.events.at(-2).status, "interrupted");
    assert.equal(state.events.at(-1).status, "completed");
    assert.equal(readFileSync(join(f.root, ".git/retried"), "utf8"), "x");
  } finally {
    runner?.kill("SIGKILL");
    if (writer && alive(writer)) process.kill(writer, "SIGKILL");
    f.cleanup();
  }
});

test("Perl kernel-lock fallback recovers after SIGKILL without losing inherited writer exclusion", async () => {
  const f = fixture();
  let owner;
  let writer;
  try {
    const utilities = join(f.root, ".git/utilities");
    mkdirSync(utilities);
    for (const name of [
      "git",
      "bash",
      "perl",
      "sleep",
      "systemctl",
      "systemd-run",
    ]) {
      const binary =
        name === "python3"
          ? execFileSync(
              "python3",
              ["-c", "import sys; print(sys.executable)"],
              { encoding: "utf8" },
            ).trim()
          : execFileSync("bash", ["-c", `command -v ${name}`], {
              encoding: "utf8",
            }).trim();
      symlinkSync(binary, join(utilities, name));
    }
    const env = { ...f.env, PATH: utilities };
    const hold = join(f.root, ".git/hold.sh");
    const once = join(f.root, ".git/once.sh");
    const pidFile = join(f.root, ".git/pid");
    writeFileSync(
      hold,
      `#!/bin/bash\necho $$ > '${pidFile}'\nwhile [ ! -f '${f.root}/.git/leave' ]; do sleep .05; done\n`,
    );
    writeFileSync(
      once,
      `#!/bin/bash\necho success > '${f.root}/.git/recovered'\n`,
    );
    owner = spawn(process.execPath, [execution, hold], {
      cwd: f.root,
      env,
      stdio: "ignore",
    });
    const exited = completed(owner);
    await waitFor(() => existsSync(pidFile));
    writer = Number(readFileSync(pidFile, "utf8"));
    owner.kill("SIGKILL");
    await exited;
    const retry = () =>
      spawnSync(process.execPath, [execution, once], {
        cwd: f.root,
        env,
        encoding: "utf8",
      });
    assert.match(retry().stderr, /仍持有/);
    writeFileSync(join(f.root, ".git/leave"), "leave");
    await waitFor(() => !alive(writer));
    await waitForKernelRelease(join(f.root, ".git/fork-execution.lock"));
    const result = retry();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      readFileSync(join(f.root, ".git/recovered"), "utf8"),
      "success\n",
    );
  } finally {
    owner?.kill("SIGKILL");
    if (writer && alive(writer)) process.kill(writer, "SIGKILL");
    f.cleanup();
  }
});

test("actual runtime helper supervision excludes recovery while detached Node writers outlive the runner and wrappers", async () => {
  const f = fixture();
  const state = join(f.root, ".git/state.json");
  const writerPath = join(f.root, ".git/writer.cjs");
  const turbo = join(f.root, "node_modules/turbo/bin");
  const children = [];
  let runner;
  try {
    writeFileSync(
      join(f.root, "package.json"),
      JSON.stringify({ name: "fixture", private: true }),
    );
    const source = f.commit("runtime fixture");
    f.git("push", "-q", "origin", "HEAD:refs/heads/aggregate");
    mkdirSync(turbo, { recursive: true });
    writeFileSync(
      join(turbo, "../package.json"),
      JSON.stringify({ name: "turbo" }),
    );
    writeFileSync(
      writerPath,
      "const f=require('node:fs');f.writeFileSync('.git/writer-pid',String(process.pid));setInterval(()=>f.appendFileSync('.git/writes','x'),20)",
    );
    writeFileSync(
      join(turbo, "turbo"),
      `const f=require('node:fs');f.writeFileSync('.git/helper-pid',String(process.ppid));f.writeFileSync('.git/turbo-pid',String(process.pid));require('node:child_process').spawn(process.execPath,[${JSON.stringify(writerPath)}],{stdio:'ignore',detached:true});setInterval(()=>{},1000)`,
    );
    writeFileSync(state, JSON.stringify({ source, completed: {} }));
    runner = spawn(
      process.execPath,
      [
        stateTool,
        "run",
        state,
        "runtime",
        f.root,
        process.execPath,
        new URL(
          "../.bb/skills/local-aggregate-deploy/scripts/build-runtime.mjs",
          import.meta.url,
        ).pathname,
        "--repo",
        f.root,
      ],
      { cwd: f.root, env: f.env, stdio: "ignore" },
    );
    const done = completed(runner);
    await waitFor(() => existsSync(join(f.root, ".git/writes")));
    for (const file of ["helper-pid", "turbo-pid", "writer-pid"])
      children.push(Number(readFileSync(join(f.root, `.git/${file}`), "utf8")));
    runner.kill("SIGKILL");
    await done;
    process.kill(children[0], "SIGKILL");
    process.kill(children[1], "SIGKILL");
    const writer = children[2];
    await waitFor(() => !alive(children[0]) && !alive(children[1]));
    assert.equal(alive(writer), true);
    const count = readFileSync(join(f.root, ".git/writes"), "utf8").length;
    const retry = () =>
      spawnSync(
        process.execPath,
        [
          stateTool,
          "run",
          state,
          "runtime",
          f.root,
          process.execPath,
          "-e",
          "require('node:fs').writeFileSync('.git/recovered','yes')",
        ],
        { cwd: f.root, env: f.env, encoding: "utf8" },
      );
    const blocked = retry();
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /仍持有/);
    await waitFor(
      () => readFileSync(join(f.root, ".git/writes"), "utf8").length > count,
    );
    assert.equal(
      JSON.parse(readFileSync(state, "utf8")).completed.runtime,
      undefined,
    );
    process.kill(writer, "SIGTERM");
    await waitFor(() => !alive(writer));
    await waitForKernelRelease(`${state}.lock`);
    const resumed = retry();
    assert.equal(resumed.status, 0, resumed.stderr);
    assert.equal(readFileSync(join(f.root, ".git/recovered"), "utf8"), "yes");
    assert.equal(
      JSON.parse(readFileSync(state, "utf8")).events.at(-2).status,
      "interrupted",
    );
  } finally {
    runner?.kill("SIGKILL");
    for (const pid of children) if (alive(pid)) process.kill(pid, "SIGKILL");
    f.cleanup();
  }
});

for (const outer of [false, true])
  test(`${outer ? "nested execution TERM" : "TERM"} bounds cleanup when the Node wrapper exits and its pipe-inheriting writer ignores TERM`, async () => {
    const f = fixture();
    const state = join(f.root, ".git/state.json");
    const writerPath = join(f.root, ".git/writer.cjs");
    let runner;
    let writer;
    try {
      writeFileSync(state, JSON.stringify({ source: f.base, completed: {} }));
      writeFileSync(
        writerPath,
        "const f=require('node:fs');process.on('SIGTERM',()=>{});f.writeFileSync('.git/writer-pid',String(process.pid));setInterval(()=>f.appendFileSync('.git/writes','x'),20)",
      );
      const wrapper = `require('node:fs').writeFileSync('.git/wrapper-pid',String(process.pid));require('node:child_process').spawn(process.execPath,[${JSON.stringify(writerPath)}],{stdio:'inherit'});setInterval(()=>{},1000)`;
      const launcher = join(f.root, ".git/launch.sh");
      writeFileSync(join(f.root, ".git/wrapper.cjs"), wrapper);
      writeFileSync(
        launcher,
        `#!/bin/bash\nexec '${process.execPath}' '${stateTool}' run '${state}' tests '${f.root}' '${process.execPath}' '${f.root}/.git/wrapper.cjs'\n`,
      );
      runner = spawn(
        process.execPath,
        outer
          ? [execution, launcher]
          : [
              stateTool,
              "run",
              state,
              "tests",
              f.root,
              process.execPath,
              "-e",
              wrapper,
            ],
        { cwd: f.root, env: f.env, stdio: "ignore" },
      );
      const done = completed(runner);
      await waitFor(() => existsSync(join(f.root, ".git/writes")));
      writer = Number(readFileSync(join(f.root, ".git/writer-pid"), "utf8"));
      const wrapperPid = Number(
        readFileSync(join(f.root, ".git/wrapper-pid"), "utf8"),
      );
      const started = Date.now();
      runner.kill("SIGTERM");
      await waitFor(() => !alive(wrapperPid));
      assert.equal(alive(writer), true);
      let timer;
      try {
        const outcome = await Promise.race([
          done,
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(new Error("TERM cleanup exceeded 6s")),
              6000,
            );
          }),
        ]);
        assert.notEqual(outcome.code, 0);
      } finally {
        clearTimeout(timer);
      }
      assert.ok(Date.now() - started < 6000);
      assert.equal(alive(writer), false);
      const failed = JSON.parse(readFileSync(state, "utf8"));
      if (!outer) assert.equal(failed.events.at(-1).status, "interrupted");
      assert.equal(failed.completed.tests, undefined);
      if (!outer) assert.equal(failed.running, undefined);
      await runStage(state, "tests", f.root, [
        process.execPath,
        "-e",
        "process.exit(0)",
      ]);
    } finally {
      runner?.kill("SIGKILL");
      if (writer && alive(writer)) process.kill(writer, "SIGKILL");
      f.cleanup();
    }
  });

test("workspace dependency redirection and missing workspace installation roots force reinstall and observable revalidation", async () => {
  const f = fixture();
  const state = join(f.root, ".git/state.json");
  try {
    mkdirSync(join(f.root, "packages/a"), { recursive: true });
    writeFileSync(
      join(f.root, "packages/a/package.json"),
      JSON.stringify({ name: "workspace-a" }),
    );
    writeFileSync(
      join(f.root, "pnpm-lock.yaml"),
      "lockfileVersion: '9.0'\nimporters:\n  .: {}\n  packages/a:\n    dependencies: {}\n",
    );
    f.commit("workspace layout");
    const installCode =
      "const f=require('node:fs');f.mkdirSync('node_modules',{recursive:true});f.writeFileSync('node_modules/.modules.yaml','installed');for(const value of ['good','bad']){const p='node_modules/.pnpm/'+value+'/node_modules/dep';f.mkdirSync(p,{recursive:true});f.writeFileSync(p+'/index.js','module.exports='+JSON.stringify(value))}f.mkdirSync('packages/a/node_modules',{recursive:true});f.rmSync('packages/a/node_modules/dep',{recursive:true,force:true});f.symlinkSync('../../../node_modules/.pnpm/good/node_modules/dep','packages/a/node_modules/dep');f.appendFileSync('.git/installs','x')";
    const checkCode =
      "const f=require('node:fs');f.appendFileSync('.git/checks','x');if(require('./packages/a/node_modules/dep')!=='good')process.exit(9)";
    const install = [process.execPath, "-e", installCode];
    const check = [process.execPath, "-e", checkCode];
    writeFileSync(state, JSON.stringify({ source: f.base, completed: {} }));
    await runStage(state, "install", f.root, install);
    await runStage(state, "tests", f.root, check);
    rmSync(join(f.root, "packages/a/node_modules/dep"));
    symlinkSync(
      "../../../node_modules/.pnpm/bad/node_modules/dep",
      join(f.root, "packages/a/node_modules/dep"),
    );
    assert.equal(
      spawnSync(process.execPath, ["-e", checkCode], { cwd: f.root }).status,
      9,
    );
    await runStage(state, "install", f.root, install);
    await runStage(state, "tests", f.root, check);
    assert.equal(readFileSync(join(f.root, ".git/installs"), "utf8"), "xx");
    assert.equal(readFileSync(join(f.root, ".git/checks"), "utf8"), "xxx");
    rmSync(join(f.root, "packages/a/node_modules"), { recursive: true });
    await runStage(state, "install", f.root, install);
    await runStage(state, "tests", f.root, check);
    assert.equal(readFileSync(join(f.root, ".git/installs"), "utf8"), "xxx");
    assert.equal(readFileSync(join(f.root, ".git/checks"), "utf8"), "xxxx");
  } finally {
    f.cleanup();
  }
});

test("declared bundled runtime changes and previously absent output roots invalidate stage receipts", async () => {
  const f = fixture();
  const state = join(f.root, ".git/state.json");
  try {
    mkdirSync(join(f.root, "plugins/a"), { recursive: true });
    writeFileSync(
      join(f.root, "plugins/a/package.json"),
      JSON.stringify({ name: "plugin-a" }),
    );
    writeFileSync(
      join(f.root, "turbo.json"),
      JSON.stringify({
        tasks: {
          build: { outputs: ["dist/**"] },
          "prepare:bundled": { outputs: [".bundled-runtime/**"] },
        },
      }),
    );
    writeFileSync(
      join(f.root, ".gitignore"),
      ".worktrees/\nnode_modules/\ndist/\n.bundled-runtime/\n",
    );
    f.commit("declared outputs");
    mkdirSync(join(f.root, "plugins/a/.bundled-runtime"));
    writeFileSync(join(f.root, "plugins/a/.bundled-runtime/value"), "first");
    writeFileSync(state, JSON.stringify({ source: f.base, completed: {} }));
    const command = [
      process.execPath,
      "-e",
      "const f=require('node:fs');f.mkdirSync('dist',{recursive:true});f.writeFileSync('dist/value',f.readFileSync('plugins/a/.bundled-runtime/value'));f.appendFileSync('.git/builds','x')",
    ];
    await runStage(state, "runtime", f.root, command);
    await runStage(state, "runtime", f.root, command);
    assert.equal(readFileSync(join(f.root, ".git/builds"), "utf8"), "x");
    writeFileSync(join(f.root, "plugins/a/.bundled-runtime/value"), "second");
    await runStage(state, "runtime", f.root, command);
    assert.equal(readFileSync(join(f.root, "dist/value"), "utf8"), "second");
    mkdirSync(join(f.root, "plugins/a/dist"));
    writeFileSync(join(f.root, "plugins/a/dist/new"), "new root");
    await runStage(state, "runtime", f.root, command);
    assert.equal(readFileSync(join(f.root, ".git/builds"), "utf8"), "xxx");
  } finally {
    f.cleanup();
  }
});

function ownedPlans(path) {
  const owner = readOwner(`${path}.lock`);
  return {
    owner,
    plans: readdirSync(ownerDirectory(owner))
      .filter((name) => name.endsWith(".plan"))
      .map((name) =>
        JSON.parse(readFileSync(join(ownerDirectory(owner), name), "utf8")),
      ),
  };
}

function boundMicroScopes(path) {
  for (const plan of ownedPlans(path).plans) {
    const unit = queryUnits([plan.name]).get(plan.name);
    if (unit.LoadState === "loaded" && unit.ActiveState === "active") {
      const result = spawnSync(
        "systemctl",
        ["--user", "show", plan.name, "-p", "RuntimeMaxUSec", "--value"],
        { env: managerEnv(), encoding: "utf8" },
      );
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout.trim(), /20s/);
    }
  }
}

function retryStage(
  f,
  state,
  code = "require('node:fs').writeFileSync('.git/recovered','yes')",
  env = f.env,
) {
  return spawnSync(
    process.execPath,
    [stateTool, "run", state, "tests", f.root, process.execPath, "-e", code],
    { cwd: f.root, env, encoding: "utf8" },
  );
}

test("kernel Slice retains orphaned Node writers after all controllers die, fails closed on bus errors and serializes recovery", async () => {
  const f = fixture();
  const state = join(f.root, ".git/state.json");
  const writerPath = join(f.root, ".git/native-writer.cjs");
  const pids = [];
  let runner;
  const contenders = [];
  try {
    writeFileSync(state, JSON.stringify({ source: f.base, completed: {} }));
    writeFileSync(
      writerPath,
      "const f=require('node:fs');f.writeFileSync('.git/writer',String(process.pid));setInterval(()=>f.appendFileSync('.git/writes','x'),20)",
    );
    const wrapper = `const f=require('node:fs');f.writeFileSync('.git/launcher',String(process.ppid));f.writeFileSync('.git/command',String(process.pid));require('node:child_process').spawn(process.execPath,[${JSON.stringify(writerPath)}],{stdio:'ignore',detached:true});setInterval(()=>{},1000)`;
    runner = spawn(
      process.execPath,
      [
        stateTool,
        "run",
        state,
        "tests",
        f.root,
        process.execPath,
        "-e",
        wrapper,
      ],
      { cwd: f.root, env: f.env, stdio: "ignore" },
    );
    const dead = completed(runner);
    await waitFor(() => existsSync(join(f.root, ".git/writes")));
    boundMicroScopes(state);
    for (const name of ["launcher", "command", "writer"])
      pids.push(Number(readFileSync(join(f.root, `.git/${name}`), "utf8")));
    const { owner } = ownedPlans(state);
    const original = readFileSync(`${state}.lock.owner.json`, "utf8");
    runner.kill("SIGKILL");
    await dead;
    process.kill(pids[0], "SIGKILL");
    process.kill(pids[1], "SIGKILL");
    await waitFor(() => !alive(pids[0]) && !alive(pids[1]));
    assert.equal(alive(pids[2]), true);
    const before = readFileSync(join(f.root, ".git/writes"), "utf8").length;
    const unavailable = retryStage(f, state, "process.exit(0)", {
      ...f.env,
      XDG_RUNTIME_DIR: `${f.root}/.git/no-runtime`,
      DBUS_SESSION_BUS_ADDRESS: `unix:path=${f.root}/.git/no-bus`,
    });
    assert.equal(unavailable.status, 1);
    assert.match(unavailable.stderr, /保留记录|归属查询/);
    assert.equal(readFileSync(`${state}.lock.owner.json`, "utf8"), original);
    const blocked = retryStage(f, state);
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /内核 writer/);
    assert.ok(
      readFileSync(join(f.root, ".git/writes"), "utf8").length > before,
    );
    assert.ok(inspectOwner(owner).busy.length > 0);
    assert.equal(
      JSON.parse(readFileSync(state, "utf8")).completed.tests,
      undefined,
    );
    process.kill(pids[2], "SIGTERM");
    await waitFor(() => !alive(pids[2]));
    const ready = join(f.root, ".git/recovery-ready");
    const program =
      "const f=require('node:fs');f.appendFileSync('.git/recovery-count','x');f.writeFileSync('.git/recovery-ready','yes');const t=setInterval(()=>{if(f.existsSync('.git/release')){clearInterval(t)}},20)";
    const exits = [];
    for (let i = 0; i < 2; i++) {
      const child = spawn(
        process.execPath,
        [
          stateTool,
          "run",
          state,
          "tests",
          f.root,
          process.execPath,
          "-e",
          program,
        ],
        { cwd: f.root, env: f.env, stdio: "ignore" },
      );
      contenders.push(child);
      exits.push(completed(child));
    }
    await waitFor(() => existsSync(ready));
    boundMicroScopes(state);
    assert.equal((await Promise.race(exits)).code, 1);
    assert.equal(
      readFileSync(join(f.root, ".git/recovery-count"), "utf8"),
      "x",
    );
    assert.equal(retryStage(f, state).status, 1);
    writeFileSync(join(f.root, ".git/release"), "release");
    assert.deepEqual(
      (await Promise.all(exits)).map(({ code }) => code).sort(),
      [0, 1],
    );
    const final = JSON.parse(readFileSync(state, "utf8"));
    assert.equal(final.events.at(-2).status, "interrupted");
    assert.equal(final.events.at(-1).status, "completed");
  } finally {
    runner?.kill("SIGKILL");
    for (const child of contenders) child.kill("SIGKILL");
    for (const pid of pids) if (alive(pid)) process.kill(pid, "SIGKILL");
    f.cleanup();
  }
});

test("a writer regrouped into another real scope remains in its execution Slice after the origin scope and controllers exit", async () => {
  const f = fixture();
  const state = join(f.root, ".git/state.json");
  const mover = join(f.root, ".git/move.sh");
  const payload = join(f.root, ".git/moved.cjs");
  const writerPath = join(f.root, ".git/writer.cjs");
  const enter = new URL("./fork-cgroup-enter.mjs", import.meta.url).pathname;
  const unit = `bb-fork-${randomUUID()}.scope`;
  const pids = [];
  let runner;
  try {
    writeFileSync(state, JSON.stringify({ source: f.base, completed: {} }));
    writeFileSync(
      writerPath,
      "const f=require('node:fs');f.writeFileSync('.git/writer',String(process.pid));setInterval(()=>f.appendFileSync('.git/writes','x'),20)",
    );
    writeFileSync(
      payload,
      `const f=require('node:fs');f.writeFileSync('.git/new-launcher',String(process.ppid));f.writeFileSync('.git/command',String(process.pid));require('node:child_process').spawn(process.execPath,[${JSON.stringify(writerPath)}],{stdio:'ignore',detached:true});setInterval(()=>{},1000)`,
    );
    writeFileSync(
      mover,
      `#!/bin/bash\necho "$PPID" > '${f.root}/.git/old-launcher'\nexec systemd-run --user --scope --collect --quiet --slice-inherit --unit='${unit}' -p RuntimeMaxSec=20s -p TimeoutStopSec=3s -- '${process.execPath}' '${enter}' resource "$BB_FORK_CGROUP_PLAN" -- '${process.execPath}' '${payload}'\n`,
    );
    runner = spawn(
      process.execPath,
      [stateTool, "run", state, "tests", f.root, "bash", mover],
      { cwd: f.root, env: f.env, stdio: "ignore" },
    );
    const dead = completed(runner);
    await waitFor(() => existsSync(join(f.root, ".git/writes")));
    boundMicroScopes(state);
    const originalScope = ownedPlans(state).plans[0].name;
    for (const name of ["old-launcher", "new-launcher", "command", "writer"])
      pids.push(Number(readFileSync(join(f.root, `.git/${name}`), "utf8")));
    runner.kill("SIGKILL");
    await dead;
    for (const pid of pids.slice(0, 3)) process.kill(pid, "SIGKILL");
    await waitFor(() => pids.slice(0, 3).every((pid) => !alive(pid)));
    const units = queryUnits([originalScope, unit]);
    assert.equal(units.get(originalScope).ActiveState, "inactive");
    assert.equal(units.get(unit).ActiveState, "active");
    assert.equal(alive(pids[3]), true);
    const blocked = retryStage(f, state);
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /内核 writer/);
    process.kill(pids[3], "SIGTERM");
    await waitFor(() => !alive(pids[3]));
    const recovered = retryStage(f, state);
    assert.equal(recovered.status, 0, recovered.stderr);
  } finally {
    runner?.kill("SIGKILL");
    for (const pid of pids) if (alive(pid)) process.kill(pid, "SIGKILL");
    f.cleanup();
  }
});

test("same-named replacement units are not claimed or killed as the old execution instance", async () => {
  const f = fixture();
  const state = join(f.root, ".git/state.json");
  let foreign;
  let slice;
  let scope;
  try {
    writeFileSync(state, JSON.stringify({ source: f.base, completed: {} }));
    await runStage(state, "tests", f.root, [
      process.execPath,
      "-e",
      "process.exit(0)",
    ]);
    const { owner, plans } = ownedPlans(state);
    const record = inspectOwner(owner).entries.find(
      (entry) => entry.invocation,
    );
    slice = record.name;
    scope = plans[0].name;
    const stopped = spawnSync("systemctl", ["--user", "stop", slice], {
      env: managerEnv(f.env),
      encoding: "utf8",
    });
    assert.equal(stopped.status, 0, stopped.stderr);
    const code =
      "const f=require('node:fs');f.writeFileSync('.git/foreign-ready','yes');setInterval(()=>f.appendFileSync('.git/foreign-writes','x'),20)";
    foreign = spawn(
      "systemd-run",
      [
        "--user",
        "--scope",
        "--collect",
        "--quiet",
        `--unit=${scope}`,
        `--slice=${slice}`,
        "-p",
        "RuntimeMaxSec=20s",
        "--",
        process.execPath,
        "-e",
        code,
      ],
      { cwd: f.root, env: managerEnv(f.env), stdio: "ignore" },
    );
    const dead = completed(foreign);
    await waitFor(() => existsSync(join(f.root, ".git/foreign-writes")));
    const replacement = queryUnits([slice]).get(slice);
    assert.notEqual(replacement.InvocationID, record.invocation);
    const recovered = retryStage(f, state);
    assert.equal(recovered.status, 0, recovered.stderr);
    assert.equal(
      queryUnits([slice]).get(slice).InvocationID,
      replacement.InvocationID,
    );
    const before = readFileSync(
      join(f.root, ".git/foreign-writes"),
      "utf8",
    ).length;
    await waitFor(
      () =>
        readFileSync(join(f.root, ".git/foreign-writes"), "utf8").length >
        before,
    );
    const result = spawnSync("systemctl", ["--user", "stop", scope], {
      env: managerEnv(),
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    await dead;
  } finally {
    if (scope)
      spawnSync("systemctl", ["--user", "stop", scope], {
        env: managerEnv(),
        encoding: "utf8",
      });
    if (slice)
      spawnSync("systemctl", ["--user", "stop", slice], {
        env: managerEnv(),
        encoding: "utf8",
      });
    foreign?.kill("SIGKILL");
    f.cleanup();
  }
});

function microResourceWrapper(f) {
  mkdirSync(join(f.root, "scripts"));
  const wrapper = join(f.root, "scripts/run-resource-isolated");
  const unit = `bb-fork-${randomUUID()}`;
  const actual = readFileSync(
    new URL("./run-resource-isolated", import.meta.url),
    "utf8",
  );
  assert.ok(actual.includes("unit_name='bb-local-verification'"));
  writeFileSync(
    wrapper,
    actual.replace("unit_name='bb-local-verification'", `unit_name='${unit}'`),
  );
  for (const name of ["resource-profile.mjs", "resource-runtime.mjs"])
    writeFileSync(
      join(f.root, "scripts", name),
      readFileSync(new URL(`./${name}`, import.meta.url)),
    );
  chmodSync(wrapper, 0o755);
  return { wrapper, unit };
}

test("a low-priority agent can launch package work without raising its priority", () => {
  const f = fixture();
  try {
    const { wrapper } = microResourceWrapper(f);
    const result = spawnSync(
      "nice",
      ["-n", "10", wrapper, "--profile", "package", "--", "nice"],
      {
        cwd: f.root,
        env: managerEnv(f.env),
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.ok(Number(result.stdout.trim()) >= 10, result.stdout);
  } finally {
    f.cleanup();
  }
});

test("the actual resource wrapper preserves Slice ownership and refuses a recursively populated micro scope", async () => {
  const f = fixture();
  const state = join(f.root, ".git/state.json");
  let task;
  try {
    const { wrapper, unit } = microResourceWrapper(f);
    f.commit("isolated resource wrapper");
    writeFileSync(state, JSON.stringify({ source: f.base, completed: {} }));
    const child =
      "const f=require('node:fs');f.writeFileSync(process.argv[1]+'/cgroup.procs',String(process.pid));f.writeFileSync('.git/child-ready','yes');const t=setInterval(()=>{f.appendFileSync('.git/child-writes','x');if(f.existsSync('.git/release'))clearInterval(t)},20)";
    const program = `const f=require('node:fs');const group=f.readFileSync('/proc/self/cgroup','utf8').trim().split(':').at(-1);f.writeFileSync('.git/resource',JSON.stringify({group,memoryMax:f.readFileSync('/sys/fs/cgroup'+group+'/memory.max','utf8').trim(),cpuMax:f.readFileSync('/sys/fs/cgroup'+group+'/cpu.max','utf8').trim()}));const path='/sys/fs/cgroup'+group+'/bb-fork-micro-child';f.mkdirSync(path);require('node:child_process').spawn(process.execPath,['-e',${JSON.stringify(child)},path],{stdio:'ignore',detached:true}).unref()`;
    task = runStage(state, "tests", f.root, [
      wrapper,
      "--profile",
      "package",
      "--",
      process.execPath,
      "-e",
      program,
    ]);
    task.catch(() => {});
    await waitFor(() => existsSync(join(f.root, ".git/child-writes")));
    const observed = JSON.parse(
      readFileSync(join(f.root, ".git/resource"), "utf8"),
    );
    await waitFor(
      () =>
        readFileSync(
          `/sys/fs/cgroup${observed.group}/cgroup.procs`,
          "utf8",
        ).trim() === "",
    );
    const owner = ownedPlans(state).owner;
    const entry = inspectOwner(owner).entries.find((item) => item.invocation);
    assert.ok(observed.group.startsWith(`${entry.cgroup}/`));
    assert.ok(observed.group.endsWith(`/${unit}.scope`));
    assert.notEqual(observed.memoryMax, "max");
    assert.notEqual(observed.cpuMax.split(" ")[0], "max");
    const before = queryUnits([`${unit}.scope`]).get(
      `${unit}.scope`,
    ).InvocationID;
    const refused = spawnSync(wrapper, ["--profile", "package", "--", "true"], {
      cwd: f.root,
      env: managerEnv(f.env),
      encoding: "utf8",
    });
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /Another .* job is still running/);
    assert.equal(
      queryUnits([`${unit}.scope`]).get(`${unit}.scope`).InvocationID,
      before,
    );
    assert.equal(
      JSON.parse(readFileSync(state, "utf8")).completed.tests,
      undefined,
    );
    writeFileSync(join(f.root, ".git/release"), "release");
    await task;
    assert.equal(
      JSON.parse(readFileSync(state, "utf8")).events.at(-1).status,
      "completed",
    );
  } finally {
    writeFileSync(join(f.root, ".git/release"), "release");
    await task?.catch(() => {});
    f.cleanup();
  }
});

test("nested resource calls inherit a frozen budget and refuse profile upgrades without touching the writer", () => {
  const f = fixture();
  try {
    const { wrapper } = microResourceWrapper(f);
    const env = {
      ...managerEnv(f.env),
      BB_RESOURCE_MEMORY_MAX_BYTES: String(1024 ** 3),
      BB_RESOURCE_MEMORY_HIGH_BYTES: String(768 * 1024 ** 2),
      BB_RESOURCE_CPU_QUOTA_PERCENT: "100",
      BB_RESOURCE_VITEST_WORKERS: "1",
    };
    delete env.BB_RESOURCE_BUDGET;
    const script = `const c=require('node:child_process'); const before=process.env.BB_RESOURCE_BUDGET; const nested=c.spawnSync(${JSON.stringify(wrapper)},['--profile','verification','--',process.execPath,'-e','process.stdout.write(process.env.BB_RESOURCE_BUDGET)'],{env:{...process.env,BB_RESOURCE_MEMORY_MAX_BYTES:'1',BB_RESOURCE_CPU_QUOTA_PERCENT:'999999'},encoding:'utf8'}); if(nested.status!==0) throw Error(nested.stderr); if(nested.stdout!==before) throw Error('budget drift'); process.stdout.write(before)`;
    const result = spawnSync(
      wrapper,
      ["--profile", "package", "--", process.execPath, "-e", script],
      { cwd: f.root, env, encoding: "utf8", timeout: 15000 },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).selected.memoryMaxBytes, 1024 ** 3);
    const upgrade = spawnSync(
      wrapper,
      [
        "--",
        wrapper,
        "--profile",
        "package",
        "--",
        "touch",
        ".git/should-not-run",
      ],
      { cwd: f.root, env, encoding: "utf8", timeout: 15000 },
    );
    assert.notEqual(upgrade.status, 0);
    assert.match(upgrade.stderr, /Cannot upgrade/);
    assert.equal(existsSync(join(f.root, ".git/should-not-run")), false);
  } finally {
    f.cleanup();
  }
});

test("quota drift reuses verified stages while worker changes and malformed budgets invalidate them", () => {
  const f = fixture();
  try {
    const { wrapper } = microResourceWrapper(f);
    f.commit("budget fixture");
    const state = join(f.root, ".git/state.json");
    writeFileSync(state, JSON.stringify({ source: f.base, completed: {} }));
    const tool = new URL("./resource-runtime.mjs", import.meta.url).pathname;
    const env = {
      ...managerEnv(f.env),
      BB_RESOURCE_MEMORY_MAX_BYTES: String(1024 ** 3),
      BB_RESOURCE_MEMORY_HIGH_BYTES: String(768 * 1024 ** 2),
      BB_RESOURCE_CPU_QUOTA_PERCENT: "100",
      BB_RESOURCE_VITEST_WORKERS: "1",
    };
    delete env.BB_RESOURCE_BUDGET;
    env.BB_RESOURCE_BUDGET = execFileSync(
      process.execPath,
      [tool, "select", "package"],
      { env, encoding: "utf8" },
    ).trim();
    const args = [
      stateTool,
      "run",
      state,
      "tests",
      f.root,
      wrapper,
      "--profile",
      "package",
      "--",
      "true",
    ];
    const run = () =>
      spawnSync(process.execPath, args, {
        cwd: f.root,
        env,
        encoding: "utf8",
        timeout: 15000,
      });
    assert.equal(run().status, 0);
    assert.equal(run().status, 0);
    assert.equal(
      JSON.parse(readFileSync(state, "utf8")).events.at(-1).status,
      "reused",
    );
    const budget = JSON.parse(env.BB_RESOURCE_BUDGET);
    budget.selected.cpuQuotaPercent = 50;
    budget.selected.memoryHighBytes -= 64 * 1024 ** 2;
    budget.selected.memoryMaxBytes -= 64 * 1024 ** 2;
    env.BB_RESOURCE_MEMORY_HIGH_BYTES = String(budget.selected.memoryHighBytes);
    env.BB_RESOURCE_MEMORY_MAX_BYTES = String(budget.selected.memoryMaxBytes);
    env.BB_RESOURCE_CPU_QUOTA_PERCENT = "50";
    delete env.BB_RESOURCE_VITEST_WORKERS;
    env.BB_RESOURCE_BUDGET = JSON.stringify(budget);
    env.SYSTEMD_EXEC_PID = "4212";
    env.MEMORY_PRESSURE_WATCH =
      "/sys/fs/cgroup/user.slice/run-u909.service/memory.pressure";
    const resumed = run();
    assert.equal(resumed.status, 0, resumed.stderr);
    const event = JSON.parse(readFileSync(state, "utf8")).events.at(-1);
    assert.equal(event.status, "reused");
    assert.deepEqual(event.resources, budget);
    budget.selected.workers = 2;
    env.BB_RESOURCE_BUDGET = JSON.stringify(budget);
    const changed = run();
    assert.equal(changed.status, 0, changed.stderr);
    assert.equal(
      JSON.parse(readFileSync(state, "utf8")).events.at(-1).status,
      "completed",
    );
    env.BB_RESOURCE_BUDGET = "{}";
    assert.notEqual(run().status, 0);
    const failed = JSON.parse(readFileSync(state, "utf8"));
    assert.equal(failed.events.at(-1).status, "failed");
    assert.equal(failed.completed.tests, undefined);
  } finally {
    f.cleanup();
  }
});

test("empty ownership cleanup cannot terminate a replacement created after its final check", async () => {
  const f = fixture();
  const state = join(f.root, ".git/state.json");
  let slice;
  const scope = `bb-fork-${randomUUID()}.scope`;
  try {
    writeFileSync(state, JSON.stringify({ source: f.base, completed: {} }));
    await runStage(state, "tests", f.root, [
      process.execPath,
      "-e",
      "process.exit(0)",
    ]);
    const { owner } = ownedPlans(state);
    const entry = inspectOwner(owner).entries.find((value) => value.invocation);
    slice = entry.name;
    const unitsAfterExit = queryUnits([slice, ownedPlans(state).plans[0].name]);
    const empty = unitsAfterExit.get(slice);
    console.log(
      JSON.stringify({
        emptySlice: {
          load: empty.LoadState,
          active: empty.ActiveState,
          populated: readFileSync(
            `/sys/fs/cgroup${empty.ControlGroup}/cgroup.events`,
            "utf8",
          ).match(/^populated (\d)$/m)?.[1],
        },
        exitedScope: unitsAfterExit.get(ownedPlans(state).plans[0].name)
          .LoadState,
      }),
    );
    const realSystemctl = execFileSync("bash", ["-c", "command -v systemctl"], {
      encoding: "utf8",
    }).trim();
    const replace = join(f.root, ".git/replace.sh");
    const marker = join(f.root, ".git/replaced");
    const ready = join(f.root, ".git/new-writes");
    const writer = `require('node:fs').appendFileSync(${JSON.stringify(ready)},'x');setInterval(()=>require('node:fs').appendFileSync(${JSON.stringify(ready)},'x'),20)`;
    writeFileSync(
      replace,
      `#!/bin/bash\nset -eu\n[ ! -f '${marker}' ] || exit 0\ntouch '${marker}'\n'${realSystemctl}' --user stop '${slice}'\nsystemd-run --user --scope --collect --quiet --slice='${slice}' --unit='${scope}' -p RuntimeMaxSec=20s -p TimeoutStopSec=1s -- '${process.execPath}' -e ${JSON.stringify(writer)} >/dev/null 2>&1 &\nfor ((i=0;i<300;i++)); do [ ! -s '${ready}' ] || exit 0; sleep .01; done\nexit 1\n`,
    );
    const shim = join(f.root, ".git/microbin/systemctl");
    writeFileSync(
      shim,
      `#!/bin/bash\nfor arg do if [ "$arg" = stop ]; then bash '${replace}' || exit; break; fi; done\nexec '${realSystemctl}' "$@"\n`,
    );
    chmodSync(shim, 0o755);
    const module = new URL("./fork-cgroup.mjs", import.meta.url).pathname;
    const code = `import {readOwner,cleanupEmpty} from ${JSON.stringify(module)};import {execFileSync} from 'node:child_process';cleanupEmpty(readOwner(${JSON.stringify(`${state}.lock`)}));execFileSync('bash',[${JSON.stringify(replace)}]);`;
    const result = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", code],
      { cwd: f.root, env: managerEnv(f.env), encoding: "utf8", timeout: 10000 },
    );
    assert.equal(result.status, 0, result.stderr);
    const replacement = queryUnits([slice]).get(slice);
    assert.notEqual(replacement.InvocationID, entry.invocation);
    assert.equal(queryUnits([scope]).get(scope).ActiveState, "active");
    const before = readFileSync(ready, "utf8").length;
    await waitFor(() => readFileSync(ready, "utf8").length > before);
    assert.equal(queryUnits([scope]).get(scope).ActiveState, "active");
    const saved = readFileSync(`${state}.lock.owner.json`, "utf8");
    const failure = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", code],
      {
        cwd: f.root,
        env: {
          ...managerEnv(f.env),
          XDG_RUNTIME_DIR: join(f.root, ".git/no-bus"),
          DBUS_SESSION_BUS_ADDRESS: `unix:path=${f.root}/.git/no-bus/bus`,
        },
        encoding: "utf8",
      },
    );
    assert.equal(failure.status, 1);
    assert.match(failure.stderr, /保留记录|归属查询/);
    assert.equal(readFileSync(`${state}.lock.owner.json`, "utf8"), saved);
    assert.equal(queryUnits([scope]).get(scope).ActiveState, "active");
  } finally {
    const real = execFileSync("bash", ["-c", "command -v systemctl"], {
      encoding: "utf8",
    }).trim();
    for (const name of [scope, slice].filter(Boolean))
      spawnSync(real, ["--user", "stop", name], {
        env: managerEnv(),
        stdio: "ignore",
      });
    rmSync(join(f.root, ".git/microbin/systemctl"), { force: true });
    f.cleanup();
  }
});

test("independent scopes reuse one state while source, configuration and unwrapped command environment still invalidate", () => {
  const f = fixture();
  try {
    const state = join(f.root, ".git/state.json");
    writeFileSync(state, JSON.stringify({ source: f.base, completed: {} }));
    const shell = join(f.root, ".git/invoke.sh");
    const program =
      "require('node:fs').appendFileSync('.git/execution-count','x')";
    writeFileSync(
      shell,
      `#!/bin/bash\nprintf '%s\\n' "$INVOCATION_ID" >> '${f.root}/.git/invocations'\nexec '${process.execPath}' '${stateTool}' run '${state}' tests '${f.root}' '${process.execPath}' -e '${program}'\n`.replace(
        `'${program}'`,
        JSON.stringify(program),
      ),
    );
    const budgetTool = new URL("./resource-runtime.mjs", import.meta.url)
      .pathname;
    const environment = {
      ...f.env,
      BB_RESOURCE_CPU_QUOTA_PERCENT: "100",
      BB_RESOURCE_MEMORY_MAX_BYTES: String(1024 ** 3),
      BB_RESOURCE_MEMORY_HIGH_BYTES: String(768 * 1024 ** 2),
    };
    delete environment.BB_RESOURCE_BUDGET;
    environment.BB_RESOURCE_BUDGET = execFileSync(
      process.execPath,
      [budgetTool, "select", "package"],
      { env: environment, encoding: "utf8" },
    ).trim();
    const run = () => {
      const result = spawnSync(process.execPath, [execution, shell], {
        cwd: f.root,
        env: environment,
        encoding: "utf8",
        timeout: 15000,
      });
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(readFileSync(state, "utf8")).events.at(-1).status;
    };
    assert.equal(run(), "completed");
    assert.equal(run(), "reused");
    assert.equal(
      readFileSync(join(f.root, ".git/execution-count"), "utf8"),
      "x",
    );
    const ids = readFileSync(join(f.root, ".git/invocations"), "utf8")
      .trim()
      .split("\n");
    assert.match(ids[0], /^[a-f0-9]{32}$/);
    assert.notEqual(ids[0], ids[1]);
    const changed = JSON.parse(readFileSync(state, "utf8"));
    writeFileSync(join(f.root, "file"), "changed source\n");
    changed.source = f.commit("changed source");
    writeFileSync(state, JSON.stringify(changed));
    assert.equal(run(), "completed");
    writeFileSync(
      join(f.root, "package.json"),
      JSON.stringify({ name: "changed", private: true }),
    );
    assert.equal(run(), "completed");
    const budget = JSON.parse(environment.BB_RESOURCE_BUDGET);
    budget.selected.cpuQuotaPercent = 50;
    environment.BB_RESOURCE_BUDGET = JSON.stringify(budget);
    assert.equal(run(), "completed");
    environment.FLOW_REAL_SETTING = "changed";
    assert.equal(run(), "completed");
    assert.equal(run(), "reused");
    assert.equal(
      readFileSync(join(f.root, ".git/execution-count"), "utf8"),
      "xxxxx",
    );
  } finally {
    f.cleanup();
  }
});

test("pnpm workspace dependencies in later lockfile documents still invalidate installation", () => {
  const f = fixture();
  try {
    writeFileSync(
      join(f.root, "pnpm-lock.yaml"),
      "---\nimporters:\n  .: {}\npackages: {}\n---\nimporters:\n  .: {}\n  apps/cli: {}\n",
    );
    const dir = join(f.root, "apps/cli/node_modules");
    mkdirSync(dir, { recursive: true });
    const dep = join(dir, "local.js");
    writeFileSync(dep, "initial");
    const saved = receipt(f.root, true);
    assert.equal(validReceipt(f.root, saved), true);
    writeFileSync(dep, "changed");
    assert.equal(validReceipt(f.root, saved), false);

    const name = "apps/cli/node_modules/local.js";
    saved[name].signature = receipt(f.root, true)[name].signature;
    assert.equal(validReceipt(f.root, saved), false);
  } finally {
    f.cleanup();
  }
});

test("new build roots keep earlier checks reusable while changed files invalidate the producing stage", async () => {
  const f = fixture();
  try {
    const state = join(f.root, ".git/state.json");
    writeFileSync(state, JSON.stringify({ source: f.base, completed: {} }));
    writeFileSync(
      join(f.root, "turbo.json"),
      JSON.stringify({ tasks: { build: { outputs: ["dist/**"] } } }),
    );
    const check = () =>
      runStage(state, "maintenance", f.root, [
        process.execPath,
        "-e",
        "require('fs').appendFileSync('.git/checks','x')",
      ]);
    const build = () =>
      runStage(state, "tests", f.root, [
        process.execPath,
        "-e",
        "const fs=require('fs');fs.mkdirSync('dist',{recursive:true});fs.writeFileSync('dist/app','built');fs.appendFileSync('.git/builds','x')",
      ]);
    await check();
    await build();
    await check();
    await build();
    assert.equal(readFileSync(join(f.root, ".git/builds"), "utf8"), "x");
    writeFileSync(join(f.root, "dist/app"), "broken");
    await check();
    await build();
    assert.equal(readFileSync(join(f.root, ".git/checks"), "utf8"), "x");
    assert.equal(readFileSync(join(f.root, ".git/builds"), "utf8"), "xx");
  } finally {
    f.cleanup();
  }
});

test("installation signatures reject restored mtimes, atomic replacement and topology changes while outputs retain content checks", () => {
  const f = fixture();
  try {
    const directory = join(f.root, "node_modules/dep");
    mkdirSync(directory, { recursive: true });
    const file = join(directory, "index.js");
    const fixed = new Date("2020-01-01T00:00:00Z");
    writeFileSync(file, 'module.exports="good"');
    utimesSync(file, fixed, fixed);
    const base = receipt(f.root, true);
    const before = statSync(file);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
    writeFileSync(file, 'module.exports="evil"');
    utimesSync(file, fixed, fixed);
    const polluted = statSync(file);
    assert.equal(polluted.size, before.size);
    assert.equal(polluted.mtimeMs, before.mtimeMs);
    assert.notEqual(polluted.ctimeMs, before.ctimeMs);
    assert.equal(
      spawnSync(process.execPath, ["-p", "require('./node_modules/dep')"], {
        cwd: f.root,
        encoding: "utf8",
      }).stdout.trim(),
      "evil",
    );
    assert.equal(validReceipt(f.root, base), false);
    const replaced = receipt(f.root, true);
    const oldInode = statSync(file).ino;
    writeFileSync(`${file}.replacement`, readFileSync(file));
    utimesSync(`${file}.replacement`, fixed, fixed);
    renameSync(`${file}.replacement`, file);
    assert.notEqual(statSync(file).ino, oldInode);
    assert.equal(validReceipt(f.root, replaced), false);
    const metadata = receipt(f.root, true);
    utimesSync(file, fixed, new Date(fixed.getTime() + 1000));
    assert.equal(validReceipt(f.root, metadata), false);
    const permissions = receipt(f.root, true);
    chmodSync(file, 0o744);
    assert.equal(validReceipt(f.root, permissions), false);
    const added = receipt(f.root, true);
    writeFileSync(join(directory, "new"), "new");
    assert.equal(validReceipt(f.root, added), false);
    const removed = receipt(f.root, true);
    rmSync(join(directory, "new"));
    assert.equal(validReceipt(f.root, removed), false);
    const output = receipt(f.root, false, {}, ["node_modules"]);
    utimesSync(file, fixed, new Date(fixed.getTime() + 2000));
    assert.equal(validReceipt(f.root, output), true);
    writeFileSync(file, 'module.exports="good"');
    assert.equal(validReceipt(f.root, output), false);
  } finally {
    f.cleanup();
  }
});

test("real Vitest cache creation, updates and removal reuse stages while dependency and parent changes reinstall and cascade", async () => {
  const f = fixture();
  try {
    mkdirSync(join(f.root, "packages/a"), { recursive: true });
    writeFileSync(
      join(f.root, "packages/a/package.json"),
      JSON.stringify({ name: "workspace-a" }),
    );
    writeFileSync(
      join(f.root, "pnpm-lock.yaml"),
      "lockfileVersion: '9.0'\nimporters:\n  .: {}\n  packages/a: {}\n",
    );
    writeFileSync(
      join(f.root, "cache-probe.test.js"),
      'test("cache", () => expect(1).toBe(1));',
    );
    const config = join(f.root, ".git/vitest.config.mjs");
    writeFileSync(
      config,
      'export default { test: { globals: true, include: ["cache-probe.test.js"], maxWorkers: 1 } };',
    );
    f.commit("real cache fixture");
    const state = join(f.root, ".git/state.json");
    writeFileSync(state, JSON.stringify({ source: f.base, completed: {} }));
    const install = [
      process.execPath,
      "-e",
      "const f=require('node:fs');for(const v of ['good','evil']){const p='node_modules/.pnpm/'+v+'/node_modules/dep';f.mkdirSync(p,{recursive:true});f.writeFileSync(p+'/index.js','module.exports='+JSON.stringify(v))}f.writeFileSync('node_modules/.modules.yaml','installed');f.mkdirSync('packages/a/node_modules',{recursive:true});f.rmSync('packages/a/node_modules/dep',{force:true,recursive:true});f.symlinkSync('../../../node_modules/.pnpm/good/node_modules/dep','packages/a/node_modules/dep');f.appendFileSync('.git/cache-installs','x')",
    ];
    const check = [
      process.execPath,
      "-e",
      "const f=require('node:fs');if(require('./packages/a/node_modules/dep')!=='good')process.exit(9);f.mkdirSync('dist',{recursive:true});f.writeFileSync('dist/value','good');f.appendFileSync('.git/cache-checks','x')",
    ];
    let runs = 0;
    const verify = async (reuse) => {
      await runStage(state, "install", f.root, install);
      assert.equal(
        JSON.parse(readFileSync(state, "utf8")).events.at(-1).status,
        reuse ? "reused" : "completed",
      );
      await runStage(state, "tests", f.root, check);
      assert.equal(
        JSON.parse(readFileSync(state, "utf8")).events.at(-1).status,
        reuse ? "reused" : "completed",
      );
      if (!reuse) runs++;
      assert.equal(
        readFileSync(join(f.root, ".git/cache-installs"), "utf8"),
        "x".repeat(runs),
      );
      assert.equal(
        readFileSync(join(f.root, ".git/cache-checks"), "utf8"),
        "x".repeat(runs),
      );
    };
    await verify(false);
    const vitest =
      process.env.BB_FLOW_VITEST_ENTRY ??
      new URL("../node_modules/vitest/vitest.mjs", import.meta.url).pathname;
    f.env.VITEST_FS_MODULE_CACHE_PATH = join(f.root, ".git/vitest-cache");
    const runVitest = () => {
      const child = spawnSync(
        process.execPath,
        [
          vitest,
          "run",
          "--config",
          config,
          "--configLoader",
          "native",
          "--root",
          f.root,
          "--maxWorkers",
          "1",
        ],
        { cwd: f.root, env: f.env, encoding: "utf8", timeout: 20000 },
      );
      assert.equal(child.status, 0, child.stderr);
    };
    runVitest();
    const cache = join(f.root, "node_modules/.vite");
    const id = readdirSync(join(cache, "vitest")).find((name) =>
      /^[a-f0-9]{40}$/.test(name),
    );
    assert.ok(id);
    const result = join(cache, "vitest", id, "results.json");
    const { projects } = JSON.parse(readFileSync(result, "utf8"));
    assert.ok(
      Object.values(projects).some(
        ({ files }) => files["cache-probe.test.js"]?.failed === false,
      ),
    );
    await verify(true);
    runVitest();
    await verify(true);
    rmSync(cache, { recursive: true });
    await verify(true);
    mkdirSync(cache);
    await verify(true);
    const dep = join(
      f.root,
      "node_modules/.pnpm/good/node_modules/dep/index.js",
    );
    for (const mutate of [
      () => writeFileSync(join(f.root, "node_modules/real-dependency"), "new"),
      () => rmSync(join(f.root, "node_modules/real-dependency")),
      () => utimesSync(dep, new Date(), new Date(Date.now() + 10000)),
      () => chmodSync(join(f.root, "node_modules"), 0o700),
      () => {
        rmSync(join(f.root, "packages/a/node_modules/dep"));
        symlinkSync(
          "../../../node_modules/.pnpm/evil/node_modules/dep",
          join(f.root, "packages/a/node_modules/dep"),
        );
      },
      () => {
        rmSync(join(f.root, "packages/a/node_modules/dep"));
        symlinkSync(
          "../../../node_modules/.pnpm/good/node_modules/dep",
          join(f.root, "packages/a/node_modules/dep"),
        );
      },
      () => {
        mkdirSync(join(f.root, "node_modules/.cache"));
        writeFileSync(
          join(f.root, "node_modules/.cache/results.json"),
          "unknown cache",
        );
      },
      () => writeFileSync(join(cache, "unknown-dependency.js"), "unknown"),
    ]) {
      mutate();
      await verify(false);
    }
    writeFileSync(join(f.root, "dist/value"), "polluted");
    await runStage(state, "tests", f.root, check);
    assert.equal(
      JSON.parse(readFileSync(state, "utf8")).events.at(-1).status,
      "completed",
    );
    assert.equal(readFileSync(join(f.root, "dist/value"), "utf8"), "good");
  } finally {
    f.cleanup();
  }
});

test("Vitest cache exclusion rejects symlinks and dependency links targeting the excluded cache", () => {
  const f = fixture();
  try {
    const cache = join(f.root, "node_modules/.vite");
    const hash = "a".repeat(40);
    const results = join(cache, "vitest", hash, "results.json");
    mkdirSync(join(cache, "vitest", hash), { recursive: true });
    writeFileSync(results, "{}");
    const safe = receipt(f.root, true);
    assert.equal(validReceipt(f.root, safe), true);
    symlinkSync(
      `.vite/vitest/${hash}`,
      join(f.root, "node_modules/dependency"),
    );
    assert.equal(validReceipt(f.root, safe), false);
    assert.equal(validReceipt(f.root, receipt(f.root, true)), false);
    rmSync(join(f.root, "node_modules/dependency"));
    rmSync(results);
    writeFileSync(join(f.root, ".git/secret"), "not a cache");
    const marker = join(cache, "vitest", "CACHEDIR.TAG");
    symlinkSync(join(f.root, ".git/secret"), marker);
    assert.equal(validReceipt(f.root, safe), false);
    rmSync(marker);
    symlinkSync(join(f.root, ".git/secret"), results);
    assert.equal(validReceipt(f.root, safe), false);
    assert.equal(validReceipt(f.root, receipt(f.root, true)), false);
    rmSync(cache, { recursive: true });
    mkdirSync(join(f.root, ".git/real-cache"));
    symlinkSync("../.git/real-cache", cache);
    assert.equal(validReceipt(f.root, safe), false);
    assert.equal(validReceipt(f.root, receipt(f.root, true)), false);
  } finally {
    f.cleanup();
  }
});

test("empty Vite temporary containers permit reuse while nonempty, links and dependencies invalidate", async () => {
  const f = fixture();
  try {
    const temp = join(f.root, "node_modules/.vite-temp");
    mkdirSync(join(f.root, "node_modules"));
    const initial = receipt(f.root, true);
    mkdirSync(temp);
    assert.equal(validReceipt(f.root, initial), true);
    const empty = receipt(f.root, true);
    writeFileSync(join(temp, "config.mjs"), "temporary configuration");
    assert.equal(validReceipt(f.root, empty), false);
    const nonempty = receipt(f.root, true);
    rmSync(join(temp, "config.mjs"));
    assert.equal(validReceipt(f.root, nonempty), false);
    assert.equal(validReceipt(f.root, empty), true);
    rmSync(temp, { recursive: true });
    assert.equal(validReceipt(f.root, empty), true);
    mkdirSync(join(f.root, ".git/temp"));
    symlinkSync("../.git/temp", temp);
    assert.equal(validReceipt(f.root, empty), false);
    assert.equal(validReceipt(f.root, receipt(f.root, true)), false);
    rmSync(temp);
    mkdirSync(temp);
    symlinkSync(".vite-temp", join(f.root, "node_modules/dependency"));
    assert.equal(validReceipt(f.root, receipt(f.root, true)), false);
    rmSync(join(f.root, "node_modules/dependency"));
    writeFileSync(join(f.root, "node_modules/dependency"), "real dependency");
    assert.equal(validReceipt(f.root, empty), false);
    const installed = receipt(f.root, true);
    chmodSync(join(f.root, "node_modules/dependency"), 0o700);
    assert.equal(validReceipt(f.root, installed), false);
  } finally {
    f.cleanup();
  }
});

test("install receipt is written after native preparation and failed native repair invalidates dependents", () => {
  const f = fixture();
  try {
    mkdirSync(join(f.root, "scripts"));
    mkdirSync(join(f.root, ".git/bin"));
    writeFileSync(
      join(f.root, ".git/bin/pnpm"),
      '#!/bin/sh\nif [ "$1" = "--version" ]; then echo 9.15.0; fi\nexit 0\n',
      {
        mode: 0o755,
      },
    );
    writeFileSync(
      join(f.root, "scripts/ensure-native-modules.mjs"),
      `import * as f from 'node:fs';f.mkdirSync('node_modules',{recursive:true});if(f.existsSync('.git/fail-native'))throw Error('native repair failed');f.writeFileSync('node_modules/native.node','prepared ABI');`,
    );
    const state = join(f.root, ".git/stages.json");
    writeFileSync(
      state,
      JSON.stringify({ source: "source", base: "base", completed: {} }),
    );
    writeFileSync(
      join(f.root, ".git/bin/package.json"),
      JSON.stringify({ name: "pnpm" }),
    );
    const env = { ...f.env, PATH: `${join(f.root, ".git/bin")}:${f.env.PATH}` };
    const helper = new URL("./fork-install.mjs", import.meta.url).pathname;
    const run = (stage, command) =>
      spawnSync(
        process.execPath,
        [stateTool, "run", state, stage, f.root, ...command],
        { cwd: f.root, env, encoding: "utf8" },
      );
    const install = [process.execPath, helper, f.root];
    assert.equal(run("install", install).status, 0);
    let saved = JSON.parse(readFileSync(state, "utf8"));
    assert.ok(saved.completed.install.outputs["node_modules/native.node"]);
    assert.equal(run("install", install).status, 0);
    assert.equal(
      JSON.parse(readFileSync(state, "utf8")).events.at(-1).status,
      "reused",
    );
    assert.equal(run("tests", [process.execPath, "-e", "0"]).status, 0);
    writeFileSync(join(f.root, "node_modules/native.node"), "polluted ABI");
    writeFileSync(join(f.root, ".git/fail-native"), "1");
    const failed = run("install", install);
    assert.notEqual(failed.status, 0);
    assert.match(failed.stderr, /native repair failed/);
    saved = JSON.parse(readFileSync(state, "utf8"));
    assert.equal(saved.events.at(-1).status, "failed");
    assert.equal(saved.completed.install, undefined);
    assert.equal(saved.completed.tests, undefined);
    rmSync(join(f.root, ".git/fail-native"));
    assert.equal(run("install", install).status, 0);
    assert.equal(
      JSON.parse(readFileSync(state, "utf8")).events.at(-1).status,
      "completed",
    );
  } finally {
    f.cleanup();
  }
});

test("browser stages reject empty successes and recheck external inputs on resume", async () => {
  const { root, base } = fixture();
  const path = join(root, ".git", "state");
  try {
    writeFileSync(path, JSON.stringify({ source: base, completed: {} }));
    const command = [
      process.execPath,
      "-e",
      "if (!require('node:fs').existsSync('.git/skip')) console.log('PASS webkit')",
    ];
    await runStage(path, "webkit", root, command);
    writeFileSync(join(root, ".git/skip"), "");
    await assert.rejects(
      runStage(path, "webkit", root, command),
      /missing.*webkit/i,
    );
    let state = JSON.parse(readFileSync(path));
    assert.equal(state.completed.webkit, undefined);
    assert.equal(state.delivery.runtime, "failed");
    assert.equal(state.events.at(-1).kind, "infrastructure");
    for (const [child, kind] of [
      ["process.exit(137)", "infrastructure"],
      ["process.exit(1)", "infrastructure"],
      ["console.log('FAIL product webkit');process.exitCode=1", "product"],
    ]) {
      await assert.rejects(
        runStage(path, "webkit", root, [process.execPath, "-e", child]),
      );
      state = JSON.parse(readFileSync(path));
      assert.equal(state.events.at(-1).kind, kind);
      assert.equal(state.delivery.runtime, "failed");
      assert.equal(state.completed.webkit, undefined);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("package preparation reports missing inputs together and preserves local settings", () => {
  const f = fixture();
  try {
    const path = join(f.root, "config/local-aggregate-web.json");
    const probe = () =>
      spawnSync(
        process.execPath,
        [new URL("./fork-setup.mjs", import.meta.url).pathname, "check"],
        {
          cwd: f.root,
          env: {
            ...f.env,
            BB_WEBKIT_HOME: join(f.root, "missing"),
            BB_PLUGINS_DIR: join(f.root, "plugins"),
          },
          encoding: "utf8",
        },
      );
    const result = probe();
    assert.notEqual(result.status, 0);
    for (const name of [
      "local-aggregate-web.json",
      "bb-plugins",
      "Chromium",
      "WebKit",
    ])
      assert.ok(result.stderr.includes(name), result.stderr);
    assert.equal(result.stderr.match(/--setup/g)?.length, 1);
    mkdirSync(join(f.root, "config"));
    writeFileSync(path, "{}");
    assert.notEqual(probe().status, 0);
    assert.equal(readFileSync(path, "utf8"), "{}");
  } finally {
    f.cleanup();
  }
});

test("release requests report a published tag or failed stage and clear only the request label", () => {
  const f = fixture();
  const { root, env } = f;
  try {
    const events = join(root, ".git/events");
    writeFileSync(
      join(root, ".git/microbin/gh"),
      '#!/bin/bash\nprintf "%s\\n" "$*" >> .git/events\ncase "$1 $2" in\n"issue list") echo 42;;\n"issue edit") if [[ $FAIL == edit ]]; then exit 5; fi;;\n"release view") echo https://github.com/invclaw/bb/releases/tag/fork-v1.0.0-20260101.1;;\nesac\n',
      { mode: 0o755 },
    );
    mkdirSync(join(root, "scripts"));
    writeFileSync(
      join(root, "scripts/fork-package"),
      '#!/bin/bash\necho built >> .git/events\necho "==> 测试"\nif [[ $FAIL == 1 ]]; then exit 1; fi\necho "tag fork-v1.0.0-20260101.1 -> sha"\n',
      { mode: 0o755 },
    );
    const run = (fail) =>
      spawnSync(
        "bash",
        [new URL("./fork-request", import.meta.url).pathname, "poll"],
        { cwd: root, env: { ...env, FAIL: fail }, encoding: "utf8" },
      );
    const result = run("0");
    assert.equal(result.status, 0, result.stderr);
    assert.match(
      readFileSync(events, "utf8"),
      /issue comment 42[^]*releases\/tag\/fork-v1\.0\.0-20260101\.1[^]*issue edit 42.*--remove-label release-request/,
    );
    writeFileSync(events, "");
    assert.notEqual(run("1").status, 0);
    assert.match(
      readFileSync(events, "utf8"),
      /issue comment 42[^]*测试[^]*\.log[^]*issue edit 42.*--remove-label release-request/,
    );
    writeFileSync(events, "");
    assert.equal(run("edit").status, 5);
    assert.equal(run("0").status, 0);
    const retried = readFileSync(events, "utf8");
    assert.equal(retried.match(/built/g)?.length, 1);
    assert.equal(retried.match(/issue comment/g)?.length, 1);
    assert.equal(retried.match(/issue edit/g)?.length, 2);
    const concurrent = spawnSync(
      "flock",
      [
        join(root, ".git/fork-package/requests/worker.lock"),
        "bash",
        new URL("./fork-request", import.meta.url).pathname,
        "manual",
      ],
      { cwd: root, env },
    );
    assert.equal(concurrent.status, 75);
    assert.equal(readFileSync(events, "utf8"), retried);
  } finally {
    f.cleanup();
  }
});

for (const failure of ["blocked", "preflight", "manual"]) {
  test("release request with remote handles " + failure, () => {
    const f = fixture();
    const { root, git, env } = f;
    try {
      git("checkout", "-q", "fork-tooling");
      const events = join(root, ".git/events");
      writeFileSync(
        join(root, ".git/microbin/gh"),
        '#!/bin/sh\necho "$*" >> .git/events\nif [ "$2" = list ]; then echo 43; fi\nif [ "$2" = view ]; then echo https://github.com/invclaw/bb/releases/tag/fork-v1; fi\n',
        { mode: 0o755 },
      );
      mkdirSync(join(root, "scripts"));
      writeFileSync(
        join(root, "scripts/fork-package"),
        '#!/bin/sh\necho invoked >> .git/events\ncase "$FAIL" in blocked) exit 75;; preflight) exit 1;; esac\necho "tag fork-v1 -> sha"\n',
        { mode: 0o755 },
      );
      const run = spawnSync(
        "bash",
        [
          new URL("./fork-request", import.meta.url).pathname,
          failure === "manual" ? "manual" : "poll",
          "origin",
        ],
        { cwd: root, env: { ...env, FAIL: failure }, encoding: "utf8" },
      );
      const log = readFileSync(events, "utf8");
      assert.match(log, /invoked/, run.stderr);
      if (failure === "blocked") {
        assert.equal(run.status, 75);
        assert.doesNotMatch(log, /issue (comment|edit)/);
      } else if (failure === "preflight") {
        assert.notEqual(run.status, 0);
        assert.match(log, /阶段 打包前自检/);
      } else {
        assert.equal(run.status, 0, run.stderr);
        assert.match(run.stdout, /releases\/tag\/fork-v1/);
        assert.doesNotMatch(log, /issue (comment|edit)/);
      }
    } finally {
      f.cleanup();
    }
  });
}
