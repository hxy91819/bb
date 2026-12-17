import * as React from "react";
import { useTranslation } from "react-i18next";
import {
  DEFAULT_LOCALE,
  type AppLocalePreference,
  type SupportedLocale,
} from "@bb/domain";
import {
  setPreferredLocale,
  useLocalePreference,
  useResolvedLocale,
} from "@/hooks/useAppLocale";
import {
  appI18next,
  loadI18nextNamespaceLocale,
  registerI18nextNamespace,
} from "./i18next";

export type NonDefaultLocale = Exclude<SupportedLocale, typeof DEFAULT_LOCALE>;

export type LocalePackLoaders<Messages extends Record<string, string>> = {
  readonly [L in NonDefaultLocale]: () => Promise<{
    readonly default: Messages;
  }>;
};

export type TranslateFn<Messages extends Record<string, string>> = (
  key: keyof Messages & string,
  params?: Readonly<Record<string, string | number>>,
) => string;

export interface I18nNamespace<Messages extends Record<string, string>> {
  readonly ns: string;
  readonly defaultMessages: Messages;
  loadLocale(locale: SupportedLocale): Promise<Messages>;
}

export function createI18nNamespace<
  const Messages extends Record<string, string>,
>(
  ns: string,
  defaultMessages: Messages,
  loaders: LocalePackLoaders<Record<keyof Messages, string>>,
): I18nNamespace<Record<keyof Messages, string>> {
  type NormalizedMessages = Record<keyof Messages, string>;
  const normalizedDefault = defaultMessages as NormalizedMessages;

  registerI18nextNamespace(ns, normalizedDefault, loaders);

  function loadLocale(locale: SupportedLocale): Promise<NormalizedMessages> {
    if (locale === DEFAULT_LOCALE) {
      return Promise.resolve(normalizedDefault);
    }
    return loadI18nextNamespaceLocale(ns, locale).then(() => {
      const bundle = appI18next.getResourceBundle(locale, ns) as
        | NormalizedMessages
        | undefined;
      return bundle ?? normalizedDefault;
    });
  }

  return {
    ns,
    defaultMessages: normalizedDefault,
    loadLocale,
  };
}

export interface UseNamespaceI18nResult<
  Messages extends Record<string, string>,
> {
  readonly locale: SupportedLocale;
  readonly preference: AppLocalePreference;
  readonly setPreference: (next: AppLocalePreference) => void;
  readonly t: TranslateFn<Messages>;
}

export function useNamespaceI18n<Messages extends Record<string, string>>(
  namespace: I18nNamespace<Messages>,
): UseNamespaceI18nResult<Messages> {
  const locale = useResolvedLocale();
  const preference = useLocalePreference();

  const { t: i18nextT } = useTranslation(namespace.ns, {
    i18n: appI18next,
    useSuspense: false,
  });

  React.useEffect(() => {
    if (locale !== DEFAULT_LOCALE) {
      void namespace.loadLocale(locale);
    }
  }, [locale, namespace]);

  const t = React.useCallback<TranslateFn<Messages>>(
    (key, params) =>
      i18nextT(key, {
        ...(params ?? {}),
        lng: locale,
        defaultValue: namespace.defaultMessages[key] ?? key,
      }),
    [i18nextT, locale, namespace.defaultMessages],
  );

  return {
    locale,
    preference,
    setPreference: setPreferredLocale,
    t,
  };
}
