import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  FULL_PERMISSION_OPTIONS,
  type FakePiBridgeHarness,
  startFakePiBridge,
} from "./test-support.js";

const CACHE_RETENTION_TEST_TIMEOUT_MS = 60_000;

let harness: FakePiBridgeHarness;
let retentionLogPath: string;

beforeEach(async () => {
  vi.stubEnv("PI_CACHE_RETENTION", undefined);
  harness = await startFakePiBridge({
    prefix: "bb-pi-cache-retention-",
    initialize: true,
  });
  retentionLogPath = join(harness.workspaceDir, "cache-retention.log");
  vi.stubEnv("FAKE_PI_CACHE_RETENTION_LOG", retentionLogPath);
}, 30_000);

afterEach(async () => {
  await harness.teardown();
}, 30_000);

function retentionSeenByPi(): string[] {
  return existsSync(retentionLogPath)
    ? readFileSync(retentionLogPath, "utf8").split("\n").filter(Boolean)
    : [];
}

function withRetention(promptCacheRetention: "default" | "long") {
  return {
    ...FULL_PERMISSION_OPTIONS,
    providerOptions: { promptCacheRetention },
  };
}

it(
  "starts Pi with PI_CACHE_RETENTION=long only when the setting is long",
  async () => {
    expect(
      (
        await harness.startThread("thr_retention_default", {
          options: withRetention("default"),
        })
      ).error,
    ).toBeUndefined();
    expect(
      (
        await harness.startThread("thr_retention_long", {
          options: withRetention("long"),
        })
      ).error,
    ).toBeUndefined();

    expect(retentionSeenByPi()).toEqual(["unset", "long"]);
  },
  CACHE_RETENTION_TEST_TIMEOUT_MS,
);

it(
  "keeps a host PI_CACHE_RETENTION when the setting is default",
  async () => {
    vi.stubEnv("PI_CACHE_RETENTION", "none");

    expect(
      (
        await harness.startThread("thr_retention_host", {
          options: withRetention("default"),
        })
      ).error,
    ).toBeUndefined();
    expect(
      (
        await harness.startThread("thr_retention_host_long", {
          options: withRetention("long"),
        })
      ).error,
    ).toBeUndefined();

    expect(retentionSeenByPi()).toEqual(["none", "long"]);
  },
  CACHE_RETENTION_TEST_TIMEOUT_MS,
);

it(
  "applies a changed setting when the thread's next Pi session starts",
  async () => {
    const threadId = "thr_retention_resume";
    const start = await harness.startThread(threadId, {
      options: withRetention("default"),
    });
    const providerThreadId = (start.result as { providerThreadId?: unknown })
      .providerThreadId;
    if (typeof providerThreadId !== "string")
      throw new Error("missing providerThreadId");
    await harness.request(10, "thread/stop", {
      threadId,
      providerThreadId,
      intent: "release",
      activeTurnId: null,
    });
    const resume = await harness.request(11, "thread/resume", {
      threadId,
      providerThreadId,
      cwd: harness.workspaceDir,
      instructionMode: "append",
      options: withRetention("long"),
    });

    expect(resume.result).toMatchObject({ providerThreadId });
    expect(retentionSeenByPi()).toEqual(["unset", "long"]);
  },
  CACHE_RETENTION_TEST_TIMEOUT_MS,
);
