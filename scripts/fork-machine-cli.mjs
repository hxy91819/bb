import { execFileSync } from "node:child_process";
import {
  cpSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { cliAccount } from "./fork-cutover.mjs";

const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`;

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function replaceEntry(path, populate) {
  const dir = mkdtempSync(join(dirname(path), ".bb-cutover-"));
  try {
    const tmp = join(dir, "bb");
    populate(tmp);
    renameSync(tmp, path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function copyEntry(from, to) {
  if (lstatSync(from).isSymbolicLink()) {
    symlinkSync(readlinkSync(from), to);
  } else {
    cpSync(from, to);
  }
}

function releaseLauncher(path, dataDir, target) {
  if (!lstatSync(path).isFile())
    throw new Error(`Invalid app launcher: ${path}`);
  const text = readFileSync(path, "utf8");
  const word = (value) => `'${value.replaceAll("'", `'"'"'`)}'`;
  const header = `#!/bin/sh\n# Written by bb: runs the bb command of the bb installed on this computer.\ndata_dir=${word(dataDir)}\nexport BB_DATA_DIR="\${BB_DATA_DIR:-$data_dir}"\n`;
  const paths = /^runtime='\/[^\n]+'\nentry='\/[^\n]+'\n/;
  if (
    !text.startsWith(header) ||
    !paths.test(text.slice(header.length)) ||
    !text.endsWith('exec "$runtime" "$entry" "$@"\n')
  )
    throw new Error(`Expected the BB app launcher for ${dataDir} at ${path}`);
  const runtime = word(join(target, "bin/node"));
  const entry = word(join(target, "node_modules/bb-app/dist/bb.js"));
  return (
    header +
    text
      .slice(header.length)
      .replace(paths, () => `runtime=${runtime}\nentry=${entry}\n`)
  );
}

