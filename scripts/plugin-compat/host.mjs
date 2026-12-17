import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  mkdirSync,
  openSync,
  closeSync,
  existsSync,
  appendFileSync,
  readFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

async function port() {
  const listener = createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const value = listener.address().port;
  listener.close();
  await once(listener, "close");
  return String(value);
}

export async function runHost(
  { app, home, plugins, log, restart, succession },
  step,
) {
  mkdirSync(home, { recursive: true });
  const serverPort = await port();
  const url = "http://127.0.0.1:" + serverPort;
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    NODE_ENV: "production",
    BB_DATA_DIR: join(home, "data"),
    BB_SERVER_URL: url,
    BB_SERVER_PORT: serverPort,
    BB_SERVER_BIND_HOST: "127.0.0.1",
    BB_HOST_DAEMON_PORT: await port(),
    BB_TELEMETRY: "0",
    BB_CLI_DIR: join(app, "host-daemon/dist"),
  };
  const fd = openSync(log, "w");
  const server = spawn(process.execPath, [join(app, "server/dist/index.js")], {
    cwd: home,
    env,
    stdio: ["ignore", fd, fd],
  });
  closeSync(fd);
  const stopped = once(server, "exit");
  function cli(...args) {
    return execFileSync(
      process.execPath,
      [join(app, "host-daemon/dist/bb"), ...args],
      { cwd: home, env, timeout: 30000, encoding: "utf8" },
    ).trim();
  }
  const json = (...args) => JSON.parse(cli(...args, "--json"));
  async function rpc(marker) {
    const response = await fetch(
      url + "/api/v1/plugins/compat-sample/rpc/history",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ marker }),
        signal: AbortSignal.timeout(5000),
      },
    );
    return await response.json();
  }
  try {
    await step("boot", async () => {
      const deadline = Date.now() + 90000;
      while (Date.now() < deadline) {
        assert.equal(server.exitCode, null, "server exited");
        const response = await fetch(url + "/health", {
          signal: AbortSignal.timeout(2000),
        }).catch(() => null);
        if (response?.ok && (await response.json()).ok) return;
        await delay(250);
      }
      throw Error("health timeout");
    });
    await step("official startup", async () => {
      const end = Date.now() + 60000;
      while (true) {
        const list = json("plugin", "list").plugins;
        const state = list.filter((p) =>
          ["provider-retry", "custom-instructions"].includes(p.id),
        );
        if (state.length === 2 && state.every((p) => p.status === "running"))
          return state.map((p) => p.id);
        if (Date.now() > end) throw Error("timeout: " + JSON.stringify(state));
        console.log(
          "waiting",
          list.length,
          state.map((p) => [p.id, p.status, p.statusDetail]),
        );
        await delay(500);
      }
    });
    await step("official settings", () => {
      if (!restart) {
        assert.deepEqual(json("instructions", "get"), { instructions: "" });
        cli("instructions", "set", "compatibility");
      }
      const result = json("instructions", "get");
      assert.deepEqual(result, { instructions: "compatibility" });
      return result;
    });
    await step("official retry", () => {
      const result = json("provider-retry", "status");
      assert.deepEqual(result, { retries: [] });
      return result;
    });
    if (!restart)
      for (const name of ["composer-tools", "file-download", "compat-sample"]) {
        await step("install " + name, () =>
          cli(
            "plugin",
            "install",
            join(plugins, name, ".bundled-runtime"),
            "--yes",
          ),
        );
      }
    const expected = restart
      ? ["activate", "seed", "dispose", "activate", "reload", "dispose"]
      : [];
    expected.push("activate", restart ? "restart" : "seed");
    await step("stable RPC", async () => {
      const result = await rpc(expected.at(-1));
      assert.deepEqual(result, { ok: true, result: expected });
      return result;
    });
    await step("disable", async () => {
      cli("plugin", "disable", "compat-sample");
      const result = await rpc("disabled");
      assert.equal(result.ok, false);
      assert.equal(result.error.code, "plugin_not_running");
      return result;
    });
    await step("reload", async () => {
      cli("plugin", "enable", "compat-sample");
      const result = await rpc("reload");
      assert.deepEqual(result, {
        ok: true,
        result: [...expected, "dispose", "activate", "reload"],
      });
      return result;
    });
    await step("single registration", () => {
      const list = json("plugin", "list").plugins;
      const evidence = [];
      for (const name of [
        "bb--composer",
        "composer-tools",
        "file-download",
        "compat-sample",
        "custom-instructions",
        "provider-retry",
      ]) {
        const matches = list.filter((p) => p.id === name);
        assert.equal(matches.length, 1, name);
        assert.equal(
          matches[0].status,
          succession && name === "composer-tools" ? "disabled" : "running",
          name,
        );
        assert.match(matches[0].version, /^\d+\.\d+\.\d+/);
        evidence.push({
          name,
          status: matches[0].status,
          version: matches[0].version,
        });
      }
      return evidence;
    });
  } finally {
    server.kill("SIGTERM");
    const timer = setTimeout(() => server.kill("SIGKILL"), 15000);
    const [code, signal] = await stopped;
    clearTimeout(timer);
    const serverLog = join(env.BB_DATA_DIR, "logs/server.1.log");
    if (existsSync(serverLog)) appendFileSync(log, readFileSync(serverLog));
    assert.equal(signal, null);
    assert.equal(code, 0);
  }
}
