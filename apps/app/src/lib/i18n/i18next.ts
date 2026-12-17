import i18next, {
  type BackendModule,
  type i18n as I18nInstance,
} from "i18next";
import { initReactI18next } from "react-i18next";
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  type SupportedLocale,
} from "@bb/domain";

export type NamespaceResourceLoader = () => Promise<{
  readonly default: Record<string, string>;
}>;

export type NamespaceLoaderMap = Readonly<
  Partial<Record<SupportedLocale, NamespaceResourceLoader>>
>;

const namespaceLoaders = new Map<string, NamespaceLoaderMap>();
const inflightLoads = new Map<string, Promise<void>>();

const dynamicImportBackend: BackendModule = {
  type: "backend",
  init() {},
  read(language, namespace, callback) {
    if (language === DEFAULT_LOCALE) {
      callback(null, {});
      return;
    }
    const loader =
      namespaceLoaders.get(namespace)?.[language as SupportedLocale];
    if (loader === undefined) {
      callback(null, {});
      return;
    }
    loader()
      .then((module) => callback(null, module.default))
      .catch((error: unknown) =>
        callback(
          error instanceof Error ? error : new Error(String(error)),
          null,
        ),
      );
  },
};

export const appI18next: I18nInstance = i18next.createInstance();

void appI18next
  .use(dynamicImportBackend)
  .use(initReactI18next)
  .init({
    lng: DEFAULT_LOCALE,
    fallbackLng: DEFAULT_LOCALE,
    supportedLngs: SUPPORTED_LOCALES.map((entry) => entry.id),
    nonExplicitSupportedLngs: false,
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

export function loadI18nextNamespaceLocale(
  ns: string,
  locale: SupportedLocale,
  explicitLoader?: NamespaceResourceLoader,
): Promise<void> {
  if (locale === DEFAULT_LOCALE) {
    return Promise.resolve();
  }
  if (appI18next.hasResourceBundle(locale, ns)) {
    return Promise.resolve();
  }
  const cacheKey = `${locale}:${ns}`;
  const existing = inflightLoads.get(cacheKey);
  if (existing !== undefined) {
    return existing;
  }
  const loader = explicitLoader ?? namespaceLoaders.get(ns)?.[locale];
  if (loader === undefined) {
    return Promise.resolve();
  }
  const request = loader()
    .then((module) => {
      appI18next.addResourceBundle(locale, ns, module.default, true, true);
    })
    .catch(() => {})
    .finally(() => {
      inflightLoads.delete(cacheKey);
    });
  inflightLoads.set(cacheKey, request);
  return request;
}

export function syncI18nextLocale(locale: SupportedLocale): void {
  if (appI18next.language !== locale) {
    void appI18next.changeLanguage(locale);
  }
  if (typeof document !== "undefined") {
    document.documentElement.dir = appI18next.dir(locale);
  }
}