async function main() {
  const [action, configPath, target, backup] = process.argv.slice(2);
  if (
    !["check", "install", "verify", "restore"].includes(action) ||
    !isAbsolute(configPath ?? "") ||
    !isAbsolute(target ?? "") ||
    (["install", "restore"].includes(action) && !isAbsolute(backup ?? ""))
  ) {
    throw new Error(
      "Usage: node scripts/fork-machine-cli.mjs <check|install|verify|restore> <absolute-config.json> <absolute-target> [absolute-backup-directory]",
    );
  }
  const { machineCli, service } = readJson(configPath);
  const { home, dataDir } = cliAccount({ machineCli, service });
  if (statSync(home).uid !== process.getuid()) {
    throw new Error(`Run as the owner of ${home}`);
  }

  const shimDir = join(home, ".local/bin");
  const shim = join(shimDir, "bb");
  const originalShim = action === "restore" ? join(backup, "shim") : shim;
  if (action === "restore" && !lstatSync(backup, { throwIfNoEntry: false }))
    return;
  if (!lstatSync(originalShim).isFile())
    throw new Error(`Expected a regular CLI shim at ${originalShim}`);
  const oldShim = readFileSync(originalShim, "utf8");
  const direct =
    /^#!\/bin\/sh\nexec '\/(?:[^'\r\n]|'\\'')+\/bin\/bb' "\$@"\n$/.test(
      oldShim,
    );
  if (
    direct &&
    (!service.dataDir || resolve(dataDir) !== resolve(service.dataDir))
  )
    throw new Error("The Release wrapper requires the service data directory");
  const machine = join(dataDir, direct ? "bin/bb" : "npm/bin/bb");
  const header = /^#!\/bin\/sh\nPATH=.*:"\$PATH"\nexport PATH\n/;
  if (
    !direct &&
    (!header.test(oldShim) ||
      !oldShim.includes(
        `if [ -x ${quote(machine)} ]; then exec ${quote(machine)} "$@"; fi\n`,
      ) ||
      !oldShim.includes("No installed bb machine CLI is available."))
  ) {
    throw new Error(
      `Expected the machine installer shim for ${machine} at ${originalShim}`,
    );
  }
  const env = { HOME: home, PATH: `${shimDir}:/usr/bin:/bin` };
  const runVersion = (command, args = []) =>
    execFileSync(command, [...args, "--version"], {
      env,
      cwd: home,
      encoding: "utf8",
      timeout: 15_000,
    }).trim();
  const restore = () => {
    for (const [name, path] of [
      ["machine", machine],
      ["shim", shim],
    ]) {
      replaceEntry(path, (tmp) => copyEntry(join(backup, name), tmp));
    }
  };
  if (action === "restore") {
    restore();
    return;
  }

  let release;
  try {
    release = readJson(join(target, "release.json"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const version = release
    ? (release.updateVersion ?? release.version)
    : readJson(join(target, "packages/bb-app/package.json")).version;
  const node = release ? join(target, "bin/node") : service.nodeExecutable;
  if (typeof version !== "string" || !version || !isAbsolute(node ?? "")) {
    throw new Error(
      "Target must provide a version and an absolute Node executable",
    );
  }

  if (direct && !release)
    throw new Error("Expected a Release target for the installed wrapper");
  const wrapper = `#!/bin/sh\nexec ${quote(join(target, "bin/bb"))} "$@"\n`;
  const launcherText = direct
    ? releaseLauncher(machine, dataDir, target)
    : null;
  const assertInstalled = () => {
    if (
      direct &&
      (readFileSync(shim, "utf8") !== wrapper ||
        readFileSync(machine, "utf8") !== launcherText)
    )
      throw new Error(`CLI paths do not match target ${target}`);
    const actual = runVersion("bb");
    const machineVersion = runVersion(machine);
    if (actual !== version || machineVersion !== version) {
      throw new Error(
        `CLI version mismatch: clean PATH=${actual}, machine=${machineVersion}, target=${version}`,
      );
    }
    return actual;
  };
  if (action === "verify") {
    const port = service.serverPort;
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("Invalid service.serverPort");
    }
    const response = await fetch(
      `http://127.0.0.1:${port}/api/v1/system/version`,
      {
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok)
      throw new Error(
        `Server version endpoint returned HTTP ${response.status}`,
      );
    const { currentVersion } = await response.json();
    if (currentVersion !== version) {
      throw new Error(
        `Server version mismatch: running=${currentVersion}, target=${version}`,
      );
    }
    process.stdout.write(
      `Clean PATH bb --version: ${assertInstalled()}; machine CLI and server: ${currentVersion}\n`,
    );
    return;
  }

  const launcher = release
    ? [join(target, "bin/bb")]
    : [node, join(target, "apps/host-daemon/dist/bb")];
  const cliVersion = runVersion(launcher[0], launcher.slice(1));
  if (cliVersion !== version) {
    throw new Error(`Target CLI reports ${cliVersion}, expected ${version}`);
  }

  const machineEntry = lstatSync(machine);
  if (!machineEntry.isSymbolicLink() && !machineEntry.isFile()) {
    throw new Error(`Invalid machine CLI entry: ${machine}`);
  }
  if (action === "check") {
    process.stdout.write(`Target machine CLI: ${version}\n`);
    return;
  }

  if (lstatSync(backup, { throwIfNoEntry: false })) {
    throw new Error(`Backup path already exists: ${backup}`);
  }
  const snapshot = mkdtempSync(join(dirname(backup), ".bb-cli-backup-"));
  try {
    copyEntry(machine, join(snapshot, "machine"));
    copyEntry(shim, join(snapshot, "shim"));
    renameSync(snapshot, backup);
  } finally {
    rmSync(snapshot, { recursive: true, force: true });
  }
  try {
    const publish = (path, body) =>
      replaceEntry(path, (tmp) => writeFileSync(tmp, body, { mode: 0o755 }));
    publish(
      machine,
      launcherText ?? `#!/bin/sh\nexec ${launcher.map(quote).join(" ")} "$@"\n`,
    );
    publish(
      shim,
      direct
        ? wrapper
        : oldShim.replace(
            header,
            () =>
              `#!/bin/sh\nPATH=${quote(dirname(node))}:"$PATH"\nexport PATH\n`,
          ),
    );
    assertInstalled();
  } catch (error) {
    restore();
    throw error;
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
