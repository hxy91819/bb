import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  buildStepEnv,
  formatDuration,
  formatMarkdownReport,
  parseCliArgs,
} from "./local-ci.mjs";
import { dedupeTestShards } from "./lib/ci-checks.mjs";

function cli(args, env = {}) {
  return new Promise((resolvePromise) => {
    const child = spawn(process.execPath, ["scripts/local-ci.mjs", ...args], {
      cwd: process.cwd(),
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("close", (status) => resolvePromise({ status, stdout, stderr }));
  });
}

await test("dedupeTestShards merges multi-shard server and app entries into one local run", () => {
  const deduped = dedupeTestShards([
    { shard: "server-1", filter: "--filter=@bb/server", mobile: false },
    { shard: "server-2", filter: "--filter=@bb/server", mobile: false },
    { shard: "app-1", filter: "--filter=@bb/app", mobile: false },
    { shard: "app-2", filter: "--filter=@bb/app", mobile: false },
    { shard: "packages-build", filter: "--filter=@bb/desktop", mobile: false },
  ]);
  assert.deepEqual(
    deduped.map((entry) => ({
      label: entry.label,
      filterArgs: entry.filterArgs,
      includesDesktop: entry.includesDesktop,
    })),
    [
      {
        label: "server (2 shards)",
        filterArgs: ["--filter=@bb/server"],
        includesDesktop: false,
      },
      {
        label: "app (2 shards)",
        filterArgs: ["--filter=@bb/app"],
        includesDesktop: false,
      },
      {
        label: "packages-build",
        filterArgs: ["--filter=@bb/desktop"],
        includesDesktop: true,
      },
    ],
  );
});

await test("parseCliArgs keeps the existing contract and validates new isolation options", () => {
  const parsed = parseCliArgs([
    "--base",
    "origin/main",
    "--post-pr",
    "103",
    "--dry-run",
    "--only",
    "version-lockstep,repo-rules",
    "--queue-timeout",
    "60000",
  ]);
  assert.equal(parsed.postPr, 103);
  assert.equal(parsed.dryRun, true);
  assert.deepEqual(parsed.only, ["version-lockstep", "repo-rules"]);
  assert.equal(parsed.queueTimeoutMs, 60_000);
  assert.equal(parsed.executionMode, "auto");
  assert.equal(parsed.resume, true);
  assert.throws(() => parseCliArgs(["--post-pr", "abc"]), /positive PR number/);
  assert.throws(
    () => parseCliArgs(["--docker", "--native"]),
    /mutually exclusive/u,
  );
  assert.throws(
    () => parseCliArgs(["--queue-timeout", "0"]),
    /positive integer/u,
  );
  assert.equal(parseCliArgs(["--native-diagnostics"]).executionMode, "native");
});

await test("buildStepEnv keeps the pinned node ahead of host-local bins", () => {
  const env = buildStepEnv(
    { HOME: "/home/test", PATH: "/usr/bin" },
    { EXTRA: "1" },
  );
  assert.equal(env.EXTRA, "1");
  assert.match(env.PATH, /node/);
});

await test("formatMarkdownReport distinguishes passed, skipped, reused and unverified work", () => {
  const md = formatMarkdownReport({
    ok: false,
    outcome: "failed",
    headSha: "abcdef0123456789abcdef0123456789abcdef01",
    baseRef: "origin/main",
    baseSha: "1234567890abcdef1234567890abcdef12345678",
    dirty: false,
    planReason: "Affected checks for 2 changed paths",
    durationMs: 12_500,
    nodeVersion: "v24.22.1",
    platform: "linux",
    arch: "x64",
    environment: {
      mode: "docker",
      image: {
        id: "sha256:image",
        source: "cache",
        baseDigest: "sha256:base",
      },
    },
    budget: {
      cpuQuotaPercent: 200,
      memoryMaxBytes: 4 * 1024 ** 3,
      turboConcurrency: 2,
      vitestWorkers: 2,
    },
    queue: { profile: "heavy", waitedMs: 500, allocationReason: "admitted" },
    results: [
      { id: "safari", gate: "safari", status: "passed", durationMs: 2200 },
      {
        id: "fork-maintenance",
        gate: "Check fork maintenance",
        status: "passed",
        durationMs: 0,
        reused: true,
        reuseReason: "all bound inputs and outputs match",
        provenance: {
          receipt: "/tmp/receipt.json",
          createdAt: 1,
          originalDurationMs: 60_000,
        },
      },
      {
        id: "bb-box",
        gate: "bb box",
        status: "skipped",
        reason: "no bb-box inputs changed",
        durationMs: 0,
      },
      {
        id: "windows-tests",
        gate: "Windows tests",
        status: "unverified",
        reason: "Windows native tests cannot run on a Linux host",
        durationMs: 0,
      },
    ],
    coverage: {
      passed: ["safari", "fork-maintenance"],
      skipped: ["bb-box"],
      unverified: [
        {
          id: "windows-tests",
          reason: "Windows native tests cannot run on a Linux host",
        },
      ],
    },
    unverifiedPlatforms: [
      "Windows native tests / desktop packaging cannot run on a Linux host",
    ],
  });
  assert.match(md, /Local Equivalent CI \(FAIL\)/);
  assert.match(md, /Execution mode.*docker/u);
  assert.match(md, /Image.*sha256:image/u);
  assert.match(md, /Reused stages/u);
  assert.match(md, /Unverified Platform Coverage/u);
  assert.match(md, /skipped \(no bb-box inputs changed\)/u);
  assert.match(md, /unverified \(Windows native tests/u);
  assert.match(md, /> AGENT GENERATED\s*$/u);
});

await test(
  "the CLI previews selected checks, reasons and queue state without acquiring a slot",
  {
    skip: existsSync("node_modules")
      ? false
      : "workspace dependencies are not installed",
  },
  async () => {
    const queueDir = mkdtempSync(join(tmpdir(), "bb-ci-preview-"));
    try {
      const result = await cli(
        [
          "--base",
          "HEAD",
          "--dry-run",
          "--json",
          "--skip-dirty-check",
          "--native-diagnostics",
          "--only",
          "version-lockstep",
        ],
        { BB_CI_QUEUE_DIR: queueDir },
      );
      assert.equal(result.status, 0, result.stderr);
      const payload = JSON.parse(result.stdout);
      assert.equal(payload.dryRun, true);
      assert.equal(payload.executionMode, "native");
      assert.equal(payload.diagnostics, true);
      assert.equal(payload.steps[0].id, "version-lockstep");
      assert.match(payload.steps[0].reason, /required on every change/u);
      assert.equal(payload.queue.enabled, true);
      assert.equal(payload.queue.profile, "light");
      assert.match(payload.queue.reason, /capacity|slot|waiting/u);
      assert.equal(existsSync(join(queueDir, "state.json")), false);
    } finally {
      rmSync(queueDir, { recursive: true, force: true });
    }
  },
);

await test("formatDuration rounds long stages without losing seconds", () => {
  assert.equal(formatDuration(500), "500ms");
  assert.equal(formatDuration(1500), "1.5s");
  assert.equal(formatDuration(65_000), "1m05s");
});
