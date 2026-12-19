import {
  experimental_createPluginI18n,
  experimental_getLocale,
  experimental_useLocale,
} from "@get-bb/plugin-sdk/app";

export const SHARED_UI_LOCALES = ["en", "zh-CN", "zh-TW"] as const;

export type SharedUiLocale = (typeof SHARED_UI_LOCALES)[number];

export const DEFAULT_SHARED_LOCALE: SharedUiLocale = "en";

const TRADITIONAL_CHINESE_SUBTAGS = new Set(["tw", "hk", "mo", "hant"]);

export function isSharedUiLocale(value: unknown): value is SharedUiLocale {
  return value === "en" || value === "zh-CN" || value === "zh-TW";
}

function extractBcp47CoreSubtags(parts: readonly string[]): readonly string[] {
  const core: string[] = [];
  for (let index = 1; index < parts.length; index += 1) {
    const part = parts[index];
    if (!part || part.length === 1) break;
    core.push(part);
  }
  return core;
}

export function resolveBrowserFallbackLocale(
  languages: readonly string[],
): SharedUiLocale {
  for (const raw of languages) {
    const normalized = raw.trim().toLowerCase();
    if (!normalized) continue;
    const parts = normalized.split(/[-_]/u);
    const primary = parts[0];
    if (primary === "zh") {
      const subtags = extractBcp47CoreSubtags(parts);
      if (subtags.includes("hans")) {
        return "zh-CN";
      }
      return subtags.some((part) => TRADITIONAL_CHINESE_SUBTAGS.has(part))
        ? "zh-TW"
        : "zh-CN";
    }
    if (primary === "en") {
      return "en";
    }
  }
  return DEFAULT_SHARED_LOCALE;
}

function toSharedUiLocale(raw: string): SharedUiLocale {
  return isSharedUiLocale(raw) ? raw : resolveBrowserFallbackLocale([raw]);
}

export function getDocumentLocale(): SharedUiLocale {
  return toSharedUiLocale(experimental_getLocale());
}

export function useDocumentLocale(): SharedUiLocale {
  return toSharedUiLocale(experimental_useLocale());
}

export function pickLocaleValue<T>(
  locale: SharedUiLocale,
  values: Readonly<Record<SharedUiLocale, T>>,
): T {
  return values[locale] ?? values[DEFAULT_SHARED_LOCALE];
}

export type SharedLocaleCatalog<Messages extends Record<string, string>> = {
  readonly en: Messages;
} & {
  readonly [L in Exclude<SharedUiLocale, typeof DEFAULT_SHARED_LOCALE>]: Record<
    keyof Messages,
    string
  >;
};

export interface SharedTranslator<Messages extends Record<string, string>> {
  readonly catalog: SharedLocaleCatalog<Record<keyof Messages, string>>;
  translate(
    locale: SharedUiLocale,
    key: keyof Messages & string,
    params?: Readonly<Record<string, string | number>>,
  ): string;
  useTranslate(): {
    readonly locale: SharedUiLocale;
    readonly t: (
      key: keyof Messages & string,
      params?: Readonly<Record<string, string | number>>,
    ) => string;
  };
}

export function createSharedTranslator<
  const Messages extends Record<string, string>,
>(
  catalog: SharedLocaleCatalog<Messages>,
): SharedTranslator<Record<keyof Messages, string>> {
  type Normalized = Record<keyof Messages, string>;
  type Key = keyof Normalized & string;
  const normalizedCatalog = catalog as SharedLocaleCatalog<Normalized>;
  const pluginI18n = experimental_createPluginI18n<Normalized>({
    en: normalizedCatalog.en,
    "zh-CN": normalizedCatalog["zh-CN"],
    "zh-TW": normalizedCatalog["zh-TW"],
  });

  function translate(
    locale: SharedUiLocale,
    key: Key,
    params?: Readonly<Record<string, string | number>>,
  ): string {
    return pluginI18n.tFor(locale, key, params);
  }

  function useTranslate() {
    const { locale, t } = pluginI18n.useI18n();
    return {
      locale: toSharedUiLocale(locale),
      t,
    };
  }

  return {
    catalog: normalizedCatalog,
    translate,
    useTranslate,
  };
}
