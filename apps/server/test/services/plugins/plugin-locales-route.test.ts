import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createTestAppHarness,
  type TestAppHarness,
} from "../../helpers/test-app.js";

const BASE = "http://127.0.0.1:3334";

describe("/plugins/locales", () => {
  let harness: TestAppHarness;

  beforeEach(async () => {
    harness = await createTestAppHarness();
    const localizedDir = join(
      harness.config.dataDir,
      "fixtures",
      "bb-plugin-localized-demo",
    );
    await mkdir(join(localizedDir, "locales"), { recursive: true });
    await writeFile(
      join(localizedDir, "package.json"),
      JSON.stringify({
        name: "bb-plugin-localized-demo",
        version: "0.1.0",
        bb: {
          name: "Localized Demo",
          description: "Plugin with sidecar locale catalogs.",
          branding: { icon: "Globe" },
          server: "./server.ts",
        },
      }),
    );
    await writeFile(
      join(localizedDir, "server.ts"),
      "export default function plugin() {}\n",
    );
    await writeFile(
      join(localizedDir, "locales", "zh.json"),
      JSON.stringify({
        manifest: {
          name: "本地化示例",
          description: "通用中文描述",
        },
        commands: {
          "demo.open": { title: "打开示例" },
        },
      }),
    );
    await writeFile(
      join(localizedDir, "locales", "zh-CN.json"),
      JSON.stringify({
        manifest: {
          description: "简体中文覆盖描述",
        },
        settings: {
          mode: {
            label: "运行模式",
            optionLabels: { fast: "快速" },
          },
        },
      }),
    );
    await harness.pluginService.installPath(localizedDir);

    const plainDir = join(
      harness.config.dataDir,
      "fixtures",
      "bb-plugin-plain-demo",
    );
    await mkdir(plainDir, { recursive: true });
    await writeFile(
      join(plainDir, "package.json"),
      JSON.stringify({
        name: "bb-plugin-plain-demo",
        version: "0.1.0",
        bb: {
          name: "Plain Demo",
          description: "Plugin without locales.",
          branding: { icon: "Zap" },
          server: "./server.ts",
        },
      }),
    );
    await writeFile(
      join(plainDir, "server.ts"),
      "export default function plugin() {}\n",
    );
    await harness.pluginService.installPath(plainDir);
  });

  afterEach(async () => {
    await harness.cleanup();
  });

  it("serves deep-merged sidecar locale catalogs for requested locale", async () => {
    const response = await harness.app.request(
      `${BASE}/api/v1/plugins/locales?locale=zh_cn`,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      locale: string;
      plugins: Record<string, unknown>;
    };
    expect(body.locale).toBe("zh-CN");
    expect(body.plugins["localized-demo"]).toEqual({
      manifest: {
        name: "本地化示例",
        description: "简体中文覆盖描述",
      },
      commands: {
        "demo.open": { title: "打开示例" },
      },
      settings: {
        mode: {
          label: "运行模式",
          optionLabels: { fast: "快速" },
        },
      },
    });
    expect(body.plugins["plain-demo"]).toBeUndefined();
  });

  it("rejects missing or invalid locale query parameters", async () => {
    const missing = await harness.app.request(`${BASE}/api/v1/plugins/locales`);
    expect(missing.status).toBe(400);

    const invalid = await harness.app.request(
      `${BASE}/api/v1/plugins/locales?locale=../etc/passwd`,
    );
    expect(invalid.status).toBe(400);
  });
});
