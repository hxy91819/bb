import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { withWebKit } from "./fork-browser/engine.mjs";

const env = process.env;
const root = process.cwd();
const here = dirname(fileURLToPath(import.meta.url));
const browser = join(here, "fork-browser");
const plugins = resolve(
  env.BB_PLUGINS_DIR || join(dirname(root), "bb-plugins"),
);
const composer = join(plugins, "plugins/composer-tools");
const home = resolve(env.BB_WEBKIT_HOME || ".local/fork-webkit");
env.BB_WEBKIT_HOME = home;
const config = resolve("config/local-aggregate-web.json");
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const run = (cwd, command, ...args) =>
  execFileSync(command, args, { cwd, stdio: "inherit" });
const failures = [];

async function attempt(name, task) {
  try {
    await task();
  } catch (error) {
    failures.push(
      name + " — " + error.message.split("\n").slice(0, 12).join("\n"),
    );
  }
}

function configure() {
  const exclude = execFileSync(
    "git",
    ["rev-parse", "--git-path", "info/exclude"],
    { encoding: "utf8" },
  ).trim();
  mkdirSync(dirname(exclude), { recursive: true });
  const old = existsSync(exclude)
    ? readFileSync(exclude, "utf8").split("\n")
    : [];
  const missing = [
    "/.worktrees/",
    "/.local/",
    "/config/local-aggregate-web.json",
  ].filter((path) => !old.includes(path));
  if (missing.length) appendFileSync(exclude, "\n" + missing.join("\n") + "\n");
  if (existsSync(config)) return;
  const template = read(
    join(here, "../config/local-aggregate-web.example.json"),
  );
  const unit = env.BB_SYSTEMD_UNIT || "bb-app.service";
  const dataDir = resolve(env.BB_DATA_DIR || join(homedir(), ".bb"));
  Object.assign(template.service, {
    repoPath: root,
    dataDir,
    systemdUnit: unit,
    systemdDropInPath: join(
      "/etc/systemd/system",
      unit + ".d/local-aggregate.conf",
    ),
    nodeExecutable: resolve(env.BB_NODE_EXECUTABLE || process.execPath),
  });
  template.machineCli = { home: homedir(), dataDir };
  template.tailscale.serveUrl =
    env.BB_SERVE_URL || template.tailscale.serveTarget;
  mkdirSync(dirname(config), { recursive: true });
  writeFileSync(config, JSON.stringify(template, null, 2) + "\n", {
    flag: "wx",
  });
}

