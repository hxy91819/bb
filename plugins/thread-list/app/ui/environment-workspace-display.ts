import {
  experimental_machineIconName,
  type PluginEnvironmentProvider,
} from "@get-bb/plugin-sdk/app";
import type { IconName } from "@/components/ui/icon";
import { experimental_getLocale } from "@get-bb/plugin-sdk/app";

export type EnvironmentWorkspaceDisplayProviderLookup =
  | { status: "loading" }
  | {
      status: "loaded";
      provider: PluginEnvironmentProvider | null;
      environmentProviderId: string | null;
    };

export const UNNAMED_ENVIRONMENT_LABEL = "Environment";

const UNKNOWN_MACHINE_ICON_NAME: IconName = experimental_machineIconName({
  kind: null,
  os: null,
});

export function findEnvironmentDisplayProvider(
  providers: readonly PluginEnvironmentProvider[] | undefined,
  environmentProviderId: string | null,
): EnvironmentWorkspaceDisplayProviderLookup {
  if (environmentProviderId === null) {
    return { status: "loaded", provider: null, environmentProviderId: null };
  }
  if (providers === undefined) {
    return { status: "loading" };
  }
  return {
    status: "loaded",
    environmentProviderId,
    provider:
      providers.find((candidate) => candidate.id === environmentProviderId) ??
      null,
  };
}

interface EnvironmentDisplayNameSource {
  name: string | null;
  branchName: string | null;
  path: string | null;
  environmentProviderId: string | null;
}

function workspaceFolderName(workspacePath: string | null): string | null {
  if (workspacePath === null) return null;
  const segments = workspacePath.split(/[\\/]+/u).filter(Boolean);
  return segments[segments.length - 1] ?? null;
}

function environmentProviderLabel(
  environmentProviderId: string,
  lookup: EnvironmentWorkspaceDisplayProviderLookup,
  locale = experimental_getLocale(),
): string | null {
  if (lookup.status === "loading") return null;
  if (locale !== "en") {
    if (environmentProviderId === "project-checkout") {
      return locale === "zh-CN" ? "项目检出目录" : "專案檢出目錄";
    }
    if (environmentProviderId === "git-worktree") {
      return locale === "zh-CN" ? "工作树" : "工作樹";
    }
    if (environmentProviderId === "personal-workspace") {
      return locale === "zh-CN" ? "个人文件夹" : "個人資料夾";
    }
  }
  return lookup.provider === null
    ? environmentProviderId
    : lookup.provider.displayName;
}

export function resolveEnvironmentDisplayName(
  source: EnvironmentDisplayNameSource,
  lookup: EnvironmentWorkspaceDisplayProviderLookup,
  locale = experimental_getLocale(),
): string | null {
  return (
    source.name ??
    source.branchName ??
    (source.environmentProviderId === null
      ? workspaceFolderName(source.path)
      : environmentProviderLabel(source.environmentProviderId, lookup, locale))
  );
}

export function getEnvironmentLabelIconName(
  providerLookup: EnvironmentWorkspaceDisplayProviderLookup,
  hostIcon: IconName | null,
): IconName {
  const provider =
    providerLookup.status === "loaded" ? providerLookup.provider : null;
  return provider === null
    ? (hostIcon ?? UNKNOWN_MACHINE_ICON_NAME)
    : (provider.icon ?? "Zap");
}
