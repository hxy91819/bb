import type {
  ExperimentalPluginI18n,
  ExperimentalPluginI18nCatalogs,
  ExperimentalPluginI18nMessages,
  ExperimentalPluginI18nParams,
  ExperimentalPluginI18nTranslate,
  PluginSdkApp,
} from "@get-bb/plugin-sdk";
import { getResolvedLocale, useResolvedLocale } from "@/hooks/useAppLocale";

const DEFAULT_LOCALE = "en";
const TRADITIONAL_CHINESE_SUBTAGS = new Set(["hant", "tw", "hk", "mo"]);
const PLACEHOLDER_PATTERN = /\{([a-zA-Z0-9_]+)\}/g;

function normalizeLocaleKey(raw: string): string {
  return raw.trim().replaceAll("_", "-").toLowerCase();
}

function buildLookupChain(rawLocale: string): readonly string[] {
  const normalized = normalizeLocaleKey(rawLocale);
  if (!normalized || normalized === DEFAULT_LOCALE) {
    return [DEFAULT_LOCALE];
  }
  const parts = normalized.split("-").filter(Boolean);
  const primary = parts[0] ?? DEFAULT_LOCALE;
  const subtags = parts.slice(1);
  const candidates: string[] = [];
  const push = (tag: string) => {
    if (tag && !candidates.includes(tag)) {
      candidates.push(tag);
    }
  };

  push(normalized);

  if (primary === "zh") {
    const isTraditional = subtags.some((subtag) =>
      TRADITIONAL_CHINESE_SUBTAGS.has(subtag),
    );
    if (isTraditional) {
      push("zh-tw");
      push("zh-hant");
    } else {
      push("zh-cn");
      push("zh-hans");
    }
    push("zh");
  } else {
    for (let length = parts.length - 1; length >= 1; length -= 1) {
      push(parts.slice(0, length).join("-"));
    }
  }

  push(DEFAULT_LOCALE);
  return candidates;
}

function interpolate(
  template: string,
  params?: ExperimentalPluginI18nParams,
): string {
  if (!params) return template;
  return template.replace(PLACEHOLDER_PATTERN, (match, token: string) => {
    const value = params[token];
    return value === undefined ? match : String(value);
  });
}

export const hostCreatePluginI18n: PluginSdkApp["experimental_createPluginI18n"] =
  function createPluginI18n<Messages extends ExperimentalPluginI18nMessages>(
    catalogs: ExperimentalPluginI18nCatalogs<Messages>,
  ): ExperimentalPluginI18n<Messages> {
    const catalogMap = new Map<string, Partial<Messages>>();
    for (const [localeKey, messages] of Object.entries(catalogs)) {
      if (messages !== undefined) {
        catalogMap.set(normalizeLocaleKey(localeKey), messages);
      }
    }

    const chainCache = new Map<string, readonly string[]>();
    const translatorCache = new Map<
      string,
      ExperimentalPluginI18nTranslate<Messages>
    >();

    function chainFor(rawLocale: string): readonly string[] {
      const key = normalizeLocaleKey(rawLocale) || DEFAULT_LOCALE;
      let chain = chainCache.get(key);
      if (chain === undefined) {
        chain = buildLookupChain(key);
        chainCache.set(key, chain);
      }
      return chain;
    }

    function tFor<Key extends keyof Messages & string>(
      rawLocale: string,
      key: Key,
      params?: ExperimentalPluginI18nParams,
    ): string {
      const chain = chainFor(rawLocale);
      for (const candidate of chain) {
        const value = catalogMap.get(candidate)?.[key];
        if (typeof value === "string" && value.length > 0) {
          return interpolate(value, params);
        }
      }
      return interpolate(catalogs.en[key], params);
    }

    function translatorFor(
      rawLocale: string,
    ): ExperimentalPluginI18nTranslate<Messages> {
      const key = normalizeLocaleKey(rawLocale) || DEFAULT_LOCALE;
      let translator = translatorCache.get(key);
      if (translator === undefined) {
        translator = (messageKey, params) => tFor(key, messageKey, params);
        translatorCache.set(key, translator);
      }
      return translator;
    }

    function useLocale(): string {
      return useResolvedLocale();
    }

    function getLocale(): string {
      return getResolvedLocale();
    }

    function useT(): ExperimentalPluginI18nTranslate<Messages> {
      return translatorFor(useResolvedLocale());
    }

    function useI18n(): {
      locale: string;
      t: ExperimentalPluginI18nTranslate<Messages>;
    } {
      const locale = useResolvedLocale();
      return { locale, t: translatorFor(locale) };
    }

    const t: ExperimentalPluginI18nTranslate<Messages> = (key, params) =>
      tFor(getResolvedLocale(), key, params);

    return {
      useLocale,
      getLocale,
      useT,
      useI18n,
      t,
      tFor,
    };
  };
