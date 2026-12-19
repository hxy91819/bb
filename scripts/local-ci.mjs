import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const FORK_MAINTENANCE_PATTERNS = [
  /^scripts\//u,
  /^\.github\/workflows\/fork-.*\.yml$/u,
  /^\.github\/actions\//u,
  /^\.bb\/skills\/local-aggregate-deploy\//u,
  /^apps\/desktop\//u,
  /^packages\/bb-app\//u,
  /^packages\/plugin-sdk\//u,
  /(?:^|\/)package\.json$/u,
  /^pnpm-.*\.yaml$/u,
  /^turbo\.json$/u,
];

const BB_BOX_PATTERN = /^(?:bb-box\/|\.github\/workflows\/bb-box\.yml$)/u;

export function parseCliArgs(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      base: { type: "string", default: "origin/main" },
      stage: { type: "string", default: "incremental" },
      full: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      "report-file": { type: "string" },
      "post-pr": { type: "string" },
      repo: { type: "string", default: "invclaw/bb" },
      "skip-dirty-check": { type: "boolean", default: false },
      "retry-failed": { type: "boolean", default: false },
      "continue-on-error": { type: "boolean", default: false },
    },
    strict: true,
    allowPositionals: false,
  });
  if (!["fast", "incremental", "full"].includes(values.stage))
    throw new Error("Unknown stage");
  if (values.full) values.stage = "full";
  if (values.stage === "fast" && values["post-pr"])
    throw new Error("Fast preview cannot attest PR checks");
  let postPr = null;
  if (values["post-pr"] !== undefined) {
    if (!/^[1-9]\d*$/u.test(values["post-pr"])) {
      throw new Error("--post-pr must be a positive PR number");
    }
    postPr = Number(values["post-pr"]);
  }
  return {
    base: values.base,
    stage: values.stage,
    full: values.stage === "full",
    dryRun: values["dry-run"],
    json: values.json,
    reportFile: values["report-file"],
    postPr,
    repo: values.repo,
    skipDirtyCheck: values["skip-dirty-check"],
    retryFailed: values["retry-failed"],
    continueOnError: values["continue-on-error"],
  };
}

export function splitFilterArgs(raw) {
  if (!raw || !raw.trim()) return [];
  const args = [];
  const pattern = /'([^']*)'|"([^"]*)"|(\S+)/gu;
  for (const match of raw.matchAll(pattern)) {
    const token = match[1] ?? match[2] ?? match[3] ?? "";
    if (!token) continue;
    const eqQuote = /^(--filter=)'([^']*)'$/u.exec(token);
    if (eqQuote) {
      args.push(`${eqQuote[1]}${eqQuote[2]}`);
    } else {
      args.push(token);
    }
  }
  return args;
}

export function dedupeTestShards(entries) {
  const grouped = new Map();
  for (const entry of entries) {
    const key = entry.filter.trim();
    const existing = grouped.get(key);
    if (existing) {
      existing.shards.push(entry.shard);
      existing.mobile = existing.mobile || Boolean(entry.mobile);
      continue;
    }
    grouped.set(key, {
      filter: key,
      shards: [entry.shard],
      testFiles: entry.testFiles,
      mobile: Boolean(entry.mobile),
    });
  }
  return [...grouped.values()].map((item) => {
    const label =
      item.shards.length === 1
        ? item.shards[0]
        : `${item.shards[0].replace(/-\d+$/u, "")} (${item.shards.length} shards)`;
    return {
      label,
      testFiles: item.testFiles,
      filterArgs: splitFilterArgs(item.filter),
      mobile: item.mobile,
      includesDesktop: item.filter.includes("@bb/desktop"),
    };
  });
}

export function touchesBbBox(changedFiles) {
  return changedFiles.some((file) => BB_BOX_PATTERN.test(file));
}

export function touchesForkMaintenance(changedFiles) {
  return changedFiles.some((file) =>
    FORK_MAINTENANCE_PATTERNS.some((pattern) => pattern.test(file)),
  );
}

