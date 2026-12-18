import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SAFARI_RELEVANT_PATH =
  /^(?:apps\/app\/src\/|packages\/|plugins\/|scripts\/safari\/|package\.json$|pnpm-lock\.yaml$)/u;

export function needsSafariScan(files) {
  return files.some((file) => SAFARI_RELEVANT_PATH.test(file));
}

export function resolveNodeModulesDir(repoDir, commonGitDir) {
  const local = join(repoDir, "node_modules");
  if (existsSync(join(local, "oxfmt", "bin", "oxfmt"))) return local;
  if (commonGitDir) {
    const shared = join(dirname(commonGitDir), "node_modules");
    if (existsSync(join(shared, "oxfmt", "bin", "oxfmt"))) return shared;
  }
  return null;
}

function main() {
  const git = (...args) =>
    execFileSync("git", args, {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    });
  const repo = join(import.meta.dirname, "../..");
  const commonGitDir = git(
    "rev-parse",
    "--path-format=absolute",
    "--git-common-dir",
  ).trim();
  const nodeModulesDir = resolveNodeModulesDir(repo, commonGitDir);
  if (!nodeModulesDir) {
    console.error(
      "Missing workspace dependencies for pre-commit checks. Run: pnpm --filter . install --frozen-lockfile --ignore-scripts",
    );
    process.exitCode = 1;
    return;
  }

  const root = mkdtempSync(join(tmpdir(), "bb-index-"));
  function check(script, args = [], env = process.env) {
    const result = spawnSync(process.execPath, [join(root, script), ...args], {
      cwd: root,
      stdio: "inherit",
      env,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exitCode = result.status ?? 1;
  }

  try {
    git("checkout-index", "--all", `--prefix=${root}/`);
    symlinkSync(nodeModulesDir, join(root, "node_modules"), "junction");
    const files = git(
      "diff",
      "--cached",
      "--name-only",
      "--diff-filter=ACMRT",
      "-z",
      "--",
    )
      .split("\0")
      .filter((file) => file && lstatSync(join(root, file)).isFile());
    for (let i = 0; i < files.length; i += 100) {
      const args = [
        "--no-error-on-unmatched-pattern",
        "--",
        ...files.slice(i, i + 100),
      ];
      check("node_modules/oxfmt/bin/oxfmt", ["--check", ...args]);
      check("node_modules/oxlint/bin/oxlint", args);
    }
    check("scripts/check-repo-rules.mjs", ["--base", "HEAD"], {
      ...process.env,
      BB_REPO_RULES_ROOT: root,
      GIT_WORK_TREE: root,
      GIT_DIR: git("rev-parse", "--absolute-git-dir").trim(),
      GIT_INDEX_FILE: git(
        "rev-parse",
        "--path-format=absolute",
        "--git-path",
        "index",
      ).trim(),
    });
    if (needsSafariScan(files)) {
      check("scripts/safari/lint.mjs");
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
