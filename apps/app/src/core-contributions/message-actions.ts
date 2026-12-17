import { toast } from "sonner";
import {
  experimental_MESSAGE_ACTION_GROUPS as GROUPS,
  type ComposerAttachment,
  type ExperimentalMessageActionDataInput,
  type PluginComposerApi,
  type ThreadChatMessageReference,
} from "@get-bb/plugin-sdk";
import {
  definePluginApp,
  experimental_appendQuoteToDraft,
  experimental_copyToClipboard,
  experimental_showErrorToast,
  experimental_useProviders as useProviders,
  experimental_useThread as useThread,
} from "@get-bb/plugin-sdk/app";
import { COMPACT_VIEWPORT_QUERY } from "@bb/shared-ui/hooks/use-compact-viewport";
import {
  createSharedTranslator,
  getDocumentLocale,
} from "@bb/shared-ui/lib/document-locale";

const messageActionsI18n = createSharedTranslator({
  en: {
    copied: "Copied",
    copiedTextOnly: "Copied text; image could not be copied",
    failedToCopy: "Failed to copy",
    copyLink: "Copy link",
    messageLinkCopied: "Message link copied",
    failedToCopyMessageLink: "Failed to copy message link",
    copyMessage: "Copy message",
    editMessage: "Edit message",
    addToChat: "Add to chat",
    forkIntoNewThread: "Fork into new thread",
    failedToForkThread: "Failed to fork thread.",
  },
  "zh-CN": {
    copied: "已复制",
    copiedTextOnly: "已复制文本；图片无法复制",
    failedToCopy: "复制失败",
    copyLink: "复制链接",
    messageLinkCopied: "消息链接已复制",
    failedToCopyMessageLink: "复制消息链接失败",
    copyMessage: "复制消息",
    editMessage: "编辑消息",
    addToChat: "添加到对话",
    forkIntoNewThread: "复刻为新会话",
    failedToForkThread: "复刻会话失败。",
  },
  "zh-TW": {
    copied: "已複製",
    copiedTextOnly: "已複製文字；圖片無法複製",
    failedToCopy: "複製失敗",
    copyLink: "複製連結",
    messageLinkCopied: "訊息連結已複製",
    failedToCopyMessageLink: "複製訊息連結失敗",
    copyMessage: "複製訊息",
    editMessage: "編輯訊息",
    addToChat: "加入對話",
    forkIntoNewThread: "分支為新對話",
    failedToForkThread: "分支對話失敗。",
  },
});

function copyableText(message: ThreadChatMessageReference): string {
  return message.role === "user" ? message.text.trim() : message.text;
}

function hasCopyableContent(message: ThreadChatMessageReference): boolean {
  return (
    copyableText(message).length > 0 ||
    message.experimental_imageUrls.length > 0
  );
}

async function copyMessage(
  message: ThreadChatMessageReference,
  announceSuccess: boolean,
): Promise<boolean> {
  const locale = getDocumentLocale();
  const text = copyableText(message);
  const imageUrl = message.experimental_imageUrls[0];
  if (
    await experimental_copyToClipboard(
      imageUrl === undefined ? { text } : { text, imageUrl },
    )
  ) {
    if (announceSuccess)
      toast.success(messageActionsI18n.translate(locale, "copied"));
    return true;
  }
  if (
    imageUrl !== undefined &&
    text.length > 0 &&
    (await experimental_copyToClipboard({ text }))
  ) {
    toast.success(messageActionsI18n.translate(locale, "copiedTextOnly"));
    return true;
  }
  toast.error(messageActionsI18n.translate(locale, "failedToCopy"));
  return false;
}

function addToChat(
  composer: PluginComposerApi,
  text: string,
  attachments: readonly ComposerAttachment[] = [],
): void {
  if (
    window.matchMedia(COMPACT_VIEWPORT_QUERY).matches &&
    document.activeElement instanceof HTMLElement
  ) {
    document.activeElement.blur();
  }
  composer.replace((current) =>
    experimental_appendQuoteToDraft(current, text, attachments),
  );
  composer.focus();
}

function useForkable({ threadId }: ExperimentalMessageActionDataInput) {
  const { thread } = useThread(threadId);
  const { providers } = useProviders();
  return (
    thread !== null &&
    thread.environmentId !== null &&
    thread.archivedAt === null &&
    providers.some(
      (provider) =>
        provider.id === thread.providerId && provider.capabilities.supportsFork,
    )
  );
}

