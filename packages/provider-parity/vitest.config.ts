import { defineWorkspaceTestConfig } from "../../vitest.shared.js";

const workerBudget = Number.parseInt(process.env.VITEST_MAX_WORKERS ?? "", 10);
const maxConcurrency =
  Number.isFinite(workerBudget) && workerBudget > 0
    ? Math.min(16, Math.max(2, workerBudget * 2))
    : 16;

export default defineWorkspaceTestConfig({
  test: {
    silent: "passed-only",
    name: "@bb/provider-parity",
    include: ["src/**/*.test.ts"],
    exclude: ["dist/**", "node_modules/**"],
    ...(Number.isFinite(workerBudget) && workerBudget > 0
      ? { maxWorkers: workerBudget }
      : {}),
    maxConcurrency,
  },
});
