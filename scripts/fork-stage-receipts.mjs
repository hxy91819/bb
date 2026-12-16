import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
} from "node:fs";
import { homedir, release } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";

export function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function fileIdentity(path) {
  if (!existsSync(path)) return { path, missing: true };
  const actual = realpathSync(path);
  return { path, actual, hash: digest(readFileSync(actual)) };
}

function executable(name, cwd) {
  if (name.includes("/")) return resolve(cwd, name);
  return (process.env.PATH ?? "")
    .split(delimiter)
    .map((dir) => join(dir, name))
    .find(existsSync);
}

function payloadDigest(root) {
  const files = receipt(root, false, {}, ["."]);
  return digest(
    JSON.stringify(
      Object.fromEntries(
        Object.entries(files).map(([name, { signature, ...value }]) => [
          name,
          value,
        ]),
      ),
    ),
  );
}

function pnpmPayload(path, version) {
  if (!path || !version) return null;
  const entry = realpathSync(path);
  const source = readFileSync(entry, "utf8");
  if (source.includes("corepack.cjs") && source.includes("runMain")) {
    const home =
      process.env.COREPACK_HOME ??
      join(
        process.env.XDG_CACHE_HOME ??
          process.env.LOCALAPPDATA ??
          join(
            homedir(),
            process.platform === "win32" ? "AppData/Local" : ".cache",
          ),
        "node/corepack",
      );
    const root = join(home, "v1/pnpm", version);
    if (!existsSync(join(root, "package.json"))) return null;
    return {
      dispatcher: fileIdentity(join(dirname(entry), "lib/corepack.cjs")),
      files: payloadDigest(root),
    };
  }
  let root = dirname(entry);
  for (let depth = 0; depth < 3; depth++, root = dirname(root)) {
    const manifest = join(root, "package.json");
    if (
      existsSync(manifest) &&
      JSON.parse(readFileSync(manifest, "utf8")).name === "pnpm"
    )
      return { files: payloadDigest(root) };
  }
  return null;
}

