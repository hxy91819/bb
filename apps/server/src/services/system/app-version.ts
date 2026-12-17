import type { AppInstallKind } from "@bb/config/app-install";
import semver from "semver";
import { z } from "zod";
import {
  isNightlyAppVersion,
  runningLinuxFork,
  forkReleasesApi,
  parseLinuxRelease,
} from "@bb/config/app-update";
import type { SystemVersionResponse } from "@bb/server-contract";
import type { ServerLogger, ServerRuntimeConfig } from "../../types.js";

const NPM_REGISTRY_PACKAGE_URL = "https://registry.npmjs.org/bb-app";
const LATEST_TIMEOUT_MS = 5_000;
const LATEST_CACHE_TTL_MS = 60 * 60 * 1000;

function resolveDistTag(appVersion: string): "latest" | "nightly" {
  return isNightlyAppVersion(appVersion) ? "nightly" : "latest";
}

const npmLatestResponseSchema = z
  .object({
    version: z.string().min(1),
  })
  .passthrough();

export interface RunningAppVersionInfo {
  currentVersion: string;
  currentCommit: string | null;
  installKind: SystemVersionResponse["installKind"];
}

export interface AppVersionService {
  getRunningVersion?(): RunningAppVersionInfo;
  getSystemVersion(
    args?: AppVersionGetSystemVersionArgs,
  ): Promise<SystemVersionResponse>;
}

interface AppVersionGetSystemVersionArgs {
  forceRefresh?: boolean;
}

interface CreateAppVersionServiceArgs {
  installKind: AppInstallKind | null;
  sourceCommit: string | null;
  config: Pick<ServerRuntimeConfig, "appVersion" | "isDevelopment">;
  fetchImpl?: typeof fetch;
  logger: ServerLogger;
  cacheTtlMs?: number;
  now?: () => number;
  fork?: typeof runningLinuxFork;
}

type NpmDistTag = "latest" | "nightly";

interface LatestRelease {
  forkRelease?: { tag: string; notes: string };
  distTag: NpmDistTag;
  version: string;
}

interface LatestCacheEntry extends LatestRelease {
  cachedAt: number;
}

