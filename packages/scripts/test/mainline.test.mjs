import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { expect, it } from "vitest";

const workflow = (name) =>
  parse(
    readFileSync(
      new URL(`../../../.github/workflows/${name}.yml`, import.meta.url),
      "utf8",
    ),
  );
const ci = workflow("ci");
const cwd = new URL("../../..", import.meta.url);
const gate = ci.jobs.required;
const selection = execFileSync(
  process.execPath,
  ["scripts/plan-ci.mjs", "--full"],
  { cwd, encoding: "utf8" },
);
function fullChecks() {
  const needs = Object.fromEntries(
    gate.needs.map((job) => [job, { result: "success" }]),
  );
  needs.plan.outputs = {
    dependencies: "true",
    "query-functions": "true",
    selection,
  };
  return needs;
}
function run(needs, actor = "first-time") {
  expect(gate.steps.at(-1).run).toBe("node scripts/required-checks.mjs");
  return spawnSync(process.execPath, ["scripts/required-checks.mjs"], {
    cwd,
    env: { ...process.env, GITHUB_ACTOR: actor, NEEDS: JSON.stringify(needs) },
  }).status;
}

it("runs required workflows for every pull request", () => {
  for (const name of ["ci", "bb-box", "version-lockstep", "safari-compat"]) {
    expect(workflow(name).on.pull_request).toBeNull();
  }
  expect(gate.if).toBe("always()");
  for (const job of gate.needs)
    expect(ci.jobs[job].if ?? "").not.toMatch(
      /github|actor|author_association/i,
    );
});

for (const actor of ["first-time", "owner", "dependabot[bot]"]) {
  it(`requires selected PR checks for ${actor}`, () => {
    const needs = fullChecks();
    expect(run(needs, actor)).toBe(0);
    needs.dependencies.result = "skipped";
    expect(run(needs, actor)).toBe(1);
    needs.plan.outputs.dependencies = "false";
    expect(run(needs, actor)).toBe(0);
    delete needs.plan.outputs;
    expect(run(needs, actor)).toBe(1);
  });
}
for (const job of gate.needs) {
  it(`blocks unsuccessful or missing ${job}`, () => {
    const needs = fullChecks();
    for (const result of ["failure", "skipped", "cancelled"]) {
      needs[job].result = result;
      expect(run(needs)).toBe(1);
    }
    delete needs[job];
    expect(run(needs)).toBe(1);
  });
}
it("does not publish packages on a push to main", () => {
  expect(Object.keys(workflow("fork-release").on)).toEqual([
    "workflow_dispatch",
  ]);
  expect(workflow("bb-box").jobs.publish.if).toBe(
    "${{ github.ref == 'refs/heads/main' && github.event_name == 'workflow_dispatch' }}",
  );
});
