import { describe, expect, it, vi } from "vitest";
import {
  ANTIGRAVITY_ACP_DIALECT,
  CODEBUDDY_ACP_DIALECT,
  GENERIC_ACP_DIALECT,
  GROK_ACP_DIALECT,
  OMP_ACP_DIALECT,
  OPENCODE_ACP_DIALECT,
  compactionOutcomeForEndTurn,
  grokContextUsageFromPromptResult,
  grokContextWindowSizeFromSessionModels,
  registerAcpDialect,
  resolveAcpDialect,
} from "./dialect.js";
import type { AcpAgentCapabilities } from "./client/capabilities.js";
import type { AcpSteerAgent } from "./steering.js";
import type { AcpToolCallUpdateEvent } from "./wire.js";

describe("resolveAcpDialect", () => {
  it("takes the dialect the registration named", () => {
    expect(
      resolveAcpDialect({ dialectId: "grok", command: "/opt/wrappers/agent" }),
    ).toBe(GROK_ACP_DIALECT);
    expect(resolveAcpDialect({ dialectId: "opencode", command: "node" })).toBe(
      OPENCODE_ACP_DIALECT,
    );
  });

  it("falls back to the launch executable's base name", () => {
    expect(resolveAcpDialect({ command: "grok" })).toBe(GROK_ACP_DIALECT);
    expect(resolveAcpDialect({ command: "/usr/local/bin/grok" })).toBe(
      GROK_ACP_DIALECT,
    );
    expect(resolveAcpDialect({ command: "cursor-agent" })).toBe(
      GENERIC_ACP_DIALECT,
    );
    expect(resolveAcpDialect({ command: "/opt/homebrew/bin/omp" })).toBe(
      OMP_ACP_DIALECT,
    );
    expect(resolveAcpDialect({ command: "/usr/local/bin/opencode" })).toBe(
      OPENCODE_ACP_DIALECT,
    );
    expect(resolveAcpDialect({ command: "/Users/me/.local/bin/agy" })).toBe(
      ANTIGRAVITY_ACP_DIALECT,
    );
  });

  it("is generic for a dialect id it does not ship", () => {
    expect(resolveAcpDialect({ dialectId: "amp", command: "grok" })).toBe(
      GENERIC_ACP_DIALECT,
    );
    expect(resolveAcpDialect({ command: "amp" })).toBe(GENERIC_ACP_DIALECT);
  });
});

describe("registerAcpDialect", () => {
  it("makes a plugin's dialect the one its id resolves to, and lets a later registration replace it", () => {
    const first = { id: "amp-test", toolIdentity: () => ({ name: "first" }) };
    const second = { id: "amp-test", toolIdentity: () => ({ name: "second" }) };

    registerAcpDialect(first);
    expect(resolveAcpDialect({ dialectId: "amp-test", command: "node" })).toBe(
      first,
    );
    expect(resolveAcpDialect({ command: "amp-test" })).toBe(
      GENERIC_ACP_DIALECT,
    );

    registerAcpDialect(second);
    expect(resolveAcpDialect({ dialectId: "amp-test", command: "node" })).toBe(
      second,
    );
  });

  it("refuses an empty id and every id the bridge ships", () => {
    expect(() => registerAcpDialect({ id: " " })).toThrow("non-empty id");
    for (const id of ["acp", "grok", "omp", "opencode", "fx"]) {
      expect(() => registerAcpDialect({ id })).toThrow(
        `ACP dialect id "${id}" is reserved by a built-in dialect.`,
      );
    }
    expect(resolveAcpDialect({ dialectId: "grok", command: "node" })).toBe(
      GROK_ACP_DIALECT,
    );
  });
});

const toolCall = (fields: Partial<AcpToolCallUpdateEvent>) =>
  ({
    sessionUpdate: "tool_call",
    toolCallId: "call-1",
    ...fields,
  }) as AcpToolCallUpdateEvent;