export function detectUnverifiedPlatforms({ plan, changedFiles, hasXvfb }) {
  const gaps = [];
  if (
    (plan["windows-tests"]?.include?.length ?? 0) > 0 ||
    plan.windowsPackaging ||
    plan.fullRegression
  ) {
    gaps.push(
      "Windows native tests / desktop packaging cannot run on a Linux host",
    );
  }
  if (
    plan.fullRegression ||
    plan.packagingMacos ||
    changedFiles.some((file) =>
      /^(?:apps\/desktop\/|scripts\/fork-release\/macos-|\.github\/workflows\/macos-desktop\.yml$)/u.test(
        file,
      ),
    )
  ) {
    gaps.push(
      "macOS DMG / package smoke cannot run on a Linux host (deferred to release/full macOS runner)",
    );
  }
  if (
    plan.packaging &&
    changedFiles.some((file) => file.startsWith("apps/desktop/")) &&
    !hasXvfb
  ) {
    gaps.push("Linux desktop AppImage lifecycle smoke skipped (no xvfb-run)");
  }
  return gaps;
}

export function buildCheckSteps({
  plan,
  baseRef,
  baseSha,
  changedFiles,
  depsChanged,
  hasXvfb,
  queryArtifactsDir,
}) {
  const steps = [];
  const baseBranch = baseRef.replace(/^origin\//u, "");

  steps.push({
    id: "version-lockstep",
    gate: "Check bb-app and desktop versions",
    command: process.execPath,
    args: [".github/workflows/check-version-lockstep.mjs"],
    isolated: false,
  });

  steps.push({
    id: "plugin-sdk-version",
    gate: "Check plugin SDK version bump",
    command: process.execPath,
    args: [".github/workflows/check-plugin-sdk-version.mjs"],
    env: { GITHUB_BASE_REF: baseBranch },
    isolated: false,
  });

  steps.push({
    id: "safari",
    gate: "safari",
    command: "pnpm",
    args: [
      "exec",
      "turbo",
      "run",
      "lint:safari",
      "--filter=//",
      "--output-logs=errors-only",
    ],
    isolated: false,
  });

  if (plan.fullRegression || touchesBbBox(changedFiles)) {
    steps.push({
      id: "bb-box-static",
      gate: "bb box",
      cwd: "bb-box",
      command: "bash",
      args: ["-lc", "pnpm format:check && pnpm lint && pnpm typecheck"],
      isolated: true,
    });
    steps.push({
      id: "bb-box-tests",
      gate: "bb box",
      cwd: "bb-box",
      command: "bash",
      args: [
        "-lc",
        "pnpm build && pnpm --filter @bb-box/platform --filter @bb-box/app-kit --filter @bb-box/starter --filter @bb-box/ui test && pnpm --filter @bb-box/machine-link --filter @bb-box/machine-daemon --filter @bb-box/machines test && node package/check.ts",
      ],
      isolated: true,
    });
  } else {
    steps.push({
      id: "bb-box",
      gate: "bb box",
      skipReason: "no bb-box inputs changed",
    });
  }

  steps.push({
    id: "plan-guards",
    gate: "Required PR checks",
    command: "bash",
    args: [
      "-euo",
      "pipefail",
      "-c",
      [
        "node scripts/check-source-nul.mjs",
        `node scripts/check-provider-literal-ratchet.mjs --base ${shellQuote(baseRef)}`,
        `node scripts/check-repo-rules.mjs --base ${shellQuote(baseRef)}`,
        "node scripts/check-test-process-identity.mjs",
        "node scripts/check-branch-ref-owner.mjs",
        "node --test scripts/upstream-review.test.mjs .bb/skills/local-aggregate-deploy/scripts/verify-package-source.test.mjs scripts/daily-security.test.mjs scripts/ci-status.test.mjs scripts/local-ci.test.mjs scripts/ci-stage.test.mjs scripts/local-release.test.mjs",
      ].join(" && "),
    ],
    isolated: false,
  });

  if (depsChanged) {
    steps.push({
      id: "dependencies-audit",
      gate: "Required PR checks",
      command: "pnpm",
      args: ["audit", "--audit-level", "moderate"],
      isolated: false,
    });
  }

  if (plan.lightweight) {
    steps.push({
      id: "lightweight-checks",
      gate: "Required PR checks",
      command: "bash",
      args: [
        "-euo",
        "pipefail",
        "-c",
        [
          "node scripts/check-format.mjs",
          "bash -n scripts/daily-security",
          "pnpm exec oxlint scripts/daily-security.test.mjs scripts/upstream-review.mjs scripts/upstream-review.test.mjs scripts/ci-status.mjs scripts/ci-status.test.mjs scripts/local-ci.mjs scripts/local-ci.test.mjs scripts/local-release.mjs scripts/local-release.test.mjs",
        ].join(" && "),
      ],
      isolated: false,
    });
  }

  if (plan.staticNeeded) {
    steps.push({
      id: "format",
      gate: "Required PR checks",
      command: process.execPath,
      args: ["scripts/check-format.mjs"],
      isolated: false,
    });
    steps.push({
      id: "static-checks",
      gate: "Required PR checks",
      command: "pnpm",
      args: [
        "exec",
        "turbo",
        "run",
        "lint",
        "lint:type-aware",
        "typecheck",
        ...splitFilterArgs(plan.staticFilters),
        "--output-logs=errors-only",
        "--concurrency=4",
      ],
      isolated: true,
    });
  }

  if (plan.sdkBuild) {
    steps.push({
      id: "sdk-build",
      gate: "Required PR checks",
      command: "pnpm",
      args: [
        "exec",
        "turbo",
        "run",
        "build",
        "--filter=@get-bb/plugin-sdk",
        "--output-logs=errors-only",
        "--concurrency=4",
      ],
      isolated: true,
    });
  }

  if (plan.buildNeeded) {
    steps.push({
      id: "build",
      gate: "Required PR checks",
      command: "pnpm",
      args: [
        "exec",
        "turbo",
        "run",
        "build",
        ...splitFilterArgs(plan.buildFilters),
        "--output-logs=errors-only",
        "--concurrency=4",
      ],
      isolated: true,
    });
  }

  if (plan.appBuild) {
    steps.push({
      id: "bundle-budget",
      gate: "Required PR checks",
      command: process.execPath,
      args: ["apps/app/scripts/check-bundle-budget.mjs"],
      isolated: false,
    });
  }

  for (const group of dedupeTestShards(plan.tests?.include ?? [])) {
    const processHeavy = ["packages-host", "packages-other"].includes(
      group.label,
    );
    const turboArgs = [
      "exec",
      "turbo",
      "run",
      "test",
      ...group.filterArgs,
      "--output-logs=errors-only",
      processHeavy ? "--concurrency=2" : "--concurrency=4",
      ...(group.testFiles ? ["--", ...group.testFiles] : []),
    ];
    if (group.includesDesktop && hasXvfb) {
      steps.push({
        id: `test:${group.label}`,
        gate: "Required PR checks",
        command: "xvfb-run",
        args: ["-a", "pnpm", ...turboArgs],
        isolated: true,
      });
    } else {
      steps.push({
        id: `test:${group.label}`,
        gate: "Required PR checks",
        command: "pnpm",
        args: turboArgs,
        isolated: true,
      });
    }
  }

  if (plan.queryFunctions) {
    steps.push({
      id: "query-functions",
      gate: "Required PR checks",
      command: process.execPath,
      args: [
        "scripts/check-pr-query-functions.mjs",
        "--base",
        baseSha,
        "--artifacts",
        queryArtifactsDir,
      ],
      isolated: true,
    });
  }

  if (plan.fullRegression)
    steps.push({
      id: "integration",
      env: { VITEST_MAX_WORKERS: "1" },
      gate: "Linux regression",
      command: "pnpm",
      args: [
        "exec",
        "turbo",
        "run",
        "test:integration",
        "--filter=@bb/integration-tests",
        "--concurrency=2",
      ],
      isolated: true,
    });
  if (plan.forks) {
    steps.push({
      id: "plugin-forks",
      gate: "Required PR checks",
      command: process.execPath,
      args: [
        "scripts/check-plugin-forks.mjs",
        ...(plan.fullRegression ? [] : [`--changed-from=${baseSha}`]),
        "--concurrency=4",
      ],
      isolated: true,
    });
  }

  if (plan.mcpGateway) {
    steps.push({
      id: "mcp-gateway",
      gate: "Required PR checks",
      command: "pnpm",
      args: ["--filter", "bb-plugin-bb--mcp-gateway", "conformance"],
      isolated: true,
    });
  }

  if (plan.renderInvariants) {
    steps.push({
      id: "render-invariants",
      env: { VITEST_MAX_WORKERS: "1" },
      gate: "Required PR checks",
      command: "pnpm",
      args: [
        "exec",
        "turbo",
        "run",
        "test:render-invariants",
        "--filter=@bb/render-invariants",
        "--output-logs=errors-only",
        "--concurrency=4",
      ],
      isolated: true,
    });
  }

  if (plan.packaging) {
    steps.push({
      id: "package-smoke",
      gate: "Required PR checks",
      command: "pnpm",
      args: [
        "exec",
        "turbo",
        "run",
        "bb-app#smoke:tarball",
        ...(plan.fullRegression ? ["@bb/desktop#desktop:build:linux"] : []),
        "--output-logs=errors-only",
        "--concurrency=1",
      ],
      isolated: true,
      profile: "package",
    });
  }

  if (plan.fullRegression) {
    for (const [id, task] of [
      ["desktop-smoke", "smoke:appimage-lifecycle"],
      ["browser-address", "smoke:browser-address"],
    ]) {
      steps.push({
        id,
        gate: "Linux regression",
        command: "xvfb-run",
        args: [
          "-a",
          "pnpm",
          "exec",
          "turbo",
          "run",
          task,
          "--filter=@bb/desktop",
          "--force",
        ],
        isolated: true,
        profile: "package",
      });
    }
  }
  if (touchesForkMaintenance(changedFiles)) {
    steps.push({
      id: "fork-maintenance",
      gate: "Check fork maintenance",
      command: process.execPath,
      args: [
        "--test",
        "scripts/resource-profile.test.mjs",
        "scripts/fork-maintenance.test.mjs",
        "scripts/fork-flow.test.mjs",
        "scripts/daily-security.test.mjs",
        "scripts/fork-release/enhanced/launch.test.mjs",
        "scripts/fork-release/windows-desktop.test.mjs",
      ],
      isolated: true,
      profile: "package",
    });
  }

  return steps;
}

export function buildStepEnv(baseEnv = process.env, extra = {}) {
  const merged = { ...baseEnv, ...extra };
  const localBin = join(merged.HOME || homedir(), ".local", "bin");
  const nodeBin = dirname(process.execPath);
  const currentEntries = (merged.PATH || "")
    .split(delimiter)
    .filter(Boolean)
    .filter((entry) => entry !== localBin && entry !== nodeBin);
  const preferLocalBin =
    existsSync(join(localBin, "claude")) && !existsSync(join(localBin, "node"));
  const ordered = preferLocalBin
    ? [localBin, nodeBin, ...currentEntries]
    : [nodeBin, localBin, ...currentEntries];
  merged.PATH = ordered.join(delimiter);
  return merged;
}

export function formatDuration(ms) {
  if (ms < 1000) return `${ms}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const mins = Math.floor(seconds / 60);
  const rem = (seconds % 60).toFixed(0).padStart(2, "0");
  return `${mins}m${rem}s`;
}

export function formatMarkdownReport(report) {
  const statusBadge = report.ok ? "PASS" : "FAIL";
  const lines = [
    `## Local Equivalent CI (${statusBadge})`,
    "",
    `- **Head SHA**: \`${report.headSha}\`${report.dirty ? " (dirty working tree)" : ""}`,
    `- **Base**: \`${report.baseRef}\` (\`${report.baseSha.slice(0, 10)}\`)`,
    `- **Selection**: ${report.planReason}`,
    `- **Total duration**: ${formatDuration(report.durationMs)}`,
    `- **Node / Host**: ${report.nodeVersion} (${report.platform}/${report.arch})`,
    "",
    "| Check | Gate | Status | Duration |",
    "|---|---|---|---:|",
  ];
  for (const entry of report.results) {
    const statusText =
      entry.status === "skipped"
        ? `skipped (${entry.skipReason})`
        : entry.status + (entry.firstFailure !== undefined ? " (retried)" : "");
    lines.push(
      `| \`${entry.id}\` | ${entry.gate} | ${statusText} | ${formatDuration(entry.durationMs)} |`,
    );
  }
  if (report.unverifiedPlatforms.length > 0) {
    lines.push("", "### Unverified Platform Coverage");
    for (const gap of report.unverifiedPlatforms) {
      lines.push(`- ${gap}`);
    }
  }
  lines.push("", "> AGENT GENERATED");
  return `${lines.join("\n")}\n`;
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

function git(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  }).trim();
}

