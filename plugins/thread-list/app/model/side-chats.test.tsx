// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PluginBrowserBbSdk } from "@get-bb/plugin-sdk/app";
import { getDefaultStore } from "jotai";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import {
  installTestPluginRuntime,
  renderSlot,
} from "@get-bb/plugin-sdk/testing/app";

installTestPluginRuntime();
const { SideChatsSync, SideChatsPanel, sideChatsAtom, useUnreadSideChats } =
  await import("./side-chats.js");

function listedChat(overrides: Parameters<typeof makeThreadResponse>[0]) {
  return {
    ...makeThreadResponse(overrides),
    activity: {
      activeBackgroundAgentCount: 0,
      activeBackgroundCommandCount: 0,
      activeGoalCount: 0,
      activePlanModeCount: 0,
      activeWorkflowCount: 0,
    },
    environmentBranchName: null,
    environmentHostLifecycle: null,
    environmentStatus: null,
    statusChangedAt: 0,
    environmentHostId: null,
    environmentIsWorktree: null,
    environmentName: null,
    environmentPath: null,
    environmentProviderId: null,
    environmentWorkspaceDisplayKind: "other" as const,
    hasPendingInteraction: false,
    pinSortKey: null,
    queuedWork: "none" as const,
    runtime: { failure: null, displayStatus: "idle" as const },
  };
}

function subscriptions() {
  const dispose = vi.fn();
  let notify!: (
    id: string,
    change?:
      | "thread-created"
      | "archived-changed"
      | "title-changed"
      | "read-state-changed"
      | "pin-state-changed"
      | "thread-deleted",
  ) => void;
  let connected!: (reconnected: boolean) => void;
  const subscribe = vi.fn(
    (subscription: Parameters<PluginBrowserBbSdk["subscribe"]>[0]) => {
      if (subscription.event === "thread:changed") {
        notify = (id, change = "read-state-changed") =>
          subscription.callback({
            type: "changed",
            entity: "thread",
            id,
            changes: [change],
          });
      }
      if (subscription.event === "realtime:connection") {
        connected = (reconnected) =>
          subscription.callback({
            state: "connected",
            reconnected,
            reconnectDelayMs: null,
          });
      }
      return dispose;
    },
  );
  return {
    subscribe,
    dispose,
    notify: (...args: Parameters<typeof notify>) => notify(...args),
    connected: (reconnected: boolean) => connected(reconnected),
  };
}