describe("omp command results", () => {
  const result = (fields: Partial<AcpToolCallUpdateEvent>) =>
    OMP_ACP_DIALECT.commandResult?.(
      toolCall({
        kind: "execute",
        status: "completed",
        rawInput: { command: "command" },
        ...fields,
      }),
    );

  it("preserves omp's reported non-zero exit code", () => {
    expect(
      result({
        status: "failed",
        rawOutput: {
          content: [
            {
              type: "text",
              text: "bad\n\nWall time: 0.50 seconds\n\nCommand exited with code 7",
            },
          ],
          details: { exitCode: 7, wallTimeMs: 500 },
        },
      }),
    ).toEqual({ exitCode: 7, output: "bad" });
  });

  it("does not remove suffix text that its structured details do not prove", () => {
    const output =
      "literal\n\nWall time: 1.24 seconds\n\nCommand exited with code 8";
    expect(
      result({
        status: "failed",
        rawOutput: {
          content: [{ type: "text", text: output }],
          details: { exitCode: 7, wallTimeMs: 1_250 },
        },
      }),
    ).toEqual({ exitCode: 7, output });
  });

  it("does not infer zero for a timeout or signal", () => {
    expect(
      result({
        status: "failed",
        rawOutput: {
          content: [
            {
              type: "text",
              text: "partial\n\nWall time: 1.00 seconds\n\n[Command timed out after 1 seconds]",
            },
          ],
          details: { timedOut: true, wallTimeMs: 1_000 },
        },
      }),
    ).toEqual({
      output:
        "partial\n\nWall time: 1.00 seconds\n\n[Command timed out after 1 seconds]",
    });

    expect(
      result({
        rawOutput: {
          content: [
            { type: "text", text: "killed\n\nWall time: 0.25 seconds" },
          ],
          details: { signal: "SIGTERM", wallTimeMs: 250 },
        },
      }),
    ).toEqual({ output: "killed" });
  });

  it.each<Partial<AcpToolCallUpdateEvent>>([
    {
      kind: "other",
      rawOutput: {
        content: [{ type: "text", text: "hello\n\nWall time: 0.25 seconds" }],
        details: { wallTimeMs: 250 },
      },
    },
    {
      rawInput: { cells: [{ code: "1 + 1" }] },
      rawOutput: {
        content: [{ type: "text", text: "2\n\nWall time: 0.25 seconds" }],
        details: { wallTimeMs: 250 },
      },
    },
    {
      rawOutput: {
        content: [{ type: "text", text: "hello" }],
        details: { timeoutSeconds: 10 },
      },
    },
    {
      rawOutput: {
        content: [{ type: "text", text: "hello\n\nWall time: 0.25 seconds" }],
        details: { wallTimeMs: 250 },
        exit_code: 9,
      },
    },
  ])(
    "leaves a result without the foreground Bash proof to generic ACP",
    (fields) => {
      expect(result(fields)).toBeUndefined();
    },
  );
});

describe("OpenCode command results", () => {
  const normalize = (rawOutput: unknown) => {
    const event = toolCall({ rawOutput });
    return OPENCODE_ACP_DIALECT.normalizeCommandEvent?.(event, event).rawOutput;
  };

  it("normalizes the recorded output and metadata envelope", () => {
    expect(
      normalize({
        output: "ok\n",
        metadata: { exit: 0, output: "ok\n", truncated: false },
      }),
    ).toEqual({
      output: "ok\n",
      metadata: { exit: 0, output: "ok\n", truncated: false },
      stdout: "ok\n",
      exitCode: 0,
    });
  });

  it("falls back to metadata.output when top-level output is not text", () => {
    expect(
      normalize({
        output: [{ type: "text", text: "structured" }],
        metadata: { exit: 17, output: "failed\n", truncated: false },
      }),
    ).toEqual({
      output: [{ type: "text", text: "structured" }],
      metadata: { exit: 17, output: "failed\n", truncated: false },
      stdout: "failed\n",
      exitCode: 17,
    });
  });

  it("does not replace shared ACP result shapes", () => {
    const rawOutput = {
      exit_code: 7,
      stdout: "stdout\n",
      stderr: "stderr\n",
      output_for_prompt: "prompt output\n",
      output: "OpenCode output\n",
      metadata: { exit: 0, output: "OpenCode metadata output\n" },
    };
    expect(normalize(rawOutput)).toEqual(rawOutput);
  });
});

describe("grok sub-agents", () => {
  it("leaves every other grok tool to the shared classifier", () => {
    expect(
      GROK_ACP_DIALECT.classifyToolCall?.(
        toolCall({
          title: "run_terminal_command",
          _meta: { "x.ai/tool": { name: "run_terminal_command" } },
        }),
      ),
    ).toBeUndefined();
  });
});

