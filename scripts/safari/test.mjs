import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  readFileSync,
  copyFileSync,
  symlinkSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = mkdtempSync(join(tmpdir(), "safari-"));
const write = (file, source) => writeFileSync(join(root, file), source);
const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
);
const run = (script = "lint.mjs") =>
  spawnSync(process.execPath, [resolve(import.meta.dirname, script)], {
    cwd: root,
    env,
    encoding: "utf8",
  });
try {
  mkdirSync(join(root, "plugins/demo"), { recursive: true });
  write(
    "plugins/demo/package.json",
    JSON.stringify({ bb: { app: "./app.tsx", server: "./server.ts" } }),
  );
  write(
    "plugins/demo/app.tsx",
    'import type { Server } from "./server"; import "./sidebarThreadShortcuts"; import "@/BrowserTabDeck";',
  );
  const bad =
    'URL.canParse(raw); el.checkVisibility(); process.getBuiltinModule("fs");';
  write("plugins/demo/server.ts", bad);
  write("plugins/demo/app.test.ts", bad);
  write(
    "plugins/demo/sidebarThreadShortcuts.ts",
    "row.checkVisibility({visibilityProperty:true})",
  );
  write("plugins/demo/BrowserTabDeck.tsx", "URL.canParse(raw)");
  write(
    "plugins/demo/tsconfig.json",
    JSON.stringify({ compilerOptions: { paths: { "@/*": ["./*"] } } }),
  );
  mkdirSync(join(root, "apps/app/src"), { recursive: true });
  mkdirSync(join(root, "packages/demo/src"), { recursive: true });
  write("apps/app/src/app.ts", 'import "@bb/demo"');
  write("apps/app/src/app.test.ts", bad);
  write(
    "packages/demo/package.json",
    JSON.stringify({
      name: "@bb/demo",
      exports: {
        ".": { source: "./src/node.ts", browser: "./dist/browser.js" },
        "./browser": { source: "./src/browser.ts" },
      },
    }),
  );
  write("packages/demo/src/node.ts", bad);
  write(
    "packages/demo/src/browser.ts",
    "Promise.withResolvers();Error.isError(value);new MediaStreamTrackHandle()",
  );
  const fixture = join(root, "scripts/safari");
  mkdirSync(fixture, { recursive: true });
  for (const file of [
    "rule.mjs",
    "oxlint.json",
    "lint.mjs",
    "baseline.json",
    "../check-repo-rules.mjs",
  ]) {
    copyFileSync(join(import.meta.dirname, file), join(fixture, file));
  }
  write("scripts/repo-rules-baseline.json", "{}\n");
  execFileSync("git", ["init", "-q"], { cwd: root, env });
  execFileSync("git", ["add", "-f", "."], { cwd: root, env });
  const red = run();
  assert.equal(red.status, 1, red.stderr);
  for (const api of [
    "Element.checkVisibility",
    "URL.canParse",
    "Promise.withResolvers",
    "Error.isError",
    "MediaStreamTrackHandle",
  ])
    assert.ok(
      (red.stdout + red.stderr).includes(api + " is unavailable"),
      red.stdout + red.stderr,
    );
  write(
    "plugins/demo/sidebarThreadShortcuts.ts",
    'typeof row.checkVisibility === "function" ? row.checkVisibility() : row.getClientRects().length',
  );
  write(
    "plugins/demo/BrowserTabDeck.tsx",
    '"canParse" in URL ? URL.canParse(raw) : fallback(raw)',
  );
  write(
    "plugins/demo/app.tsx",
    readFileSync(join(root, "plugins/demo/app.tsx"), "utf8") +
      'function test(){if(typeof Highlight==="undefined")return;new Highlight();const root=el.shadowRoot;const sheet=new CSSStyleSheet();root.adoptedStyleSheets=[sheet];root.adoptedStyleSheets=[];if(typeof document.startViewTransition==="function")document.startViewTransition(()=>{});return <Custom popover="auto" />;}',
  );
  write(
    "packages/demo/src/browser.ts",
    "Promise.resolve(); URL.canParse?.(raw) ?? fallback(raw)",
  );
  const green = run();
  assert.equal(green.status, 0, green.stdout + green.stderr);
  const staged = run("staged.mjs");
  assert.equal(staged.status, 1, staged.stdout + staged.stderr);
  assert.match(staged.stdout + staged.stderr, /URL\.canParse is unavailable/);

  write(
    ".oxlintrc.json",
    JSON.stringify({ rules: { "no-debugger": "error" } }),
  );
  const git = (...args) => execFileSync("git", args, { cwd: root, env });
  git("add", ".");
  git(
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.org",
    "-c",
    "commit.gpgsign=false",
    "-c",
    "core.hooksPath=disabled",
    "commit",
    "-qm",
    "base",
  );
  const path = "plugins/demo/partial file.ts";
  const valid = "export const value = 1;\n";
  for (const [source, expected] of [
    ["export const value=1", /partial file\.ts/],
    ["debugger;\n", /no-debugger/],
    ['export const size = "text-[13px]";\n', /no-arbitrary-text-size/],
  ]) {
    write(path, source);
    git("add", path);
    write(path, valid);
    const rejected = run("staged.mjs");
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stdout + rejected.stderr, expected);
    assert.equal(git("show", `:${path}`).toString(), source);
  }
  git("add", path);
  write(path, "debugger;");
  write("scripts/safari/baseline.json", "unstaged invalid JSON");
  write("scripts/check-repo-rules.mjs", "process.exit(1)");
  const accepted = run("staged.mjs");
  assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
  assert.equal(readFileSync(join(root, path), "utf8"), "debugger;");
  assert.equal(git("show", `:${path}`).toString(), valid);
  write("plugins/demo/app.tsx", 'if (!("canParse" in URL)) URL.canParse(raw);');
  assert.equal(run().status, 1);
  write("plugins/demo/app.tsx", "fallback(raw) ?? URL.canParse?.(raw)");
  assert.equal(run().status, 1);
  write(
    "plugins/demo/app.tsx",
    [
      "const sharedSheet = new CSSStyleSheet();",
      "function mount(root, roots, el) {",
      "  root.adoptedStyleSheets = [sharedSheet];",
      "  root.adoptedStyleSheets.push(sharedSheet);",
      "  const loopSheet = new CSSStyleSheet();",
      "  for (const r of roots) { r.adoptedStyleSheets = [loopSheet]; }",
      "  document.startViewTransition(() => {});",
      "  const re1 = /[a-z]/v;",
      '  const re2 = new RegExp("[a-z]", "gv");',
      '  el.setAttribute("popover", "auto");',
      '  return <div popover="auto" popoverTarget="menu">{re1.source + re2.source}</div>;',
      "}",
    ].join("\n"),
  );
  const patterns = run();
  assert.equal(patterns.status, 1, patterns.stdout + patterns.stderr);
  const patternOutput = patterns.stdout + patterns.stderr;
  for (const expected of [
    "Sharing a CSSStyleSheet across ShadowRoot.adoptedStyleSheets crashes WebKit 16.4",
    "Document.startViewTransition is unavailable",
    "RegExp v flag is unavailable",
    "HTML popover attribute is unavailable",
  ]) {
    assert.ok(patternOutput.includes(expected), patternOutput);
  }
  symlinkSync(
    join(import.meta.dirname, "../../node_modules"),
    join(root, "node_modules"),
    "junction",
  );
  const file = "plugins/demo/app.tsx";
  write(
    "scripts/safari/baseline.json",
    JSON.stringify([
      {
        file,
        call: "AbortSignal.any(signals)",
        reason: "fixture",
        sha256: "0".repeat(64),
      },
    ]),
  );
  const scan = () => run(join(fixture, "lint.mjs"));
  write(file, "AbortSignal.any(signals)");
  const changed = scan();
  assert.equal(changed.status, 1, changed.stderr);
  assert.match(
    changed.stdout + changed.stderr,
    /AbortSignal.any is unavailable/,
  );
  write(file, "fallback(signals)");
  const fixed = scan();
  assert.equal(fixed.status, 0, fixed.stderr);
  assert.match(fixed.stderr, /Inactive Safari waiver: plugins\/demo\/app.tsx/);
  console.log("Safari 16.4 regressions passed");
} finally {
  rmSync(root, { recursive: true });
}
