export const PI_CACHE_RETENTION_ENV = "PI_CACHE_RETENTION";

export type PiPromptCacheRetention = "default" | "long";

export function parsePiPromptCacheRetention(
  value: unknown,
): PiPromptCacheRetention {
  return value === "long" ? "long" : "default";
}

export function piPromptCacheRetentionEnv(
  retention: PiPromptCacheRetention,
): Record<string, string> {
  return retention === "long" ? { [PI_CACHE_RETENTION_ENV]: "long" } : {};
}
