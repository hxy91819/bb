import assert from "node:assert/strict";

export function validateLint(log) {
  const count = /Checking (\d+) browser sources/.exec(log)?.[1];
  assert(Number(count) > 0, "Missing source count");
  assert.match(log, /Safari 16\.4 regressions passed/);
  assert(
    Number(/Finished .*? on (\d+) files with/.exec(log)?.[1]) > 0,
    "Incomplete lint",
  );
}

export function validateSidebar(report, source) {
  assert.equal(report?.passed, true);
  assert.equal(report.runtime?.source, source);
  assert(report.chromium);
  assert.deepEqual(
    report.results.map((row) => row.id),
    [
      "extras",
      "coexistence",
      "different-sort",
      "disabled-again",
      "explicit-full",
    ],
  );
  const paging = report.results[1].paging;
  assert(Number.isSafeInteger(paging?.compact) && paging.compact >= 0);
  assert.equal(paging.full, 0);
}

export function validateSmoke(report) {
  assert.deepEqual(
    report.results.map((row) => row.id),
    ["Meta", "Control", "usage", "mermaid", "browser"],
  );
  for (const row of report.results) {
    assert.equal(row.cold, true);
    assert.deepEqual(row.errors, []);
    assert.equal(row.passed, true, row.failure);
  }
  const [meta, control, usage, mermaid, browser] = report.results;
  for (const { labels } of [meta, control])
    assert.deepEqual(
      labels.map((label) => label.trim().at(-1)),
      Array.from("123456789"),
    );
  assert(control.jump);
  for (const row of [usage, mermaid, browser])
    assert.equal(row.missing, "undefined");
  assert(usage.usage.some((r) => r.status === 200 && r.maxAgeMs === 300000));
  assert.equal(mermaid.flowchart, true);
  assert.equal(mermaid.link, "https://example.org/");
  assert.equal(browser.external, true);
}