describe("grok model support", () => {
  const support = (models: unknown) =>
    GROK_ACP_DIALECT.modelSupportFromSessionModels?.(models);

  it("reads every model's reasoning ladder and speed option from session/new", () => {
    const byModel = support({
      currentModelId: "grok-4.7",
      availableModels: [
        { modelId: "default", name: "Auto", _meta: { totalContextTokens: 1 } },
        {
          modelId: "grok-4.7",
          _meta: {
            supportsReasoningEffort: true,
            reasoningEfforts: [
              { id: "low", value: "low", label: "Low", default: false },
              { id: "high", value: "high", label: "High", default: true },
              { id: "xhigh", value: "xhigh", label: "Extra High" },
            ],
            reasoningEffort: "high",
            modelOptions: [
              {
                id: "fast",
                kind: "boolean",
                values: [{ value: "false" }, { value: "true" }],
              },
            ],
          },
        },
        {
          modelId: "claude-opus-5-5",
          _meta: {
            supportsReasoningEffort: true,
            reasoningEfforts: [
              { value: "medium", label: "Medium", default: true },
              { value: "max", label: "Max" },
            ],
          },
        },
        { modelId: "no-meta" },
      ],
    });
    expect(byModel?.get("default")).toEqual({
      reasoningDiscovery: "known",
      supportedReasoningEfforts: [],
      defaultReasoningEffort: "medium",
      supportedServiceTiers: [],
    });
    expect(byModel?.get("grok-4.7")).toEqual({
      reasoningDiscovery: "known",
      supportedReasoningEfforts: [
        { reasoningEffort: "low", label: "Low", description: "Low" },
        { reasoningEffort: "high", label: "High", description: "High" },
        {
          reasoningEffort: "xhigh",
          label: "Extra High",
          description: "Extra High",
        },
      ],
      defaultReasoningEffort: "high",
      supportedServiceTiers: [{ id: "fast" }],
    });
    expect(byModel?.get("claude-opus-5-5")).toMatchObject({
      defaultReasoningEffort: "medium",
      supportedServiceTiers: [],
    });
    expect(byModel?.has("no-meta")).toBe(false);
  });

  it("knows nothing from a models block it cannot read", () => {
    expect(support(undefined)?.size).toBe(0);
    expect(support({ availableModels: "nope" })?.size).toBe(0);
  });
});

describe("grok dialect", () => {
  const identity = (meta: unknown) =>
    GROK_ACP_DIALECT.toolIdentity?.({
      sessionUpdate: "tool_call",
      toolCallId: "call-1",
      _meta: meta,
    } as Parameters<NonNullable<typeof GROK_ACP_DIALECT.toolIdentity>>[0]);

  it("reads the tool name and kind from x.ai/tool", () => {
    expect(
      identity({
        "x.ai/tool": {
          version: 1,
          name: "run_terminal_command",
          kind: "execute",
          namespace: "grok_build",
        },
      }),
    ).toEqual({ name: "run_terminal_command", kind: "execute" });
  });

  it("reads Grok Build's own web and tool-search kinds as ACP kinds", () => {
    expect(
      identity({ "x.ai/tool": { name: "web_fetch", kind: "web_fetch" } }),
    ).toEqual({ name: "web_fetch", kind: "fetch" });
    expect(
      identity({ "x.ai/tool": { name: "web_search", kind: "web_search" } }),
    ).toEqual({ name: "web_search", kind: "search" });
  });

  it("ignores a kind outside the ACP vocabulary and a missing _meta", () => {
    expect(
      identity({ "x.ai/tool": { name: "deploy_thing", kind: "deploy" } }),
    ).toEqual({ name: "deploy_thing" });
    expect(identity(undefined)).toBeUndefined();
    expect(identity({ "other.vendor/tool": { name: "x" } })).toBeUndefined();
  });
});

describe("grok session context _meta", () => {
  it("reads the current model's advertised window size", () => {
    expect(
      grokContextWindowSizeFromSessionModels({
        currentModelId: "grok-4.6",
        availableModels: [
          {
            modelId: "grok-4.6",
            name: "Grok 4.6",
            _meta: { totalContextTokens: 500_000 },
          },
          {
            modelId: "grok-4.5",
            name: "Grok 4.5",
            _meta: { totalContextTokens: 256_000 },
          },
        ],
      }),
    ).toBe(500_000);
  });

  it("skips a model without a window and ignores empty catalogs", () => {
    expect(
      grokContextWindowSizeFromSessionModels({
        currentModelId: "grok-4.6",
        availableModels: [
          { modelId: "grok-4.6", name: "Grok 4.6" },
          {
            modelId: "grok-4.5",
            name: "Grok 4.5",
            _meta: { totalContextTokens: 256_000 },
          },
        ],
      }),
    ).toBe(256_000);
    expect(grokContextWindowSizeFromSessionModels(undefined)).toBeUndefined();
    expect(
      grokContextWindowSizeFromSessionModels({ availableModels: [] }),
    ).toBeUndefined();
  });

  it("prefers prompt usage inputTokens for the occupied window", () => {
    expect(
      grokContextUsageFromPromptResult({
        stopReason: "end_turn",
        _meta: {
          totalTokens: 17_538,
          inputTokens: 17_504,
          usage: { inputTokens: 17_504, totalTokens: 17_531 },
        },
      }),
    ).toEqual({ used: 17_504 });
    expect(
      grokContextUsageFromPromptResult({
        stopReason: "end_turn",
        _meta: { totalTokens: 12 },
      }),
    ).toEqual({ used: 12 });
    expect(
      grokContextUsageFromPromptResult({ stopReason: "end_turn" }),
    ).toBeUndefined();
  });
});

