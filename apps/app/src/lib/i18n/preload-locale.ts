import { DEFAULT_LOCALE, type SupportedLocale } from "@bb/domain";
import {
  loadI18nextNamespaceLocale,
  type NamespaceResourceLoader,
} from "./i18next";

export const ONBOARDING_NAMESPACE = "onboarding";
export const SETTINGS_NAMESPACE = "settings";

const ONBOARDING_SEEN_STORAGE_KEY = "bb.onboarding.seen";

type NonDefaultLocale = Exclude<SupportedLocale, typeof DEFAULT_LOCALE>;

const ONBOARDING_LOCALE_LOADERS: Readonly<
  Record<NonDefaultLocale, NamespaceResourceLoader>
> = {
  "zh-CN": () => import("./locales/zh-CN/onboarding"),
  "zh-TW": () => import("./locales/zh-TW/onboarding"),
};

const SETTINGS_LOCALE_LOADERS: Readonly<
  Record<NonDefaultLocale, NamespaceResourceLoader>
> = {
  "zh-CN": () => import("./locales/zh-CN/settings"),
  "zh-TW": () => import("./locales/zh-TW/settings"),
};

export function preloadOnboardingLocale(
  locale: SupportedLocale,
): Promise<void> {
  if (locale === DEFAULT_LOCALE) return Promise.resolve();
  return loadI18nextNamespaceLocale(
    ONBOARDING_NAMESPACE,
    locale,
    ONBOARDING_LOCALE_LOADERS[locale],
  );
}

export function preloadSettingsLocale(locale: SupportedLocale): Promise<void> {
  if (locale === DEFAULT_LOCALE) return Promise.resolve();
  return loadI18nextNamespaceLocale(
    SETTINGS_NAMESPACE,
    locale,
    SETTINGS_LOCALE_LOADERS[locale],
  );
}

function hasSeenOnboarding(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_SEEN_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function preloadInitialRouteLocale(locale: SupportedLocale): void {
  if (typeof window === "undefined" || locale === DEFAULT_LOCALE) return;
  if (!hasSeenOnboarding()) {
    void preloadOnboardingLocale(locale);
  }
  if (window.location.pathname.startsWith("/settings")) {
    void preloadSettingsLocale(locale);
  }
}
