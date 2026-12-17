import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { stageAgyUsage } from "./stage-usage.mjs";
import { verifyPluginInstructions } from "./smoke.mjs";

await test("enhanced installation instructions cover both bundled optional plugins", async () => {
  await verifyPluginInstructions(import.meta.dirname);
});

await test("old AGY and failed hooks preserve chat and identify both repairs", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "bb-agy-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(
    join(dir, "agy"),
    `#!/bin/sh
case "$1 $2" in
  "--version ") echo 1.5.24;;
  "models ") echo 'model Model';;
  "plugin list") echo '[]';;
  *) exit 1;;
esac
`,
    { mode: 0o755 },
  );
  const result = JSON.parse(
    execFileSync(
      process.execPath,
      [join(import.meta.dirname, "agy.mjs"), "status"],
      { env: { HOME: dir, PATH: dir }, encoding: "utf8" },
    ),
  );
  assert.equal(result.status, "ready");
  assert.match(result.statusMessage, /1.5.28/);
  assert.match(result.statusMessage, /bb-agy repair/);
});

await test("staged AGY launcher reads quotas offline from the official provider", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "bb-agy-usage-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const repo = join(import.meta.dirname, "../../..");
  const { outputs } = await stageAgyUsage(repo, dir, build);
  const staged = Object.entries(outputs).find(
    ([file]) => resolve(file) === join(dir, "usage.mjs"),
  );
  assert.equal(
    resolve(staged?.[1].entryPoint ?? ""),
    join(repo, "plugins/provider-acp/src/agy-usage.ts"),
  );
  const launcher = join(dir, "agy.mjs");
  copyFileSync(join(import.meta.dirname, "agy.mjs"), launcher);
  const binary = join(dir, "fixture agy");
  writeFileSync(
    binary,
    `#!/bin/sh
[ "$#" -eq 2 ] && [ "$1" = "--print" ] && [ "$2" = "/usage" ] || exit 1
echo "Not logged in during initialization" >&2
printf 'Models\\tDaily Limit Remaining\\t72.5%%\\t\\n'
`,
    { mode: 0o755 },
  );
  const usage = (command) =>
    JSON.parse(
      execFileSync(process.execPath, [launcher, "usage"], {
        env: { HOME: dir, AGY_BIN: command, PATH: dir },
        encoding: "utf8",
      }),
    ).usage;
  assert.deepEqual(usage(binary).windows, [
    { label: "Models: Daily limit", usedPercent: 27.5, resetsAt: null },
  ]);
  assert.equal(usage(join(dir, "missing")).status, "not_installed");
});
