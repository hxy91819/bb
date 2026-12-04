import { experimental_BbHttpError } from "@get-bb/plugin-sdk";
import { expect, it, vi } from "vitest";
import {
  createFakePluginHost,
  makeHostResponse,
} from "@get-bb/plugin-sdk/testing";
import { registerUsageSource as plugin } from "./usage-source.js";
import {
  usageListMethod,
  usageFetchMethod,
  usageMeasurementSchema,
  usageResourceListSchema,
} from "./usage-contract.js";

it("publishes only its own maintenance providers without a display and only measures the requested resource", async () => {
  const collect = vi.fn(async () => ({
    codex: {
      status: "ok" as const,
      accountEmail: "same@example.com",
      planLabel: "Custom subscription",
      windows: [
        { label: "Tokens this month", usedPercent: 42, resetsAt: null },
      ],
    },
  }));
  let removed = false;
  const { bb, harness } = createFakePluginHost({
    sdk: {
      hosts: {
        list: async () => [
          makeHostResponse({ id: "online", status: "connected" }),
          makeHostResponse({ id: "offline", status: "disconnected" }),
        ],
        get: async ({ hostId }) => {
          if (hostId === "missing")
            throw new experimental_BbHttpError({
              status: 404,
              code: null,
              message: "Host not found",
              body: null,
            });
          return makeHostResponse({
            id: hostId,
            status: hostId === "offline" ? "disconnected" : "connected",
          });
        },
      },
      providers: {
        list: async () =>
          removed
            ? []
            : [
                {
                  id: "foreign",
                  displayName: "Foreign",
                  pluginId: "unrelated",
                },
                {
                  id: "codex",
                  displayName: "Custom",
                  pluginId: "provider-codex",
                },
                {
                  id: "another",
                  displayName: "Another",
                  pluginId: "unrelated",
                },
              ],
      },
      system: { usageLimits: collect },
    },
  });
  try {
    plugin(bb);
    const list = async () =>
      usageResourceListSchema.parse(
        await harness.behavior.callRpc(usageListMethod, {}),
      );
    const read = async (host: string, provider: string, refresh = false) =>
      usageMeasurementSchema.parse(
        await harness.behavior.callRpc(usageFetchMethod, {
          resourceId: JSON.stringify([host, provider]),
          refresh,
        }),
      );
    expect((await list()).resources).toHaveLength(2);
    expect(collect).not.toHaveBeenCalled();
    await expect(read("missing", "foreign")).rejects.toThrow(
      "Usage resource no longer exists.",
    );
    await expect(read("online", "foreign")).rejects.toThrow("no longer exists");
    expect(await read("online", "codex")).toMatchObject({
      accountKey: null,
      usage: {
        status: "ok",
        plan: null,
        planLabel: "Custom subscription",
        windows: [{ kind: "custom", label: "Tokens this month" }],
      },
    });
    expect(collect).toHaveBeenCalledWith({
      hostId: "online",
      providerId: "codex",
      refresh: false,
    });
    await read("online", "codex");
    expect(collect).toHaveBeenCalledTimes(1);
    await read("online", "codex", true);
    expect(collect).toHaveBeenCalledTimes(2);
    expect(collect).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ refresh: true }),
    );
    expect(await read("offline", "codex")).toMatchObject({
      observedAt: null,
      usage: { status: "error" },
    });
    expect(collect).toHaveBeenCalledTimes(2);
    removed = true;
    expect((await list()).resources).toEqual([]);
    await expect(read("online", "codex")).rejects.toThrow("no longer exists");
  } finally {
    await harness.lifecycle.dispose();
  }
});

