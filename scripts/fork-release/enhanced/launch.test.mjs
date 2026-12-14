import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";

test("old AGY and failed hooks preserve chat and identify both repairs", (t) => {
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

test("a repaired AGY installation recovers without a system Bun or another login", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "bb-agy-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(
    join(dir, "agy"),
    `#!/bin/sh
case "$1 $2" in
  "--version ") echo 1.5.30;;
  "models ") echo 'model Model';;
  "plugin list")
    if [ -f "$HOME/schedule-hook.ts" ]; then
      printf '[{"name":"agy-acp-steer","enabled":true,"path":"%s","hooks":["agy-acp-steer"]}]' "$HOME"
    else
      echo '[]'
    fi;;
  "plugin install")
    [ -f "$HOME/fixed" ] || exit 1
    : > "$HOME/steer-hook.ts"
    : > "$HOME/schedule-hook.ts";;
  *) exit 1;;
esac
`,
    { mode: 0o755 },
  );
  const invoke = (action) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [join(import.meta.dirname, "agy.mjs"), action],
        { env: { HOME: dir, PATH: dir }, encoding: "utf8" },
      ),
    );
  assert.match(invoke("status").statusMessage, /bb-agy repair/);
  writeFileSync(join(dir, "fixed"), "");
  assert.equal(invoke("repair").statusMessage, null);
  assert.deepEqual(invoke("status"), {
    status: "ready",
    installedVersion: "1.5.30",
    statusMessage: null,
  });
});
