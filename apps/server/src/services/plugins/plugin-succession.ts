import { z } from "zod";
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

function savedAgents(raw: string) {
  try {
    const text = z.string().parse(JSON.parse(raw));
    return z.array(z.unknown()).parse(JSON.parse(text.trim() || "[]"));
  } catch {
    return undefined;
  }
}

export function mergeAcpAgents(active: string, official: string): string {
  const incoming = savedAgents(active);
  const existing = savedAgents(official);
  if (!incoming) return official;
  if (!existing?.length) return active;
  const identifier = z.object({ id: z.string() });
  const ids = new Set(
    incoming.flatMap((entry) => {
      const parsed = identifier.safeParse(entry);
      return parsed.success ? [parsed.data.id] : [];
    }),
  );
  const retained = existing.filter((entry) => {
    const parsed = identifier.safeParse(entry);
    return !parsed.success || !ids.has(parsed.data.id);
  });
  return retained.length
    ? JSON.stringify(JSON.stringify([...incoming, ...retained]))
    : active;
}