function installPlugins() {
  if (!existsSync(plugins))
    run(
      root,
      "git",
      "clone",
      "https://github.com/hxy91819/bb-plugins.git",
      plugins,
    );
  run(plugins, "npm", "ci", "--ignore-scripts", "--include=dev");
  if (!env.BB_PLUGINS_RUNTIME_DIR) {
    const { tag } = read(join(plugins, "bb-runtime.json"));
    const cache = resolve(".local/fork-plugins", tag);
    if (!existsSync(join(cache, "runtime/release.json"))) {
      mkdirSync(dirname(cache), { recursive: true });
      const tmp = mkdtempSync(cache + ".");
      try {
        run(
          plugins,
          process.execPath,
          "scripts/fetch-runtime.mjs",
          join(tmp, "download"),
        );
        renameSync(join(tmp, "download"), cache);
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    }
    env.BB_PLUGINS_RUNTIME_DIR = join(cache, "runtime");
  }
  run(plugins, process.execPath, "scripts/verify.mjs", "ci");
  run(
    plugins,
    join(composer, "node_modules/.bin/playwright"),
    "install",
    "chromium",
  );
}

function unpack(url, digest, target) {
  const cache = join(home, "downloads");
  mkdirSync(cache, { recursive: true });
  const file = join(cache, basename(url));
  const valid = () =>
    existsSync(file) &&
    createHash("sha256").update(readFileSync(file)).digest("hex") === digest;
  if (!valid()) {
    run(home, "curl", "-fLsS", "--retry", "3", url, "-o", file);
    if (!valid()) throw Error("SHA256 不符 " + file);
  }
  const dir = join(home, target);
  mkdirSync(dir, { recursive: true });
  if (file.endsWith(".zip")) run(home, "unzip", "-qo", file, "-d", dir);
  else run(home, "dpkg-deb", "-x", file, dir);
}

if (process.argv[2] === "setup") {
  env.CI = "true";
  env.NODE_ENV = "development";
  await attempt("本地配置", configure);
  await attempt("fork-browser", () =>
    run(browser, "npm", "ci", "--ignore-scripts"),
  );
  await attempt("bb-plugins", installPlugins);
  await attempt("WebKit 1860", () =>
    unpack(
      "https://cdn.playwright.dev/dbazure/download/playwright/builds/webkit/1860/webkit-ubuntu-22.04.zip",
      "fa11903e9f1761448808e9425233bca0f858464d42f46fe81e4ee553190f7e66",
      "pw/webkit-1860",
    ),
  );
  await attempt("libicu70", () =>
    unpack(
      "https://archive.ubuntu.com/ubuntu/pool/main/i/icu/libicu70_70.1-2_amd64.deb",
      "58a154f6307289813da2276f900498ef536ae7c0522d2cf31a3c3c5cf62dfd9a",
      "libs",
    ),
  );
  await attempt("libvpx7", () =>
    unpack(
      "https://archive.ubuntu.com/ubuntu/pool/main/libv/libvpx/libvpx7_1.11.0-2ubuntu2_amd64.deb",
      "672bdec9e603608c1eb60508a24ae34da58aba6dee01b935e7ab2a0127229d62",
      "libs",
    ),
  );
  await attempt("WebKit 运行库", () => {
    const libs = join(home, "libs/usr/lib/x86_64-linux-gnu");
    const wpe = join(home, "pw/webkit-1860/minibrowser-wpe/sys/lib");
    const libraries = readdirSync(libs).filter((name) =>
      /^(libicu\w+\.so\.70|libvpx\.so\.7)$/.test(name),
    );
    for (const name of libraries)
      run(wpe, "ln", "-sfn", join(libs, name), name);
  });
}
await attempt("Node 24", () => {
  if (Number(process.versions.node.split(".")[0]) < 24)
    throw Error(process.version);
});
await attempt(config, () => {
  const { nodeExecutable, systemdUnit } = read(config).service;
  if (!systemdUnit || !nodeExecutable)
    throw Error("缺少 service.nodeExecutable 或 systemdUnit");
  execFileSync(nodeExecutable, [
    "-e",
    "process.exit(process.versions.modules === '" +
      process.versions.modules +
      "' ? 0 : 1)",
  ]);
});
for (const cmd of ["npm", "pnpm"])
  await attempt(cmd, () => execFileSync(cmd, ["--version"], { stdio: "pipe" }));
for (const [name, dir] of [
  ["fork-browser", browser],
  ["bb-plugins", plugins],
  ["thread-list", join(plugins, "plugins/thread-list")],
  ["composer-tools", composer],
]) {
  await attempt(name, () => {
    const manifest = read(join(dir, "package.json"));
    const lock = read(join(dir, "package-lock.json"));
    for (const pkg of Object.keys({
      ...manifest.dependencies,
      ...manifest.devDependencies,
    })) {
      const path = "node_modules/" + pkg;
      if (
        read(join(dir, path, "package.json")).version !==
        lock.packages[path].version
      )
        throw Error("依赖版本不符 " + pkg);
    }
  });
}
await attempt("bb-plugins", () => {
  execFileSync("git", ["rev-parse", "HEAD"], { cwd: plugins, stdio: "pipe" });
  for (const file of [
    "scripts/sidebar-coexistence.mjs",
    "scripts/browser-fixture.mjs",
    "scripts/safari/lint.mjs",
  ])
    if (!existsSync(join(plugins, file))) throw Error("缺少 " + file);
});
await attempt("Chromium", async () => {
  const { chromium } = createRequire(join(composer, "package.json"))(
    "playwright-core",
  );
  const instance = await chromium.launch();
  console.log("Chromium", instance.version());
  await instance.close();
});
await attempt("WebKit 1860", () =>
  withWebKit((instance) => console.log("WebKit", instance.version())),
);
if (failures.length) {
  console.error(
    "打包环境缺项：\n- " +
      failures.join("\n- ") +
      "\n请运行 scripts/fork-package --setup",
  );
  process.exitCode = 1;
}
