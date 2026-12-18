import { useEffect } from "react";
import { useAtomValue } from "jotai";
import {
  providerIconColorPreferenceSchema,
  type ProviderIconColorPreference,
} from "@bb/domain";
import { createSyncedPreferenceAtom } from "./ui-preferences/synced-preference-atom";

export const PROVIDER_ICON_COLOR_STORAGE_KEY = "bb.providerIconColor";
export const PROVIDER_ICON_COLOR_ATTRIBUTE = "data-provider-icon-color";

function readCachedProviderIconColor(): ProviderIconColorPreference | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PROVIDER_ICON_COLOR_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = providerIconColorPreferenceSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function writeCachedProviderIconColor(
  value: ProviderIconColorPreference,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PROVIDER_ICON_COLOR_STORAGE_KEY, value);
  } catch {
    return;
  }
}

export function applyProviderIconColorAttribute(
  value: ProviderIconColorPreference,
): void {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute(PROVIDER_ICON_COLOR_ATTRIBUTE, value);
}

export const providerIconColorAtom = createSyncedPreferenceAtom(
  "appearance.providerIconColor",
  {
    read: readCachedProviderIconColor,
    write: (value) => {
      writeCachedProviderIconColor(value);
      applyProviderIconColorAttribute(value);
    },
  },
);

export function useProviderIconColor(): ProviderIconColorPreference {
  return useAtomValue(providerIconColorAtom);
}

export function useSyncProviderIconColorAttribute(): void {
  const mode = useAtomValue(providerIconColorAtom);
  useEffect(() => {
    applyProviderIconColorAttribute(mode);
  }, [mode]);
}
