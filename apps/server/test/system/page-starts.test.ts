import { expect, it, vi } from "vitest";
import { withTestHarness } from "../helpers/test-app.js";

it("retains the most recent 100 page starts with the server version and rejects extra fields", async () => {
  await withTestHarness(async ({ app, deps }) => {
    const info = vi.spyOn(deps.logger, "info");
    const url = "/api/v1/system/page-starts";
    const start = {
      cause: "unmarked-reload",
      navigationType: "reload",
      marker: null,
      sincePreviousStartMs: 12000,
      userAgent: "WebKit",
      width: 1194,
      height: 834,
      dpr: 2,
      entry: "index-test.js",
    };
    const post = (body: unknown) =>
      app.request(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    for (let i = 0; i <= 100; i++) {
      expect((await post({ ...start, startedAt: i })).status).toBe(200);
    }
    expect(
      (await post({ ...start, startedAt: 101, url: "/private" })).status,
    ).toBe(400);
    expect(info).toHaveBeenCalledWith(
      { ...start, startedAt: 100, appVersion: deps.config.appVersion },
      "BB page start",
    );
    expect(
      (await post({ ...start, startedAt: Number.MAX_SAFE_INTEGER })).status,
    ).toBe(400);
    const response = await app.request(url);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(
      Array.from({ length: 100 }, (_, i) => ({
        ...start,
        startedAt: 100 - i,
        appVersion: deps.config.appVersion,
      })),
    );
  });
});

it("accepts an abnormal termination reported on navigation", async () => {
  await withTestHarness(async ({ app }) => {
    const url = "/api/v1/system/page-starts";
    const start = {
      cause: "abnormal-termination",
      navigationType: "navigate",
      marker: null,
      startedAt: 12000,
      sincePreviousStartMs: 10000,
      userAgent: "WebKit",
      width: 725,
      height: 506,
      dpr: 2,
      entry: null,
    };
    const response = await app.request(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(start),
    });
    expect(response.status).toBe(200);
    expect(await (await app.request(url)).json()).toMatchObject([start]);
  });
});
