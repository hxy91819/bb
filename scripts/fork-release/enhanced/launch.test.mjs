import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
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
