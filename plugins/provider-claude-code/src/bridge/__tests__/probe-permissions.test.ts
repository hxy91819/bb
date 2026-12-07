import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readIsolatedClaudeContextUsage } from "../context-usage-probe.js";
import { listClaudeCodeBridgeModels } from "../model-list.js";
import { listClaudeCodeBridgeCommands } from "../provider-commands.js";

const executable = fileURLToPath(
  new URL("./fake-root-catalog-cli.mjs", import.meta.url),
);
const env = {
  BB_CLAUDE_CODE_EXECUTABLE: executable,
  PATH: process.env.PATH,
};

describe("Claude metadata probes with a bypass default on a simulated root host", () => {
  it("loads models from Claude instead of failing the catalog probe", async () => {
    await expect(listClaudeCodeBridgeModels(env)).resolves.toMatchObject({
      models: [{ model: "claude-fixture" }],
    });
  });

  it("loads native slash commands", async () => {
    await expect(
      listClaudeCodeBridgeCommands(process.cwd(), env),
    ).resolves.toEqual({
      commands: [{ name: "simplify", description: "Simplify" }],
    });
  });

  it("reads context usage without inheriting Full Access permissions", async () => {
    await expect(
      readIsolatedClaudeContextUsage({
        sessionOptions: {
          cwd: process.cwd(),
          systemPrompt: "Fixture",
          env,
          pathToClaudeCodeExecutable: executable,
          permissionMode: "bypassPermissions",
          allowBypassPermissions: true,
        },
        providerSessionId: "00000000-0000-4000-8000-000000000000",
        dynamicTools: [],
        signal: new AbortController().signal,
      }),
    ).resolves.toEqual({ totalTokens: 1 });
  });
});