it("forwards validated provider-owned identity and normalization metadata while tolerating older providers", async () => {
  const { bb, harness } = createFakePluginHost({
    sdk: {
      hosts: {
        list: async () => [
          makeHostResponse({ id: "host", status: "connected" }),
        ],
        get: async ({ hostId }) =>
          makeHostResponse({ id: hostId, status: "connected" }),
      },
      providers: {
        list: async () => [
          { id: "codex", displayName: "Custom", pluginId: "provider-codex" },
        ],
      },
      system: {
        usageLimits: async () => ({
          codex: {
            status: "ok",
            accountKey: "issuer:organization:123",
            accountEmail: "same@example.com",
            planLabel: "max",
            plan: { id: "max", multiplier: 20 },
            windows: [
              {
                label: "168 hour window",
                kind: "weekly",
                model: "fable",
                usedPercent: 50,
                resetsAt: null,
              },
            ],
          },
        }),
      },
    },
  });
  try {
    plugin(bb);
    const value = usageMeasurementSchema.parse(
      await harness.behavior.callRpc(usageFetchMethod, {
        resourceId: JSON.stringify(["host", "codex"]),
        refresh: false,
      }),
    );
    expect(value).toMatchObject({
      accountKey: "issuer:organization:123",
      usage: {
        plan: { id: "max", multiplier: 20 },
        windows: [{ kind: "weekly", model: "fable" }],
      },
    });
    const inventory = usageResourceListSchema.parse(
      await harness.behavior.callRpc(usageListMethod, {}),
    );
    expect(inventory.resources[0]?.accountKey).toBe(value.accountKey);
  } finally {
    await harness.lifecycle.dispose();
  }
});

it("coalesces concurrent reads and makes a forced refresh wait for a fresh collection", async () => {
  let finish: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const collect = vi.fn(async () => {
    await gate;
    return {
      codex: {
        status: "ok" as const,
        accountEmail: null,
        planLabel: null,
        windows: [],
      },
    };
  });
  const { bb, harness } = createFakePluginHost({
    sdk: {
      hosts: {
        list: async () => [
          makeHostResponse({ id: "host", status: "connected" }),
        ],
        get: async ({ hostId }) =>
          makeHostResponse({ id: hostId, status: "connected" }),
      },
      providers: {
        list: async () => [
          { id: "codex", displayName: "Custom", pluginId: "provider-codex" },
        ],
      },
      system: { usageLimits: collect },
    },
  });
  try {
    plugin(bb);
    const read = (refresh: boolean) =>
      harness.behavior.callRpc(usageFetchMethod, {
        resourceId: JSON.stringify(["host", "codex"]),
        refresh,
      });
    const first = read(false);
    const second = read(false);
    const forced = read(true);
    await vi.waitFor(() => expect(collect).toHaveBeenCalledTimes(1));
    finish!();
    await Promise.all([first, second, forced]);
    expect(collect).toHaveBeenCalledTimes(2);
    expect(collect).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ refresh: true }),
    );
  } finally {
    finish?.();
    await harness.lifecycle.dispose();
  }
});

it("isolates bound usage resources with equal labels and refreshes the account identity after another login", async () => {
  let suffix = "original";
  const providers = ["codex-personal", "codex-work"].map((id) => ({
    id,
    displayName: "Same label",
    pluginId: "provider-codex",
  }));
  const collect = vi.fn(
    async ({ providerId }: { providerId?: string } = {}) => {
      if (providerId === undefined) throw new Error("A provider is required");
      return {
        [providerId]: {
          status: "ok" as const,
          accountKey: `${providerId}:${suffix}`,
          accountEmail: null,
          planLabel: "Pro",
          windows: [],
        },
      };
    },
  );
  const { bb, harness } = createFakePluginHost({
    sdk: {
      hosts: {
        list: async () => [
          makeHostResponse({ id: "host", status: "connected" }),
        ],
        get: async () => makeHostResponse({ id: "host", status: "connected" }),
      },
      providers: { list: async () => providers },
      system: { usageLimits: collect },
    },
  });
  try {
    plugin(bb);
    const resources = usageResourceListSchema.parse(
      await harness.behavior.callRpc(usageListMethod, {}),
    ).resources;
    expect(resources.map((resource) => resource.providerId)).toEqual([
      "codex-personal",
      "codex-work",
    ]);
    const read = async (providerId: string, refresh = false) =>
      usageMeasurementSchema.parse(
        await harness.behavior.callRpc(usageFetchMethod, {
          resourceId: JSON.stringify(["host", providerId]),
          refresh,
        }),
      );
    expect((await read("codex-personal")).accountKey).toBe(
      "codex-personal:original",
    );
    expect((await read("codex-work")).accountKey).toBe("codex-work:original");
    suffix = "new-login";
    expect((await read("codex-personal", true)).accountKey).toBe(
      "codex-personal:new-login",
    );
    expect((await read("codex-work")).accountKey).toBe("codex-work:original");
  } finally {
    await harness.lifecycle.dispose();
  }
});
