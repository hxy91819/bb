import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { compare } from "./contract.mjs";
import { verdict } from "./report.mjs";

const original = `
export interface PluginHooks { recheck(): void; }
export interface SendInput { text:string; }
export type EventKind = "open" | "close";
export type Setup = (api:BbPluginApi)=>void;
export interface Preview<T> { experimental_value?: T; experimental_tab(key: string): string; experimental_tab(key: number): number; }
export type Box<T> = { value: T };
export declare class Token { private secret: string }
export interface BbPluginApi { experimental_hooks:PluginHooks; experimental_newMethod():string; maybe?: string; readonly storage: { read(key: string): string } }
export declare function experimental_threadDisplayTitle(): string;
`;
function probe(
  t,
  changed,
  runtime = "export class Token {} export function experimental_threadDisplayTitle() {}",
) {
  const root = mkdtempSync(join(tmpdir(), "compat-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function pack(side, types, js) {
    const dir = join(root, side, "node_modules/@get-bb/plugin-sdk");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({
        name: "@get-bb/plugin-sdk",
        version: "0.6.255",
        type: "module",
        exports: { ".": { types: "./index.d.ts", import: "./index.js" } },
      }),
    );
    writeFileSync(join(dir, "index.d.ts"), types);
    writeFileSync(join(dir, "index.js"), js);
    return join(root, side);
  }
  return compare(
    pack(
      "base",
      original,
      "export class Token {} export function experimental_threadDisplayTitle() {}",
    ),
    pack("next", changed, runtime),
  );
}

await test("stable storage rename breaks unchanged consumers even with equal versions", (t) => {
  const evidence = probe(t, original.replace("storage", "storageProbe"));
  assert.equal(verdict(evidence), "break");
  assert.ok(
    evidence.some(
      (row) => row.symbol === "BbPluginApi.storage" && row.result === "break",
    ),
  );
});

await test("an independent public type is an addition", (t) => {
  const rows = probe(t, original + "export type ProbeLabel = string;");
  assert.equal(rows.find((r) => r.symbol === "ProbeLabel")?.result, "addition");
  assert.ok(rows.every((r) => ["pass", "addition"].includes(r.result)));
});

await test("renaming a preview produces separate experimental evidence", (t) => {
  const rows = probe(
    t,
    original.replace("experimental_threadDisplayTitle", "experimental_probe"),
    "export class Token {} export function experimental_probe() {}",
  );
  assert.equal(
    rows.find((r) => r.symbol === "experimental_threadDisplayTitle")?.result,
    "experimental",
  );
  assert.ok(rows.every((r) => ["pass", "experimental"].includes(r.result)));
});

await test("a missing runtime re-export cannot hide behind a declaration", (t) => {
  const rows = probe(t, original + "export declare function run(): void;", "");
  assert.ok(
    rows.some((r) => r.symbol === "run" && r.result === "inconclusive"),
  );
});

await test("unresolved declarations invalidate evidence", (t) => {
  assert.throws(
    () => probe(t, original + "export type Foo = Missing;"),
    /Missing/,
  );
});

await test("unchanged generic and branded exports compare across distinct installs", (t) => {
  const rows = probe(t, original);
  assert.ok(rows.every((row) => row.result === "pass"));
});

await test("old optional reads and closed event tables remain valid", (t) => {
  const rows = probe(
    t,
    original
      .replace("maybe?: string;", "")
      .replace('"open" | "close"', '"open" | "close" | "new"'),
  );
  assert.ok(
    rows.some((r) => r.symbol === "BbPluginApi.maybe" && r.result === "break"),
  );
  assert.ok(
    rows.some((r) => r.symbol === "EventKind" && r.result === "review"),
  );
});

await test("narrowing a nested method input rejects old callers", (t) => {
  const rows = probe(
    t,
    original.replace("read(key: string)", 'read(key: "only")'),
  );
  assert.ok(
    rows.some(
      (r) => r.symbol === "BbPluginApi.storage.read" && r.result === "break",
    ),
  );
});

await test("an extra preview registration on a host builder is experimental through callbacks", (t) => {
  const rows = probe(
    t,
    original.replace("maybe?:", "experimental_new(): void; maybe?:"),
  );
  assert.ok(
    rows.some(
      (r) =>
        r.symbol === "BbPluginApi.experimental_new" &&
        r.result === "experimental",
    ),
  );
  assert.ok(rows.every((r) => ["experimental", "pass"].includes(r.result)));
});

await test("an extra required argument breaks the old call", (t) => {
  const rows = probe(
    t,
    original.replace(
      "read(key: string): string",
      "read(key: string, count: number): string",
    ),
  );
  assert.ok(
    rows.some(
      (r) =>
        r.symbol === "BbPluginApi.storage.read" &&
        r.kind === "parameter" &&
        r.result === "break",
    ),
  );
});
await test("a weaker return breaks the old call", (t) => {
  const rows = probe(
    t,
    original.replace(
      "read(key: string): string",
      "read(key: string): string | null",
    ),
  );
  assert.ok(
    rows.some(
      (r) =>
        r.symbol === "BbPluginApi.storage.read" &&
        r.kind === "return" &&
        r.result === "break",
    ),
  );
});
await test("changed preview signatures stay visible without invalidating the parent", (t) => {
  const rows = probe(
    t,
    original
      .replace("experimental_hooks:PluginHooks", "experimental_hooks?:string")
      .replace(
        "experimental_newMethod():string",
        "experimental_newMethod():number",
      ),
  );
  for (const name of ["experimental_hooks", "experimental_newMethod"]) {
    assert.ok(
      rows.some(
        (r) =>
          r.symbol === "BbPluginApi." + name && r.result === "experimental",
      ),
    );
  }
  assert.equal(verdict(rows), "pass");
});

await test("existing inputs include every previous union variant and object shape", (t) => {
  const rows = probe(
    t,
    original
      .replace(' | "close"', "")
      .replace("text:string;", "text:string; count:number;"),
  );
  for (const name of ["EventKind", "SendInput"])
    assert.ok(rows.some((r) => r.symbol === name && r.result === "review"));
});
await test("hook methods inherit their baseline experimental designation", (t) => {
  const rows = probe(t, original.replace("recheck(): void;", ""));
  assert.ok(
    rows.some(
      (r) => r.symbol === "PluginHooks.recheck" && r.result === "experimental",
    ),
  );
  assert.equal(verdict(rows), "pass");
});
await test("unchanged generic members and overloads produce no preview differences", (t) => {
  const differences = probe(t, original).filter((r) => r.result !== "pass");
  assert.deepEqual(differences, []);
});
await test("a changed preview overload is reported without breaking the parent", (t) => {
  const rows = probe(
    t,
    original.replace(
      "experimental_tab(key: number): number;",
      "experimental_tab(key: boolean): boolean;",
    ),
  );
  assert.ok(
    rows.some(
      (r) =>
        r.symbol === "Preview.experimental_tab" && r.result === "experimental",
    ),
  );
  assert.equal(verdict(rows), "pass");
});
