import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

const harness = "plugins/bb-harness";
const generator = harness + "/scripts/generate-sdk-catalog.mjs";
const catalog = harness + "/src/generated/sdk-catalog.snapshot.json";
const skill = harness + "/skills/bb-sdk";
const references = skill + "/references/";
const generated = (file) =>
  file === catalog ||
  file === skill + "/SKILL.md" ||
  (file.startsWith(references) &&
    /^(full\/)?[\w.]+\.md$/.test(file.slice(references.length)));

export const generatedOnly = (files) =>
  files.length > 0 && files.every(generated);

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const paths = (...args) =>
  git(...args, "-z")
    .split("\0")
    .filter(Boolean);

const stageFile = (line) => line.slice(line.indexOf("\t") + 1);
const productStage = (line) => !generated(stageFile(line));

function replayPrevious(previous, ref) {
  if (!previous) return;
  const current = paths("ls-files", "--unmerged").filter(productStage);
  if (!current.length) return;
  const merge = git(
    "log",
    "--first-parent",
    "--merges",
    "--format=%H %P",
    previous,
    "--not",
    ref,
  )
    .split("\n")
    .map((line) => line.split(" "))
    .find(([, , tip]) => tip === ref);
  if (!merge) return;
  const [commit, parent] = merge;
  const old = spawnSync(
    "git",
    ["merge-tree", "--write-tree", "-z", parent, ref],
    { encoding: "utf8" },
  );
  if (old.status !== 1) return;
  const stages = old.stdout
    .split("\0\0")[0]
    .split("\0")
    .slice(1)
    .filter(productStage);
  if (current.join("\0") !== stages.join("\0")) return;
  const files = [...new Set(current.map(stageFile))];
  git(
    "--literal-pathspecs",
    "restore",
    "--source=" + commit,
    "--staged",
    "--worktree",
    "--",
    ...files,
  );
  console.log("复用上一版完全相同的冲突解决", commit, ...files);
}

function resolveConflicts(previous, ref) {
  replayPrevious(previous, ref);
  const files = paths("diff", "--diff-filter=U", "--name-only");
  if (!generatedOnly(files)) return;
  git("restore", "--source=HEAD", "--staged", "--worktree", "--", ...files);
  console.log("选择当前侧，合并后重生成", ...files);
}

function regenerate() {
  if (!existsSync(generator)) {
    if (existsSync(catalog) || existsSync(skill))
      throw Error("缺少 " + generator);
    return;
  }
  const run = (...args) =>
    execFileSync(
      "scripts/run-resource-isolated",
      ["--profile", "package", "--", "pnpm", ...args],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          CI: "true",
          NODE_ENV: "development",
          npm_config_production: "false",
        },
      },
    );
  run("install", "--frozen-lockfile", "--prod=false");
  run(
    "exec",
    "turbo",
    "run",
    "build:types",
    "--filter=@get-bb/plugin-sdk",
    "--concurrency=1",
    "--output-logs=errors-only",
  );
  run("--filter", "bb-plugin-bb--harness", "generate:sdk");
  const changed = [
    ...paths("diff", "HEAD", "--name-only", "--no-renames"),
    ...paths("ls-files", "--others", "--exclude-standard"),
  ];
  if (!changed.length) return;
  if (!generatedOnly(changed))
    throw Error("出现 SDK 生成范围外的改动：" + changed.join(", "));
  git("add", "-A", "--", ...changed);
  git("commit", "--quiet", "-m", "Regenerate aggregate SDK catalog");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.argv[2] === "resolve")
    resolveConflicts(process.argv[3], process.argv[4]);
  else if (process.argv[2] === "regenerate") regenerate();
  else throw Error("Expected resolve or regenerate");
}