export function createAppVersionService(
  args: CreateAppVersionServiceArgs,
): AppVersionService {
  const fetchImpl = args.fetchImpl ?? fetch;
  const cacheTtlMs = args.cacheTtlMs ?? LATEST_CACHE_TTL_MS;
  const now = args.now ?? (() => Date.now());
  const logger = args.logger;
  const config = args.config;
  const installKind = args.installKind;
  const sourceCommit = args.sourceCommit;
  const distTag = resolveDistTag(config.appVersion);

  const fork =
    installKind === "npm" && !config.isDevelopment
      ? (args.fork ?? runningLinuxFork)
      : null;

  async function fetchForkLatest(
    current: NonNullable<typeof runningLinuxFork>,
  ): Promise<LatestRelease | null> {
    try {
      const response = await fetchImpl(forkReleasesApi + "?per_page=30", {
        headers: { accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(LATEST_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const releases = z.array(z.unknown()).parse(await response.json());
      const latest = releases
        .map((release) => parseLinuxRelease(release, current.arch))
        .filter((r) => r !== null)
        .filter((r) => semver.valid(r.version) !== null)
        .sort((a, b) => semver.rcompare(a.version, b.version))[0];
      if (!latest)
        throw new Error(`No published Linux ${current.arch} release`);
      if (semver.lt(latest.version, current.updateVersion)) {
        return {
          distTag: "latest",
          version: current.updateVersion,
          forkRelease: { tag: current.tag, notes: "" },
        };
      }
      return {
        distTag: "latest",
        version: latest.version,
        forkRelease: { tag: latest.tag, notes: latest.notes },
      };
    } catch (error) {
      logger.warn({ error: String(error) }, "BB fork release lookup failed");
      return null;
    }
  }

  let cache: LatestCacheEntry | null = null;
  let inflight: Promise<LatestRelease | null> | null = null;

  async function fetchNpmDistTag(tag: NpmDistTag): Promise<string | null> {
    const npmDistTagUrl = `${NPM_REGISTRY_PACKAGE_URL}/${tag}`;
    const controller = new AbortController();
    const timeoutHandle = setTimeout(
      () => controller.abort(),
      LATEST_TIMEOUT_MS,
    );
    try {
      const response = await fetchImpl(npmDistTagUrl, {
        headers: { accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) {
        logger.warn(
          { status: response.status, url: npmDistTagUrl },
          "Failed to fetch latest bb-app version from npm",
        );
        return null;
      }
      const json = await response.json();
      const parsed = npmLatestResponseSchema.safeParse(json);
      if (!parsed.success) {
        logger.warn(
          { url: npmDistTagUrl, issue: parsed.error.message },
          "npm latest response did not match expected shape",
        );
        return null;
      }
      return parsed.data.version;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(
        { url: npmDistTagUrl, error: message },
        "npm latest lookup failed",
      );
      return null;
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  async function fetchNpmLatest(): Promise<LatestRelease | null> {
    if (distTag === "latest") {
      const version = await fetchNpmDistTag("latest");
      return version === null ? null : { distTag: "latest", version };
    }
    const [nightly, latest] = await Promise.all([
      fetchNpmDistTag("nightly"),
      fetchNpmDistTag("latest"),
    ]);
    if (
      latest !== null &&
      semver.valid(latest) !== null &&
      (nightly === null ||
        semver.valid(nightly) === null ||
        semver.gt(latest, nightly))
    ) {
      return { distTag: "latest", version: latest };
    }
    return nightly === null ? null : { distTag: "nightly", version: nightly };
  }

  async function getLatestVersion(args?: {
    forceRefresh?: boolean;
  }): Promise<LatestRelease | null> {
    const currentTime = now();
    if (
      args?.forceRefresh !== true &&
      cache !== null &&
      currentTime - cache.cachedAt < cacheTtlMs
    ) {
      return cache;
    }
    if (inflight !== null) {
      return inflight;
    }
    const requestPromise = (async () => {
      const result = fork
        ? await fetchForkLatest(fork)
        : await fetchNpmLatest();
      if (result !== null) {
        cache = { ...result, cachedAt: now() };
      }
      return result;
    })();
    inflight = requestPromise;
    try {
      return await requestPromise;
    } finally {
      if (inflight === requestPromise) {
        inflight = null;
      }
    }
  }

  function getRunningVersion(): RunningAppVersionInfo {
    return {
      currentCommit:
        fork?.source ?? (installKind === "source" ? sourceCommit : null),
      installKind: fork ? "fork" : installKind,
      currentVersion: fork?.updateVersion ?? config.appVersion,
    };
  }

  return {
    getRunningVersion,
    async getSystemVersion(
      args: AppVersionGetSystemVersionArgs = {},
    ): Promise<SystemVersionResponse> {
      const running = getRunningVersion();
      const baseResponse: SystemVersionResponse = {
        currentCommit: running.currentCommit,
        installKind: running.installKind,
        currentVersion: running.currentVersion,
        latestVersion: null,
        source: fork ? "github" : "npm",
        updateAvailable: false,
        isDevelopment: config.isDevelopment,
        upgradeCommand: fork ? "bb updates app apply" : `npx bb-app@${distTag}`,
      };

      if (config.isDevelopment || installKind === "source") {
        return baseResponse;
      }

      const release = await getLatestVersion({
        forceRefresh: args.forceRefresh,
      });
      if (release === null) {
        return baseResponse;
      }
      const latestVersion = release.version;
      const releaseResponse: SystemVersionResponse = {
        ...baseResponse,
        latestVersion,
        ...(release.forkRelease
          ? { forkRelease: release.forkRelease }
          : { upgradeCommand: `npx bb-app@${release.distTag}` }),
      };

      const parsedCurrent = semver.parse(baseResponse.currentVersion);
      const parsedLatest = semver.parse(latestVersion);
      if (parsedCurrent === null || parsedLatest === null) {
        logger.warn(
          {
            currentVersion: fork?.updateVersion ?? config.appVersion,
            latestVersion,
          },
          "Skipping update check because a version is not valid semver",
        );
        return releaseResponse;
      }

      return {
        ...releaseResponse,
        updateAvailable: semver.gt(parsedLatest, parsedCurrent),
      };
    },
  };
}
