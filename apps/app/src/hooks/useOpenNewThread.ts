import { resolveSidebarNewThreadProjectId } from "@bb/client-core";
import { useSidebarNavigation } from "@/hooks/queries/sidebar-navigation-query";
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

export function useDefaultNewThreadProjectId(): string {
  const { projectId: routeProjectId } = useRouteState();
  const rememberedProjectId = useLastSelectedProjectId();
  const { data } = useSidebarNavigation();
  return resolveSidebarNewThreadProjectId({
    availableProjectIds: data?.projects?.map((project) => project.id),
    recentThreads: [
      ...(data?.projects ?? []).flatMap((project) => project.threads),
      ...(data?.personalProject?.threads ?? []),
    ],
    rememberedProjectId,
    routeProjectId,
  });
}

export function useOpenNewThread(): (options?: NewThreadOptions) => void {
  const navigate = useNavigate();
  const store = useStore();
  const isCompact = useIsCompactViewport();
  const defaultProjectId = useDefaultNewThreadProjectId();
  return useCallback(
    (options?: NewThreadOptions) =>
      openNewThread({ navigate, store, isCompact, ...options, projectId: options?.projectId ?? defaultProjectId }),
    [isCompact, navigate, store, defaultProjectId],
  );
}
