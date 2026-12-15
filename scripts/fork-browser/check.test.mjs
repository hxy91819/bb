import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateSidebar, validateLint, validateSmoke } from "./reports.mjs";
import { scan } from "./scan.mjs";

test("reject empty reports, skipped actions and null measurements", () => {
  for (const report of [null, {}, { passed: true, results: [] }])
    assert.throws(() => validateSidebar(report, "abc"));
  for (const log of [
    "",
    "Checking 0 browser sources",
    "Checking 7 browser sources",
  ])
    assert.throws(() => validateLint(log));
  validateLint(
    "Safari 16.4 regressions passed\nChecking 7 browser sources\nFinished in 100ms on 7 files with 1 rules",
  );
});

test("scan both bundles, allow guarded calls, block new syntax and fail on missing app", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "scan-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const app = join(root, "node_modules/bb-app/app/dist");
  const plugin = join(
    root,
    "node_modules/bb-app/server/dist/builtin-plugins/test",
  );
  mkdirSync(app, { recursive: true });
  mkdirSync(join(plugin, "dist"), { recursive: true });
  writeFileSync(
    join(plugin, "package.json"),
    JSON.stringify({ bb: { app: "./dist/app.js" } }),
  );
  writeFileSync(
    join(app, "index.js"),
    'if(typeof URL.canParse==="function")URL.canParse(url);else new URL(url);',
  );
  await assert.rejects(scan(root), /app.js/);
  writeFileSync(
    join(plugin, "dist/app.js"),
    "URL.canParse(url);AbortSignal.any([]);URL['canParse'](url);",
  );
  writeFileSync(join(app, "vendor.js"), "using example = create();");
  const result = await scan(root);
  assert.deepEqual(result.blocked.map((item) => item.feature).sort(), [
    "AbortSignal.any",
    "URL.canParse",
    "URL.canParse",
    "syntax",
  ]);
});

test("sidebar paging needs measured full and compact counts", () => {
  const paging = { compact: 0, full: 0 };
  const results = [
    "extras",
    "coexistence",
    "different-sort",
    "disabled-again",
    "explicit-full",
  ].map((id) => ({ id, paging }));
  const report = {
    passed: true,
    chromium: "145",
    runtime: { source: "abc" },
    results,
  };
  validateSidebar(report, "abc");
  for (const key of ["compact", "full"]) {
    paging[key] = null;
    assert.throws(() => validateSidebar(report, "abc"));
    paging[key] = 0;
  }
});

test("require every WebKit action even if all pages claim success", () => {
  const results = ["Meta", "Control", "usage", "mermaid", "browser"].map(
    (id) => ({
      id,
      passed: true,
      cold: true,
      errors: [],
      missing: "undefined",
    }),
  );
  results[0].labels = ["1", "2"];
  results[1].labels = ["1", "2"];
  results[1].jump = "thr_0000000001";
  results[2].usage = [{ status: 200, maxAgeMs: 300000 }];
  results[3].flowchart = true;
  results[4].external = true;
  validateSmoke({ results });
  for (const [index, key] of [
    [0, "labels"],
    [1, "jump"],
    [2, "usage"],
    [3, "flowchart"],
    [4, "external"],
  ]) {
    const missing = structuredClone(results);
    missing[index][key] = null;
    assert.throws(() => validateSmoke({ results: missing }));
  }
  assert.throws(() => validateSmoke({ results: results.slice(1) }));
});
