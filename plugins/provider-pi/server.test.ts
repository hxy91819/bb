import { describe, expect, it } from "vitest";
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import piPlugin from "./server.js";

function registeredDeclaration() {
  const host = createFakePluginHost({ pluginId: "provider-pi" });
  piPlugin(host.bb);
  const declaration = host.harness.registrations.providerRegistrations.find(
    (entry) => entry.id === "pi",
  );
  if (declaration === undefined)
    throw new Error("expected pi to be registered");
  return declaration;
}

describe("the pi plugin's environment passthrough", () => {
  it("declares the bridge command overrides and PI_CACHE_RETENTION so a host-set value reaches the bridge", () => {
    expect(registeredDeclaration().env).toEqual({
      passthrough: [
        "BB_PI_BRIDGE_COMMAND",
        "BB_PI_BRIDGE_ARGS",
        "PI_CACHE_RETENTION",
      ],
    });
  });
});

describe("the pi plugin's prompt cache retention setting", () => {
  function loadPiPlugin() {
    const host = createFakePluginHost({ pluginId: "provider-pi" });
    piPlugin(host.bb);
    const declaration = host.harness.registrations.providerRegistrations.find(
      (entry) => entry.id === "pi",
    );
    if (declaration?.deriveProviderOptions === undefined)
      throw new Error("expected pi provider options");
    const derive = declaration.deriveProviderOptions;
    return {
      host,
      providerOptions: (settings: Record<string, string | undefined>) =>
        derive({
          threadId: "thread-1",
          projectId: "project-1",
          model: "anthropic/claude-sonnet-5",
          permissionMode: "full",
          settings,
        }),
    };
  }

  it("offers default and long, defaulting to default", () => {
    const { host } = loadPiPlugin();

    expect(
      host.harness.registrations.settingsDescriptors.promptCacheRetention,
    ).toMatchObject({
      type: "select",
      options: ["default", "long"],
      default: "default",
    });
  });

  it("derives long only from an explicit long setting", () => {
    const { providerOptions } = loadPiPlugin();

    expect(providerOptions({ promptCacheRetention: "long" })).toEqual({
      promptCacheRetention: "long",
    });
    expect(providerOptions({ promptCacheRetention: "default" })).toEqual({
      promptCacheRetention: "default",
    });
    expect(providerOptions({})).toEqual({ promptCacheRetention: "default" });
    expect(providerOptions({ promptCacheRetention: "short" })).toEqual({
      promptCacheRetention: "default",
    });
  });
});

describe("the pi plugin's skill roots", () => {
  it("declares pi's directories as recursive, walks ancestors for .agents/skills only, and resolves the rest per host", () => {
    const declaration = registeredDeclaration();
    expect(declaration.experimental_nativeSkillRoots).toMatchObject({
      user: [
        { path: ".pi/agent/skills", recursive: true },
        { path: ".agents/skills", recursive: true },
      ],
      project: [
        { path: ".pi/skills", recursive: true, ancestors: false },
        { path: ".agents/skills", recursive: true, ancestors: true },
      ],
    });
    expect(declaration.experimental_resolvesNativeRoots).toBe(true);
  });
});
