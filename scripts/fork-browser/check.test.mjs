import assert from "node:assert/strict";
import { test } from "node:test";
import { validateSidebar, validateLint, validateSmoke } from "./reports.mjs";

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
  results[0].labels = Array.from("123456789");
  results[1].labels = Array.from("123456789");
  results[1].jump = "thr_0000000001";
  results[2].usage = [{ status: 200, maxAgeMs: 300000 }];
  results[3].flowchart = true;
  results[3].link = "https://example.org/";
  results[4].external = true;
  validateSmoke({ results });
  for (const [index, key] of [
    [0, "labels"],
    [1, "jump"],
    [2, "usage"],
    [3, "flowchart"],
    [3, "link"],
    [4, "external"],
  ]) {
    const missing = structuredClone(results);
    missing[index][key] = null;
    assert.throws(() => validateSmoke({ results: missing }));
  }
  assert.throws(() => validateSmoke({ results: results.slice(1) }));
  results[0].labels.pop();
  assert.throws(() => validateSmoke({ results }));
});
