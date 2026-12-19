import { useCallback, useSyncExternalStore } from "react";

export const SHARED_UI_LOCALES = ["en", "zh-CN", "zh-TW"] as const;

export type SharedUiLocale = (typeof SHARED_UI_LOCALES)[number];

export const DEFAULT_SHARED_LOCALE: SharedUiLocale = "en";
export const DOCUMENT_LOCALE_EVENT = "bb:locale-change";

const TRADITIONAL_CHINESE_SUBTAGS = new Set(["tw", "hk", "mo", "hant"]);

export function isSharedUiLocale(value: unknown): value is SharedUiLocale {
  return value === "en" || value === "zh-CN" || value === "zh-TW";
}

function browserLanguageTags(): readonly string[] {
  if (typeof navigator === "undefined") return [];
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
    return navigator.languages;
  }
  return typeof navigator.language === "string" ? [navigator.language] : [];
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

export interface SharedLocaleSource {
  readonly getLocale: () => string;
  readonly subscribe: (listener: () => void) => () => void;
}

interface PluginRuntimeLocaleBridge {
  readonly experimental_getLocale?: () => string;
}

let registeredLocaleSource: SharedLocaleSource | null = null;
const sourceRegistrationListeners = new Set<() => void>();

export function registerSharedLocaleSource(
  source: SharedLocaleSource | null,
): void {
  registeredLocaleSource = source;
  sourceRegistrationListeners.forEach((listener) => listener());
}

function normalizeSharedUiLocale(
  raw: string | null | undefined,
): SharedUiLocale | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (isSharedUiLocale(trimmed)) return trimmed;
  return resolveBrowserFallbackLocale([trimmed]);
}

function readPluginRuntimeLocale(): SharedUiLocale | null {
  const host = globalThis as {
    __bbPluginRuntime?: { pluginSdkApp?: PluginRuntimeLocaleBridge };
  };
  const getter = host.__bbPluginRuntime?.pluginSdkApp?.experimental_getLocale;
  if (typeof getter !== "function") return null;
  return normalizeSharedUiLocale(getter());
}

function readExplicitDocumentLocaleTag(): SharedUiLocale | null {
  if (typeof document === "undefined") return null;
  const datasetLocale = document.documentElement.dataset.bbLocale?.trim();
  if (isSharedUiLocale(datasetLocale)) {
    return datasetLocale;
  }
  const htmlLang = document.documentElement.lang?.trim();
  if (isSharedUiLocale(htmlLang)) {
    return htmlLang;
  }
  return null;
}

export function getDocumentLocale(): SharedUiLocale {
  if (registeredLocaleSource !== null) {
    return (
      normalizeSharedUiLocale(registeredLocaleSource.getLocale()) ??
      DEFAULT_SHARED_LOCALE
    );
  }
  return (
    readPluginRuntimeLocale() ??
    readExplicitDocumentLocaleTag() ??
    resolveBrowserFallbackLocale(browserLanguageTags())
  );
}

export function setDocumentLocale(locale: SharedUiLocale): void {
  if (typeof document === "undefined" || !isSharedUiLocale(locale)) return;
  const previous = document.documentElement.dataset.bbLocale;
  document.documentElement.dataset.bbLocale = locale;
  if (previous !== locale && typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(DOCUMENT_LOCALE_EVENT, { detail: { locale } }),
    );
  }
}

export function subscribeDocumentLocale(listener: () => void): () => void {
  let unsubscribeRegistered: (() => void) | null = null;

  const bindRegistered = () => {
    unsubscribeRegistered?.();
    unsubscribeRegistered =
      registeredLocaleSource !== null
        ? registeredLocaleSource.subscribe(listener)
        : null;
  };

  bindRegistered();

  const onSourceChange = () => {
    bindRegistered();
    listener();
  };
  sourceRegistrationListeners.add(onSourceChange);

  if (typeof window !== "undefined") {
    window.addEventListener(DOCUMENT_LOCALE_EVENT, listener);
  }

  return () => {
    sourceRegistrationListeners.delete(onSourceChange);
    unsubscribeRegistered?.();
    if (typeof window !== "undefined") {
      window.removeEventListener(DOCUMENT_LOCALE_EVENT, listener);
    }
  };
}

export function useDocumentLocale(): SharedUiLocale {
  return useSyncExternalStore(
    subscribeDocumentLocale,
    getDocumentLocale,
    () => DEFAULT_SHARED_LOCALE,
  );
}

export function pickLocaleValue<T>(
  locale: SharedUiLocale,
  values: Readonly<Record<SharedUiLocale, T>>,
): T {
  return values[locale] ?? values[DEFAULT_SHARED_LOCALE];
}

function interpolateTemplate(
  template: string,
  params?: Readonly<Record<string, string | number>>,
): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/gu, (full, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key)
      ? String(params[key])
      : full,
  );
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

  function translate(
    locale: SharedUiLocale,
    key: Key,
    params?: Readonly<Record<string, string | number>>,
  ): string {
    const pack = normalizedCatalog[locale] ?? normalizedCatalog.en;
    const template = pack[key] ?? normalizedCatalog.en[key] ?? key;
    return interpolateTemplate(template, params);
  }

  function useTranslate() {
    const locale = useDocumentLocale();
    const t = useCallback(
      (key: Key, params?: Readonly<Record<string, string | number>>) =>
        translate(locale, key, params),
      [locale],
    );
    return { locale, t };
  }

  return {
    catalog: normalizedCatalog,
    translate,
    useTranslate,
  };
}
