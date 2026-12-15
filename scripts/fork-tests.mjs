import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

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

const quickChecks = [
  {
    matches: /^apps\/cli\/(?:src\/|package\.json$)/,
    directory: "apps/cli",
    files: [
      "src/__tests__/startup-graph.test.ts",
      "src/__tests__/version.test.ts",
    ],
  },
  {
    matches: /^apps\/cli\/src\/commands\/updates\./,
    directory: "apps/cli",
    files: [
      "src/commands/updates.test.ts",
      "src/__tests__/command-output/updates.test.ts",
    ],
  },
  {
    matches: /^packages\/bb-app\/src\/(?:app-update\/|launcher\.)/,
    directory: "packages/bb-app",
    files: [
      "test/app-update-launcher-controller.test.ts",
      "test/app-update-npm-revision.test.ts",
      "test/app-update-npm-shim.test.ts",
    ],
  },
  {
    matches: /^apps\/server\/src\/services\/system\/app-(?:version|update)/,
    directory: "apps/server",
    files: [
      "test/system/app-version.test.ts",
      "test/system/app-update.test.ts",
      "test/public/public-system-app-update.test.ts",
      "test/threads/restart-resume.test.ts",
    ],
  },
  {
    matches:
      /^apps\/app\/src\/components\/(?:app-update\/|settings\/(?:UpdatesSettingsSection|ReleaseNotesPanel|release-notes))/,
    directory: "apps/app",
    files: [
      "src/components/settings/UpdatesSettingsSection.test.tsx",
      "src/components/app-update/AppUpdateHost.test.tsx",
    ],
  },
];

function quickBatches(paths) {
  const batches = new Map();
  const sharedUpdate = paths.some((path) =>
    /^packages\/(?:config\/src\/(?:app-update|linux-fork)|server-contract\/src\/api\/system)\.ts$/.test(
      path,
    ),
  );
  for (const { matches, directory, files } of quickChecks) {
    if (!sharedUpdate && !paths.some((path) => matches.test(path))) continue;
    if (!batches.has(directory)) batches.set(directory, new Set());
    for (const file of files) batches.get(directory).add(file);
  }
  return Array.from(batches, ([directory, files]) => [
    `--filter=./${directory}`,
    "--",
    ...files,
  ]);
}

function runQuickChecks(base) {
  if (!base || base.startsWith("-"))
    throw new Error("Usage: fork-tests.mjs --quick <base>");
  process.env.VITEST_FS_MODULE_CACHE_PATH ??= resolve(".turbo/vitest-cache");
  const paths = [
    ["diff", "--name-only", "--no-renames", "-z", base, "--"],
    ["ls-files", "--others", "--exclude-standard", "-z"],
  ].flatMap((args) =>
    execFileSync("git", args, {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    }).split("\0"),
  );
  const batches = quickBatches(paths);
  if (!batches.length) console.log("No CLI or app update checks selected");
  for (const args of batches) {
    console.log("Quick check", ...args);
    runBatch(args);
    if (process.exitCode) return;
  }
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
  if (process.argv[2] === "--quick") runQuickChecks(process.argv[3]);
  else if (process.argv[2] === "--upgrade-check") runUpgradeChecks();
  else runTests(process.argv.slice(2));
}
