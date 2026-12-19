import { pickLocaleValue, useDocumentLocale } from "../../lib/document-locale";
import { EmptyState } from "./empty-state";

export const NO_THREADS_MESSAGE = "No threads";

export function ThreadListEmptyState({
  message,
  showIcon = true,
  className,
}: {
  message?: string;
  showIcon?: boolean;
  className?: string;
}) {
  const locale = useDocumentLocale();
  const resolvedMessage =
    message === undefined || message === NO_THREADS_MESSAGE
      ? pickLocaleValue(locale, {
          en: NO_THREADS_MESSAGE,
          "zh-CN": "暂无会话",
          "zh-TW": "尚無對話",
        })
      : message;
  return (
    <EmptyState
      message={resolvedMessage}
      icon={showIcon ? "MessageSquare" : undefined}
      className={className}
      iconClassName="size-3.5 text-subtle-foreground/50"
      messageClassName="text-xs leading-4 text-subtle-foreground/60"
    />
  );
}
