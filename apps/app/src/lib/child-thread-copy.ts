import { DEFAULT_LOCALE, type SupportedLocale } from "@bb/domain";
import { getDocumentLocale } from "@bb/shared-ui/lib/document-locale";

export const CHILD_THREAD_NOUN = "child thread";

export function childThreadNoun(
  count: number,
  locale: SupportedLocale = getDocumentLocale(),
): string {
  if (locale === "zh-CN") return "个子会话";
  if (locale === "zh-TW") return "個子對話";
  return count === 1 ? CHILD_THREAD_NOUN : `${CHILD_THREAD_NOUN}s`;
}

export function formatChildThreadCount(
  count: number,
  locale: SupportedLocale = getDocumentLocale(),
): string {
  if (locale !== DEFAULT_LOCALE) {
    return `${count} ${childThreadNoun(count, locale)}`;
  }
  return `${count} ${childThreadNoun(count, locale)}`;
}