describe("CODEBUDDY_ACP_DIALECT", () => {
  it("resolves from explicit dialect id or CodeBuddy CLI command names", () => {
    expect(resolveAcpDialect({ dialectId: "codebuddy", command: "node" })).toBe(
      CODEBUDDY_ACP_DIALECT,
    );
    expect(resolveAcpDialect({ command: "/usr/local/bin/codebuddy" })).toBe(
      CODEBUDDY_ACP_DIALECT,
    );
    expect(resolveAcpDialect({ command: "codebuddy-code" })).toBe(
      CODEBUDDY_ACP_DIALECT,
    );
    expect(resolveAcpDialect({ command: "cbc" })).toBe(CODEBUDDY_ACP_DIALECT);
  });

  it("reads per-model reasoning efforts from session/new availableModels _meta", () => {
    const support = CODEBUDDY_ACP_DIALECT.modelSupportFromSessionModels?.({
      availableModels: [
        {
          modelId: "hy3-preview-ioa",
          _meta: {
            supportsReasoning: true,
            effortOptions: [
              { value: "low", name: "Low" },
              { value: "medium", name: "Medium" },
              { value: "high", name: "High" },
              { value: "xhigh", name: "X-High" },
            ],
          },
        },
        {
          modelId: "custom-local:hy4",
          _meta: {
            supportsReasoning: true,
            effortOptions: [{ value: "max", name: "Max" }],
          },
        },
        {
          modelId: "fast-no-thinking",
          _meta: { supportsReasoning: false },
        },
      ],
    });

    expect(support?.get("hy3-preview-ioa")).toEqual({
      reasoningDiscovery: "known",
      defaultReasoningEffort: "medium",
      supportedReasoningEfforts: [
        { reasoningEffort: "low", label: "Low", description: "Low" },
        { reasoningEffort: "medium", label: "Medium", description: "Medium" },
        { reasoningEffort: "high", label: "High", description: "High" },
        { reasoningEffort: "xhigh", label: "X-High", description: "X-High" },
      ],
      supportedServiceTiers: [],
    });
    expect(support?.get("custom-local:hy4")).toEqual({
      reasoningDiscovery: "known",
      defaultReasoningEffort: "max",
      supportedReasoningEfforts: [
        { reasoningEffort: "max", label: "Max", description: "Max" },
      ],
      supportedServiceTiers: [],
    });
    expect(support?.get("fast-no-thinking")).toEqual({
      reasoningDiscovery: "known",
      defaultReasoningEffort: "medium",
      supportedReasoningEfforts: [],
      supportedServiceTiers: [],
    });
  });

  it("extracts actionable error text from codebuddy.ai/errorMessage on refusal", () => {
    expect(
      CODEBUDDY_ACP_DIALECT.promptResultError?.({
        stopReason: "refusal",
        _meta: {
          "codebuddy.ai/errorMessage": JSON.stringify({
            code: -32000,
            message: "Authentication required",
            data: {
              details:
                "Authentication required. Please use /login command to sign in to your account",
              category: "auth",
            },
          }),
        },
      }),
    ).toBe(
      "Authentication required. Please use /login command to sign in to your account",
    );
    expect(
      CODEBUDDY_ACP_DIALECT.promptResultError?.({
        stopReason: "refusal",
        _meta: {
          "codebuddy.ai/errorMessage": "Upstream quota exceeded",
        },
      }),
    ).toBe("Upstream quota exceeded");
    expect(
      CODEBUDDY_ACP_DIALECT.promptResultError?.({ stopReason: "end_turn" }),
    ).toBeUndefined();
  });

  it("maps codebuddy.ai/toolName metadata to ACP tool identities", () => {
    expect(
      CODEBUDDY_ACP_DIALECT.toolIdentity?.(
        toolCall({ _meta: { "codebuddy.ai/toolName": "Bash" } }),
      ),
    ).toEqual({ name: "Bash", kind: "execute" });
    expect(
      CODEBUDDY_ACP_DIALECT.toolIdentity?.(
        toolCall({ _meta: { "codebuddy.ai/toolName": "WebSearch" } }),
      ),
    ).toEqual({ name: "WebSearch", kind: "search" });
    expect(
      CODEBUDDY_ACP_DIALECT.toolIdentity?.(
        toolCall({ _meta: { "codebuddy.ai/toolName": "CustomMcpTool" } }),
      ),
    ).toEqual({ name: "CustomMcpTool" });
    expect(CODEBUDDY_ACP_DIALECT.toolIdentity?.(toolCall({}))).toBeUndefined();
  });

  it("classifies subagent delegations, AskUserQuestion, and WebSearch calls", () => {
    expect(
      CODEBUDDY_ACP_DIALECT.classifyToolCall?.(
        toolCall({
          toolCallId: "sub-1",
          kind: "other",
          title: "@researcher",
          _meta: {
            "codebuddy.ai/toolName": "Agent",
            "codebuddy.ai/isSubagent": true,
            "codebuddy.ai/subagentType": "Explore",
            "codebuddy.ai/memberName": "researcher",
            "codebuddy.ai/description": "Inspect provider hooks",
            "codebuddy.ai/isBackground": true,
          },
        }),
      ),
    ).toEqual({
      item: {
        type: "delegation",
        childRef: "sub-1",
        label: "Inspect provider hooks",
        background: true,
      },
      presentation: {
        icon: { glyph: "UserRound" },
        label: { pending: "Running subagent", completed: "Subagent finished" },
        title: "Inspect provider hooks",
        detail: "@researcher · Explore",
      },
    });

    expect(
      CODEBUDDY_ACP_DIALECT.classifyToolCall?.(
        toolCall({
          _meta: { "codebuddy.ai/toolName": "AskUserQuestion" },
          rawInput: {
            questions: [{ question: "Which target branch should I use?" }],
          },
        }),
      ),
    ).toMatchObject({
      item: { type: "tool", tool: "AskUserQuestion" },
      presentation: {
        icon: { glyph: "MessageQuestion" },
        title: "Which target branch should I use?",
      },
    });

    expect(
      CODEBUDDY_ACP_DIALECT.classifyToolCall?.(
        toolCall({
          kind: "fetch",
          _meta: { "codebuddy.ai/toolName": "WebSearch" },
          rawInput: { query: "agent client protocol spec" },
        }),
      ),
    ).toMatchObject({
      item: {
        type: "search",
        mode: "content",
        query: "agent client protocol spec",
      },
    });

    expect(
      CODEBUDDY_ACP_DIALECT.classifyToolCall?.(
        toolCall({
          kind: "execute",
          _meta: { "codebuddy.ai/toolName": "Bash" },
          rawInput: { command: "ls" },
        }),
      ),
    ).toBeUndefined();
  });

  it("steers active turns via session/steer and rejects slash commands", async () => {
    const steering = CODEBUDDY_ACP_DIALECT.steering?.(
      {} as AcpAgentCapabilities,
    );
    expect(steering).toBeDefined();
    expect(steering?.takes([{ type: "text", text: "focus on tests" }])).toBe(
      true,
    );
    expect(
      steering?.takes([{ type: "image", data: "abc", mimeType: "image/png" }]),
    ).toBe(true);
    expect(steering?.takes([{ type: "text", text: "  /compact" }])).toBe(false);
    expect(steering?.takes([{ type: "text", text: "   " }])).toBe(false);

    const request = vi.fn();
    const agent: AcpSteerAgent = {
      sessionId: "sess-1",
      request,
    };
    const prompt = [{ type: "text", text: "switch to vitest" }];

    request.mockResolvedValueOnce({ steered: true, ownerRequestId: "req-1" });
    await expect(
      steering?.send(agent, { prompt, accept: () => {} }),
    ).resolves.toBe("injected");
    expect(request).toHaveBeenLastCalledWith(
      "session/steer",
      { sessionId: "sess-1", contentBlocks: prompt },
      expect.anything(),
    );

    request.mockResolvedValueOnce({ steered: false, reason: "idle" });
    await expect(
      steering?.send(agent, { prompt, accept: () => {} }),
    ).resolves.toBe("promptRequired");

    request.mockResolvedValueOnce({ steered: false, reason: "stale" });
    await expect(
      steering?.send(agent, { prompt, accept: () => {} }),
    ).resolves.toBe("promptRequired");

    request.mockResolvedValueOnce({ steered: false });
    await expect(
      steering?.send(agent, { prompt, accept: () => {} }),
    ).resolves.toBe("refused");

    request.mockRejectedValueOnce(new Error("Method not found"));
    await expect(
      steering?.send(agent, { prompt, accept: () => {} }),
    ).resolves.toBe("refused");
  });

  it("interprets skipped compaction metadata on end_turn", () => {
    expect(
      compactionOutcomeForEndTurn(CODEBUDDY_ACP_DIALECT, "", {
        stopReason: "end_turn",
        _meta: {
          compact: {
            status: "skipped",
            message: "Compaction vetoed by hook",
          },
        },
      }),
    ).toEqual({
      status: "skipped",
      detail: "Compaction vetoed by hook",
    });

    expect(
      compactionOutcomeForEndTurn(CODEBUDDY_ACP_DIALECT, "", {
        stopReason: "end_turn",
      }),
    ).toEqual({ status: "completed" });
  });

  it("advertises CodeBuddy question and terminalOutput client capabilities, omitting question when injected", () => {
    expect(
      CODEBUDDY_ACP_DIALECT.clientCapabilitiesMeta?.({
        hasInjectedUserQuestion: false,
      }),
    ).toEqual({
      "codebuddy.ai": {
        question: true,
        terminalOutput: true,
      },
    });

    expect(
      CODEBUDDY_ACP_DIALECT.clientCapabilitiesMeta?.({
        hasInjectedUserQuestion: true,
      }),
    ).toEqual({
      "codebuddy.ai": {
        terminalOutput: true,
      },
    });
  });

  it("builds a user question plan from permission AskUserQuestion and resolves via _codebuddy.ai/resolveInterruption", async () => {
    const match = CODEBUDDY_ACP_DIALECT.interruptionQuestion?.fromPermission?.({
      toolCall: toolCall({
        toolCallId: "ask-1",
        _meta: { "codebuddy.ai/toolName": "AskUserQuestion" },
        rawInput: {
          questions: [
            {
              question: "Which database should we use?",
              header: "Database",
              multiSelect: false,
              options: [
                { label: "PostgreSQL", description: "Relational SQL" },
                { label: "SQLite", description: "   " },
              ],
            },
            {
              id: "checks",
              question: "Which checks should run?",
              header: "Checks",
              multiSelect: true,
              options: ["lint", "test"],
            },
          ],
        },
      }),
      startedToolCall: undefined,
    });
    expect(match?.kind).toBe("question");
    if (match?.kind !== "question") return;

    expect(match.plan.toolCallId).toBe("ask-1");
    expect(match.plan.payload).toEqual({
      kind: "user_question",
      questions: [
        {
          id: "q_0",
          prompt: "Which database should we use?",
          shortLabel: "Database",
          multiSelect: false,
          options: [
            {
              value: "PostgreSQL",
              label: "PostgreSQL",
              description: "Relational SQL",
            },
            { value: "SQLite", label: "SQLite" },
          ],
          allowFreeText: true,
          required: true,
        },
        {
          id: "checks",
          prompt: "Which checks should run?",
          shortLabel: "Checks",
          multiSelect: true,
          options: [
            { value: "lint", label: "lint" },
            { value: "test", label: "test" },
          ],
          allowFreeText: true,
          required: true,
        },
      ],
    });

    const mapped = match.plan.mapResolution({
      kind: "user_answer",
      answers: {
        q_0: { selected: [], freeText: "DuckDB" },
        checks: { selected: ["lint", "test"], freeText: "typecheck" },
      },
    });
    expect(mapped).toEqual({
      kind: "answered",
      answers: {
        "Which database should we use?": "DuckDB",
        "Which checks should run?": "lint, test, typecheck",
      },
    });

    expect(
      match.plan.mapResolution({
        kind: "user_answer",
        answers: {
          q_0: { selected: ["PostgreSQL", "SQLite"] },
          checks: { selected: ["lint"] },
        },
      }),
    ).toMatchObject({ kind: "unmappable" });

    expect(
      match.plan.mapResolution({
        kind: "user_answer",
        answers: {
          q_0: { selected: ["UnknownDB"] },
          checks: { selected: ["lint"] },
        },
      }),
    ).toMatchObject({ kind: "unmappable" });

    expect(
      match.plan.mapResolution({
        kind: "user_answer",
        answers: {
          q_0: { selected: ["PostgreSQL"] },
          checks: { selected: [] },
        },
      }),
    ).toMatchObject({ kind: "unmappable" });

    const request = vi.fn();
    const agent = { sessionId: "sess-1", request };
    request.mockResolvedValueOnce({ resolved: true, queued: false });
    await expect(
      match.plan.resolve(agent, {
        kind: "answered",
        answers: { "Which database should we use?": "DuckDB" },
      }),
    ).resolves.toEqual({ kind: "resolved", allowPermission: true });
    expect(request).toHaveBeenLastCalledWith(
      "_codebuddy.ai/resolveInterruption",
      {
        sessionId: "sess-1",
        toolCallId: "ask-1",
        decision: "allow",
        answers: { "Which database should we use?": "DuckDB" },
      },
      expect.anything(),
    );

    request.mockResolvedValueOnce({ resolved: false, queued: true });
    await expect(
      match.plan.resolve(agent, { kind: "cancelled" }),
    ).resolves.toEqual({ kind: "resolved", allowPermission: false });
    expect(request).toHaveBeenLastCalledWith(
      "_codebuddy.ai/resolveInterruption",
      {
        sessionId: "sess-1",
        toolCallId: "ask-1",
        decision: "deny",
      },
      expect.anything(),
    );

    request.mockResolvedValueOnce({ resolved: false, queued: false });
    await expect(
      match.plan.resolve(agent, {
        kind: "answered",
        answers: { "Which database should we use?": "DuckDB" },
      }),
    ).resolves.toMatchObject({ kind: "unresolved" });

    request.mockRejectedValueOnce(new Error("RPC failed"));
    await expect(
      match.plan.resolve(agent, {
        kind: "answered",
        answers: { "Which database should we use?": "DuckDB" },
      }),
    ).resolves.toEqual({ kind: "unresolved", detail: "RPC failed" });
  });

  it("ignores non-AskUserQuestion permissions and parses interruption_request notifications", () => {
    expect(
      CODEBUDDY_ACP_DIALECT.interruptionQuestion?.fromPermission?.({
        toolCall: toolCall({
          toolCallId: "bash-1",
          _meta: { "codebuddy.ai/toolName": "Bash" },
          rawInput: { command: "rm -rf /tmp/x" },
        }),
        startedToolCall: undefined,
      }),
    ).toBeUndefined();

    const fromDirect =
      CODEBUDDY_ACP_DIALECT.interruptionQuestion?.fromSessionUpdate?.({
        sessionUpdate: "interruption_request",
        interruptionId: "ir-ask-2",
        toolName: "AskUserQuestion",
        toolInput: {
          questions: [
            {
              question: "Proceed?",
              options: [{ label: "Yes" }, { label: "No" }],
            },
          ],
        },
      });
    expect(fromDirect?.kind).toBe("question");
    if (fromDirect?.kind === "question") {
      expect(fromDirect.plan.toolCallId).toBe("ask-2");
    }

    const fromInfoMeta =
      CODEBUDDY_ACP_DIALECT.interruptionQuestion?.fromSessionUpdate?.({
        sessionUpdate: "session_info_update",
        _meta: {
          "codebuddy.ai/interruptionRequest": {
            toolCallId: "ask-3",
            toolName: "AskUserQuestion",
            toolInput: {
              questions: [{ question: "Target branch?" }],
            },
          },
        },
      });
    expect(fromInfoMeta?.kind).toBe("question");
    if (fromInfoMeta?.kind === "question") {
      expect(fromInfoMeta.plan.toolCallId).toBe("ask-3");
      expect(fromInfoMeta.plan.payload.questions[0]?.allowFreeText).toBe(true);
    }

    expect(
      CODEBUDDY_ACP_DIALECT.interruptionQuestion?.fromSessionUpdate?.({
        sessionUpdate: "interruption_request",
        toolCallId: "bash-2",
        toolName: "Bash",
        toolInput: { command: "echo hi" },
      }),
    ).toBeUndefined();

    expect(
      CODEBUDDY_ACP_DIALECT.interruptionQuestion?.fromPermission?.({
        toolCall: toolCall({
          toolCallId: "ask-bad",
          _meta: { "codebuddy.ai/toolName": "AskUserQuestion" },
          rawInput: { questions: [] },
        }),
        startedToolCall: undefined,
      }),
    ).toMatchObject({ kind: "invalid", toolCallId: "ask-bad" });
  });

  it("maps terminal_update, Bash terminal content, and cancelBackgroundTask outcomes", async () => {
    expect(
      CODEBUDDY_ACP_DIALECT.backgroundTaskEvent?.({
        sessionUpdate: "terminal_update",
        terminalId: "term_1_abc",
        command: "npm run dev",
        cwd: "/workspace",
      }),
    ).toEqual({
      kind: "started",
      familyId: "term_1_abc",
      taskType: "local_bash",
      description: "npm run dev",
      stoppable: true,
    });

    expect(
      CODEBUDDY_ACP_DIALECT.backgroundTaskEvent?.({
        sessionUpdate: "terminal_update",
        terminalId: "term_1_abc",
        exitStatus: { exitCode: 0, signal: null },
        _meta: { "codebuddy.ai": { end: { reason: "exited" } } },
      }),
    ).toEqual({
      kind: "completed",
      familyId: "term_1_abc",
      taskStatus: "completed",
    });

    expect(
      CODEBUDDY_ACP_DIALECT.backgroundTaskEvent?.({
        sessionUpdate: "terminal_update",
        terminalId: "term_1_abc",
        exitStatus: { exitCode: null, signal: "SIGTERM" },
        _meta: { "codebuddy.ai": { end: { reason: "cancelled-by-user" } } },
      }),
    ).toEqual({
      kind: "completed",
      familyId: "term_1_abc",
      taskStatus: "stopped",
    });

    expect(
      CODEBUDDY_ACP_DIALECT.backgroundTaskEvent?.({
        sessionUpdate: "terminal_update",
        terminalId: "term_1_abc",
        exitStatus: { exitCode: 137, signal: null },
      }),
    ).toEqual({
      kind: "completed",
      familyId: "term_1_abc",
      taskStatus: "failed",
      error: "Command exited with code 137",
    });

    expect(
      CODEBUDDY_ACP_DIALECT.backgroundTaskFromToolCall?.(
        toolCall({
          sessionUpdate: "tool_call_update",
          toolCallId: "call-bash-bg",
          kind: "execute",
          status: "completed",
          title: "`sleep 30`",
          content: [{ type: "terminal", terminalId: "term_2_xyz" }],
          rawInput: { command: "sleep 30", run_in_background: true },
          _meta: { "codebuddy.ai/toolName": "Bash" },
        }),
      ),
    ).toEqual({
      kind: "started",
      familyId: "term_2_xyz",
      taskType: "local_bash",
      description: "sleep 30",
      stoppable: true,
      parentToolCallId: "call-bash-bg",
    });

    expect(
      CODEBUDDY_ACP_DIALECT.backgroundTaskFromToolCall?.(
        toolCall({
          sessionUpdate: "tool_call_update",
          toolCallId: "call-agent-bg",
          kind: "other",
          status: "completed",
          _meta: {
            "codebuddy.ai/toolName": "Agent",
            "codebuddy.ai/isSubagent": true,
            "codebuddy.ai/isBackground": true,
          },
        }),
      ),
    ).toBeUndefined();

    const request = vi.fn();
    const agent = { sessionId: "sess-bg", request };

    request.mockResolvedValueOnce({
      outcome: "cancelled",
      terminalId: "term_1_abc",
    });
    await expect(
      CODEBUDDY_ACP_DIALECT.stopBackgroundTask?.(agent, "term_1_abc"),
    ).resolves.toEqual({ outcome: "stopped" });
    expect(request).toHaveBeenLastCalledWith(
      "_codebuddy.ai/session/cancelBackgroundTask",
      { sessionId: "sess-bg", terminalId: "term_1_abc" },
      expect.anything(),
    );

    request.mockResolvedValueOnce({
      outcome: "already_exited",
      terminalId: "term_1_abc",
    });
    await expect(
      CODEBUDDY_ACP_DIALECT.stopBackgroundTask?.(agent, "term_1_abc"),
    ).resolves.toEqual({ outcome: "already_exited" });

    request.mockResolvedValueOnce({
      outcome: "not_found",
      terminalId: "term_missing",
    });
    await expect(
      CODEBUDDY_ACP_DIALECT.stopBackgroundTask?.(agent, "term_missing"),
    ).resolves.toEqual({ outcome: "not_found" });

    request.mockResolvedValueOnce({
      outcome: "cancel_failed",
      terminalId: "term_stuck",
    });
    await expect(
      CODEBUDDY_ACP_DIALECT.stopBackgroundTask?.(agent, "term_stuck"),
    ).resolves.toEqual({
      outcome: "failed",
      error: 'CodeBuddy failed to cancel background task "term_stuck"',
    });
  });
});
