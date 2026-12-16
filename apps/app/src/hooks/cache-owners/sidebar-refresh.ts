import type { QueryClient } from "@tanstack/react-query";
import { sidebarNavigationQueryKey } from "../queries/query-keys";

const schedulers = new WeakMap<QueryClient, () => void>();

export function registerSidebarRefreshScheduler(
  queryClient: QueryClient,
  schedule: () => void,
) {
  schedulers.set(queryClient, schedule);
  return () => {
    if (schedulers.get(queryClient) === schedule) {
      schedulers.delete(queryClient);
    }
  };
}

export function scheduleSidebarRefresh(queryClient: QueryClient): void {
  const schedule = schedulers.get(queryClient);
  if (schedule) {
    schedule();
    return;
  }
  void queryClient.invalidateQueries({ queryKey: sidebarNavigationQueryKey() });
}
