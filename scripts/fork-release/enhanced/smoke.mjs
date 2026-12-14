import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";

async function initialize(command, env) {
  const child = spawn(command, [], {
    env,
    timeout: 15000,
    stdio: ["pipe", "pipe", "inherit"],
  });
  const closed = once(child, "close");
  try {
    child.stdin.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: 1, clientCapabilities: {} },
      }) + "\n",
    );
    for await (const line of createInterface({ input: child.stdout })) {
      const response = JSON.parse(line);
      if (response.id === 1)
        return response.result.agentCapabilities.sessionCapabilities;
    }
    throw new Error("No ACP initialize response from " + command);
  } finally {
    child.kill();
    await closed;
  }
}

export async function verifyEdition({
  runtime,
  manifest,
  invoke,
  env,
  restart,
}) {
  const list = () =>
    JSON.parse(invoke("bb", ["provider", "list", "--all", "--json"]));
  const providers = list();
  const agy = providers.find((p) => p.id === "acp-agy");
  const cursor = providers.find((p) => p.id === "acp-cursor-sdk");
  if (manifest.edition !== "enhanced") {
    assert.equal(agy, undefined);
    assert.equal(cursor, undefined);
    return;
  }
  assert.match(
    await readFile(join(runtime, "enhanced/README.md"), "utf8"),
    /bookmarks/,
  );
  assert.deepEqual(agy.info.capabilities.permissionModes, ["full"]);
  assert.deepEqual(cursor.info.capabilities.permissionModes, ["accept-edits"]);
  assert.equal(cursor.info.capabilities.supportsSessionRewind, true);
  assert.equal(
    JSON.parse(invoke("bb-cursor", ["status"])).status,
    "unauthenticated",
  );
  assert.equal(
    JSON.parse(invoke("bb-agy", ["status"])).status,
    "not_installed",
  );
  const capabilities = await initialize(join(runtime, "bin/bb-cursor"), env);
  assert.equal(capabilities.fork._meta["cursor-acp/checkpoint"], true);
  invoke("bb", ["provider", "disable", "acp-cursor-sdk", "--json"]);
  const custom = JSON.stringify([
    { id: "agy", command: "custom-agy", displayName: "My AGY" },
  ]);
  invoke("bb", [
    "plugin",
    "config",
    "provider-acp",
    "set",
    "customAgents",
    custom,
    "--json",
  ]);
  await restart();
  const current = list();
  assert.equal(current.find((p) => p.id === agy.id)?.displayName, "My AGY");
  assert.equal(current.find((p) => p.id === cursor.id)?.enabled, false);
}
