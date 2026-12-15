import { createMemoryStorage } from "@bb/test-helpers";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createLastKnownCache } from "./last-known-cache";

const schema = z.object({ models: z.array(z.string()) });
const localStorage = createMemoryStorage();
const browser = Object.assign(new EventTarget(), { localStorage });
vi.stubGlobal("window", browser);

const bounded = { prefix: "bb.test", version: "1", schema, maxEntries: 8 };

function notifyStorage(
  key: string | null,
  value: string | null,
  oldValue: string | null = null,
  storageArea = localStorage,
) {
  browser.dispatchEvent(
    Object.assign(new Event("storage"), {
      key,
      storageArea,
      oldValue,
      newValue: value,
    }),
  );
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("createLastKnownCache", () => {
  it.each([0, 100, 1000])(
    "avoids repeated enumeration with %i unrelated keys",
    (count) => {
      for (let i = 0; i < count; i++) localStorage.setItem(`other.${i}`, "1");
      const cache = createLastKnownCache(bounded);
      const key = cache.key("current");
      const value = { models: ["a"] };
      cache.write(key, value);
      expect(cache.read(key)).toEqual(value);
      const keys = vi.spyOn(localStorage, "key");
      const lengths = vi.spyOn(localStorage, "length", "get");
      for (let i = 0; i < 100; i++) expect(cache.read(key)).toEqual(value);
      expect([keys.mock.calls.length, lengths.mock.calls.length]).toEqual([
        0, 0,
      ]);
    },
  );

  it("keeps hot misses cheap across unrelated storage events", () => {
    const cache = createLastKnownCache(bounded);
    const key = cache.key("missing");
    expect(cache.read(key)).toBeNull();
    const keys = vi.spyOn(localStorage, "key");
    localStorage.setItem("bb.test.10.other", "1");
    notifyStorage("bb.test.10.other", "1");
    expect(cache.read(key)).toBeNull();
    expect(keys).not.toHaveBeenCalled();
  });

  it("reads replacements and clears without rescanning on non-addition events", () => {
    const cache = createLastKnownCache(bounded);
    const key = cache.key("current");
    const original = JSON.stringify({ models: ["a"] });
    const updated = JSON.stringify({ models: ["b"] });
    localStorage.setItem(key, original);
    expect(cache.read(key)).toEqual({ models: ["a"] });
    const keys = vi.spyOn(localStorage, "key");
    const lengths = vi.spyOn(localStorage, "length", "get");

    localStorage.setItem(key, updated);
    notifyStorage(key, updated, original);
    expect(cache.read(key)).toEqual({ models: ["b"] });
    notifyStorage(key, original, null, createMemoryStorage());
    expect(cache.read(key)).toEqual({ models: ["b"] });
    localStorage.clear();
    notifyStorage(null, null);
    expect(cache.read(key)).toBeNull();
    expect(keys).not.toHaveBeenCalled();
    expect(lengths).not.toHaveBeenCalled();
  });

  it("repairs cold overflow and later external additions while retaining the requested key", () => {
    const cache = createLastKnownCache({ ...bounded, maxEntries: 2 });
    const key = cache.key("current");
    const value = JSON.stringify({ models: ["a"] });
    for (const entry of [key, cache.key("b"), cache.key("c")]) {
      localStorage.setItem(entry, value);
    }
    localStorage.setItem("other", "1");
    expect(cache.read(key)).toEqual({ models: ["a"] });
    expect(cache.keys()).toHaveLength(2);
    expect(localStorage.getItem("other")).toBe("1");

    localStorage.setItem(key, JSON.stringify({ models: ["updated"] }));
    expect(cache.read(key)).toEqual({ models: ["updated"] });
    localStorage.removeItem("other");
    const added = cache.key("added");
    localStorage.setItem(added, value);
    notifyStorage(added, value);
    expect(cache.read(key)).toEqual({ models: ["updated"] });
    expect(cache.keys()).toHaveLength(2);
  });

  it("does not evict a peer on a miss, overwrite or failed replacement", () => {
    const cache = createLastKnownCache({ ...bounded, maxEntries: 2 });
    const key = cache.key("a");
    const peer = cache.key("b");
    cache.write(key, { models: [] });
    cache.write(peer, { models: [] });
    expect(cache.read(cache.key("missing"))).toBeNull();
    cache.write(key, { models: ["new"] });
    vi.spyOn(localStorage, "setItem").mockImplementationOnce(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    cache.write(key, { models: [] });
    expect(cache.read(key)).toEqual({ models: ["new"] });
    expect(cache.read(peer)).toEqual({ models: [] });
    localStorage.setItem(key, "{");
    expect(cache.read(key)).toBeNull();
  });

  it("round-trips a value under a scoped, versioned key", () => {
    const cache = createLastKnownCache({
      prefix: "bb.test",
      version: "1",
      schema,
    });
    const key = cache.key("env-1", null, "codex");
    expect(key).toBe("bb.test.1.env-1.-.codex");
    cache.write(key, { models: ["a"] });
    expect(cache.read(key)).toEqual({ models: ["a"] });
  });

  it("treats a stored value that fails the schema as absent", () => {
    const cache = createLastKnownCache({
      prefix: "bb.test",
      version: "1",
      schema,
      maxEntries: 8,
    });
    localStorage.setItem(cache.key("x"), JSON.stringify({ models: "nope" }));
    expect(cache.read(cache.key("x"))).toBeNull();
  });

  it("swallows storage failures on write instead of throwing", () => {
    const cache = createLastKnownCache({
      prefix: "bb.test",
      version: "1",
      schema,
      maxEntries: 8,
    });
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(() => cache.write(cache.key("x"), { models: [] })).not.toThrow();
    expect(cache.read(cache.key("x"))).toBeNull();
  });

  it("treats storage that cannot be read as absent instead of throwing", () => {
    const cache = createLastKnownCache({
      prefix: "bb.test",
      version: "1",
      schema,
      maxEntries: 8,
    });
    vi.spyOn(localStorage, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(cache.read(cache.key("x"))).toBeNull();
    vi.restoreAllMocks();
    cache.write(cache.key("x"), { models: ["c"] });
    expect(cache.read(cache.key("x"))).toEqual({ models: ["c"] });
  });

  it("never prunes its own zero-scope entry on a fresh load", () => {
    const config = { prefix: "bb.test", version: "1", schema } as const;
    const firstLoad = createLastKnownCache(config);
    firstLoad.write(firstLoad.key(), { models: ["kept"] });

    const nextLoad = createLastKnownCache(config);
    expect(nextLoad.read(nextLoad.key())).toEqual({ models: ["kept"] });
    expect(localStorage.getItem("bb.test.1")).not.toBeNull();
  });

  it("prunes entries written under another version of the same cache", () => {
    localStorage.setItem("bb.test.0.old", JSON.stringify({ models: [] }));
    localStorage.setItem("bb.other.0.keep", "1");
    const cache = createLastKnownCache({
      prefix: "bb.test",
      version: "1",
      schema,
      maxEntries: 8,
    });
    cache.write(cache.key("new"), { models: ["b"] });
    expect(localStorage.getItem("bb.test.0.old")).toBeNull();
    expect(localStorage.getItem("bb.other.0.keep")).toBe("1");
    expect(cache.read(cache.key("new"))).toEqual({ models: ["b"] });
  });

  it("prunes obsolete cache families on first access", () => {
    localStorage.setItem(
      "bb.test-legacy.2.scope-a",
      JSON.stringify({ models: ["old"] }),
    );
    localStorage.setItem(
      "bb.test-legacy.2.scope-b",
      JSON.stringify({ models: ["old"] }),
    );
    const cache = createLastKnownCache({
      prefix: "bb.test",
      version: "1",
      schema,
      obsoletePrefixes: ["bb.test-legacy"],
    });

    cache.read(cache.key("current"));

    expect(localStorage.getItem("bb.test-legacy.2.scope-a")).toBeNull();
    expect(localStorage.getItem("bb.test-legacy.2.scope-b")).toBeNull();
  });

  it("bounds scoped entries while retaining the key being accessed", () => {
    const cache = createLastKnownCache({
      prefix: "bb.test",
      version: "1",
      schema,
      maxEntries: 3,
    });
    const firstKey = cache.key("a");
    const lastKey = cache.key("d");
    const keys = [firstKey, cache.key("b"), cache.key("c"), lastKey];
    for (const key of keys) cache.write(key, { models: [key] });

    expect(
      keys.filter((key) => localStorage.getItem(key) !== null),
    ).toHaveLength(3);
    expect(cache.read(firstKey)).toBeNull();
    expect(cache.read(lastKey)).toEqual({ models: [lastKey] });
    expect(
      keys.filter((key) => localStorage.getItem(key) !== null),
    ).toHaveLength(3);
  });
});
