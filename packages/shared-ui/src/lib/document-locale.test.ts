// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import {
  getDocumentLocale,
  isSharedUiLocale,
  registerSharedLocaleSource,
  resolveBrowserFallbackLocale,
  setDocumentLocale,
  subscribeDocumentLocale,
  type SharedUiLocale,
} from "./document-locale";
import {
  formatScheduleTime,
  formatScheduleTimeZone,
  listSchedulePresets,
} from "./schedule-time";

afterEach(() => {
  registerSharedLocaleSource(null);
  delete (globalThis as { __bbPluginRuntime?: unknown }).__bbPluginRuntime;
  delete document.documentElement.dataset.bbLocale;
  document.documentElement.lang = "en";
});

describe("resolveBrowserFallbackLocale", () => {
  it("resolves Simplified and Traditional Chinese BCP-47 variants consistently", () => {
    expect(resolveBrowserFallbackLocale(["zh-CN"])).toBe("zh-CN");
    expect(resolveBrowserFallbackLocale(["zh-SG"])).toBe("zh-CN");
    expect(resolveBrowserFallbackLocale(["zh-MY"])).toBe("zh-CN");
    expect(resolveBrowserFallbackLocale(["zh"])).toBe("zh-CN");
    expect(resolveBrowserFallbackLocale(["zh-Hans-CN"])).toBe("zh-CN");
    expect(resolveBrowserFallbackLocale(["zh-Hans-HK"])).toBe("zh-CN");
    expect(resolveBrowserFallbackLocale(["zh-Hans-TW"])).toBe("zh-CN");
    expect(resolveBrowserFallbackLocale(["zh-x-tw"])).toBe("zh-CN");
    expect(resolveBrowserFallbackLocale(["zh-TW"])).toBe("zh-TW");
    expect(resolveBrowserFallbackLocale(["zh-HK"])).toBe("zh-TW");
    expect(resolveBrowserFallbackLocale(["zh-MO"])).toBe("zh-TW");
    expect(resolveBrowserFallbackLocale(["zh-Hant"])).toBe("zh-TW");
    expect(resolveBrowserFallbackLocale(["zh-Hant-MO"])).toBe("zh-TW");
    expect(resolveBrowserFallbackLocale(["zh-Hant-SG"])).toBe("zh-TW");
    expect(resolveBrowserFallbackLocale(["zh-cmn-Hant-TW"])).toBe("zh-TW");
    expect(resolveBrowserFallbackLocale(["zh-yue-HK"])).toBe("zh-TW");
    expect(resolveBrowserFallbackLocale(["fr-FR", "zh-TW"])).toBe("zh-TW");
    expect(resolveBrowserFallbackLocale(["fr-FR"])).toBe("en");
  });
});

describe("document locale validation and host isolation", () => {
  it("validates dataset.bbLocale against supported locales and ignores malformed tags", () => {
    expect(isSharedUiLocale("en")).toBe(true);
    expect(isSharedUiLocale("zh-CN")).toBe(true);
    expect(isSharedUiLocale("zh-TW")).toBe(true);
    expect(isSharedUiLocale("zh_FR")).toBe(false);

    document.documentElement.lang = "zh-TW";
    document.documentElement.dataset.bbLocale = "zh_FR";
    expect(getDocumentLocale()).toBe("zh-TW");

    document.documentElement.lang = "zh_FR";
    expect(getDocumentLocale()).toBe("en");

    const now = new Date(2026, 7, 25, 12, 0, 0, 0).getTime();
    const target = now + 60 * 60 * 1000;
    expect(() => formatScheduleTime(target, now)).not.toThrow();
    expect(() => formatScheduleTimeZone(target)).not.toThrow();
  });

  it("writes only dataset.bbLocale without overwriting the host html lang attribute", () => {
    document.documentElement.lang = "ja";
    setDocumentLocale("zh-CN");
    expect(document.documentElement.dataset.bbLocale).toBe("zh-CN");
    expect(document.documentElement.lang).toBe("ja");
    expect(getDocumentLocale()).toBe("zh-CN");

    setDocumentLocale("zh_FR" as SharedUiLocale);
    expect(document.documentElement.dataset.bbLocale).toBe("zh-CN");
  });

  it("localizes schedule presets and relative date confirmation in zh-CN and zh-TW", () => {
    const now = new Date(2026, 7, 25, 12, 0, 0, 0).getTime();
    const oneHourLater = now + 60 * 60 * 1000;

    setDocumentLocale("zh-CN");
    expect(listSchedulePresets(now)[0]?.label).toBe("5 分钟后");
    expect(formatScheduleTime(oneHourLater, now)).toMatch(/^今天 /);

    setDocumentLocale("zh-TW");
    expect(listSchedulePresets(now)[0]?.label).toBe("5 分鐘後");
    expect(formatScheduleTime(oneHourLater, now)).toMatch(/^今天 /);
  });

  it("prefers registered locale source and plugin runtime over document dataset", () => {
    document.documentElement.dataset.bbLocale = "en";
    (
      globalThis as {
        __bbPluginRuntime?: {
          pluginSdkApp?: { experimental_getLocale?: () => string };
        };
      }
    ).__bbPluginRuntime = {
      pluginSdkApp: {
        experimental_getLocale: () => "zh-TW",
      },
    };
    expect(getDocumentLocale()).toBe("zh-TW");

    let current = "zh-CN";
    const listeners = new Set<() => void>();
    registerSharedLocaleSource({
      getLocale: () => current,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    });
    expect(getDocumentLocale()).toBe("zh-CN");

    let notifications = 0;
    const unsubscribe = subscribeDocumentLocale(() => {
      notifications += 1;
    });
    current = "en";
    listeners.forEach((listener) => listener());
    expect(notifications).toBe(1);
    expect(getDocumentLocale()).toBe("en");
    unsubscribe();
  });
});
