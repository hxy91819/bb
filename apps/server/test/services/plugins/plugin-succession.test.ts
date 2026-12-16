import { readFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  getInstalledPlugin,
  getPluginKvValue,
  getPluginSettingsValues,
  setPluginKvValue,
  setPluginSettingsValues,
  type DbConnection,
} from "@bb/db";
import { createMigratedConnection } from "@bb/db/testing";
import type { Logger } from "@bb/logger";
import { createAiServiceRegistry } from "../../../src/services/ai/ai-service-registry.js";
import {
  createPluginService,
  type PluginService,
} from "../../../src/services/plugins/plugin-service.js";
import { createNoopTelemetryService } from "../../../src/services/system/telemetry.js";
import { testLogger } from "../../helpers/test-app.js";

const logger = testLogger as unknown as Logger;

async function writePathPlugin(dir: string, name: string): Promise<string> {
  const rootDir = join(dir, `bb-plugin-${name}`);
  await mkdir(rootDir, { recursive: true });
  await writeFile(
    join(rootDir, "package.json"),
    JSON.stringify({
      name: `bb-plugin-${name}`,
      version: "0.1.0",
      bb: {
        name: `Succession fixture ${name}`,
        description: "Succession fixture.",
        branding: { icon: "Zap" },
        server: "./server.ts",
      },
    }),
  );
  await writeFile(
    join(rootDir, "server.ts"),
    "export default function plugin() {}",
  );
  return rootDir;
}

