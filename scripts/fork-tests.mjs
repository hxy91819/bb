import { execFileSync, spawnSync } from "node:child_process";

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

if (import.meta.main) {
  const filters = process.argv.slice(2);
  delete process.env.BB_CI_TEST_SHARD;
  const { tasks } = JSON.parse(
    execFileSync("pnpm", [...turbo, ...filters, "--dry=json"], {
      encoding: "utf8",
      maxBuffer: 128 * 1024 * 1024,
    }),
  );
  for (const batch of testBatches(tasks, filters)) {
    console.log("Testing", ...batch.filters, batch.shard);
    const result = spawnSync("pnpm", [...turbo, ...batch.filters], {
      stdio: "inherit",
      env: batch.shard
        ? { ...process.env, BB_CI_TEST_SHARD: batch.shard }
        : process.env,
    });
    if (result.error) throw result.error;
    if (result.signal)
      throw new Error("Test run terminated by " + result.signal);
    if (result.status !== 0) process.exitCode = result.status;
  }
}
