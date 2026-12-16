import { test, expect } from "vitest";
import {
  createFakePluginHost,
  makeThreadResponse,
} from "@get-bb/plugin-sdk/testing";
import plugin from "./server";
import { bookmarkSchema } from "./contract";

test("the CLI and panel share saved selections, notes and message anchors after reload", async () => {
  let { bb, harness } = createFakePluginHost({
    pluginId: "bookmarks",
    sdk: {
      threads: {
        get: async ({ threadId }) =>
          makeThreadResponse({
            id: threadId,
            projectId: "project",
            title: null,
            titleFallback: "Saved thread",
          }),
      },
      projects: {
        get: async ({ projectId }) => ({
          id: projectId,
          name: "Example",
          order: 0,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        }),
      },
    },
  });
  try {
    await plugin(bb);
    const input = {
      threadId: "thread",
      messageSeq: 42,
      text: "Exact 100%_\nselection",
    };
    const { id } = bookmarkSchema.parse(
      await harness.behavior.callRpc("add", input),
    );
    await harness.behavior.callRpc("note", { id, note: "keep" });
    ({ harness } = await harness.lifecycle.reload(plugin));
    const saved = { ...input, id, threadTitle: "Saved thread", note: "keep" };
    expect(
      await harness.behavior.callRpc("list", { query: "%_" }),
    ).toMatchObject({ total: 1, bookmarks: [saved] });
    const show = await harness.behavior.runCli(["show", id, "--json"]);
    expect(JSON.parse(show.stdout ?? "null")).toMatchObject(saved);
    expect((await harness.behavior.runCli(["rm", id])).exitCode).toBe(0);
    expect(await harness.behavior.callRpc("list", {})).toEqual({
      total: 0,
      bookmarks: [],
    });
  } finally {
    await harness.lifecycle.dispose();
  }
});
