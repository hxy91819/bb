import type {
  BundledPluginRegistration,
  RetiredBundledPlugin,
} from "./builtin-registry.js";
import { readPluginManifest } from "./manifest.js";
import type { PluginOffer, PluginOfferSource } from "./plugin-list-plan.js";
import { builtinSourceId } from "./plugin-succession.js";

export const BUILTIN_PLUGIN_SOURCE_NAME = "bb";

export async function builtinPluginOfferSources(args: {
  bundledPlugins: readonly BundledPluginRegistration[];
  retiredPlugins: readonly RetiredBundledPlugin[];
}): Promise<PluginOfferSource[]> {
  const offers = await Promise.all(
    args.bundledPlugins.map(async (bundled): Promise<PluginOffer> => {
      const base = {
        install: bundled.autoInstall ? "automatic" : "manual",
        enabled: bundled.defaultEnabled,
      } as const;
      try {
        const manifest = await readPluginManifest(bundled.rootDir);
        return {
          ...base,
          pluginId: manifest.id,
          release: {
            kind: "bundled",
            name: bundled.name,
            rootDir: bundled.rootDir,
            version: manifest.version,
          },
        };
      } catch (error) {
        return {
          ...base,
          pluginId: bundled.pluginId,
          release: {
            kind: "unavailable",
            detail: `bundled plugin ${bundled.name} is unavailable: ${
              error instanceof Error ? error.message : String(error)
            }`,
          },
        };
      }
    }),
  );
  const sources: PluginOfferSource[] = [
    {
      id: "bb",
      displayName: BUILTIN_PLUGIN_SOURCE_NAME,
      offers: offers.filter((o) => builtinSourceId(o.pluginId) === "bb"),
      retirements: args.retiredPlugins.map((retired) => ({
        pluginId: retired.pluginId,
        successorPluginId: retired.successorPluginId,
        carriedSettings: retired.carriedSettings,
      })),
    },
  ];
  for (const offer of offers) {
    const id = builtinSourceId(offer.pluginId);
    if (id !== "bb")
      sources.push({
        id,
        displayName: BUILTIN_PLUGIN_SOURCE_NAME,
        offers: [offer],
        retirements: [],
      });
  }
  return sources;
}
