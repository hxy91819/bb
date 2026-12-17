import { describe, expect, it } from "vitest";
import {
  SUPPORTED_LOCALES,
  appLocalePreferenceSchema,
  formatMessage,
  isAppLocalePreference,
  isSupportedLocale,
  resolveAppLocale,
  resolveSystemLocale,
} from "../src/locale.js";

describe("locale registry and resolution", () => {
  it("resolves Simplified and Traditional Chinese and English system tags accurately", () => {
    expect(resolveSystemLocale(["zh-CN", "en-US"])).toBe("zh-CN");
    expect(resolveSystemLocale(["zh-Hans-CN"])).toBe("zh-CN");
    expect(resolveSystemLocale(["zh-Hans-HK"])).toBe("zh-CN");
    expect(resolveSystemLocale(["zh-Hans-TW"])).toBe("zh-CN");
    expect(resolveSystemLocale(["zh-SG"])).toBe("zh-CN");
    expect(resolveSystemLocale(["zh-MY"])).toBe("zh-CN");
    expect(resolveSystemLocale(["zh"])).toBe("zh-CN");
    expect(resolveSystemLocale(["zh-x-tw"])).toBe("zh-CN");
    expect(resolveSystemLocale(["zh-TW", "zh-CN"])).toBe("zh-TW");
    expect(resolveSystemLocale(["zh-HK"])).toBe("zh-TW");
    expect(resolveSystemLocale(["zh-MO"])).toBe("zh-TW");
    expect(resolveSystemLocale(["zh-Hant-HK"])).toBe("zh-TW");
    expect(resolveSystemLocale(["zh-Hant-MO"])).toBe("zh-TW");
    expect(resolveSystemLocale(["zh-Hant-SG"])).toBe("zh-TW");
    expect(resolveSystemLocale(["zh-cmn-Hant-TW"])).toBe("zh-TW");
    expect(resolveSystemLocale(["zh-yue-HK"])).toBe("zh-TW");
    expect(resolveSystemLocale(["en-GB"])).toBe("en");
    expect(resolveSystemLocale(["fr-FR", "zh-TW"])).toBe("zh-TW");
    expect(resolveSystemLocale(["fr-FR"])).toBe("en");
    expect(resolveSystemLocale([])).toBe("en");
    expect(resolveSystemLocale(undefined)).toBe("en");
  });

  it("resolves explicit preferences directly and system preference dynamically", () => {
    expect(resolveAppLocale("zh-CN", ["en-US"])).toBe("zh-CN");
    expect(resolveAppLocale("zh-TW", ["en-US"])).toBe("zh-TW");
    expect(resolveAppLocale("en", ["zh-CN"])).toBe("en");
    expect(resolveAppLocale("system", ["zh-TW"])).toBe("zh-TW");
    expect(resolveAppLocale("system", ["zh-CN"])).toBe("zh-CN");
    expect(resolveAppLocale("system", ["en-US"])).toBe("en");
  });

  it("validates locale ids and preferences from the central registry", () => {
    for (const entry of SUPPORTED_LOCALES) {
      expect(isSupportedLocale(entry.id)).toBe(true);
      expect(isAppLocalePreference(entry.id)).toBe(true);
      expect(appLocalePreferenceSchema.safeParse(entry.id).success).toBe(true);
    }
    expect(isAppLocalePreference("system")).toBe(true);
    expect(isSupportedLocale("system")).toBe(false);
    expect(isAppLocalePreference("invalid-locale")).toBe(false);
  });

  it("interpolates named placeholders and leaves unknown placeholders intact", () => {
    expect(formatMessage("Import {count} projects", { count: 3 })).toBe(
      "Import 3 projects",
    );
    expect(formatMessage("On {machine}", { machine: "MacBook" })).toBe(
      "On MacBook",
    );
    expect(formatMessage("Keep {missing}", {})).toBe("Keep {missing}");
  });
});