describe("external plugin succession", () => {
  let db: DbConnection;
  let workDir: string;

  let service: PluginService;

  function createService(ids: string[] = []): PluginService {
    return createPluginService({
      aiServices: createAiServiceRegistry(),
      telemetry: createNoopTelemetryService(),
      db,
      hub: {
        getDaemonSessionIdForHost: () => null,
        notifyPluginChanged: () => {},
        onWatchedTargets: () => () => {},
        notifyPluginSignal: () => 0,
        notifySystem: () => {},
      },
      logger,
      dataDir: join(workDir, "data"),
      appVersion: "0.9.0",
      bundledPlugins: ids.map((pluginId) => ({
        pluginId,
        name: pluginId,
        rootDir: join(workDir, "official", "bb-plugin-" + pluginId),
        autoInstall: true,
        defaultEnabled: true,
      })),
      retiredBundledPlugins: [],
    });
  }

  async function restart(...ids: string[]) {
    await service.stop();
    service = createService(ids);
    await service.start();
  }

  beforeEach(async () => {
    db = createMigratedConnection();
    workDir = await mkdtemp(join(tmpdir(), "bb-succession-"));
    service = createService();
  });

  afterEach(async () => {
    await service.stop();
    db.$client.close();
    await rm(workDir, { recursive: true, force: true });
  });

  async function external(id: string) {
    await service.install(await writePathPlugin(workDir, id), { kind: "root" });
  }
  function running() {
    return service
      .list()
      .filter((p) => p.status === "running")
      .map((p) => p.id)
      .sort();
  }

  it("does not claim a predecessor installed after upgrade", async () => {
    await writePathPlugin(join(workDir, "official"), "provider-acp");
    await restart("provider-acp");
    await service.setEnabled("provider-acp", false);
    await external("acp-extensions");
    await restart("provider-acp");
    expect(running()).toEqual(["acp-extensions"]);
  });

  it("switches ACP before load and preserves subsequent choices", async () => {
    await external("acp-extensions");
    const settings = {
      customAgents: JSON.stringify('[{"id":"custom"}]'),
      preferBundledAgy: "false",
    };
    setPluginSettingsValues(db, "acp-extensions", { ...settings, other: "1" });
    await writePathPlugin(join(workDir, "official"), "provider-acp");
    await service.stop();
    service = createService(["provider-acp"]);
    await service.install("builtin:provider-acp", { kind: "root" });
    await service.setEnabled("provider-acp", false);
    await restart("provider-acp");
    expect(running()).toEqual(["provider-acp"]);
    expect(getPluginSettingsValues(db, "provider-acp")).toEqual(settings);
    expect(getPluginSettingsValues(db, "acp-extensions")).toEqual({
      ...settings,
      other: "1",
    });
    await service.setEnabled("provider-acp", false);
    await service.setEnabled("acp-extensions", true);
    setPluginSettingsValues(db, "provider-acp", { preferBundledAgy: "true" });
    await restart("provider-acp");
    expect(running()).toEqual(["acp-extensions"]);
    expect(getPluginSettingsValues(db, "provider-acp").preferBundledAgy).toBe(
      "true",
    );
  });

  it("copies only recognized sidebar preferences and retries an interrupted switch", async () => {
    const old = "thread-list-extras";
    await external(old);
    const key = "preference:rowActions";
    setPluginKvValue(db, old, key, '["thread-list-extras/move"]');
    setPluginKvValue(db, old, "migration:ui-preferences:v1", "true");
    setPluginKvValue(db, old, "preference:unknown", "42");
    await restart("thread-list");
    expect(running()).toEqual([old]);
    await writePathPlugin(join(workDir, "official"), "thread-list");
    db.$client.exec(
      `CREATE TEMP TRIGGER interrupt BEFORE UPDATE ON plugins WHEN OLD.id='thread-list-extras' AND NEW.enabled=0 BEGIN SELECT RAISE(ABORT,'interrupted'); END`,
    );
    await expect(restart("thread-list")).rejects.toThrow("interrupted");
    expect(getInstalledPlugin(db, old)?.enabled).toBe(true);
    expect(getPluginKvValue(db, "thread-list", key)).toBeUndefined();
    db.$client.exec("DROP TRIGGER interrupt");
    await restart("thread-list");
    expect(running()).toEqual(["thread-list"]);
    expect(getPluginKvValue(db, "thread-list", key)).toBe(
      '["thread-list-extras/move"]',
    );
    expect(
      getPluginKvValue(db, "thread-list", "migration:ui-preferences:v1"),
    ).toBe("true");
    expect(
      getPluginKvValue(db, "thread-list", "preference:unknown"),
    ).toBeUndefined();
    expect(getPluginKvValue(db, old, key)).toBe('["thread-list-extras/move"]');
  });

  it("adopts same-ID plugins in place and retains their stores with the release catalog", async () => {
    const ids = ["todo", "bookmarks"];
    for (const id of ids) {
      await external(id);
      setPluginSettingsValues(db, id, { legacy: "42" });
      await writePathPlugin(join(workDir, "official"), id);
      const dir = join(workDir, "data", "plugins", id);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "data.db"), id);
    }
    await service.setEnabled("bookmarks", false);
    await restart(...ids);
    expect(running()).toEqual(["todo"]);
    for (const id of ids)
      expect(getInstalledPlugin(db, id)?.source).toBe("builtin:" + id);
    await restart();
    for (const id of ids) {
      expect(getPluginSettingsValues(db, id)).toEqual({ legacy: "42" });
      expect(
        await readFile(join(workDir, "data", "plugins", id, "data.db"), "utf8"),
      ).toBe(id);
    }
  });

  it("disables the old search and composer frontends only on upgrade", async () => {
    await external("thread-search");
    await external("composer-tools");
    await writePathPlugin(join(workDir, "official"), "bb--composer");
    setPluginSettingsValues(db, "thread-search", { legacy: "1" });
    await restart("bb--composer");
    expect(running()).toEqual(["bb--composer"]);
    expect(getPluginSettingsValues(db, "thread-search")).toEqual({
      legacy: "1",
    });
    await service.setEnabled("thread-search", true);
    await restart("bb--composer");
    expect(running()).toEqual(["bb--composer", "thread-search"]);
  });
});
