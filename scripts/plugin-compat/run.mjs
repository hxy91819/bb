import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  appendFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import ts from "typescript";
import { compare } from "./contract.mjs";
import { runHost } from "./host.mjs";
import { verdict, failure } from "./report.mjs";

import pins from "./pins.json" with { type: "json" };
const { upstream, collection } = pins;
function version(pkg) {
  assert.match(pkg.version, /^\d+\.\d+\.\d+/);
  return pkg.version;
}
const official = ["custom-instructions", "provider-retry"];
const external = ["composer-tools", "file-download"];
const root = mkdtempSync(join(tmpdir(), "bb-plugin-compat-"));
const output = resolve(process.argv[2]);
mkdirSync(output, { recursive: true });
function exec(cmd, args, cwd = root) {
  return execFileSync(cmd, args, {
    cwd,
    encoding: "utf8",
    timeout: 120000,
    maxBuffer: 16 * 1024 * 1024,
  }).trim();
}
const hash = (file) =>
  createHash("sha256").update(readFileSync(file)).digest("hex");
const json = (file) => JSON.parse(readFileSync(file));
const started = Date.now();
const inputs = {
  upstream,
  tag: "desktop-v0.52.0",
  collection,
  candidate: exec("git", ["rev-parse", "HEAD"], process.cwd()),
  node: process.version,
  platform: process.platform,
  arch: process.arch,
  compiler: ts.version,
  lock: hash("pnpm-lock.yaml"),
};
const scenarios = [];
let symbols = [];
let complete = false;
function save() {
  const report = {
    inputs,
    scenarios,
    symbols,
    elapsedMs: Date.now() - started,
    verdict:
      complete || scenarios.some((s) => s.result === "break")
        ? verdict([...scenarios, ...symbols])
        : "inconclusive",
  };
  writeFileSync(join(output, "report.json"), JSON.stringify(report, null, 2));
  return report;
}
function steps(phase) {
  return async (name, action) => {
    const start = Date.now();
    const row = { phase, name, result: "inconclusive" };
    scenarios.push(row);
    save();
    try {
      row.detail = await action();
      row.result = "pass";
    } catch (error) {
      row.result = failure(scenarios, row, error.code);
      row.detail = [error.stack, error.stdout, error.stderr]
        .filter(Boolean)
        .join("\n");
      if (!["baseline", "candidate"].includes(phase)) throw error;
    } finally {
      row.ms = Date.now() - start;
      console.log(phase, name, row.result, row.ms);
      save();
    }
  };
}
function extract(file, target) {
  mkdirSync(target, { recursive: true });
  exec("tar", ["xf", file, "--strip-components=1", "-C", target]);
}
function released(name, url, expected) {
  const file = join(root, name + ".tgz");
  exec("curl", ["-fsSL", "--retry", "3", url, "-o", file]);
  inputs[name] = hash(file);
  assert.equal(inputs[name], expected);
  return file;
}
function pack(name, dir) {
  const archive = join(
    root,
    exec(
      "npm",
      ["pack", "--ignore-scripts", "--silent", "--pack-destination", root],
      resolve(dir),
    ),
  );
  inputs[name] = hash(archive);
  return archive;
}
function sources(repo, commit, paths) {
  const archive = join(root, commit + ".tar");
  exec(
    "git",
    ["archive", "-o", archive, commit, ...paths.map((p) => "plugins/" + p)],
    repo,
  );
  exec("tar", ["xf", archive]);
}
function setup() {
  assert.equal(inputs.compiler, "6.0.3");
  inputs.consumerCompiler = exec(resolve("node_modules/.bin/tsrs"), [
    "--version",
  ]);
  assert.match(
    inputs.consumerCompiler,
    /tsrs 0\.18\.0-ts7\.1\.0-dev\.20260929/,
  );
  assert.equal(process.platform + "-" + process.arch, "linux-x64");
  assert.equal(process.version, "v24.22.1");
  const baseline = join(root, "baseline"),
    candidate = join(root, "candidate");
  const sdk = "node_modules/@get-bb/plugin-sdk";
  extract(
    released(
      "sdk",
      "https://registry.npmjs.org/@get-bb/plugin-sdk/-/plugin-sdk-0.6.255.tgz",
      "df35e2c0da71afc239e51d4d88280e9f5908b994dc44596c7a6efb257978be76",
    ),
    join(baseline, sdk),
  );
  extract(
    released(
      "host",
      "https://registry.npmjs.org/bb-app/-/bb-app-0.52.0.tgz",
      "7eb9b582e41abbfb28dc283b416ad5ad691a006049b4bce5c789237c08fb7005",
    ),
    join(baseline, "host"),
  );
  extract(pack("candidateSdk", "packages/plugin-sdk"), join(candidate, sdk));
  extract(pack("candidateHost", "packages/bb-app"), join(candidate, "host"));
  sources(process.cwd(), upstream, official);
  sources(resolve(process.argv[3]), collection, external);
  const deps = {};
  inputs.hostDependencies = {};
  for (const name of Object.keys(
    json("packages/bb-app/package.json").dependencies,
  ))
    inputs.hostDependencies[name] = json(
      join("packages/bb-app/node_modules", name, "package.json"),
    ).version;
  for (const dir of [baseline, candidate]) {
    const pkg = json(join(dir, sdk, "package.json"));
    const modules = join(dir, "node_modules");
    for (const name of [
      ...Object.keys(pkg.dependencies),
      ...Object.keys(pkg.peerDependencies).filter(
        (n) => !n.startsWith("@types/"),
      ),
      "@types",
      "jsdom",
    ]) {
      const path = resolve(
        name === "@types"
          ? "plugins/prompt-library/node_modules"
          : "packages/plugin-sdk/node_modules",
        name,
      );
      mkdirSync(join(modules, name, ".."), { recursive: true });
      symlinkSync(path, join(modules, name));
      if (name !== "@types")
        deps[name] = json(join(path, "package.json")).version;
    }
    symlinkSync(
      resolve("packages/bb-app/node_modules"),
      join(dir, "host/node_modules"),
    );
    cpSync(join(root, "plugins"), join(dir, "plugins"), { recursive: true });
    cpSync(
      join(import.meta.dirname, "fixture"),
      join(dir, "plugins/compat-sample"),
      { recursive: true },
    );
  }
  inputs.dependencies = deps;
  inputs.baselineHostVersion = version(
    json(join(baseline, "host/package.json")),
  );
  inputs.candidateHostVersion = version(
    json(join(candidate, "host/package.json")),
  );
  assert.equal(inputs.baselineHostVersion, "0.52.0");
  inputs.baselineVersion = version(json(join(baseline, sdk, "package.json")));
  inputs.candidateVersion = version(json(join(candidate, sdk, "package.json")));
  assert.equal(inputs.baselineVersion, "0.6.255");
  for (const name of external)
    inputs[name + "Lock"] = hash(
      join(root, "plugins", name, "package-lock.json"),
    );
  return { baseline, candidate };
}
async function consumers(dir, phase) {
  const step = steps(phase);
  const plugins = join(dir, "plugins");
  await step("bridge codecs", () => {
    const message = {
      threadId: "t",
      deltas: [
        { kind: "turn.open" },
        { kind: "input.accepted", clientRequestId: "creq_abcdefghjk" },
      ],
    };
    const observed = JSON.parse(
      exec(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `
 import {threadDeltaSchema,threadDeltaNotificationParamsSchema} from "@get-bb/plugin-sdk/provider-bridge";
 const batch=threadDeltaNotificationParamsSchema.safeParse(JSON.parse(process.argv[1]));
 const steering=threadDeltaSchema.safeParse({kind:"input.delivery",clientRequestId:"creq_abcdefghjk",delivery:"queued"});
 console.log(JSON.stringify({message:batch.data,steering:steering.success}));`,
          JSON.stringify(message),
        ],
        dir,
      ),
    );
    assert.deepEqual(observed, { message, steering: false });
    return observed;
  });
  for (const name of ["compat-sample", ...official, ...external]) {
    const path = join(plugins, name);
    await step(name + " compile", () => {
      const pkg = json(join(path, "package.json"));
      exec(
        resolve("node_modules/.bin/tsrs"),
        [
          "--ignoreConfig",
          "--strict",
          "--noEmit",
          "--module",
          "esnext",
          "--moduleResolution",
          "bundler",
          "--target",
          "es2022",
          "--jsx",
          "react-jsx",
          "--allowImportingTsExtensions",
          "--types",
          "node",
          "../compat-sample/css.d.ts",
          pkg.bb.server,
          ...(pkg.bb.app ? [pkg.bb.app] : []),
          ...(name === "compat-sample" ? ["bridge.ts"] : []),
        ],
        path,
      );
      return { version: version(pkg), engines: pkg.engines };
    });
    await step(name + " bundle", () => {
      exec(
        process.execPath,
        [resolve("packages/plugin-build/dist/cli.js"), "prepare-bundled"],
        path,
      );
      const dist = join(path, ".bundled-runtime/dist");
      return {
        server: hash(join(dist, "server.js")),
        builtWith: json(join(dist, "server.meta.json")).builtWith,
        ...(external.includes(name) ? { app: hash(join(dist, "app.js")) } : {}),
      };
    });
  }
  await step("file preview and clear draft", () =>
    exec(
      process.execPath,
      [
        "plugins/compat-sample/ui.mjs",
        join(plugins, "file-download/.bundled-runtime/dist/app.js"),
        join(plugins, "composer-tools/.bundled-runtime/dist/app.js"),
      ],
      dir,
    ),
  );
}
async function run() {
  const { baseline, candidate } = setup();
  await steps("contract")("packaged exports", () => {
    symbols = compare(baseline, candidate);
    assert.ok(symbols.length);
    return symbols.length;
  });
  await consumers(baseline, "baseline");
  await consumers(candidate, "candidate");
  const app = (dir) => join(dir, "host");
  const builtin = (dir, name) =>
    join(app(dir), "server/dist/builtin-plugins", name);
  inputs.releasedBundles = Object.fromEntries(
    official.map((name) => [
      name,
      hash(join(builtin(baseline, name), "dist/server.js")),
    ]),
  );
  const fresh = join(root, "fresh");
  const seeded = join(root, "seeded");
  function host(dir, home, phase, plugins = dir) {
    return runHost(
      {
        app: app(dir),
        home,
        plugins: join(plugins, "plugins"),
        log: join(output, phase + ".log"),
        restart: ["upgrade", "baseline-restart"].includes(phase),
        succession: phase === "upgrade",
      },
      steps(phase),
    );
  }
  function stageOfficial(source) {
    for (const name of official) {
      const target = builtin(candidate, name);
      rmSync(target, { recursive: true });
      cpSync(source(name), target, { recursive: true });
    }
  }
  await host(baseline, seeded, "baseline-host");
  const restart = join(root, "restart");
  cpSync(seeded, restart, { recursive: true });
  await host(baseline, restart, "baseline-restart");
  stageOfficial((name) => builtin(baseline, name));
  await host(candidate, join(root, "prebuilt"), "prebuilt", baseline);
  await host(candidate, seeded, "upgrade");
  stageOfficial((name) => join(candidate, "plugins", name, ".bundled-runtime"));
  await host(candidate, fresh, "rebuilt");
  complete = true;
}
try {
  await run();
} catch (error) {
  console.error(error);
  scenarios.push({ name: "run", result: "inconclusive", detail: error.stack });
} finally {
  const report = save();
  const counts = Object.entries(Object.groupBy(symbols, (r) => r.result)).map(
    ([result, items]) => result + " " + items.length,
  );
  const findings = symbols.filter((r) =>
    ["break", "review", "inconclusive"].includes(r.result),
  );
  const summary = `Plugin compatibility **${report.verdict}** against ${inputs.tag} at ${inputs.candidate}. ${symbols.length} symbol checks, ${scenarios.length} scenarios, ${report.elapsedMs} ms.\n\n${counts.join(", ")}\n\n${findings
    .slice(0, 12)
    .map(
      (r) =>
        "- " + r.result + " " + r.entry + " " + r.symbol + " (" + r.kind + ")",
    )
    .join("\n")}\n`;
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  rmSync(root, { recursive: true, force: true });
  if (report.verdict !== "pass") process.exitCode = 1;
}