const forksInFlight = new Set<string>();

export default definePluginApp((app) => {
  app.slots.messageAction({
    id: "copyLink",
    title: "Copy link",
    icon: "Link",
    experimental_placement: "menu",
    experimental_group: GROUPS.copy,
    experimental_order: 10,
    experimental_item: ({ message, navigate }) =>
      message.experimental_settled
        ? {
            label: messageActionsI18n.translate(
              getDocumentLocale(),
              "copyLink",
            ),
            async run() {
              const locale = getDocumentLocale();
              const url = new URL(
                navigate.experimental_threadHref(message.threadId, {
                  messageSeq: message.experimental_messageSeq,
                }),
                window.location.origin,
              ).toString();
              if (await experimental_copyToClipboard({ text: url })) {
                toast.success(
                  messageActionsI18n.translate(locale, "messageLinkCopied"),
                );
              } else {
                toast.error(
                  messageActionsI18n.translate(
                    locale,
                    "failedToCopyMessageLink",
                  ),
                );
              }
            },
          }
        : null,
  });
  app.slots.messageAction({
    id: "copy",
    title: "Copy message",
    icon: "Copy",
    experimental_group: GROUPS.copy,
    experimental_order: 20,
    experimental_item: ({ message }) =>
      hasCopyableContent(message)
        ? {
            label: messageActionsI18n.translate(
              getDocumentLocale(),
              "copyMessage",
            ),
            async run({ invokedFrom, confirm }) {
              if (await copyMessage(message, invokedFrom !== "button")) {
                confirm();
              }
            },
          }
        : null,
  });
  app.slots.messageAction({
    id: "edit",
    title: "Edit message",
    icon: "Edit",
    experimental_group: GROUPS.edit,
    experimental_order: 10,
    experimental_item: ({ requestEdit }) =>
      requestEdit === null
        ? null
        : {
            label: messageActionsI18n.translate(
              getDocumentLocale(),
              "editMessage",
            ),
            run: () => requestEdit(),
          },
  });
  app.slots.messageAction({
    id: "addToChat",
    title: "Add to chat",
    icon: "MessageSquarePlus",
    experimental_placement: "menu",
    experimental_group: GROUPS.compose,
    experimental_order: 10,
    experimental_item: ({ message, composer }) =>
      composer !== null &&
      (hasCopyableContent(message) ||
        message.experimental_attachments.length > 0)
        ? {
            label: messageActionsI18n.translate(
              getDocumentLocale(),
              "addToChat",
            ),
            run: () =>
              addToChat(
                composer,
                copyableText(message),
                message.experimental_attachments,
              ),
          }
        : null,
  });
  app.slots.messageAction({
    id: "addSelectionToChat",
    title: "Add to chat",
    icon: "MessageSquarePlus",
    experimental_group: GROUPS.compose,
    experimental_order: 10,
    experimental_selectionItem: ({ selection, composer }) =>
      composer === null
        ? null
        : {
            label: messageActionsI18n.translate(
              getDocumentLocale(),
              "addToChat",
            ),
            run: () => addToChat(composer, selection.markdown),
          },
  });
  app.slots.messageAction({
    id: "fork",
    title: "Fork into new thread",
    icon: "Fork",
    experimental_placement: "menu",
    experimental_group: GROUPS.branch,
    experimental_order: 10,
    experimental_useData: useForkable,
    experimental_item: ({ message, composer, data: forkable, sdk, navigate }) =>
      message.role !== "assistant" || composer === null || !forkable
        ? null
        : {
            label: messageActionsI18n.translate(
              getDocumentLocale(),
              "forkIntoNewThread",
            ),
            async run() {
              const threadId = message.threadId;
              if (forksInFlight.has(threadId)) return;
              forksInFlight.add(threadId);
              try {
                const fork = await sdk.threads.fork({
                  sourceThreadId: threadId,
                  sourceSeqEnd: message.sourceSeqEnd,
                  origin: "app",
                });
                navigate.toThread(fork.id);
              } catch (error) {
                experimental_showErrorToast({
                  error,
                  fallbackMessage: messageActionsI18n.translate(
                    getDocumentLocale(),
                    "failedToForkThread",
                  ),
                });
              } finally {
                forksInFlight.delete(threadId);
              }
            },
          },
  });
});
