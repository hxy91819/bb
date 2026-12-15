import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const turbo = [
  "exec",
  "turbo",
  "run",
  "test",
  "--concurrency=1",
  "--continue",
  "--output-logs=errors-only",
];

export function testBatches(tasks, filters) {
  const sharded = [
    ["@bb/server", 12],
    ["@bb/app", 8],
  ].filter(([pkg]) => tasks.some(({ taskId }) => taskId === pkg + "#test"));
  const batches = [];
  if (
    !sharded.length ||
    tasks.some(
      ({ task, package: pkg }) =>
        task === "test" && !sharded.some(([name]) => name === pkg),
    )
  ) {
    batches.push({
      filters: [...filters, ...sharded.map(([pkg]) => "--filter=!" + pkg)],
      shard: "",
    });
  }
  for (const [pkg, count] of sharded) {
    for (let index = 1; index <= count; index++) {
      batches.push({
        filters: ["--filter=" + pkg],
        shard: index + "/" + count,
      });
    }
  }
  return batches;
}

const upgradeFiles = {
  "packages/scripts": [
    "test/provider-literal-ratchet.test.mjs",
    "test/ci-performance.test.mjs",
  ],
  "packages/server-contract": ["test/contract.test.ts"],
  "plugins/bb-harness": ["src/sdk-catalog.test.ts"],
  "plugins/thread-list": ["app/list/useSidebarThreadReveal.test.tsx"],
  "packages/db": ["test/migrate.test.ts"],
  "packages/provider-bridge-acp": ["src/bridge/bridge.test.ts"],
  "apps/server": [
    "test/providers/bb-harness-sub-threads.test.ts",
    "test/services/plugins/plugin-install.test.ts",
  ],
  "apps/app": [
    "src/components/plugin/PluginPanelRightPanelHost.contract.test.tsx",
    "src/components/promptbox/input-typography.test.tsx",
    "src/components/sidebar/PluginThreadList.hidden.test.tsx",
    "src/components/sidebar/PluginThreadList.row-isolation.test.tsx",
    "src/components/thread/ThreadRequests.test.tsx",
    "src/lib/plugin-bound-sdk.test.ts",
    "src/views/thread-detail/ThreadCommandHandlers.test.tsx",
    "src/views/thread-detail/ThreadDetailHeader.test.tsx",
    "src/views/thread-detail/ThreadScreen.surface-contract.test.tsx",
  ],
};

function runBatch(args, shard = "") {
  const result = spawnSync("pnpm", [...turbo, ...args], {
    stdio: "inherit",
    env: shard ? { ...process.env, BB_CI_TEST_SHARD: shard } : process.env,
  });
  if (result.error) throw result.error;
  if (result.signal) throw new Error("Test run terminated by " + result.signal);
  if (result.status !== 0) process.exitCode = result.status;
}

function runUpgradeChecks() {
  for (const [directory, candidates] of Object.entries(upgradeFiles)) {
    const files = candidates.filter((file) => {
      if (existsSync(`${directory}/${file}`)) return true;
      console.warn(`Upgrade check moved or removed: ${directory}/${file}`);
      return false;
    });
    if (files.length === 0) continue;
    const args = [`--filter=./${directory}`, "--", ...files];
    if (directory === "packages/provider-bridge-acp")
      args.push("--testNamePattern=steer|resume");
    if (directory === "apps/server")
      args.push(
        "--testNamePattern=an idle parent is told|keeps the content hash of a large nested plugin folder",
      );
    console.log("Upgrade check", ...args);
    runBatch(args);
  }
}

function runTests(filters) {
  const { tasks } = JSON.parse(
    execFileSync("pnpm", [...turbo, ...filters, "--dry=json"], {
      encoding: "utf8",
      maxBuffer: 128 * 1024 * 1024,
    }),
  );
  for (const batch of testBatches(tasks, filters)) {
    console.log("Testing", ...batch.filters, batch.shard);
    runBatch(batch.filters, batch.shard);
  }
}

if (import.meta.main) {
  process.umask(0o022);
  delete process.env.BB_CI_TEST_SHARD;
  if (process.argv[2] === "--upgrade-check") runUpgradeChecks();
  else runTests(process.argv.slice(2));
}
