import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { combineAbortSignals } from "./abort-signals.js";

afterEach(() => {
  vi.restoreAllMocks();
});

it("returns the native composite when available", () => {
  const native = vi.spyOn(AbortSignal, "any");
  const combined = combineAbortSignals([new AbortController().signal]);
  expect(native).toHaveReturnedWith(combined.signal);
  combined.dispose();
});

describe("without AbortSignal.any", () => {
  beforeEach(() => {
    const descriptor = Object.getOwnPropertyDescriptor(AbortSignal, "any");
    Reflect.deleteProperty(globalThis.AbortSignal, "any");
    return () => {
      if (descriptor) Object.defineProperty(AbortSignal, "any", descriptor);
    };
  });

  it.each(["cancel", "timeout", "complete"])(
    "releases both listeners on %s",
    async (mode) => {
      const stop = new AbortController();
      const timeout = AbortSignal.timeout(mode === "timeout" ? 0 : 60_000);
      const signals = [stop.signal, timeout];
      const listeners = signals.map((signal) => ({
        add: vi.spyOn(signal, "addEventListener"),
        remove: vi.spyOn(signal, "removeEventListener"),
      }));
      const combined = combineAbortSignals(signals);
      expect(combined.signal.aborted).toBe(false);
      if (mode === "complete") {
        combined.dispose();
        stop.abort();
        expect(combined.signal.aborted).toBe(false);
      } else {
        if (mode === "cancel") stop.abort(new Error("unmounted"));
        else
          await new Promise((resolve) =>
            combined.signal.addEventListener("abort", resolve, { once: true }),
          );
        const source = mode === "cancel" ? stop.signal : timeout;
        expect(combined.signal.aborted).toBe(true);
        expect(combined.signal.reason).toBe(source.reason);
      }
      for (const { add, remove } of listeners) {
        expect(add).toHaveBeenCalledTimes(1);
        expect(remove.mock.calls).toEqual(add.mock.calls);
      }
      combined.dispose();
      for (const { remove } of listeners)
        expect(remove).toHaveBeenCalledTimes(1);
    },
  );

  it("uses the first already aborted reason and releases earlier inputs", () => {
    const pending = new AbortController();
    const add = vi.spyOn(pending.signal, "addEventListener");
    const remove = vi.spyOn(pending.signal, "removeEventListener");
    const reason = new Error("first");
    const combined = combineAbortSignals([
      pending.signal,
      AbortSignal.abort(reason),
      AbortSignal.abort("later"),
    ]);
    expect(combined.signal.aborted).toBe(true);
    expect(combined.signal.reason).toBe(reason);
    expect(remove.mock.calls).toEqual(add.mock.calls);
  });
});
