import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { validateLint, validateSidebar, validateSmoke } from "./reports.mjs";

const [stage, plugins, release] = process.argv.slice(2);
const collection = resolve(plugins);
const git = (cwd) =>
  execFileSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8" }).trim();
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
function candidate(dir) {
  const app = resolve("packages/bb-app");
  const version = read(join(app, "package.json")).version;
  mkdirSync(join(dir, "bin"));
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(process.execPath, join(dir, "bin/node"));
  symlinkSync(app, join(dir, "node_modules/bb-app"));
  writeFileSync(
    join(dir, "release.json"),
    JSON.stringify({ version, source: git("."), tag: "candidate" }),
  );
  return dir;
}
let kind = "infrastructure";
function run(cwd, command, ...args) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.error) throw result.error;
  if (
    result.signal ||
    result.status === 137 ||
    /out of memory|SIGKILL|browserType.launch|browser has been closed/i.test(
      result.stderr + result.stdout,
    )
  )
    throw Error("Runner failed: " + (result.signal ?? result.status));
  return result;
}

async function check(runtime) {
  const meta = read(join(runtime, "release.json"));
  assert.match(meta.source, /^[0-9a-f]{40}$/);
  console.log(
    JSON.stringify({
      stage,
      runtime: meta.tag,
      source: meta.source,
      collection: git(collection),
    }),
  );
  if (stage === "safari-lint") {
    for (const [dir, cmd, args] of [
      [
        ".",
        "pnpm",
        ["exec", "turbo", "run", "//#lint:safari", "--concurrency=1"],
      ],
      [collection, "npm", ["run", "lint:safari"]],
    ]) {
      const { stdout, status } = run(dir, cmd, ...args);
      if (status !== 0 && /is unavailable in Safari/.test(stdout))
        kind = "product";
      assert.equal(status, 0);
      validateLint(stdout);
    }
  } else if (stage === "safari-scan") {
    const { scan } = await import("./scan.mjs");
    const { verifyScan } = await import("./verify-scan.mjs");
    await verifyScan();
    const report = await scan(runtime);
    console.log(JSON.stringify(report));
    assert(report.appFiles > 0 && report.pluginFiles > 0);
    if (report.blocked.length) kind = "product";
    assert.equal(report.blocked.length, 0);
  } else if (stage === "webkit") {
    const { smoke } = await import("./smoke.mjs");
    const report = await smoke(runtime, collection);
    console.log(JSON.stringify(report));
    if (report.results.some((row) => row.failure)) kind = "product";
    validateSmoke(report);
  } else if (stage === "sidebar") {
    const { stdout, status } = run(
      collection,
      "npm",
      "run",
      "--silent",
      "check:sidebar",
      "--",
      runtime,
    );
    const report = JSON.parse(stdout);
    if (report.results?.length && report.passed === false) kind = "product";
    assert.equal(status, 0, report.error);
    validateSidebar(report, meta.source);
    const { checkResults } = await import(
      join(collection, "scripts/sidebar-coexistence.mjs")
    );
    checkResults(report.results);
  } else assert.fail("Unknown browser stage");
}
const temp = mkdtempSync(join(tmpdir(), "bb-candidate-"));
try {
  await check(release ? resolve(release) : candidate(temp));
  console.log("PASS " + stage);
} catch (error) {
  console.error(kind, error);
  console.log("FAIL " + kind + " " + stage);
  process.exitCode = kind === "product" ? 1 : 2;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
