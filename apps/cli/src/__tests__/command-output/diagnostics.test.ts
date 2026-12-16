import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  collectLogPayloads,
  runCommand,
  stubServerApi,
  setupCommandOutputTestEnvironment,
} from "../helpers/command-output-harness.js";
import { registerDiagnosticsCommands } from "../../commands/diagnostics.js";

const register = (program: Parameters<typeof registerDiagnosticsCommands>[0]) =>
  registerDiagnosticsCommands(program, () => "http://localhost");

describe("bb diagnostics page-starts", () => {
  setupCommandOutputTestEnvironment();

  it("keeps the rest of the report readable for an invalid timestamp", async () => {
    stubServerApi({
      "v1.system.page-starts.$get": async () => [
        { cause: "navigation", startedAt: Number.MAX_SAFE_INTEGER },
        { cause: "unmarked-reload", startedAt: 100 },
      ],
    });
    await runCommand(["diagnostics", "page-starts"], register);
    expect(collectLogPayloads(vi.mocked(console.log)).join(" ")).toContain(
      "unmarked-reload",
    );
  });

  it("returns the server records including the reload reason", async () => {
    const records = [
      { cause: "app", marker: { reason: "app-update", at: 100 } },
    ];
    stubServerApi({ "v1.system.page-starts.$get": async () => records });
    await runCommand(["diagnostics", "page-starts", "--json"], register);
    expect(
      JSON.parse(collectLogPayloads(vi.mocked(console.log)).at(-1) ?? "null"),
    ).toEqual(records);
  });
});

function logLine(overrides: Record<string, unknown>): string {
  return JSON.stringify({
    at: new Date().toISOString(),
    cliVersion: "0.0.0-test",
    code: "unknown_option",
    command: "terminal output",
    exitCode: 1,
    threadId: null,
    token: "--lines",
    ...overrides,
  });
}

describe("bb diagnostics cli-errors", () => {
  setupCommandOutputTestEnvironment();
  let dataDir: string;

  beforeEach(() => {
    dataDir = mkdtempSync(join(tmpdir(), "bb-diagnostics-"));
    mkdirSync(join(dataDir, "logs"), { recursive: true });
    vi.stubEnv("BB_DATA_DIR", dataDir);
    vi.stubEnv("BB_CLI_ERROR_LOG", "1");
  });

  afterEach(() => {
    rmSync(dataDir, { recursive: true, force: true });
  });

  it("tallies recent failures and leaves out the ones older than --since", async () => {
    writeFileSync(
      join(dataDir, "logs", "cli-errors.jsonl"),
      [
        logLine({}),
        logLine({}),
        logLine({ command: "thread", code: "unknown_command", token: "get" }),
        logLine({ at: "2020-01-01T00:00:00.000Z", token: "--ancient" }),
      ].join("\n"),
    );

    await runCommand(
      ["diagnostics", "cli-errors", "--since", "7d", "--json"],
      register,
    );

    const payload = JSON.parse(
      collectLogPayloads(vi.mocked(console.log)).at(-1) ?? "{}",
    );
    expect(payload.total).toBe(3);
    expect(payload.rows.map((row: { token: string }) => row.token)).toEqual([
      "--lines",
      "get",
    ]);
    expect(payload.rows[0].count).toBe(2);
  });

  it("clears both log generations", async () => {
    const logPath = join(dataDir, "logs", "cli-errors.jsonl");
    writeFileSync(logPath, logLine({}));
    writeFileSync(`${logPath}.1`, logLine({}));

    await runCommand(["diagnostics", "cli-errors", "--clear"], register);
    await runCommand(["diagnostics", "cli-errors", "--json"], register);

    expect(
      JSON.parse(collectLogPayloads(vi.mocked(console.log)).at(-1) ?? "{}")
        .total,
    ).toBe(0);
  });
});
