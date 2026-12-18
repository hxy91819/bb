import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function nightlySlot(now) {
  const date = new Date(now.getTime() + 6 * 3600000);
  return {
    day: date.toISOString().slice(0, 10),
    force: date.getUTCDay() === 0,
  };
}

function load(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT" || error instanceof SyntaxError) return null;
    throw error;
  }
}
function save(path, value) {
  writeFileSync(path + ".tmp", JSON.stringify(value, null, 2) + "\n");
  renameSync(path + ".tmp", path);
}

function completed(record) {
  return (
    record?.status === "passed" &&
    record.platform === "linux" &&
    ["incremental", "full"].includes(record.stage) &&
    Number.isSafeInteger(record.finished) &&
    record.finished >= record.started &&
    /^[a-f0-9]{40}$/u.test(record.sha) &&
    /^[a-f0-9]{40}$/u.test(record.base)
  );
}
function coveredNight(record, day) {
  return (
    completed(record) && record.stage === "full" && record.night?.day === day
  );
}

export function batch({ state, git, head, verify, night = null }) {
  mkdirSync(state, { recursive: true });
  const green = join(state, "green.json");
  const nightly = join(state, "nightly.json");
  for (;;) {
    const sha = head();
    const prior = load(green);
    const last = completed(prior) ? prior.sha : null;
    save(join(state, "poll.json"), { at: Date.now(), sha, last });
    let base = sha;
    let stage = "full";
    if (/^[a-f0-9]{40}$/u.test(last)) {
      try {
        if (git("merge-base", last, sha) === last) {
          base = last;
          stage = "incremental";
        }
      } catch {}
    }
    if (night && coveredNight(load(nightly), night.day)) night = null;
    if (night) stage = "full";
    if (stage === "incremental" && base === sha) {
      console.log("Unchanged", sha);
      return;
    }
    const started = Date.now();
    const record = join(state, started + "-" + sha + ".json");
    const job = {
      sha,
      base,
      stage,
      night,
      lastGreen: last,
      platform: "linux",
      started,
      record,
      candidates: git(
        "log",
        "--format=%h %s",
        ...(base === sha ? ["-1", sha] : [base + ".." + sha]),
      ),
    };
    save(record, { ...job, status: "running" });
    console.log(job);
    try {
      verify(job);
    } catch (error) {
      save(record, {
        ...job,
        status: "failed",
        error: String(error),
        finished: Date.now(),
      });
      throw error;
    }
    const success = { ...job, status: "passed", finished: Date.now() };
    save(record, success);
    save(green, success);
    if (night && !night.manual) save(nightly, success);
    night = null;
  }
}

export function validateReport(plan, report, job) {
  if (
    plan.headSha !== job.sha ||
    plan.baseSha !== job.base ||
    plan.dirty !== false ||
    report.ok !== true ||
    report.dirty !== false ||
    report.headSha !== job.sha ||
    report.baseSha !== job.base ||
    report.platform !== "linux" ||
    !plan.steps.length ||
    plan.steps.length !== report.results.length ||
    !plan.steps.every(
      ({ id, skipReason }, i) =>
        report.results[i].id === id &&
        report.results[i].status === (skipReason ? "skipped" : "passed"),
    )
  )
    throw new Error("Incomplete or mismatched Local CI report");
  const passed = new Set(
    report.results.filter((r) => r.status === "passed").map((r) => r.id),
  );
  for (const id of [
    "version-lockstep",
    "plugin-sdk-version",
    "safari",
    "plan-guards",
  ])
    if (!passed.has(id)) throw new Error("Missing mandatory check " + id);
  if (job.stage === "full") {
    for (const id of [
      "format",
      "bb-box-static",
      "sdk-build",
      "bundle-budget",
      "query-functions",
      "mcp-gateway",
      "test:server (2 shards)",
      "test:app (8 shards)",
      "test:plugins-1",
      "test:plugins-2",
      "test:packages-host",
      "test:packages-build",
      "test:packages-other",
      "desktop-smoke",
      "browser-address",
      "build",
      "static-checks",
      "integration",
      "test:integration",
      "render-invariants",
      "plugin-forks",
      "package-smoke",
      "bb-box-tests",
    ])
      if (!passed.has(id)) throw new Error("Missing full check " + id);
  }
}

function verify(job) {
  const cwd = mkdtempSync(join(resolve(job.record, ".."), "checkout-"));
  const env = {
    ...process.env,
    CI: "true",
    ...(job.night?.force ? { TURBO_FORCE: "true" } : {}),
  };
  const run = (bin, args, options = {}) =>
    execFileSync(bin, args, { cwd, env, stdio: "inherit", ...options });
  try {
    run("git", ["clone", "--local", "--no-checkout", process.cwd(), "."]);
    run("git", ["checkout", "--detach", job.sha]);
    const args = [
      "scripts/local-ci.mjs",
      "--retry-failed",
      "--base",
      job.base,
      "--stage",
      job.stage,
    ];
    run("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"]);
    if (
      job.stage === "full" ||
      execFileSync(
        "git",
        [
          "diff",
          "--name-only",
          job.base,
          job.sha,
          "--",
          "bb-box",
          ".github/workflows/bb-box.yml",
        ],
        { cwd },
      ).length
    )
      run("pnpm", [
        "--dir",
        "bb-box",
        "install",
        "--frozen-lockfile",
        "--prefer-offline",
      ]);
    const plan = JSON.parse(
      run(process.execPath, [...args, "--dry-run", "--json"], {
        stdio: "pipe",
        maxBuffer: 16777216,
      }),
    );
    save(job.record + ".plan.json", plan);
    const report = job.record + ".report.json";
    run(process.execPath, [
      ...args,
      "--continue-on-error",
      "--report-file",
      report,
    ]);
    validateReport(plan, load(report), job);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const state = resolve(process.argv[2]);
  const mode = process.argv[3];
  if (mode === "status") {
    const green = load(join(state, "green.json"));
    const nightly = load(join(state, "nightly.json"));
    const poll = load(join(state, "poll.json"));
    const missing = !poll?.at || Date.now() - poll.at > 3600000;
    console.log({
      green,
      nightly,
      poll,
      missing,
      nightlyMissing: !coveredNight(nightly, nightlySlot(new Date()).day),
    });
    process.exit(0);
  }
  const git = (...args) =>
    execFileSync("git", args, { encoding: "utf8" }).trim();
  const head = () => {
    git(
      "fetch",
      "--no-tags",
      "origin",
      "+refs/heads/main:refs/remotes/origin/main",
    );
    return git("rev-parse", "refs/remotes/origin/main");
  };
  if (!["tick", "incremental", "full"].includes(mode))
    throw new Error("Expected tick, incremental or full");
  const slot = nightlySlot(new Date());
  batch({
    state,
    git,
    head,
    verify,
    night:
      mode === "incremental"
        ? null
        : mode === "full"
          ? { ...slot, manual: true, day: "manual-" + Date.now() }
          : slot,
  });
}
