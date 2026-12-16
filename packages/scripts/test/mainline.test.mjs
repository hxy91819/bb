import { spawnSync } from "node:child_process";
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
for (const actor of ["first-time", "owner", "dependabot[bot]"]) {
  it(`requires selected PR checks for ${actor}`, () => {
    expect(ci.on.pull_request).toBeNull();
    const gate = ci.jobs.required;
    expect(gate.if).toBe("always()");
    for (const job of gate.needs) {
      expect(ci.jobs[job].if ?? "").not.toMatch(
        /github|actor|author_association/i,
      );
    }
    const needs = Object.fromEntries(
      gate.needs.map((job) => [job, { result: "success" }]),
    );
    needs.plan.outputs = {
      dependencies: "false",
      "query-functions": "false",
      selection: JSON.stringify({
        staticNeeded: true,
        buildNeeded: true,
        tests: { include: [{}] },
        "windows-tests": { include: [] },
        forks: true,
      }),
    };
    needs.dependencies.result = "skipped";
    const run = () =>
      spawnSync("bash", ["-ec", gate.steps.at(-1).run], {
        cwd: new URL("../../..", import.meta.url),
        env: {
          ...process.env,
          GITHUB_ACTOR: actor,
          NEEDS: JSON.stringify(needs),
        },
      }).status;
    expect(run()).toBe(0);
    const outputs = needs.plan.outputs;
    delete needs.plan.outputs;
    expect(run()).toBe(1);
    needs.plan.outputs = outputs;
    for (const job of ["static-checks", "checks", "tests", "plugin-forks"]) {
      for (const result of ["failure", "skipped", "cancelled"]) {
        needs[job] = { result };
        expect(run()).toBe(1);
      }
      delete needs[job];
      expect(run()).toBe(1);
      needs[job] = { result: "success" };
    }
  });
}
it("does not publish packages on a push to main", () => {
  expect(workflow("fork-release").on.push).toEqual({ tags: ["fork-v*"] });
  expect(workflow("bb-box").jobs.publish.if).toBe(
    "${{ github.ref == 'refs/heads/main' && github.event_name == 'workflow_dispatch' }}",
  );
});
