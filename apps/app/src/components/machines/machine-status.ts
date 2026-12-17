import type { Host, MachineLifecycle } from "@bb/domain";
import {
  createSharedTranslator,
  getDocumentLocale,
  type SharedUiLocale,
} from "@bb/shared-ui/lib/document-locale";
import { formatRelativeTime } from "@/lib/relative-time";

export type MachineStatusTone = "online" | "attention" | "failed" | "offline";

const machineStatusI18n = createSharedTranslator({
  en: {
    online: "Online",
    offline: "Offline",
    paused: "Paused",
    pausing: "Pausing",
    resuming: "Resuming",
    removing: "Removing",
    cleanupFailed: "Cleanup failed",
    lastSeen: "last seen {time}",
  },
  "zh-CN": {
    online: "在线",
    offline: "离线",
    paused: "已暂停",
    pausing: "暂停中",
    resuming: "恢复中",
    removing: "移除中",
    cleanupFailed: "清理失败",
    lastSeen: "上次在线：{time}",
  },
  "zh-TW": {
    online: "線上",
    offline: "離線",
    paused: "已暫停",
    pausing: "暫停中",
    resuming: "恢復中",
    removing: "移除中",
    cleanupFailed: "清理失敗",
    lastSeen: "上次在線：{time}",
  },
});

export function machinePhaseLabel(
  lifecycle: MachineLifecycle,
): "Paused" | "Pausing" | "Resuming" | "Removing" | "Cleanup failed" | null {
  if (
    lifecycle.phase === "removing" &&
    lifecycle.teardown?.status === "failed"
  ) {
    return "Cleanup failed";
  }
  if (lifecycle.phase === "suspending") return "Pausing";
  if (lifecycle.phase === "suspended") return "Paused";
  if (lifecycle.phase === "resuming") return "Resuming";
  if (lifecycle.phase === "removing") return "Removing";
  return null;
}

function localizedPhaseLabel(
  phase: ReturnType<typeof machinePhaseLabel>,
  locale: SharedUiLocale,
): string | null {
  switch (phase) {
    case "Paused":
      return machineStatusI18n.translate(locale, "paused");
    case "Pausing":
      return machineStatusI18n.translate(locale, "pausing");
    case "Resuming":
      return machineStatusI18n.translate(locale, "resuming");
    case "Removing":
      return machineStatusI18n.translate(locale, "removing");
    case "Cleanup failed":
      return machineStatusI18n.translate(locale, "cleanupFailed");
    case null:
      return null;
  }
}

export function machineStatusTone(host: Host): MachineStatusTone {
  if (machinePhaseLabel(host.lifecycle) === "Cleanup failed") return "failed";
  if (
    host.lifecycle.phase === "removing" ||
    host.lifecycle.phase === "suspending" ||
    host.lifecycle.phase === "resuming"
  )
    return "attention";
  return host.status === "connected" ? "online" : "offline";
}

export function machineStatusLabel({
  host,
  now,
  locale = getDocumentLocale(),
}: {
  host: Host;
  now: number;
  locale?: SharedUiLocale;
}): string {
  const parts: string[] = [];
  const phase = localizedPhaseLabel(machinePhaseLabel(host.lifecycle), locale);
  parts.push(
    phase ??
      machineStatusI18n.translate(
        locale,
        host.status === "connected" ? "online" : "offline",
      ),
  );
  if (host.lifecycle.message !== null) parts.push(host.lifecycle.message);
  else if (host.status !== "connected" && host.lastSeenAt !== null) {
    parts.push(
      machineStatusI18n.translate(locale, "lastSeen", {
        time: formatRelativeTime({ timestamp: host.lastSeenAt, now }),
      }),
    );
  }
  return parts.join(" · ");
}

export function canReconnectMachine(host: Host): boolean {
  return host.status !== "connected" && host.lifecycle.phase === "active";
}

export function canForceRemoveMachine(host: Host): boolean {
  return (
    host.status !== "connected" &&
    host.lifecycle.phase === "removing" &&
    host.lifecycle.teardown?.status === "failed"
  );
}
