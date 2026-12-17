import { expectTypeOf, it } from "vitest";
import type { PluginBbSdk, PluginBrowserBbSdk } from "@get-bb/plugin-sdk";

it("supports unchanged SDK 0.6.255 system version consumers", () => {
  type Baseline = {
    installKind: "desktop" | "npm" | "source" | null;
    source: "npm";
  };
  type Backend = Awaited<ReturnType<PluginBbSdk["system"]["version"]>>;
  type Browser = Awaited<ReturnType<PluginBrowserBbSdk["system"]["version"]>>;
  expectTypeOf<Backend>().toMatchTypeOf<Baseline>();
  expectTypeOf<Browser>().toMatchTypeOf<Baseline>();
});
