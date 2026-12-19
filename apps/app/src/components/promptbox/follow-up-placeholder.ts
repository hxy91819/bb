import type { ThreadRuntimeDisplayStatus } from "@bb/domain";
import { assertNever } from "@bb/core-ui";
import { createAppI18n, getAppI18nLocale } from "@/lib/i18n/create-namespace";

const followUpPlaceholderI18n = createAppI18n(
  "components-promptbox-follow-up-placeholder",
  {
    en: {
      provisioning: "Setting up environment...",
      starting: "Starting thread...",
      stopping: "Queue a message to run after the stop",
      waitingForHost: "Queue a message for when the host reconnects",
      error: "Send a follow-up message",
      defaultFull:
        "Ask for a follow-up. @ to mention files, folders, sections, or threads",
      provisioningCompact: "Setting up...",
      startingCompact: "Starting...",
      stoppingCompact: "Queue for after the stop",
      waitingForHostCompact: "Queue for when the host is back",
      errorCompact: "Send a follow-up",
      defaultCompact: "Ask a follow-up",
    },
    "zh-CN": {
      provisioning: "正在准备运行环境...",
      starting: "正在启动会话...",
      stopping: "排队发送（停止后执行）",
      waitingForHost: "排队发送（主机重连后执行）",
      error: "发送后续消息",
      defaultFull: "继续追问，输入 @ 引用文件、文件夹、分组或会话",
      provisioningCompact: "正在准备...",
      startingCompact: "正在启动...",
      stoppingCompact: "停止后排队执行",
      waitingForHostCompact: "重连后排队执行",
      errorCompact: "发送追问",
      defaultCompact: "继续追问",
    },
    "zh-TW": {
      provisioning: "正在準備執行環境...",
      starting: "正在啟動對話...",
      stopping: "排隊傳送（停止後執行）",
      waitingForHost: "排隊傳送（主機重新連線後執行）",
      error: "傳送後續訊息",
      defaultFull: "繼續追問，輸入 @ 引用檔案、資料夾、分組或對話",
      provisioningCompact: "正在準備...",
      startingCompact: "正在啟動...",
      stoppingCompact: "停止後排隊執行",
      waitingForHostCompact: "重新連線後排隊執行",
      errorCompact: "傳送追問",
      defaultCompact: "繼續追問",
    },
  },
);

export function getFollowUpPromptPlaceholder(
  displayStatus: ThreadRuntimeDisplayStatus,
  locale: string = getAppI18nLocale(),
): string {
  switch (displayStatus) {
    case "provisioning":
      return followUpPlaceholderI18n.translate(locale, "provisioning");
    case "starting":
      return followUpPlaceholderI18n.translate(locale, "starting");
    case "stopping":
      return followUpPlaceholderI18n.translate(locale, "stopping");
    case "waiting-for-host":
      return followUpPlaceholderI18n.translate(locale, "waitingForHost");
    case "error":
      return followUpPlaceholderI18n.translate(locale, "error");
    case "pending":
    case "idle":
    case "active":
      return followUpPlaceholderI18n.translate(locale, "defaultFull");
    default:
      return assertNever(displayStatus);
  }
}

export function getCompactFollowUpPromptPlaceholder(
  displayStatus: ThreadRuntimeDisplayStatus,
  locale: string = getAppI18nLocale(),
): string {
  switch (displayStatus) {
    case "provisioning":
      return followUpPlaceholderI18n.translate(locale, "provisioningCompact");
    case "starting":
      return followUpPlaceholderI18n.translate(locale, "startingCompact");
    case "stopping":
      return followUpPlaceholderI18n.translate(locale, "stoppingCompact");
    case "waiting-for-host":
      return followUpPlaceholderI18n.translate(locale, "waitingForHostCompact");
    case "error":
      return followUpPlaceholderI18n.translate(locale, "errorCompact");
    case "pending":
    case "idle":
    case "active":
      return followUpPlaceholderI18n.translate(locale, "defaultCompact");
    default:
      return assertNever(displayStatus);
  }
}
