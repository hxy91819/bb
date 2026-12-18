#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { selectCiChecks } from "./lib/ci-checks.mjs";

function readSelection(value) {
  if (!value) {
    const env = process.env.CI_SELECTION;
    return env ? JSON.parse(env) : null;
  }
  if (value.startsWith("@")) return JSON.parse(readFileSync(value.slice(1)));
  if (value.startsWith("{")) return JSON.parse(value);
  return JSON.parse(readFileSync(value, "utf8"));
}

function emptySelection() {
  return {
    tests: { include: [] },
    "windows-tests": { include: [] },
    queryFunctions: false,
    foundation: false,
    packaging: false,
    windowsPackaging: false,
    packagingMacos: false,
    providers: false,
    mcpGateway: false,
    forks: false,
    buildNeeded: false,
    staticNeeded: false,
    appBuild: false,
    sdkBuild: false,
    renderInvariants: false,
    buildFilters: "",
    staticFilters: "",
    lightweight: false,
    reason: "Runner default selection",
  };
}

function parseChangedFiles(value) {
  if (!value) return [];
  return value
    .split(/[\n,]/u)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function runChecks(checks, { env = process.env } = {}) {
  for (const check of checks) {
    for (const command of check.commands) {
      const mergedEnv = { ...env, ...(command.env ?? {}) };
      const label = [command.command, ...command.args].join(" ");
      process.stderr.write(`[ci-check] ${check.id}: ${label}\n`);
      const result = spawnSync(command.command, command.args, {
        cwd: command.cwd ?? process.cwd(),
        env: mergedEnv,
        stdio: "inherit",
      });
      if (result.error) throw result.error;
      if (result.status !== 0) {
        process.stderr.write(
          `[ci-check] ${check.id} failed with exit ${result.status ?? "signal"}\n`,
        );
        return result.status ?? 1;
      }
    }
  }
  return 0;
}

function main() {
  const { values } = parseArgs({
    options: {
      check: { type: "string" },
      job: { type: "string" },
      selection: { type: "string" },
      "changed-files": { type: "string" },
      base: { type: "string" },
      "base-sha": { type: "string" },
      shard: { type: "string" },
      "deps-changed": { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      list: { type: "boolean", default: false },
    },
  });
  const selection = readSelection(values.selection) ?? emptySelection();
  const baseName = values.base ?? process.env.GITHUB_BASE_REF;
  const baseRef = baseName
    ? baseName.startsWith("origin/")
      ? baseName
      : `origin/${baseName}`
    : "origin/main";
  const baseSha = values["base-sha"] ?? process.env.CI_BASE_SHA ?? "";
  const repoRoot = process.env.GITHUB_WORKSPACE
    ? resolve(process.env.GITHUB_WORKSPACE)
    : process.cwd();
  const result = selectCiChecks({
    repoRoot,
    selection,
    changedFiles: parseChangedFiles(values["changed-files"]),
    baseRef,
    baseSha,
    depsChanged: values["deps-changed"],
    hasXvfb: true,
    mode: "actions",
    actionJob: values.job,
    shard: values.shard,
    force: values.force,
  });
  let checks = result.checks;
  if (values.check) {
    const wanted = new Set(values.check.split(",").map((id) => id.trim()));
    checks = checks.filter((check) => wanted.has(check.id));
  }
  if (values.list) {
    for (const check of checks) process.stdout.write(`${check.id}\n`);
    return;
  }
  if (checks.length === 0) {
    throw new Error(
      `No CI check matched ${values.check ?? values.job ?? "the requested scope"}`,
    );
  }
  process.exitCode = runChecks(checks);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    main();
  } catch (error) {
    process.stderr.write(
      `ci-check-runner error: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  }
}
