import { createAppI18n, getAppI18nLocale } from "@/lib/i18n/create-namespace";

export const CHILD_THREAD_NOUN = "child thread";

const childThreadCopyI18n = createAppI18n("child-thread-copy", {
  en: {
    singularNoun: CHILD_THREAD_NOUN,
    pluralNoun: `${CHILD_THREAD_NOUN}s`,
    countSingular: "{count} child thread",
    countPlural: "{count} child threads",
    andCount: "and {countLabel}",
  },
  "zh-CN": {
    singularNoun: "个子会话",
    pluralNoun: "个子会话",
    countSingular: "{count} 个子会话",
    countPlural: "{count} 个子会话",
    andCount: "以及 {countLabel}",
  },
  "zh-TW": {
    singularNoun: "個子對話",
    pluralNoun: "個子對話",
    countSingular: "{count} 個子對話",
    countPlural: "{count} 個子對話",
    andCount: "以及 {countLabel}",
  },
});

export function childThreadNoun(
  count: number,
  locale: string = getAppI18nLocale(),
): string {
  return childThreadCopyI18n.translate(
    locale,
    count === 1 ? "singularNoun" : "pluralNoun",
  );
}

export function formatChildThreadCount(
  count: number,
  locale: string = getAppI18nLocale(),
): string {
  return childThreadCopyI18n.translate(
    locale,
    count === 1 ? "countSingular" : "countPlural",
    { count },
  );
}

export function formatAndChildThreadCount(
  count: number,
  locale: string = getAppI18nLocale(),
): string {
  return childThreadCopyI18n.translate(locale, "andCount", {
    countLabel: formatChildThreadCount(count, locale),
  });
}
