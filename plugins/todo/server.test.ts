import { test, expect } from "vitest";
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import plugin from "./server.js";

test("bb todo and panel RPC share notes, order and bulk actions across reload", async () => {
  let { bb, harness } = createFakePluginHost({ pluginId: "todo" });
  try {
    await plugin(bb);
    for (const title of ["One", "Two", "Three"]) {
      const result = await harness.behavior.runCli([
        "add",
        title,
        "--notes",
        "Keep me",
        "--json",
      ]);
      expect(result.exitCode, result.stderr).toBe(0);
    }
    const ids = ["T-3", "T-2"];
    await harness.behavior.callRpc("reorder", { ids, beforeId: "T-1" });
    ({ harness } = await harness.lifecycle.reload(plugin));
    expect(await harness.behavior.callRpc("listSnapshot", {})).toMatchObject({
      buckets: {
        focus: [{ id: "T-3", notes: "Keep me" }, { id: "T-2" }, { id: "T-1" }],
      },
    });
    const result = await harness.behavior.runCli([
      "batch",
      "complete",
      ...ids,
      "--json",
    ]);
    expect(result.exitCode, result.stderr).toBe(0);
    expect(await harness.behavior.callRpc("listSnapshot", {})).toMatchObject({
      buckets: { focus: [{ id: "T-1" }] },
    });
  } finally {
    await harness.lifecycle.dispose();
  }
});

test("a list-scoped acceptance leaves unrelated proposals pending", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "todo" });
  try {
    await plugin(bb);
    for (const list of ["Alpha", "Beta"]) {
      const result = await harness.behavior.runCli([
        "propose",
        "Ship",
        "--list",
        list,
        "--reason",
        "Review",
        "--json",
      ]);
      expect(result.exitCode, result.stderr).toBe(0);
    }
    expect(
      await harness.behavior.callRpc("acceptAllSuggestions", {
        listFilter: "Alpha",
      }),
    ).toMatchObject({ accepted: [{ id: "T-1" }] });
    expect(await harness.behavior.callRpc("listSnapshot", {})).toMatchObject({
      buckets: { inbox: [{ id: "T-2" }] },
    });
  } finally {
    await harness.lifecycle.dispose();
  }
});

test("bulk acceptance matches the current list and the proposed destination", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "todo" });
  try {
    await plugin(bb);
    for (const [title, listName] of [
      ["Move", "Beta"],
      ["Edit", "Alpha"],
    ])
      await harness.behavior.callRpc("quickAdd", { title, listName });
    for (const [id, flag, value] of [
      ["1", "--list", "Alpha"],
      ["2", "--title", "Updated"],
    ]) {
      const result = await harness.behavior.runCli([
        "suggest",
        id,
        flag,
        value,
        "--reason",
        "Review",
        "--no-link",
        "--json",
      ]);
      expect(result.exitCode, result.stderr).toBe(0);
    }
    expect(
      await harness.behavior.callRpc("acceptAllSuggestions", {
        listFilter: "Gamma",
      }),
    ).toMatchObject({ accepted: [] });
    expect(
      await harness.behavior.callRpc("acceptAllSuggestions", {
        listFilter: "Alpha",
      }),
    ).toMatchObject({ accepted: [{ id: "S-2" }, { id: "S-1" }] });
    expect(await harness.behavior.callRpc("listSnapshot", {})).toMatchObject({
      suggestions: [],
      buckets: {
        focus: expect.arrayContaining([
          expect.objectContaining({ title: "Move", listName: "Alpha" }),
          expect.objectContaining({ title: "Updated", listName: "Alpha" }),
        ]),
      },
    });
  } finally {
    await harness.lifecycle.dispose();
  }
});

test("undo cannot overwrite a later change if its affected items cannot be decoded", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "todo" });
  try {
    await plugin(bb);
    await harness.behavior.callRpc("quickAdd", { title: "First" });
    const db = bb.storage.database();
    db.prepare(
      "INSERT INTO todo_revisions(item_seq,action,actor,summary,before_snapshot,created_at) VALUES (2,'update','cli','Legacy batch',?,'2026-01-01')",
    ).run(JSON.stringify({ item: { seq: 99 }, threads: [], logs: [] }));
    const result = await harness.behavior.runCli(["undo", "1", "--json"]);
    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout ?? "null")).toMatchObject({
      error: { code: "command_failed" },
    });
    expect(await harness.behavior.callRpc("listSnapshot", {})).toMatchObject({
      buckets: { focus: [{ title: "First" }] },
    });
  } finally {
    await harness.lifecycle.dispose();
  }
});