afterEach(() => {
  cleanup();
  getDefaultStore().set(sideChatsAtom, []);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("side-chat unread", () => {
  it("shares one subscription, stays idle and coalesces changes until the last consumer leaves", async () => {
    vi.useFakeTimers();
    const rows = Array.from({ length: 101 }, (_, i) =>
      listedChat({
        id: String(i),
        sourceThreadId: i === 100 ? "owner" : "other",
        visibility: "hidden",
        latestAttentionAt: 200,
        lastReadAt: 100,
      }),
    );
    let read = false;
    const list = vi.fn(async ({ offset = 0 }: { offset?: number } = {}) => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      return rows.slice(offset, offset + 100).map((row) => ({
        ...row,
        lastReadAt: read ? 200 : 100,
      }));
    });
    const { subscribe, notify, connected, dispose } = subscriptions();
    const sdk = { subscribe, threads: { list } };
    function Sidebar() {
      const unread = useUnreadSideChats("owner", []);
      return (
        <>
          <SideChatsSync />
          <span>{unread ? "Unread" : "Read"}</span>
        </>
      );
    }
    const sidebar = renderSlot({ component: Sidebar }, {}, { sdk });
    const panel = renderSlot(
      { component: SideChatsPanel },
      { threadId: "owner", environment: null, params: null },
      { sdk },
    );
    connected(false);
    await advance(350);
    fireEvent.focus(window);
    await advance(100);
    expect(list.mock.calls.map(([options]) => options?.offset)).toEqual([
      0, 100,
    ]);
    expect(getDefaultStore().get(sideChatsAtom)).toHaveLength(101);
    expect(screen.getByText("Unread")).toBeDefined();
    expect(screen.getByRole("img")).toBeDefined();
    expect(subscribe).toHaveBeenCalledTimes(2);
    notify("unrelated");
    await advance(9000);
    expect(list).toHaveBeenCalledTimes(2);
    read = true;
    notify("100");
    notify("100");
    await advance(500);
    expect(list).toHaveBeenCalledTimes(4);
    expect(screen.getByText("Read")).toBeDefined();
    expect(screen.queryByRole("img")).toBeNull();
    read = false;
    connected(true);
    await advance(350);
    sidebar.lifecycle.unmount();
    await advance(100);
    expect(screen.getByRole("img")).toBeDefined();
    expect(list).toHaveBeenCalledTimes(6);
    panel.lifecycle.unmount();
    await advance(6000);
    fireEvent.focus(window);
    expect(list).toHaveBeenCalledTimes(6);
    expect(dispose).toHaveBeenCalledTimes(2);
  });

  it.each(["thread-created", "archived-changed"] as const)(
    "shows a newly available chat after %s without refocusing",
    async (change) => {
      vi.useFakeTimers();
      const { subscribe, notify } = subscriptions();
      const rows: ReturnType<typeof listedChat>[] = [];
      renderSlot(
        { component: SideChatsPanel },
        { threadId: "owner", environment: null, params: null },
        { sdk: { subscribe, threads: { list: async () => [...rows] } } },
      );
      await advance(500);
      expect(screen.getByText("No side chats")).toBeDefined();
      rows.push(
        listedChat({
          id: "side",
          visibility: "hidden",
          sourceThreadId: "owner",
          title: "Available",
        }),
      );
      notify("side", change);
      await advance(500);
      expect(screen.getByRole("button", { name: /Available/ })).toBeDefined();
    },
  );

  it("recovers from a temporary list failure without another event", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const chat = listedChat({
      id: "side",
      sourceThreadId: "owner",
      visibility: "hidden",
      title: "Recovered",
    });
    const list = vi
      .fn(async () => [chat])
      .mockRejectedValueOnce(new Error("offline"));
    renderSlot(
      { component: SideChatsPanel },
      { threadId: "owner", environment: null, params: null },
      { sdk: { subscribe: subscriptions().subscribe, threads: { list } } },
    );
    await advance(250);
    expect(list).toHaveBeenCalledTimes(1);
    await advance(2999);
    expect(screen.getByText("No side chats")).toBeDefined();
    await advance(1);
    expect(screen.getByRole("button", { name: /Recovered/ })).toBeDefined();
    await advance(6000);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it.each(["pin-state-changed", "thread-deleted"] as const)(
    "keeps the unread chat when %s shifts it across a page boundary",
    async (change) => {
      vi.useFakeTimers();
      const { subscribe, notify } = subscriptions();
      const rows = Array.from({ length: 101 }, (_, i) =>
        listedChat({
          id: String(i),
          sourceThreadId: "owner",
          visibility: i === 100 ? "hidden" : "visible",
          latestAttentionAt: 200,
          lastReadAt: 100,
        }),
      );
      let shifted = false;
      const list = async ({ offset = 0 }: { offset?: number } = {}) => {
        if (offset === 100 && !shifted) {
          shifted = true;
          if (change === "pin-state-changed") {
            const pinned = rows.pop()!;
            rows.unshift(pinned);
            notify(pinned.id, change);
          } else {
            const deleted = rows.shift()!;
            setTimeout(() => notify(deleted.id, change), 100);
          }
        }
        return rows.slice(offset, offset + 100);
      };
      renderSlot(
        { component: SideChatsPanel },
        { threadId: "owner", environment: null, params: null },
        { sdk: { subscribe, threads: { list } } },
      );
      await advance(1000);
      expect(
        screen.getByRole("img", { name: "Unread side chat" }),
      ).toBeDefined();
    },
  );

  it("discovers a newly hidden chat and reconciles reads during pagination", async () => {
    vi.useFakeTimers();
    const { subscribe, notify } = subscriptions();
    const rows = Array.from({ length: 100 }, (_, i) =>
      listedChat({
        id: String(i),
        visibility: "visible",
        sourceThreadId: "owner",
        lastReadAt: 100,
      }),
    );
    const list = vi.fn(async ({ offset = 0 }: { offset?: number } = {}) => {
      if (offset) await new Promise((resolve) => setTimeout(resolve, 100));
      return rows.slice(offset, offset + 100);
    });
    renderSlot(
      { component: SideChatsSync },
      {},
      { sdk: { subscribe, threads: { list } } },
    );
    await vi.advanceTimersByTimeAsync(500);
    const store = getDefaultStore();
    expect(store.get(sideChatsAtom)).toHaveLength(0);
    rows[0] = listedChat({
      id: "0",
      visibility: "hidden",
      sourceThreadId: "owner",
      lastReadAt: 100,
    });
    notify("0", "title-changed");
    await vi.advanceTimersByTimeAsync(250);
    expect(list).toHaveBeenCalledTimes(4);
    rows[0] = { ...rows[0]!, lastReadAt: 200 };
    notify("0");
    await vi.advanceTimersByTimeAsync(600);
    expect(store.get(sideChatsAtom)).toMatchObject([
      { id: "0", lastReadAt: 200 },
    ]);
    expect(list).toHaveBeenCalledTimes(6);
  });

  it.each(["focus", "visibilitychange"])(
    "pauses while hidden and refreshes once when %s arrives first",
    async (first) => {
      vi.useFakeTimers();
      const visibility = vi
        .spyOn(document, "visibilityState", "get")
        .mockReturnValue("hidden");
      const list = vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return [];
      });
      renderSlot(
        { component: SideChatsSync },
        {},
        { sdk: { subscribe: () => () => {}, threads: { list } } },
      );
      fireEvent.focus(window);
      await vi.advanceTimersByTimeAsync(6000);
      expect(list).not.toHaveBeenCalled();
      visibility.mockReturnValue("visible");
      const visible = () =>
        document.dispatchEvent(new Event("visibilitychange"));
      const focus = () => fireEvent.focus(window);
      const events = first === "focus" ? [focus, visible] : [visible, focus];
      for (const send of events) {
        send();
        await vi.advanceTimersByTimeAsync(20);
      }
      expect(list).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(3000);
      expect(list).toHaveBeenCalledTimes(1);
      fireEvent.blur(window);
      fireEvent.focus(window);
      expect(list).toHaveBeenCalledTimes(2);
    },
  );

  it("refreshes on each distinct return within the focus deduplication window", async () => {
    vi.useFakeTimers();
    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden");
    const list = vi.fn(async () => []);
    renderSlot(
      { component: SideChatsSync },
      {},
      { sdk: { subscribe: () => () => {}, threads: { list } } },
    );
    const changeVisibility = (state: DocumentVisibilityState) => {
      visibility.mockReturnValue(state);
      document.dispatchEvent(new Event("visibilitychange"));
    };
    changeVisibility("visible");
    await vi.advanceTimersByTimeAsync(20);
    fireEvent.blur(window);
    fireEvent.focus(window);
    expect(list).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(20);
    changeVisibility("hidden");
    changeVisibility("visible");
    expect(list).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(20);
    fireEvent.focus(window);
    expect(list).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(20);
    fireEvent.focus(window);
    expect(list).toHaveBeenCalledTimes(4);
  });

  it("still refreshes on a later focus after returning to an unfocused window", async () => {
    vi.useFakeTimers();
    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden");
    const list = vi.fn(async () => []);
    renderSlot(
      { component: SideChatsSync },
      {},
      { sdk: { subscribe: () => () => {}, threads: { list } } },
    );
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(4500);
    fireEvent.focus(window);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("refreshes without notifying rows until a displayed side chat changes", async () => {
    let chat = listedChat({
      id: "side",
      sourceThreadId: "owner",
      visibility: "hidden",
      title: "First",
      latestAttentionAt: 200,
    });
    const list = vi.fn(async () => [{ ...chat }]);
    const slot = renderSlot(
      { component: SideChatsSync },
      {},
      { sdk: { subscribe: () => () => {}, threads: { list } } },
    );
    const store = getDefaultStore();
    await waitFor(() => expect(store.get(sideChatsAtom)).toHaveLength(1));
    const changed = vi.fn();
    const unsubscribe = store.sub(sideChatsAtom, changed);
    try {
      await act(async () => {
        fireEvent.focus(window);
      });
      expect(list).toHaveBeenCalledTimes(2);
      expect(changed).not.toHaveBeenCalled();
      chat = { ...chat, title: "Updated" };
      await act(async () => {
        fireEvent.focus(window);
      });
      expect(changed).toHaveBeenCalledTimes(1);
      expect(store.get(sideChatsAtom)[0]?.title).toBe("Updated");
      chat = { ...chat, latestAttentionAt: 300 };
      await act(async () => {
        fireEvent.focus(window);
      });
      expect(changed).toHaveBeenCalledTimes(2);
    } finally {
      unsubscribe();
      slot.lifecycle.unmount();
    }
  });
  it.each([false, true])(
    "does not restore unread from an older sidebar request after a newer panel refresh (newer request fails: %s)",
    async (failed) => {
      const unread = listedChat({
        id: "side",
        visibility: "hidden",
        sourceThreadId: "owner",
        title: "Reply",
        lastReadAt: 100,
        latestAttentionAt: 200,
      });
      const read = { ...unread, lastReadAt: 200 };
      getDefaultStore().set(sideChatsAtom, [failed ? read : unread]);
      vi.spyOn(console, "warn").mockImplementation(() => {});
      let finishOld!: (rows: ReturnType<typeof listedChat>[]) => void;
      const oldResponse = new Promise<ReturnType<typeof listedChat>[]>(
        (resolve) => {
          finishOld = resolve;
        },
      );
      const oldList = vi.fn(() => oldResponse);
      const old = renderSlot(
        { component: SideChatsSync },
        {},
        {
          sdk: {
            subscribe: () => () => {},
            threads: { list: oldList },
          },
        },
      );
      await waitFor(() => expect(oldList).toHaveBeenCalled());
      old.lifecycle.unmount();
      renderSlot(
        { component: SideChatsPanel },
        { threadId: "owner", environment: null, params: null },
        {
          sdk: {
            subscribe: () => () => {},
            threads: {
              list: async () => {
                if (failed) throw new Error("offline");
                return [read];
              },
            },
          },
        },
      );
      await waitFor(() => {
        if (failed) expect(console.warn).toHaveBeenCalled();
        expect(
          screen.queryByRole("img", { name: "Unread side chat" }),
        ).toBeNull();
      });
      await act(async () => finishOld([unread]));
      expect(
        screen.queryByRole("img", { name: "Unread side chat" }),
      ).toBeNull();
      expect(getDefaultStore().get(sideChatsAtom)[0]?.lastReadAt).toBe(200);
    },
  );
  it("loads later pages, excludes non-side-chat visibility and reconciles reads without writing read state", async () => {
    const chat = listedChat({
      id: "side",
      visibility: "hidden",
      sourceThreadId: "owner",
      lastReadAt: null,
      latestAttentionAt: 200,
    });
    let read = false;
    const list = vi.fn(async ({ offset }: { offset?: number } = {}) =>
      offset === 0
        ? Array.from({ length: 100 }, (_, index) =>
            listedChat({ id: `visible-${index}`, visibility: "visible" }),
          )
        : [{ ...chat, lastReadAt: read ? 200 : null }],
    );
    const slot = renderSlot(
      { component: SideChatsSync },
      {},
      { sdk: { subscribe: () => () => {}, threads: { list } } },
    );
    await waitFor(() =>
      expect(
        getDefaultStore()
          .get(sideChatsAtom)
          .map((chat) => chat.id),
      ).toEqual(["side"]),
    );
    read = true;
    fireEvent.focus(window);
    await waitFor(() =>
      expect(getDefaultStore().get(sideChatsAtom)[0]?.lastReadAt).toBe(200),
    );
    expect(
      slot.inspection.sdkCalls.every(
        (call) => call.method === "threads.list" || call.method === "subscribe",
      ),
    ).toBe(true);
    expect(list.mock.calls[0]?.[0]).toMatchObject({
      includeHidden: true,
      originPluginId: "side-chat",
      originKind: "fork",
      archived: false,
      limit: 100,
    });
    slot.lifecycle.unmount();
    const calls = list.mock.calls.length;
    fireEvent.focus(window);
    expect(list).toHaveBeenCalledTimes(calls);
  });

  it("retains unread on a failed refresh and aborts in-flight work when disposed", async () => {
    const chat = listedChat({
      id: "side",
      visibility: "hidden",
      sourceThreadId: "owner",
      lastReadAt: 100,
      latestAttentionAt: 200,
    });
    getDefaultStore().set(sideChatsAtom, [chat]);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const list = vi.fn().mockRejectedValueOnce(new Error("offline"));
    const slot = renderSlot(
      { component: SideChatsSync },
      {},
      { sdk: { subscribe: () => () => {}, threads: { list } } },
    );
    await waitFor(() => expect(console.warn).toHaveBeenCalled());
    expect(getDefaultStore().get(sideChatsAtom)).toEqual([chat]);
    slot.lifecycle.unmount();
    expect(list.mock.calls[0]?.[0].signal.aborted).toBe(true);
  });

  it("lists only the owner's side chats and opens a chat only after choosing it", async () => {
    const chat = listedChat({
      id: "side",
      visibility: "hidden",
      sourceThreadId: "child-owner",
      title: "Unread reply",
      lastReadAt: 100,
      latestAttentionAt: 200,
    });
    const other = {
      ...chat,
      id: "other",
      sourceThreadId: "other-owner",
      title: "Other owner",
    };
    const slot = renderSlot(
      { component: SideChatsPanel },
      { threadId: "child-owner", environment: null, params: null },
      {
        sdk: {
          subscribe: () => () => {},
          threads: { list: async () => [chat, other] },
        },
      },
    );
    await screen.findByRole("button", { name: /Unread reply/ });
    expect(screen.queryByText("Other owner")).toBeNull();
    expect(
      screen.getAllByRole("img", { name: "Unread side chat" }),
    ).toHaveLength(1);
    expect(screen.queryByTestId("bb-thread-chat")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Unread reply/ }));
    expect(
      screen.getByTestId("bb-thread-chat").getAttribute("data-thread-id"),
    ).toBe("side");
    act(() =>
      getDefaultStore().set(sideChatsAtom, [{ ...chat, lastReadAt: 200 }]),
    );
    expect(screen.queryByRole("img", { name: "Unread side chat" })).toBeNull();
    expect(
      slot.inspection.sdkCalls.every(
        (call) => call.method === "threads.list" || call.method === "subscribe",
      ),
    ).toBe(true);
  });
});
