import { afterEach, expect, test, vi } from "vitest";
import { whileShown } from "../shell/src/held.ts";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("without AbortSignal.any, hiding cancels a read and showing resumes it", async ({
  onTestFinished,
}) => {
  const descriptor = Object.getOwnPropertyDescriptor(AbortSignal, "any");
  Reflect.deleteProperty(AbortSignal, "any");
  onTestFinished(() => {
    if (descriptor) Object.defineProperty(AbortSignal, "any", descriptor);
  });
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("document", page);
  const stop = new AbortController();
  const add = vi.spyOn(stop.signal, "addEventListener");
  const remove = vi.spyOn(stop.signal, "removeEventListener");
  const result = await whileShown(stop.signal, async (signal) => {
    page.visibilityState = "hidden";
    page.dispatchEvent(new Event("visibilitychange"));
    signal.throwIfAborted();
    return "unexpected";
  });
  expect(result).toBeUndefined();
  const read = vi.fn(async () => "updated");
  const resumed = whileShown(stop.signal, read);
  await Promise.resolve();
  expect(read).not.toHaveBeenCalled();
  page.visibilityState = "visible";
  page.dispatchEvent(new Event("visibilitychange"));
  expect(await resumed).toBe("updated");
  expect(read).toHaveBeenCalledTimes(1);
  expect(add.mock.calls.length).toBeGreaterThan(0);
  expect(remove).toHaveBeenCalledTimes(add.mock.calls.length);
});

test("stopping a visible wait cancels the pending read with the caller's reason", async () => {
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("document", page);
  const stop = new AbortController();
  const reason = new Error("Settings closed");
  const result = await whileShown(stop.signal, async (signal) => {
    stop.abort(reason);
    return signal.reason;
  });
  expect(result).toBe(reason);
});