export function executionIdentity(cwd, command, resources) {
  const usesPnpm =
    command.includes("pnpm") ||
    command.some(
      (arg) =>
        arg.endsWith("/fork-install.mjs") || arg.endsWith("/fork-tests.mjs"),
    );
  const separator = command.indexOf("--");
  const target = separator >= 0 ? command[separator + 1] : command[0];
  const names = new Set(
    [
      command[0],
      target,
      "node",
      "bash",
      "git",
      "systemctl",
      "systemd-run",
      ...(usesPnpm ? ["pnpm"] : []),
    ].filter(Boolean),
  );
  for (const arg of command)
    if (
      arg.startsWith("/") &&
      /\.(?:m?js|cjs|sh)$/.test(arg) &&
      existsSync(arg) &&
      lstatSync(arg).isFile()
    )
      names.add(arg);
  const tools = [...names].map((name) => {
    const path = executable(name, cwd);
    return path ? fileIdentity(path) : { name, missing: true };
  });
  const nodeTargets = [...names]
    .filter(
      (name) =>
        /(?:^|\/)node(?:js)?$/.test(name) ||
        (name === target &&
          /\.mjs$/.test(command[separator >= 0 ? separator + 2 : 1] ?? "")),
    )
    .map((name) => {
      const path = executable(name, cwd);
      if (!path) return { name, missing: true };
      const result = spawnSync(
        path,
        [
          "-p",
          "JSON.stringify({version:process.version,abi:process.versions.modules,platform:process.platform,arch:process.arch,libc:process.report?.getReport().header.glibcVersionRuntime??null})",
        ],
        { cwd, encoding: "utf8", timeout: 10000 },
      );
      return {
        path,
        runtime:
          result.status === 0 ? result.stdout.trim() : `${Date.now()}-unknown`,
      };
    });
  const pnpm = usesPnpm ? executable("pnpm", cwd) : null;
  const version = pnpm
    ? spawnSync(pnpm, ["--version"], { cwd, encoding: "utf8", timeout: 15000 })
    : null;
  const payload =
    version?.status === 0 ? pnpmPayload(pnpm, version.stdout.trim()) : null;
  const libc =
    process.report?.getReport().header.glibcVersionRuntime ??
    (process.platform === "linux" ? "unknown" : process.platform);
  const excluded = new Set([
    "BB_FORK_EXECUTION_TOKEN",
    "BB_FORK_LOCKS",
    "BB_FORK_CGROUP_PLAN",
    "BB_FORK_EXECUTION_ACTIVE",
    "BB_FORK_INPUT_SNAPSHOT",
    "INVOCATION_ID",
    "SYSTEMD_EXEC_PID",
    "SHLVL",
    "_",
    "PWD",
    "OLDPWD",
  ]);
  if (
    /^\/sys\/fs\/cgroup\/.*\/memory\.pressure$/.test(
      process.env.MEMORY_PRESSURE_WATCH,
    )
  )
    excluded.add("MEMORY_PRESSURE_WATCH");
  if (resources) {
    for (const name of [
      "BB_RESOURCE_BUDGET",
      "BB_RESOURCE_CPU_QUOTA_PERCENT",
      "BB_RESOURCE_MEMORY_HIGH_BYTES",
      "BB_RESOURCE_MEMORY_MAX_BYTES",
      "BB_RESOURCE_VITEST_WORKERS",
      "VITEST_MAX_WORKERS",
    ])
      excluded.add(name);
  }
  const environment = Object.fromEntries(
    Object.entries(process.env)
      .filter(([name]) => !excluded.has(name))
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  return {
    tools,
    nodeTargets,
    pnpmPayload: payload,
    kernel: release(),
    pnpm:
      version?.status === 0
        ? version.stdout.trim()
        : pnpm
          ? "unknown"
          : "unused",
    nonce:
      (usesPnpm && (!version || version.status !== 0 || !payload)) ||
      libc === "unknown"
        ? `${Date.now()}-${Math.random()}`
        : null,
    node: fileIdentity(process.execPath),
    version: process.version,
    abi: process.versions.modules,
    platform: process.platform,
    arch: process.arch,
    libc,
    environment: digest(JSON.stringify(environment)),
    inputs: [
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      ".npmrc",
      "package.json",
      "turbo.json",
      "scripts/run-resource-isolated",
      "scripts/resource-profile.mjs",
      "scripts/resource-runtime.mjs",
      "scripts/ensure-native-modules.mjs",
    ].map((name) => fileIdentity(resolve(cwd, name))),
  };
}

function packageDirectories(cwd) {
  const lock = resolve(cwd, "pnpm-lock.yaml");
  if (existsSync(lock)) {
    const blocks = readFileSync(lock, "utf8")
      .split(/^importers:[ \t]*\r?$/m)
      .slice(1);
    if (!blocks.length)
      throw new Error("pnpm lockfile 缺少 importers，不能复用安装回执");
    const directories = blocks
      .flatMap((block) => block.split(/^[^\s#]/m)[0].split("\n"))
      .flatMap((line) => {
        const match = /^  ([^ ].*?):(?:\s*\{\})?\s*$/.exec(line);
        if (!match) return [];
        const path = match[1].replace(/^['"]|['"]$/g, "");
        if (path.startsWith("/") || path.split("/").includes(".."))
          throw new Error("无效的 workspace importer");
        return [path];
      });
    if (!directories.length)
      throw new Error("pnpm lockfile 缺少 workspace importer");
    return [...new Set(directories)];
  }
  const tracked = spawnSync("git", ["ls-files", "-z", "--", "*package.json"], {
    cwd,
    encoding: "utf8",
  });
  return [
    ...new Set([
      ".",
      ...(tracked.status === 0
        ? tracked.stdout
            .split("\0")
            .filter((path) => /(?:^|\/)package\.json$/.test(path))
            .map(dirname)
        : []),
    ]),
  ];
}

function readTurbo(path) {
  const source = readFileSync(path, "utf8");
  let text = "",
    quoted = false,
    escaped = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      text += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') {
      quoted = true;
      text += char;
    } else if (source.slice(i, i + 2) === "//") {
      while (i < source.length && source[i] !== "\n") i++;
      text += "\n";
    } else if (source.slice(i, i + 2) === "/*") {
      i = source.indexOf("*/", i + 2);
      if (i < 0) throw new Error("无效的 Turbo 配置注释");
      i++;
    } else text += char;
  }
  return JSON.parse(text);
}

function declaredOutputs(cwd, directories) {
  const config = resolve(cwd, "turbo.json");
  const byName = new Map(
    directories.flatMap((dir) => {
      const manifest = resolve(cwd, dir, "package.json");
      return existsSync(manifest)
        ? [[JSON.parse(readFileSync(manifest, "utf8")).name, dir]]
        : [];
    }),
  );
  const result = [];
  const add = (tasks, selected) => {
    for (const [task, definition] of Object.entries(tasks ?? {})) {
      const name = task.includes("#") ? task.split("#")[0] : null;
      const targets =
        name === "//"
          ? ["."]
          : name
            ? byName.has(name)
              ? [byName.get(name)]
              : []
            : selected;
      for (const output of definition.outputs ?? []) {
        if (output.startsWith("!")) continue;
        const root = output.split(/[?*[{]/)[0].replace(/\/$/, "");
        if (!root || root.startsWith("/") || root.split("/").includes(".."))
          throw new Error(`无法记录 Turbo output: ${output}`);
        for (const dir of targets) result.push(join(dir, root));
      }
    }
  };
  if (existsSync(config)) add(readTurbo(config).tasks, directories);
  for (const dir of directories) {
    const override = resolve(cwd, dir, "turbo.json");
    if (dir !== "." && existsSync(override))
      add(readTurbo(override).tasks, [dir]);
  }
  return result;
}

function roots(cwd, install) {
  const directories = packageDirectories(cwd);
  if (install)
    return [
      ...new Set([
        "node_modules",
        ...directories.map((dir) => join(dir, "node_modules")),
      ]),
    ].sort();
  const result = spawnSync(
    "git",
    [
      "ls-files",
      "--others",
      "--ignored",
      "--exclude-standard",
      "--directory",
      "-z",
    ],
    { cwd, encoding: "utf8" },
  );
  if (result.status !== 0 && existsSync(resolve(cwd, ".git")))
    throw new Error(result.stderr?.trim() || "无法列出构建产物");
  const discovered =
    result.status === 0
      ? result.stdout
          .split("\0")
          .filter((path) =>
            /(?:^|\/)(?:dist|generated|bundled-types|\.bundled-runtime)\/$/.test(
              path,
            ),
          )
          .map((path) => path.replace(/\/$/, ""))
      : [];
  return [
    ...new Set([...declaredOutputs(cwd, directories), ...discovered]),
  ].sort();
}

function fileSignature(stat) {
  return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.mode}`;
}

function directoryIdentity(stat) {
  return `${stat.dev}:${stat.ino}:${stat.mode}:${stat.uid}:${stat.gid}`;
}

function vitestCache(path, depth = 0) {
  let stat;
  try {
    stat = lstatSync(path);
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
  if (depth === 3) return stat.isFile() && stat.nlink === 1;
  if (!stat.isDirectory()) return false;
  return readdirSync(path).every((name) => {
    if (depth === 1 && name === "CACHEDIR.TAG") {
      const marker = lstatSync(join(path, name));
      return marker.isFile() && marker.nlink === 1;
    }
    const known =
      depth === 0
        ? name === "vitest"
        : depth === 1
          ? /^[a-f0-9]{40}$/.test(name)
          : name === "results.json";
    return known && vitestCache(join(path, name), depth + 1);
  });
}

function installationCaches(cwd, selected) {
  return new Set(
    selected
      .flatMap((root) => [join(root, ".vite"), join(root, ".vite-temp")])
      .filter((relative) => {
        const path = resolve(cwd, relative);
        if (relative.endsWith("/.vite")) return vitestCache(path);
        try {
          return (
            lstatSync(path).isDirectory() && readdirSync(path).length === 0
          );
        } catch (error) {
          if (error.code === "ENOENT") return false;
          throw error;
        }
      }),
  );
}

function cacheLink(relative, selected) {
  if (!relative.includes("/.vite")) return false;
  return selected.some((root) => {
    return [".vite", ".vite-temp"].some((name) => {
      const prefix = join(root, name);
      return relative === prefix || relative.startsWith(`${prefix}/`);
    });
  });
}

function cacheTarget(path, caches) {
  return caches.some((root) => path === root || path.startsWith(`${root}/`));
}

export function receipt(cwd, install, cache = {}, selectedRoots) {
  const timestampCutoff = Date.now() - 1000;
  const selected = selectedRoots ?? roots(cwd, install);
  const installation = install && !selectedRoots;
  const ignored = installation ? installationCaches(cwd, selected) : new Set();
  const ignoredTargets = [...ignored].map((relative) =>
    realpathSync(resolve(cwd, relative)),
  );
  const files = {
    $receipt: {
      version: installation ? 5 : 2,
      kind: selectedRoots ? "explicit" : install ? "install" : "outputs",
      roots: selected,
    },
  };
  const visit = (relative) => {
    const path = resolve(cwd, relative);
    let stat;
    try {
      stat = lstatSync(path);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      files[relative] = { missing: true };
      return;
    }
    if (stat.isSymbolicLink()) {
      const target = existsSync(path) ? realpathSync(path) : null;
      files[relative] = {
        link: readlinkSync(path),
        external: target === null || !target.startsWith(`${resolve(cwd)}/`),
        ...(installation &&
        (cacheLink(relative, selected) ||
          (target !== null && cacheTarget(target, ignoredTargets)))
          ? { cacheLink: true }
          : {}),
        ...(installation ? { signature: fileSignature(stat) } : {}),
      };
    } else if (stat.isDirectory()) {
      files[`${relative}/`] = {
        directory: true,
        children: readdirSync(path)
          .filter((name) => !ignored.has(join(relative, name)))
          .sort(),
        ...(installation ? { identity: directoryIdentity(stat) } : {}),
      };
      for (const name of files[`${relative}/`].children)
        visit(join(relative, name));
    } else if (stat.isFile()) {
      const signature = fileSignature(stat);
      const previous = cache[relative];
      files[relative] = {
        signature,
        mode: stat.mode,
        ...(installation && stat.ctimeMs < timestampCutoff
          ? {}
          : {
              hash:
                !installation && previous?.signature === signature
                  ? previous.hash
                  : digest(readFileSync(path)),
            }),
      };
    }
  };
  for (const root of selected) visit(root.replace(/\/$/, ""));
  return files;
}

export function validReceipt(cwd, files, downstream = []) {
  if (!files?.$receipt || ![2, 3, 4, 5].includes(files.$receipt.version))
    return false;
  if (!["install", "outputs", "explicit"].includes(files.$receipt.kind))
    return false;
  const strictSignatures = files.$receipt.version >= 3;
  const cacheAware = files.$receipt.version >= 4;
  if (strictSignatures && files.$receipt.kind !== "install") return false;
  const added = new Set();
  if (files.$receipt.kind === "outputs") {
    for (const later of downstream) {
      if (later?.$receipt?.kind !== "outputs") continue;
      for (const root of later.$receipt.roots)
        if (later[root + "/"]?.directory) added.add(root);
    }
  }
  if (files.$receipt.kind !== "explicit") {
    const saved = new Set(files.$receipt.roots);
    const current = roots(cwd, files.$receipt.kind === "install").filter(
      (root) => saved.has(root) || !added.has(root),
    );
    if (JSON.stringify(current) !== JSON.stringify(files.$receipt.roots))
      return false;
  }
  let ignored, ignoredTargets;
  try {
    ignored = cacheAware
      ? installationCaches(cwd, files.$receipt.roots)
      : new Set();
    ignoredTargets = [...ignored].map((relative) =>
      realpathSync(resolve(cwd, relative)),
    );
  } catch {
    return false;
  }
  for (const [name, expected] of Object.entries(files)) {
    if (name === "$receipt") continue;
    const path = resolve(cwd, name);
    try {
      let stat;
      try {
        stat = lstatSync(path);
      } catch (error) {
        if (error.code === "ENOENT" && expected.missing) continue;
        return false;
      }
      if (expected.missing) {
        if (stat.isDirectory() && added.has(name)) continue;
        return false;
      }
      if (expected.directory) {
        if (
          !stat.isDirectory() ||
          (cacheAware && directoryIdentity(stat) !== expected.identity) ||
          JSON.stringify(
            readdirSync(path)
              .filter((child) => !ignored.has(join(name, child)))
              .sort(),
          ) !== JSON.stringify(expected.children)
        )
          return false;
      } else if (expected.link) {
        if (
          expected.external ||
          expected.cacheLink ||
          !stat.isSymbolicLink() ||
          readlinkSync(path) !== expected.link ||
          !existsSync(path) ||
          (cacheAware &&
            (fileSignature(stat) !== expected.signature ||
              cacheLink(name, files.$receipt.roots) ||
              cacheTarget(realpathSync(path), ignoredTargets)))
        )
          return false;
      } else {
        if (!stat.isFile() || stat.mode !== expected.mode) return false;
        const signature = fileSignature(stat);
        if (strictSignatures) {
          if (signature !== expected.signature) return false;
          if (expected.hash && digest(readFileSync(path)) !== expected.hash)
            return false;
        } else if (
          signature !== expected.signature &&
          digest(readFileSync(path)) !== expected.hash
        ) {
          return false;
        }
      }
    } catch {
      return false;
    }
  }
  return true;
}
