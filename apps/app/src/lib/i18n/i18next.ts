import i18next, { type i18n as I18nInstance } from "i18next";
import { initReactI18next } from "react-i18next";
import { DEFAULT_LOCALE, type SupportedLocale } from "@bb/domain";

export type NamespaceResourceLoader = () => Promise<{
  readonly default: Record<string, string>;
}>;

export type NamespaceLoaderMap = Readonly<
  Partial<Record<string, NamespaceResourceLoader>>
>;

const namespaceLoaders = new Map<string, NamespaceLoaderMap>();
const inflightLoads = new Map<string, Promise<Record<string, string>>>();

function fetchNamespaceBundle(
  ns: string,
  locale: string,
  explicitLoader?: NamespaceResourceLoader,
): Promise<Record<string, string> | null> {
  if (locale === DEFAULT_LOCALE) {
    return Promise.resolve(null);
  }
  if (appI18next.hasResourceBundle(locale, ns)) {
    const existing = appI18next.getResourceBundle(locale, ns) as
      | Record<string, string>
      | undefined;
    return Promise.resolve(existing ?? null);
  }
  const cacheKey = `${locale}:${ns}`;
  const existingRequest = inflightLoads.get(cacheKey);
  if (existingRequest !== undefined) {
    return existingRequest;
  }
  const loader = explicitLoader ?? namespaceLoaders.get(ns)?.[locale];
  if (loader === undefined) {
    return Promise.resolve(null);
  }
  const request = loader().then(
    (module) => {
      inflightLoads.delete(cacheKey);
      appI18next.addResourceBundle(locale, ns, module.default, true, true);
      return module.default;
    },
    (error: unknown) => {
      inflightLoads.delete(cacheKey);
      throw error;
    },
  );
  inflightLoads.set(cacheKey, request);
  return request;
}

export const appI18next: I18nInstance = i18next.createInstance();

void appI18next.use(initReactI18next).init({
  lng: DEFAULT_LOCALE,
  fallbackLng: DEFAULT_LOCALE,
  load: "currentOnly",
  ns: [],
  defaultNS: "common",
  partialBundledLanguages: true,
  keySeparator: false,
  nsSeparator: false,
  interpolation: {
    escapeValue: false,
    prefix: "{",
    suffix: "}",
  },
  react: {
    useSuspense: false,
    bindI18n: "languageChanged loaded",
    bindI18nStore: "added",
  },
  initAsync: false,
});

export function registerI18nextNamespace(
  ns: string,
  defaultMessages: Record<string, string>,
  loaders: NamespaceLoaderMap,
): void {
  namespaceLoaders.set(ns, loaders);
  appI18next.addResourceBundle(DEFAULT_LOCALE, ns, defaultMessages, true, true);
}

export function registerI18nextCatalogs(
  ns: string,
  catalogs: Readonly<
    Record<string, Readonly<Record<string, string | undefined>> | undefined>
  >,
): void {
  for (const [locale, messages] of Object.entries(catalogs)) {
    if (messages !== undefined) {
      appI18next.addResourceBundle(locale, ns, messages, true, true);
    }
  }
}

export function loadI18nextNamespaceLocale(
  ns: string,
  locale: SupportedLocale | string,
  explicitLoader?: NamespaceResourceLoader,
): Promise<void> {
  return fetchNamespaceBundle(ns, locale, explicitLoader)
    .then(() => {})
    .catch(() => {});
}

export function syncI18nextLocale(locale: string): void {
  if (appI18next.language !== locale) {
    void appI18next.changeLanguage(locale);
  }
  if (typeof document !== "undefined") {
    document.documentElement.dir = appI18next.dir(locale);
  }
}
