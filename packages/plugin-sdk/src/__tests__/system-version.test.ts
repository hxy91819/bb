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

it("keeps SDK 0.6.255 update support modes across reads and actions", () => {
  type Baseline = {
    support:
      | { kind: "supported"; mode: "npm" | "source" }
      | {
          kind: "unsupported";
          reason: "development" | "desktop" | "unmanaged";
        };
  };
  type Actions =
    | "appUpdate"
    | "applyAppUpdate"
    | "acknowledgeAppUpdate"
    | "experimental_scheduleAppUpdate"
    | "experimental_cancelScheduledAppUpdate"
    | "experimental_setAppUpdateAuto";
  type Status = Awaited<ReturnType<PluginBbSdk["system"][Actions]>>;
  expectTypeOf<Status>().toMatchTypeOf<Baseline>();
});