function commandExists(name) {
  const probe = spawnSync("which", [name], { stdio: "ignore" });
  return probe.status === 0;
}

function computeCiPlan({ repoRoot, baseSha, full, stage, tempDir, env }) {
  if (full) {
    const raw = execFileSync(
      process.execPath,
      ["scripts/plan-ci.mjs", "--full"],
      {
        cwd: repoRoot,
        env,
        encoding: "utf8",
      },
    );
    const parsed = JSON.parse(raw);
    return {
      ...parsed,
      fullRegression: true,
      "windows-tests": { include: [] },
      foundation: false,
      windowsPackaging: false,
      packagingMacos: false,
      reason: "Forced full Linux coverage (--full)",
    };
  }
  const affectedPath = join(tempDir, "ci-affected.json");
  const query = spawnSync(
    "pnpm",
    ["exec", "turbo", "query", "affected", "--base", baseSha, "--head", "HEAD"],
    {
      cwd: repoRoot,
      env,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  if (query.status !== 0) {
    throw new Error(
      `turbo query affected failed (exit ${query.status}): ${(query.stderr || query.stdout || "").trim()}`,
    );
  }
  writeFileSync(affectedPath, query.stdout);
  const raw = execFileSync(
    process.execPath,
    [
      "scripts/plan-ci.mjs",
      "--stage",
      stage,
      "--base",
      baseSha,
      "--affected",
      affectedPath,
    ],
    {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    },
  );
  return JSON.parse(raw);
}

function runStep({ step, repoRoot, baseEnv, logDir, useIsolated, retry }) {
  if (step.skipReason) {
    return {
      id: step.id,
      gate: step.gate,
      status: "skipped",
      skipReason: step.skipReason,
      durationMs: 0,
      logPath: null,
    };
  }
  const startedAt = Date.now();
  const safeId = step.id.replace(/[^a-zA-Z0-9._-]+/gu, "_");
  const logPath = join(logDir, `${safeId}${retry ? ".retry" : ""}.log`);
  const stepCwd = step.cwd ? resolve(repoRoot, step.cwd) : repoRoot;
  const stepEnv = buildStepEnv(baseEnv, step.env);
  let command = step.command;
  let args = step.args;
  if (step.isolated && useIsolated) {
    const isolatedBin = resolve(repoRoot, "scripts/run-resource-isolated");
    command = isolatedBin;
    args = [
      ...(step.profile ? ["--profile", step.profile] : []),
      "--",
      "bash",
      "-c",
      'echo BB_CHECK_STARTED >&2; exec "$@"',
      "bb-check",
      step.command,
      ...step.args,
    ];
  }
  const child = spawnSync(command, args, {
    cwd: stepCwd,
    env: stepEnv,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const durationMs = Date.now() - startedAt;
  const output = [child.stdout || "", child.stderr || ""].join("");
  writeFileSync(logPath, output);
  const scopeRefused = Boolean(
    step.isolated && useIsolated && !output.includes("BB_CHECK_STARTED"),
  );
  const ok = child.status === 0 && !scopeRefused;
  return {
    id: step.id,
    gate: step.gate,
    status: ok ? "passed" : "failed",
    exitCode: child.status ?? 1,
    signal: child.signal,
    scopeRefused,
    cacheSummary: output.match(/Cached:\s+\d+ cached,\s+\d+ total/gu) ?? [],
    durationMs,
    logPath,
    tail: ok ? null : output.split("\n").slice(-40).join("\n").trim(),
  };
}

function postPrComment({ repo, prNumber, headSha, markdown }) {
  const prJson = execFileSync(
    "gh",
    [
      "pr",
      "view",
      String(prNumber),
      "-R",
      repo,
      "--json",
      "headRefOid,state,url",
    ],
    { encoding: "utf8" },
  );
  const pr = JSON.parse(prJson);
  if (pr.headRefOid !== headSha) {
    throw new Error(
      `Refusing to post to PR #${prNumber}: remote head (${pr.headRefOid}) does not match local HEAD (${headSha}). Push first.`,
    );
  }
  const url = execFileSync(
    "gh",
    ["pr", "comment", String(prNumber), "-R", repo, "--body-file", "-"],
    {
      input: markdown,
      encoding: "utf8",
    },
  ).trim();
  return url;
}

function main() {
  const planningStarted = Date.now();
  const opts = parseCliArgs(process.argv.slice(2));
  const repoRoot = git(["rev-parse", "--show-toplevel"], process.cwd());
  if (!existsSync(join(repoRoot, "node_modules"))) {
    throw new Error(
      `Missing node_modules in ${repoRoot}. Run pnpm install --frozen-lockfile --prefer-offline first.`,
    );
  }
  const dirtyStatus = git(["status", "--short"], repoRoot);
  const dirty = dirtyStatus.length > 0;
  if (dirty && !opts.skipDirtyCheck) {
    throw new Error(
      "Working tree has uncommitted changes. Commit first or pass --skip-dirty-check.",
    );
  }
  if (dirty && opts.postPr !== null) {
    throw new Error("Refusing --post-pr on a dirty working tree.");
  }

  const headSha = git(["rev-parse", "HEAD"], repoRoot);
  const baseSha = git(["merge-base", opts.base, "HEAD"], repoRoot);
  const changedFiles = git(
    ["diff", "--name-only", "--no-renames", baseSha, "HEAD", "--"],
    repoRoot,
  )
    .split("\n")
    .filter(Boolean);

  const env = buildStepEnv(process.env);
  const logDir = mkdtempSync(
    join(tmpdir(), `bb-local-ci-${headSha.slice(0, 8)}-`),
  );
  const queryArtifactsDir = join(logDir, "query-functions");
  const plan = computeCiPlan({
    repoRoot,
    baseSha,
    full: opts.full,
    stage: opts.stage,
    tempDir: logDir,
    env,
  });
  const depsChanged =
    execFileSync(
      process.execPath,
      ["scripts/ci-dependencies-changed.mjs", baseSha],
      { cwd: repoRoot, env, encoding: "utf8" },
    ).trim() === "true";
  const hasXvfb = commandExists("xvfb-run");
  const useIsolated =
    process.platform === "linux" &&
    existsSync(join(repoRoot, "scripts/run-resource-isolated"));

  const steps = buildCheckSteps({
    plan,
    baseRef: opts.base,
    baseSha,
    changedFiles,
    depsChanged,
    hasXvfb,
    queryArtifactsDir,
  });
  const unverifiedPlatforms = detectUnverifiedPlatforms({
    plan,
    changedFiles,
    hasXvfb,
  });

  if (opts.dryRun) {
    rmSync(logDir, { recursive: true, force: true });
    const dryPayload = {
      dryRun: true,
      headSha,
      baseRef: opts.base,
      baseSha,
      dirty,
      changedFiles,
      depsChanged,
      planReason:
        opts.stage === "fast" ? "Fast preview / " + plan.reason : plan.reason,
      steps: steps.map((step) => ({
        id: step.id,
        gate: step.gate,
        skipReason: step.skipReason ?? null,
        isolated: Boolean(step.isolated),
        command: step.command
          ? [step.command, ...(step.args ?? [])].join(" ")
          : null,
      })),
      unverifiedPlatforms,
    };
    if (opts.json) {
      process.stdout.write(`${JSON.stringify(dryPayload, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Local CI dry-run for ${headSha.slice(0, 10)} (base ${opts.base} @ ${baseSha.slice(0, 10)})\n`,
      );
      process.stdout.write(`Selection: ${plan.reason}\n`);
      for (const step of dryPayload.steps) {
        process.stdout.write(
          step.skipReason
            ? `  [skip] ${step.id} (${step.skipReason})\n`
            : `  [run${step.isolated ? " isolated" : ""}] ${step.id} (${step.gate})\n`,
        );
      }
      if (unverifiedPlatforms.length > 0) {
        process.stdout.write("Unverified platforms:\n");
        for (const gap of unverifiedPlatforms) {
          process.stdout.write(`  - ${gap}\n`);
        }
      }
    }
    return;
  }

  const startedAt = Date.now();
  const results = [];
  let failed = false;
  for (const step of steps) {
    const execute = (retry = false) =>
      runStep({
        retry,
        step,
        repoRoot,
        baseEnv: env,
        logDir,
        useIsolated,
      });
    const initial = execute();
    let result = initial;
    if (
      opts.retryFailed &&
      initial.status === "failed" &&
      !initial.scopeRefused &&
      !initial.signal &&
      initial.exitCode < 128
    ) {
      process.stderr.write("Retrying failed check " + step.id + "\n");
      const retry = execute(true);
      result = {
        ...retry,
        firstFailure: initial.tail,
        firstAttempt: {
          durationMs: initial.durationMs,
          cacheSummary: initial.cacheSummary,
          logPath: initial.logPath,
        },
        durationMs: initial.durationMs + retry.durationMs,
      };
    }
    results.push(result);
    if (!opts.json) {
      const tag =
        result.status === "passed"
          ? "PASS"
          : result.status === "skipped"
            ? "SKIP"
            : "FAIL";
      const extra =
        result.status === "skipped"
          ? ` (${result.skipReason})`
          : result.status === "failed"
            ? ` -> ${result.logPath}`
            : "";
      process.stderr.write(
        `[${tag} ${formatDuration(result.durationMs)}] ${result.id}${extra}\n`,
      );
    }
    if (result.status === "failed") {
      failed = true;
      if (result.scopeRefused || !opts.continueOnError) break;
    }
  }

  const report = {
    ok: !failed,
    headSha,
    baseRef: opts.base,
    baseSha,
    dirty,
    planReason:
      opts.stage === "fast" ? "Fast preview / " + plan.reason : plan.reason,
    planningMs: startedAt - planningStarted,
    queueMs: 0,
    durationMs: Date.now() - startedAt,
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
    results,
    unverifiedPlatforms,
    logDir: failed ? logDir : null,
    commentUrl: null,
  };

  const markdown = formatMarkdownReport(report);
  if (opts.reportFile) {
    writeFileSync(
      opts.reportFile,
      opts.reportFile.endsWith(".json")
        ? `${JSON.stringify(report, null, 2)}\n`
        : markdown,
    );
  }
  if (!failed) {
    rmSync(logDir, { recursive: true, force: true });
    if (opts.postPr !== null) {
      report.commentUrl = postPrComment({
        repo: opts.repo,
        prNumber: opts.postPr,
        headSha,
        markdown,
      });
    }
  }

  if (opts.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(markdown);
    if (report.commentUrl) {
      process.stdout.write(`Posted PR comment: ${report.commentUrl}\n`);
    }
    if (failed) {
      const firstFail = results.find((entry) => entry.status === "failed");
      if (firstFail?.tail) {
        process.stderr.write(
          `\n--- tail of ${firstFail.id} (${firstFail.logPath}) ---\n${firstFail.tail}\n`,
        );
      }
    }
  }
  if (failed) {
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    main();
  } catch (error) {
    process.stderr.write(
      `local-ci error: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  }
}
