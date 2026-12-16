import { describe, expect, it, vi } from "vitest";
import { definePluginApp } from "./plugin-app-definition";
import {
  createPluginFrontendReconcileState,
  reconcilePluginFrontends,
  type PluginFrontendCandidate,
  type PluginFrontendReconcileDeps,
} from "./plugin-frontend";

function candidate(pluginId: string, hash: string): PluginFrontendCandidate {
  return {
    pluginId,
    bundle: {
      jsUrl: `/api/v1/plugins/${pluginId}/assets/app.js?h=${hash}`,
      cssUrl: null,
      jsBytes: 1_000,
      hash,
      sdkMajor: 0,
      sdkVersion: "0.1.0",
      compatible: true,
      runtimeSlots: [],
      staticChunkUrls: [],
      lazyChunkUrls: [],
      lazyRuntimeSlots: [],
    },
  };
}

function deps(
  candidates: () => PluginFrontendCandidate[],
): PluginFrontendReconcileDeps {
  return {
    fetchCandidates: async () => ({
      candidates: candidates(),
      startingPluginIds: [],
    }),
    importModule: async () => ({ default: definePluginApp(() => {}) }),
    importRetryDelaysMs: [],
    applyCss: () => {},
    prefetchCss: () => {},
    prefetchModule: () => {},
    retainCss: () => () => {},
    resetCrashedSlots: () => {},
    setRegistrations: () => {},
    removeRegistrations: () => {},
    setLoadingPlugins: () => {},
    settlePluginLoad: () => {},
    beginSlotBatch: () => () => {},
    flushSlotBatch: () => {},
    warn: () => {},
    priorityPluginIds: () => [],
    restoredLazyParts: () => [],
    whenScreenPainted: () => Promise.resolve(),
  };
}

describe("live plugin frontend reconcile", () => {
  it("reports pending work only when a plugin frontend loads, changes or leaves", async () => {
    const state = createPluginFrontendReconcileState();
    let current = [candidate("first", "a"), candidate("second", "a")];
    const reconcileDeps = deps(() => current);
    const onChanges = vi.fn();

    await reconcilePluginFrontends(state, reconcileDeps, onChanges);
    expect(onChanges).toHaveBeenCalledTimes(1);

    onChanges.mockClear();
    await reconcilePluginFrontends(state, reconcileDeps, onChanges);
    expect(onChanges).not.toHaveBeenCalled();

    current = [candidate("first", "b"), candidate("second", "a")];
    await reconcilePluginFrontends(state, reconcileDeps, onChanges);
    expect(onChanges).toHaveBeenCalledTimes(1);

    onChanges.mockClear();
    current = [candidate("first", "b")];
    await reconcilePluginFrontends(state, reconcileDeps, onChanges);
    expect(onChanges).toHaveBeenCalledTimes(1);
  });
});

it("loads one thread list with extras installed and restores extras when official is disabled", async () => {
  const state = createPluginFrontendReconcileState();
  const extras = candidate("thread-list-extras", "old");
  let current = [extras, candidate("thread-list", "official")];
  const runtime = deps(() => current);
  const fetchBundle = vi.fn(async () => ({
    default: definePluginApp((app) =>
      app.slots.experimental_threadList({
        id: "thread-list",
        title: "Threads",
        component: () => null,
      }),
    ),
  }));
  runtime.importModule = fetchBundle;
  const lists = new Set<string>();
  runtime.setRegistrations = (id, set) => {
    if (set.threadLists?.length) lists.add(id);
  };
  runtime.removeRegistrations = (id) => {
    lists.delete(id);
  };
  await reconcilePluginFrontends(state, runtime);
  await reconcilePluginFrontends(state, runtime);
  expect([...lists]).toEqual(["thread-list"]);
  expect(fetchBundle).toHaveBeenCalledTimes(1);
  current = [extras];
  await reconcilePluginFrontends(state, runtime);
  expect([...lists]).toEqual(["thread-list-extras"]);
});

it("restores the previous list if an enabled official bundle fails to load", async () => {
  const state = createPluginFrontendReconcileState();
  const current = [candidate("thread-list-extras", "old")];
  const runtime = deps(() => current);
  const lists = new Set<string>();
  runtime.importModule = async (url) => {
    if (url.includes("/thread-list/")) throw new Error("download failed");
    return {
      default: definePluginApp((app) =>
        app.slots.experimental_threadList({
          id: "thread-list",
          title: "Threads",
          component: () => null,
        }),
      ),
    };
  };
  runtime.setRegistrations = (id, set) => {
    if (set.threadLists?.length) lists.add(id);
  };
  runtime.removeRegistrations = (id) => {
    lists.delete(id);
  };
  await reconcilePluginFrontends(state, runtime);
  current.push(candidate("thread-list", "new"));
  await reconcilePluginFrontends(state, runtime);
  expect([...lists]).toEqual(["thread-list-extras"]);
});
