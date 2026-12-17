// @vitest-environment jsdom
import { expect, test } from "vitest";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { fireEvent } from "@testing-library/react";
import { rpcContract } from "./contract.js";

test("the panel reuses external grouping preferences and edits titles", async () => {
  const app = await loadPluginApp(() => import("./app.js"));
  const key = "bb-plugin-todo:view-state:v1";
  localStorage.setItem(key, JSON.stringify({ groupByList: false }));
  const slot = renderSlot<
    { subPath: string },
    Pick<typeof rpcContract, "listSnapshot">
  >(
    app.navPanels[0],
    { subPath: "" },
    {
      experimental_rpcContract: { listSnapshot: rpcContract.listSnapshot },
      rpc: {
        listSnapshot: () => ({
          buckets: {
            focus: [
              {
                id: "T-7",
                seq: 7,
                title: "Plan",
                notes: "Keep",
                bucket: "focus",
                proposalReason: null,
                listName: "",
                sectionName: "",
                completedAt: null,
                deletedAt: null,
                sortOrder: 1,
                createdAt: "2026-01-01",
                updatedAt: "2026-01-01",
                threads: [],
                logs: [],
              },
            ],
            later: [],
            waiting: [],
            inbox: [],
          },
          done: [],
          suggestions: [],
          counts: {
            focus: 1,
            later: 0,
            waiting: 0,
            inbox: 0,
            open: 1,
            done: 0,
            suggestions: 0,
          },
          lists: [],
        }),
      },
    },
  );
  try {
    const group = await slot.findByTitle("Group by list");
    expect(group.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(group);
    expect(JSON.parse(localStorage.getItem(key) ?? "null")).toMatchObject({
      groupByList: true,
    });
    const title = slot.getByLabelText("New todo title");
    title.focus();
    fireEvent.change(title, { target: { value: "Draft" } });
    expect(document.activeElement).toBe(title);
    expect(slot.getByDisplayValue("Draft")).toBe(title);
  } finally {
    slot.unmount();
    localStorage.removeItem(key);
  }
});
