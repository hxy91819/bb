import successions from "./plugin-succession.json" with { type: "json" };

export interface PluginSuccession {
  predecessor: string;
  successor: string | null;
  settings?: readonly string[];
  kv?: readonly string[];
}

export const PLUGIN_SUCCESSIONS: readonly PluginSuccession[] = successions;

export function builtinSourceId(pluginId: string): string {
  return PLUGIN_SUCCESSIONS.some(
    (rule) => rule.predecessor === pluginId && rule.successor === pluginId,
  )
    ? `bb:${pluginId}`
    : "bb";
}
