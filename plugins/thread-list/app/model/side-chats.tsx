import { useEffect, useState, useMemo } from "react";
import { atom, useAtomValue, useStore } from "jotai";
import {
  ThreadChat,
  useSdk,
  type PluginBrowserBbSdk,
  type ExperimentalThreadActionTabProps,
} from "@get-bb/plugin-sdk/app";

type SideChat = Pick<
  Awaited<ReturnType<PluginBrowserBbSdk["threads"]["list"]>>[number],
  | "id"
  | "sourceThreadId"
  | "title"
  | "titleFallback"
  | "lastReadAt"
  | "latestAttentionAt"
>;

export const sideChatsAtom = atom<readonly SideChat[]>([]);

function sameSideChats(
  previous: readonly SideChat[],
  next: readonly SideChat[],
) {
  return (
    previous.length === next.length &&
    previous.every((chat, index) => {
      const other = next[index];
      return (
        other !== undefined &&
        chat.id === other.id &&
        chat.sourceThreadId === other.sourceThreadId &&
        chat.title === other.title &&
        chat.titleFallback === other.titleFallback &&
        chat.lastReadAt === other.lastReadAt &&
        chat.latestAttentionAt === other.latestAttentionAt
      );
    })
  );
}

type Store = ReturnType<typeof useStore>;
const sessions = new WeakMap<Store, { consumers: number; stop: () => void }>();

export function isSideChatUnread(
  chat: Pick<SideChat, "lastReadAt" | "latestAttentionAt">,
): boolean {
  return (chat.lastReadAt ?? 0) < chat.latestAttentionAt;
}

export function useSideChatsSync(): void {
  const sdk = useSdk();
  const store = useStore();
  useEffect(() => {
    let session = sessions.get(store);
    if (!session) {
      session = { consumers: 0, stop: startSync(sdk, store) };
      sessions.set(store, session);
    }
    session.consumers++;
    return () => {
      if (--session.consumers === 0) {
        sessions.delete(store);
        session.stop();
      }
    };
  }, [sdk, store]);
}

function startSync(sdk: PluginBrowserBbSdk, store: Store) {
  const controller = new AbortController();
  let known = new Set(store.get(sideChatsAtom).map((chat) => chat.id));
  const changedDuringLoad = new Set<string>();
  let loading = false;
  let pending = false;
  let timer: number | undefined;
  const schedule = (delay: number) => {
    if (timer !== undefined || controller.signal.aborted) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      if (loading) pending = true;
      else void refresh();
    }, delay);
  };
  const refresh = async () => {
    if (loading || document.visibilityState === "hidden") return;
    window.clearTimeout(timer);
    timer = undefined;
    loading = true;
    try {
      const chats: SideChat[] = [];
      for (let offset = 0; ; offset += 100) {
        const page = await sdk.threads.list({
          archived: false,
          includeHidden: true,
          originKind: "fork",
          originPluginId: "side-chat",
          limit: 100,
          offset,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        chats.push(
          ...page.filter(
            (chat) =>
              chat.visibility === "hidden" &&
              chat.sourceThreadId !== null &&
              chat.archivedAt === null &&
              chat.deletedAt === null,
          ),
        );
        if (page.length < 100) break;
      }
      known = new Set(chats.map((chat) => chat.id));
      if (chats.some((chat) => changedDuringLoad.has(chat.id))) pending = true;
      store.set(sideChatsAtom, (previous) =>
        sameSideChats(previous, chats) ? previous : chats,
      );
    } catch (error) {
      if (!controller.signal.aborted) {
        console.warn("Loading side chats failed", error);
        schedule(3000);
      }
    } finally {
      changedDuringLoad.clear();
      loading = false;
      if (pending) {
        pending = false;
        schedule(0);
      }
    }
  };
  const unsubscribe = sdk.subscribe({
    event: "thread:changed",
    callback: ({ id, changes }) => {
      const mayShiftPageBoundary =
        loading &&
        (changes.includes("pin-state-changed") ||
          changes.includes("thread-deleted"));
      if (
        !id ||
        changes.includes("thread-created") ||
        changes.includes("archived-changed") ||
        changes.includes("title-changed") ||
        mayShiftPageBoundary ||
        known.has(id)
      ) {
        schedule(250);
      } else if (loading) {
        changedDuringLoad.add(id);
      }
    },
  });
  const unsubscribeConnection = sdk.subscribe({
    event: "realtime:connection",
    callback: ({ state }) => {
      if (state === "connected") schedule(250);
    },
  });
  schedule(250);
  let resumeEvent: { type: string; time: number } | null = null;
  const onBlur = () => {
    resumeEvent = null;
  };
  const onResume = (event: Event) => {
    if (document.visibilityState === "hidden") {
      resumeEvent = null;
      return;
    }
    const time = performance.now();
    if (
      resumeEvent &&
      resumeEvent.type !== event.type &&
      time - resumeEvent.time < 3000
    ) {
      resumeEvent = null;
      return;
    }
    resumeEvent = { type: event.type, time };
    void refresh();
  };
  window.addEventListener("blur", onBlur);
  window.addEventListener("focus", onResume);
  document.addEventListener("visibilitychange", onResume);
  return () => {
    controller.abort();
    unsubscribe();
    unsubscribeConnection();
    window.clearTimeout(timer);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("focus", onResume);
    document.removeEventListener("visibilitychange", onResume);
  };
}

export function SideChatsSync() {
  useSideChatsSync();
  return null;
}

const unreadOwnersAtom = atom((get) => {
  const owners = new Set<string>();
  for (const chat of get(sideChatsAtom))
    if (chat.sourceThreadId && isSideChatUnread(chat))
      owners.add(chat.sourceThreadId);
  return owners;
});

export function useUnreadSideChats(
  threadId: string,
  collapsed: readonly { id: string; isArchived: boolean }[],
): boolean {
  const unread = useMemo(
    () =>
      atom((get) => {
        const owners = get(unreadOwnersAtom);
        return (
          owners.has(threadId) ||
          collapsed.some(
            (thread) => !thread.isArchived && owners.has(thread.id),
          )
        );
      }),
    [threadId, collapsed],
  );
  return useAtomValue(unread);
}

export function SideChatsPanel({ threadId }: ExperimentalThreadActionTabProps) {
  useSideChatsSync();
  const chats = useAtomValue(sideChatsAtom).filter(
    (chat) => chat.sourceThreadId === threadId,
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = chats.find((chat) => chat.id === selectedId);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-col gap-1 overflow-auto border-b p-2 max-h-40">
        {chats.length === 0 && (
          <span className="text-sm text-muted-foreground">No side chats</span>
        )}
        {chats.map((chat) => (
          <button
            key={chat.id}
            type="button"
            aria-pressed={chat.id === selectedId}
            onClick={() => setSelectedId(chat.id)}
            className="flex items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-surface-hover aria-pressed:bg-surface-hover"
          >
            {isSideChatUnread(chat) && (
              <span
                role="img"
                aria-label="Unread side chat"
                className="size-1.5 shrink-0 rounded-full bg-current"
              />
            )}
            <span className="truncate">
              {chat.title ?? chat.titleFallback ?? "Side chat"}
            </span>
          </button>
        ))}
      </div>
      {selected && (
        <ThreadChat
          key={selected.id}
          threadId={selected.id}
          variant="compact"
          layout="contained"
          permissionPolicy="editable"
          className="min-h-0 flex-1"
        />
      )}
    </div>
  );
}
