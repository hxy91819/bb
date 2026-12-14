import { resolveSidebarNewThreadProjectId } from "@bb/client-core";
import { useQueryClient } from "@tanstack/react-query";
import type { SidebarBootstrapResponse } from "@bb/server-contract";
import { sidebarNavigationQueryKey } from "@/hooks/queries/query-keys";
import { readCompactSidebarNavigation } from "@/hooks/queries/compact-sidebar-pages";
import { useRouteState } from "@/hooks/useRouteState";
import { useLastSelectedProjectId } from "@/lib/root-compose-selection";
import { useCallback } from "react";
import { useStore } from "jotai";
import { useNavigate } from "react-router-dom";
import { useIsCompactViewport } from "@bb/shared-ui/hooks/use-compact-viewport";
import {
  openNewThread,
  type NewThreadOptions,
} from "@/lib/split-layout/openNewThread";

export function useResolveNewThreadProjectId(): () => string {
  const { projectId: routeProjectId } = useRouteState();
  const rememberedProjectId = useLastSelectedProjectId();
  const queryClient = useQueryClient();
  return useCallback(() => {
    const data =
      queryClient.getQueryData<SidebarBootstrapResponse>(
        sidebarNavigationQueryKey(),
      ) ?? readCompactSidebarNavigation(queryClient);
    return resolveSidebarNewThreadProjectId({
      availableProjectIds: data?.projects?.map((project) => project.id),
      recentThreads: [
        ...(data?.projects ?? []).flatMap((project) => project.threads),
        ...(data?.personalProject?.threads ?? []),
      ],
      rememberedProjectId,
      routeProjectId,
    });
  }, [queryClient, rememberedProjectId, routeProjectId]);
}

export function useOpenNewThread(): (options?: NewThreadOptions) => void {
  const navigate = useNavigate();
  const store = useStore();
  const isCompact = useIsCompactViewport();
  const getDefaultProjectId = useResolveNewThreadProjectId();
  return useCallback(
    (options?: NewThreadOptions) =>
      openNewThread({
        navigate,
        store,
        isCompact,
        ...options,
        projectId: options?.projectId ?? getDefaultProjectId(),
      }),
    [isCompact, navigate, store, getDefaultProjectId],
  );
}
