import { afterEach, describe, expect, it } from "vitest";
import {
  localizePluginCommandTitle,
  localizePluginDescription,
  localizePluginDisplayName,
  localizePluginNavPanelTitle,
  localizePluginSettingStrings,
  localizePluginSidebarFooterLabel,
  resetPluginLocalesForTest,
  setPluginLocalesForTest,
} from "./plugin-locales";

describe("plugin-locales", () => {
  afterEach(() => {
    resetPluginLocalesForTest();
  });

  it("returns fallback strings when a plugin has no locale catalog", () => {
    expect(localizePluginDisplayName("demo", "Demo")).toBe("Demo");
    expect(localizePluginDescription("demo", "Default description")).toBe(
      "Default description",
    );
    expect(localizePluginDescription("demo", null)).toBeNull();
    expect(localizePluginCommandTitle("demo", "demo.open", "Open Demo")).toBe(
      "Open Demo",
    );
    expect(
      localizePluginSettingStrings("demo", "mode", {
        label: "Mode",
        description: "Pick a mode",
        optionLabels: { fast: "Fast", slow: "Slow" },
      }),
    ).toEqual({
      label: "Mode",
      description: "Pick a mode",
      optionLabels: { fast: "Fast", slow: "Slow" },
    });
  });

  it("overlays plugin sidecar translations onto manifest, commands, and settings", () => {
    setPluginLocalesForTest({
      demo: {
        manifest: {
          name: "示例插件",
          description: "这是示例描述",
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
        navPanels: {
          main: { title: "示例面板" },
        },
        sidebarFooter: {
          usage: { label: "服务商额度" },
        },
      },
    });

    expect(localizePluginDisplayName("demo", "Demo")).toBe("示例插件");
    expect(localizePluginNavPanelTitle("demo", "main", "Demo Panel")).toBe(
      "示例面板",
    );
    expect(
      localizePluginSidebarFooterLabel("demo", "usage", "Provider usage"),
    ).toBe("服务商额度");
    expect(localizePluginDescription("demo", "Default description")).toBe(
      "这是示例描述",
    );
    expect(localizePluginCommandTitle("demo", "demo.open", "Open Demo")).toBe(
      "打开示例",
    );
    expect(
      localizePluginCommandTitle("demo", "demo.other", "Other Action"),
    ).toBe("Other Action");
    expect(
      localizePluginSettingStrings("demo", "mode", {
        label: "Mode",
        description: "Pick a mode",
        optionLabels: { fast: "Fast", slow: "Slow" },
      }),
    ).toEqual({
      label: "运行模式",
      description: "Pick a mode",
      optionLabels: { fast: "快速", slow: "Slow" },
    });
  });
});
