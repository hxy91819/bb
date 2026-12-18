import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  SessionImportCommitRequest,
  SessionImportCommitResponse,
} from "@bb/server-contract";
import {
  commitSessionImport,
  fetchSessionImportProviders,
  fetchSessionImportSessions,
} from "@/lib/session-import-api";
import { SIDEBAR_NAVIGATION_QUERY_KEY, THREADS_QUERY_KEY } from "./query-keys";

export const SESSION_IMPORT_QUERY_KEY = "sessionImport";

export function useSessionImportProviders(args: {
  hostId?: string;
  enabled: boolean;
}) {
  return useQuery({
    queryKey: [SESSION_IMPORT_QUERY_KEY, "providers", args.hostId ?? "auto"],
    queryFn: ({ signal }) =>
      fetchSessionImportProviders(
        args.hostId ? { hostId: args.hostId } : {},
        signal,
      ),
    enabled: args.enabled,
    staleTime: 15_000,
    retry: false,
  });
}

export function useSessionImportSessions(args: {
  hostId: string | null;
  providerId: string | null;
  sourceId?: string;
  archived?: boolean;
  enabled: boolean;
}) {
  return useInfiniteQuery({
    queryKey: [
      SESSION_IMPORT_QUERY_KEY,
      "sessions",
      args.hostId,
      args.providerId,
      args.sourceId ?? "default",
      args.archived === true ? "archived" : "active",
    ],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => {
      if (args.hostId === null || args.providerId === null) {
        throw new Error("Missing host or provider selection");
      }
      return fetchSessionImportSessions(
        {
          hostId: args.hostId,
          providerId: args.providerId,
          ...(args.sourceId ? { sourceId: args.sourceId } : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
          ...(args.archived !== undefined ? { archived: args.archived } : {}),
        },
        signal,
      );
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: args.enabled && args.hostId !== null && args.providerId !== null,
    staleTime: 10_000,
    retry: false,
  });
}

export function useCommitSessionImport() {
  const queryClient = useQueryClient();
  return useMutation<
    SessionImportCommitResponse,
    Error,
    SessionImportCommitRequest
  >({
    mutationFn: (input) => commitSessionImport(input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: [SESSION_IMPORT_QUERY_KEY],
        }),
        queryClient.invalidateQueries({
          queryKey: [SIDEBAR_NAVIGATION_QUERY_KEY],
        }),
        queryClient.invalidateQueries({
          queryKey: [THREADS_QUERY_KEY],
        }),
        queryClient.invalidateQueries({
          queryKey: ["projects"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["hostDiscoveredRepos"],
        }),
      ]);
    },
  });
}
