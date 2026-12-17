import assert from "node:assert/strict";
import test from "node:test";
import { verdict, failure } from "./report.mjs";
await test("an incomplete or ambiguous run never passes", () => {
  for (const result of [
    "inconclusive",
    "timeout",
    "skipped",
    "review",
    undefined,
  ])
    assert.equal(verdict([{ result }]), "inconclusive");
  assert.equal(verdict([]), "inconclusive");
  assert.equal(
    verdict([
      { result: "pass" },
      { result: "experimental" },
      { result: "addition" },
    ]),
    "pass",
  );
  assert.equal(verdict([{ result: "break" }]), "break");
});

await test("only stable mismatches with a successful reference scenario count as regressions", () => {
  const reference = [
    { name: "reload", phase: "baseline-host", result: "pass" },
  ];
  const mismatch = { name: "reload", phase: "rebuilt" };
  assert.equal(failure(reference, mismatch, "ERR_ASSERTION"), "break");
  assert.equal(failure([], mismatch, "ERR_ASSERTION"), "inconclusive");
  assert.equal(failure(reference, mismatch, "ETIMEDOUT"), "inconclusive");
  assert.equal(
    failure(
      reference,
      { ...mismatch, name: "official retry" },
      "ERR_ASSERTION",
    ),
    "inconclusive",
  );
});
await test("upgrade attribution needs a successful baseline restart", () => {
  const row = { name: "stable RPC", phase: "upgrade" };
  const seed = { ...row, phase: "baseline-host", result: "pass" };
  assert.equal(failure([seed], row, "ERR_ASSERTION"), "inconclusive");
  assert.equal(
    failure([{ ...seed, phase: "baseline-restart" }], row, "ERR_ASSERTION"),
    "break",
  );
});
await test("unfinished runs preserve a proven break but cannot pass", () => {
  assert.equal(verdict([{ result: "pass" }], false), "inconclusive");
  assert.equal(
    verdict([{ result: "break" }, { result: "inconclusive" }], false),
    "break",
  );
});
