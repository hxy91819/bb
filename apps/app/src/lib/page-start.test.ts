// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BbHttpError } from "@bb/sdk/browser";
import { navigatePage, readPageStart, reportPageStart } from "./page-start";

const reload = vi.fn();
const replace = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  sessionStorage.clear();
  vi.stubGlobal("window", {
    location: { reload, replace },
    innerWidth: 1194,
    innerHeight: 834,
    devicePixelRatio: 2,
    get sessionStorage() {
      return sessionStorage;
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  sessionStorage.clear();
});

function navigation(type: string) {
  vi.stubGlobal("performance", { getEntriesByType: () => [{ type }] });
}

it("reports a normal first navigation and elapsed time on an unmarked reload", () => {
  navigation("navigate");
  expect(readPageStart()).toMatchObject({
    cause: "navigation",
    navigationType: "navigate",
    marker: null,
    sincePreviousStartMs: null,
    userAgent: navigator.userAgent,
    width: 1194,
    height: 834,
    dpr: 2,
  });
  vi.advanceTimersByTime(10500);
  navigation("reload");
  expect(readPageStart()).toMatchObject({
    cause: "unmarked-reload",
    navigationType: "reload",
    sincePreviousStartMs: 10500,
  });
});

it("attributes only the next reload to the app", () => {
  navigation("reload");
  const at = Date.now();
  navigatePage("app-update");
  expect(reload).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(3000);
  expect(readPageStart()).toMatchObject({
    cause: "app",
    marker: { reason: "app-update", at },
  });
  expect(readPageStart()).toMatchObject({
    cause: "unmarked-reload",
    marker: null,
  });
});

it("recognizes an app replacement even when the browser calls it navigation", () => {
  navigation("navigate");
  navigatePage("pairing", "/");
  expect(replace).toHaveBeenCalledWith("/");
  expect(readPageStart()).toMatchObject({
    cause: "app",
    marker: { reason: "pairing" },
  });
  expect(readPageStart().cause).toBe("navigation");
});

it("ignores expired or corrupt markers and falls back to legacy WebKit timing", () => {
  vi.stubGlobal("performance", {
    getEntriesByType: () => [],
    navigation: { type: 1 },
  });
  navigatePage("app-update");
  vi.advanceTimersByTime(120000);
  expect(readPageStart().cause).toBe("unmarked-reload");
  sessionStorage.setItem("bb.page-reload", "{");
  expect(readPageStart().cause).toBe("unmarked-reload");
});

it("continues reloading and starting when storage is unavailable", () => {
  navigation("reload");
  vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
    throw new DOMException("denied");
  });
  navigatePage("error-boundary");
  expect(reload).toHaveBeenCalledOnce();
  expect(readPageStart().cause).toBe("unmarked-reload");
});

it("identifies the app entry when Vite prepends a development client", () => {
  const client = document.createElement("script");
  const app = document.createElement("script");
  client.type = app.type = "module";
  client.src = "/@vite/client";
  app.src = "/src/main.tsx?t=123";
  document.head.append(client, app);
  try {
    expect(readPageStart().entry).toBe("main.tsx");
  } finally {
    client.remove();
    app.remove();
  }
});

it("delivers a signed-out reload once after pairing, in startup order", async () => {
  navigation("reload");
  navigatePage("device-revoked");
  const send = vi.fn(async () => ({ ok: true, progress: "complete" }) as const);
  await reportPageStart(false, send);
  expect(send).not.toHaveBeenCalled();
  navigation("navigate");
  navigatePage("pairing", "/");
  await reportPageStart(true, send);
  await reportPageStart(true, send);
  expect(send.mock.calls).toMatchObject([
    [{ marker: { reason: "device-revoked" } }],
    [{ marker: { reason: "pairing" } }],
    [{ cause: "navigation", marker: null }],
  ]);
});

it("preserves a reload if the session expires before the server accepts it", async () => {
  navigation("reload");
  navigatePage("app-update");
  const send = vi.fn(async () => ({ ok: true, progress: "complete" }) as const);
  send.mockRejectedValueOnce(
    new BbHttpError({
      status: 401,
      message: "expired",
      code: null,
      body: null,
    }),
  );
  await reportPageStart(true, send);
  await reportPageStart(true, send);
  expect(send.mock.calls).toMatchObject([
    [{ marker: { reason: "app-update" } }],
    [{ marker: { reason: "app-update" } }],
    [{ cause: "unmarked-reload", marker: null }],
  ]);
});
