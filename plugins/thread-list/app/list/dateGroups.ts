import type { ProjectThreadItem } from "../model/project-thread-groups.js";
import type { SidebarThread } from "../model/sidebar-thread.js";
import type { ChronologicalSort } from "../../shared/preferences.js";

function groupTimestamp(
  thread: SidebarThread,
  sort: "updated" | "created",
  now: Date,
): number {
  if (sort === "created") return thread.createdAt;
  if (thread.status === "active") return now.getTime();
  return thread.latestAttentionAt;
}

export function getDateGroupLabels(
  items: readonly ProjectThreadItem[],
  sort: ChronologicalSort,
  now: Date,
): (string | null)[] {
  if (sort === "alpha") return items.map(() => null);
  const field = sort === "created" ? "created" : "updated";
  const calendarDay = (date: Date) =>
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
  const today = calendarDay(now);
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long" });
  const month = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  });
  let previousLabel: string | null = null;
  return items.map((item) => {
    if (item.kind === "section") return null;
    const thread =
      item.kind === "thread" ? item.node.thread : item.group.nodes[0].thread;
    const date = new Date(groupTimestamp(thread, field, now));
    const daysAgo = today - calendarDay(date);
    const label =
      daysAgo <= 0
        ? "Today"
        : daysAgo === 1
          ? "Yesterday"
          : daysAgo < 7
            ? weekday.format(date)
            : daysAgo < 30
              ? "Previous 30 days"
              : month.format(date);
    if (label === previousLabel) return null;
    previousLabel = label;
    return label;
  });
}
