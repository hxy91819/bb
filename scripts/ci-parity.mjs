#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import {
  REQUIRED_ACTIONS_JOBS,
  buildCheckDefinitions,
} from "./lib/ci-checks.mjs";

const WORKFLOW_DIR = ".github/workflows";

function workflowFiles(repoRoot) {
  return readdirSync(join(repoRoot, WORKFLOW_DIR))
    .filter((name) => name.endsWith(".yml"))
    .map((name) => join(repoRoot, WORKFLOW_DIR, name));
}

function normalizeRunnerId(id) {
  return id
    .replace(/\$\{\{\s*matrix\.shard\s*\}\}/gu, "*")
    .replace(/\$\{\{\s*matrix\.[^}]+\}\}/gu, "*")
    .replace(/^["']|["']$/gu, "");
}

function runnerInvocations(text) {
  const ids = [];
  const pattern =
    /ci-check-runner\.mjs\s+--check\s+("[^"]+"|'[^']+'|[^\s\\]+)/gu;
  for (const match of text.matchAll(pattern)) {
    ids.push(normalizeRunnerId(match[1]));
  }
  return ids;
}

function jobNames(text) {
  const names = new Set();
  for (const line of text.split("\n")) {
    const match = /^ {2}([A-Za-z0-9_-]+):\s*$/u.exec(line);
    if (match) names.add(match[1]);
  }
  return names;
}

function jobBlock(text, job) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line === `  ${job}:`);
  if (start === -1) return null;
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^ {2}[A-Za-z0-9_-]+:\s*$/u.test(lines[index])) {
      end = index;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}

export function parityBypasses(text) {
  const errors = [];
  const lines = text.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    if (!lines[index].includes("ci-check-runner.mjs")) continue;
    if (/\|\|\s*(?:true|:)/u.test(lines[index])) {
      errors.push(`line ${index + 1}: runner failure is ignored with || true`);
    }
    for (let above = index; above >= 0; above -= 1) {
      if (/^\s+-\s+/u.test(lines[above])) {
        const step = lines.slice(above, index + 1).join("\n");
        if (/continue-on-error:\s*true/u.test(step)) {
          errors.push(`line ${index + 1}: step ignores runner failure`);
        }
        break;
      }
    }
  }
  return errors;
}

function requiredNeeds(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => /^ {2}required:\s*$/u.test(line));
  if (start === -1) return null;
  const needs = [];
  let collecting = false;
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^ {2}[A-Za-z0-9_-]+:\s*$/u.test(line)) break;
    if (/^\s+needs:\s*$/u.test(line)) {
      collecting = true;
      continue;
    }
    if (!collecting) continue;
    const item = /^\s{6,}([A-Za-z0-9_-]+),?\s*$/u.exec(line);
    if (item) {
      needs.push(item[1]);
      continue;
    }
    if (/^\s+[A-Za-z0-9_-]+:\s/u.test(line) && !item) break;
  }
  return needs;
}

function definitionIdsMatching(definitions, normalized) {
  if (!normalized.includes("*")) {
    return definitions.filter((entry) => entry.id === normalized);
  }
  const prefix = normalized.slice(0, normalized.indexOf("*"));
  return definitions.filter((entry) => entry.id.startsWith(prefix));
}

