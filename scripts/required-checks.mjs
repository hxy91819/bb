const needs = JSON.parse(process.env.NEEDS);
const outputs = needs.plan?.outputs;
if (
  !outputs?.selection ||
  !["true", "false"].includes(outputs.dependencies) ||
  !["true", "false"].includes(outputs["query-functions"])
)
  throw new Error("Incomplete CI plan");
const plan = JSON.parse(outputs.selection);
const required = {
  plan: true,
  dependencies: outputs.dependencies === "true",
  "windows-foundation": plan.foundation,
  "windows-app-smoke": plan.windowsPackaging,
  "windows-desktop-smoke": plan.windowsPackaging,
  "windows-tests": plan["windows-tests"].include.length > 0,
  "static-checks": plan.staticNeeded,
  checks: plan.buildNeeded,
  tests: plan.tests.include.length > 0,
  "render-invariants": plan.renderInvariants,
  "query-functions": outputs["query-functions"] === "true",
  "plugin-forks": plan.forks,
  "mcp-gateway-conformance": plan.mcpGateway,
  "package-smoke": plan.packaging,
  "package-smoke-macos": plan.packagingMacos,
};
for (const [job, selected] of Object.entries(required)) {
  const result = needs[job]?.result;
  if (result === "success" || (selected === false && result === "skipped"))
    continue;
  console.error(`${job}: ${result ?? "missing"}`);
  process.exitCode = 1;
}
