// @vitest-environment jsdom

import { expect, it } from "vitest";
import { settleLazyModules } from "@/test/lazy-modules";
import { loadMermaid } from "./markdown-mermaid-loader";

it("preserves native URL validation when loading Mermaid", async () => {
  const nativeCanParse = URL.canParse;
  await settleLazyModules(loadMermaid());
  expect(URL.canParse).toBe(nativeCanParse);
});

it("accepts linked flowcharts in strict mode without native URL.canParse", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(URL, "canParse");
  Object.defineProperty(URL, "canParse", {
    configurable: true,
    writable: true,
    value: undefined,
  });
  try {
    const mermaid = await settleLazyModules(loadMermaid());
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
    await expect(
      mermaid.parse('flowchart LR\n A-->B\n click A "https://example.org"'),
    ).resolves.toBeTruthy();
    expect(URL.canParse("https://[")).toBe(false);
    expect(URL.canParse("/path")).toBe(false);
    expect(URL.canParse("/path", "https://example.org")).toBe(true);
    expect(URL.canParse("/path", "invalid")).toBe(false);
  } finally {
    if (descriptor) Object.defineProperty(URL, "canParse", descriptor);
    else Reflect.deleteProperty(URL, "canParse");
  }
});