export function verifyParity({
  repoRoot = process.cwd(),
  definitions = buildCheckDefinitions({ repoRoot }),
  workflowText = new Map(),
} = {}) {
  const errors = [];
  const texts = new Map();
  for (const path of workflowFiles(repoRoot)) {
    const name = relative(repoRoot, path).replaceAll("\\", "/");
    texts.set(name, workflowText.get(name) ?? readFileSync(path, "utf8"));
  }
  const invocationsByWorkflow = new Map();
  for (const [name, text] of texts) {
    invocationsByWorkflow.set(name, new Set(runnerInvocations(text)));
  }

  for (const check of definitions) {
    const actions = check.actions;
    if (!actions) {
      errors.push(`${check.id}: no Actions location is defined`);
      continue;
    }
    const text = texts.get(actions.workflow);
    if (!text) {
      errors.push(`${check.id}: workflow ${actions.workflow} is missing`);
      continue;
    }
    const jobs = jobNames(text);
    if (!jobs.has(actions.job)) {
      errors.push(
        `${check.id}: job ${actions.job} is missing from ${actions.workflow}`,
      );
    }
    if (check.actionsOnly) continue;
    const invocations = new Set(
      runnerInvocations(jobBlock(text, actions.job) ?? ""),
    );
    const normalized = check.id.includes(":")
      ? `${check.id.slice(0, check.id.indexOf(":"))}:*`
      : check.id;
    const exact = invocations.has(check.id);
    const grouped = [...invocations].some((entry) => {
      if (!entry.includes("*")) return false;
      const prefix = entry.slice(0, entry.indexOf("*"));
      return check.id.startsWith(prefix);
    });
    const coveredByGroup = [...invocations].some((entry) =>
      entry.startsWith(`${check.id}:`),
    );
    if (!exact && !grouped && !coveredByGroup) {
      errors.push(
        `${check.id}: ${actions.workflow} job ${actions.job} does not run it through ci-check-runner (expected --check ${normalized})`,
      );
    }
    for (const bypass of parityBypasses(jobBlock(text, actions.job) ?? "")) {
      errors.push(`${check.id}: ${actions.workflow} ${bypass}`);
    }
  }

  const known = new Set(definitions.map((entry) => entry.id));
  const prefixes = new Set(
    definitions
      .filter((entry) => entry.id.includes(":"))
      .map((entry) => `${entry.id.slice(0, entry.id.indexOf(":"))}:*`),
  );
  for (const [workflow, ids] of invocationsByWorkflow) {
    for (const id of ids) {
      if (known.has(id)) continue;
      if (id.endsWith(":*") && prefixes.has(id)) continue;
      if (definitionIdsMatching(definitions, id).length > 0) continue;
      errors.push(`${workflow}: ci-check-runner runs unknown check ${id}`);
    }
  }

  const ci = texts.get(".github/workflows/ci.yml");
  if (!ci) {
    errors.push(".github/workflows/ci.yml is missing");
  } else {
    const needs = requiredNeeds(ci);
    if (needs === null) {
      errors.push("ci.yml: required aggregation job is missing");
    } else {
      for (const job of REQUIRED_ACTIONS_JOBS) {
        if (!needs.includes(job)) {
          errors.push(
            `ci.yml: required job no longer aggregates ${job} (weakens the gate)`,
          );
        }
      }
      for (const job of needs) {
        if (!jobNames(ci).has(job)) {
          errors.push(
            `ci.yml: required aggregation references missing job ${job}`,
          );
        }
      }
    }
    if (!/name:\s*Required PR checks/u.test(ci)) {
      errors.push("ci.yml: Required PR checks aggregation name changed");
    }
  }

  for (const [name, text] of texts) {
    if (!text.includes("ci-check-runner.mjs")) continue;
    const runnerPath = join(repoRoot, "scripts/ci-check-runner.mjs");
    if (!existsSync(runnerPath)) {
      errors.push(`${name}: scripts/ci-check-runner.mjs is missing`);
    }
  }

  return { ok: errors.length === 0, errors, workflows: [...texts.keys()] };
}

function main() {
  const { values } = parseArgs({
    options: {
      verify: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      repo: { type: "string" },
    },
  });
  const repoRoot = resolve(values.repo ?? process.cwd());
  const result = verifyParity({ repoRoot });
  if (values.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else if (result.ok) {
    process.stdout.write(
      `Local CI / Actions parity verified across ${result.workflows.length} workflows.\n`,
    );
  } else {
    for (const error of result.errors) process.stderr.write(`- ${error}\n`);
  }
  if (!values.verify) {
    return;
  }
  process.exitCode = result.ok ? 0 : 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    main();
  } catch (error) {
    process.stderr.write(
      `ci-parity error: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  }
}
