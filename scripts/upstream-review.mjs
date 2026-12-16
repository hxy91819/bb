import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [project, tag, release] = process.argv.slice(2);
const sha = /^[a-f0-9]{40}$/;
if (
  process.argv.length !== 5 ||
  !sha.test(project) ||
  !sha.test(release) ||
  !/^(desktop-)?v\d+\.\d+\.\d+$/.test(tag)
) {
  throw new Error("Expected project SHA, stable release tag and upstream SHA");
}

function invokeGit(cwd, ...args) {
  const { status, stdout, stderr, error } = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
    env: {
      PATH: process.env.PATH,
      LC_ALL: "C",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_ATTR_NOSYSTEM: "1",
      GIT_NO_REPLACE_OBJECTS: "1",
    },
  });
  if (error) throw error;
  if (status !== 0 && !(args[0] === "merge-tree" && status === 1))
    throw new Error(stderr || "Git comparison failed");
  return { status, stdout };
}

const git = (cwd, ...args) => invokeGit(cwd, ...args).stdout;

const here = process.cwd();
if (
  git(here, "rev-parse", "--verify", `refs/tags/${tag}^{commit}`).trim() !==
  release
)
  throw new Error("Release pin mismatch");
const objects = git(
  here,
  "rev-parse",
  "--path-format=absolute",
  "--git-path",
  "objects",
).trimEnd();
const scratch = mkdtempSync(join(tmpdir(), "bb-upstream-"));
try {
  git(scratch, "init", "--bare", "-q", "--template=");
  writeFileSync(join(scratch, "objects/info/alternates"), objects + "\n");
  const run = (...args) => git(scratch, ...args);
  if (run("cat-file", "-t", project).trim() !== "commit")
    throw new Error("Expected a project commit");
  const base = run("merge-base", project, release).trim();
  const paths = (tip) =>
    run("diff", "--no-renames", "--name-only", "-z", base, tip)
      .split("\0")
      .filter(Boolean);
  const local = new Set(paths(project));
  const overlap = paths(release).filter((path) => local.has(path));
  const trial = invokeGit(
    scratch,
    "merge-tree",
    "--write-tree",
    "--name-only",
    "--no-messages",
    "-z",
    project,
    release,
  );
  const conflicts = trial.stdout.split("\0").slice(1).filter(Boolean);
  const apiChanges = (tip) =>
    run(
      "diff",
      "--full-index",
      "--no-renames",
      base,
      tip,
      "--",
      "packages/plugin-sdk",
      ":(glob)packages/*-contract/**",
      "packages/provider-bridge-protocol",
      "packages/domain",
      "packages/sdk",
      "packages/provider-bridge-acp",
      "packages/query-tags",
      "packages/skill-index",
      "packages/process-utils",
      "packages/text-utils",
    );
  const candidateFixes = run(
    "log",
    "--no-merges",
    "--format=%H %s",
    project + ".." + release,
  )
    .split("\n")
    .filter((line) =>
      /\b(fix(es|ed)?|bugfix|regression|revert|security|hotfix)\b/i.test(line),
    )
    .sort()
    .map((line) => ({ commit: line.slice(0, 40), subject: line.slice(41) }));
  console.log(
    JSON.stringify(
      {
        project,
        tag,
        release,
        base,
        apiDiff: apiChanges(release),
        localApiDiff: apiChanges(project),
        conflicted: trial.status === 1,
        conflicts,
        overlap,
        candidateFixes,
      },
      null,
      2,
    ),
  );
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
