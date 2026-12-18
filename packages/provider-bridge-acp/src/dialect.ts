import {
  LOCAL_BASH_TASK_TYPE,
  USER_QUESTION_MAX_OPTIONS,
  USER_QUESTION_MAX_QUESTIONS,
  userQuestionPendingInteractionPayloadSchema,
  type AvailableModel,
  type BackgroundTaskStatus,
  type PendingInteractionUserQuestionQuestion,
  type UserQuestionPendingInteractionPayload,
  type UserQuestionPendingInteractionResolution,
} from "@bb/domain";
import type { DeltaItemShape } from "@bb/provider-bridge-protocol";
import { basename } from "node:path";
import {
  presentationTitle,
  searchPresentation,
  withTitle,
} from "@bb/provider-bridge-protocol/bridge-kit";
import { z } from "zod";
import {
  buildAcpNativeReasoningSupport,
  type AcpNativeModelSupport,
} from "./bridge/model-catalog.js";
import {
  CODEBUDDY_ACP_MAINTENANCE,
  GROK_ACP_MAINTENANCE,
  type AcpMaintenanceDialect,
} from "./bridge/provider-maintenance.js";
import type { AcpElicitationResponse } from "./elicitation.js";
import type { AcpAgentCapabilities } from "./client/capabilities.js";
import { AcpAgentResponseError } from "./bridge/agent-connection.js";
import type { AcpSessionSteering } from "./steering.js";
import { delegationPresentation } from "./presentation.js";
import {
  acpToolItem,
  commandRawOutputSchema,
  type AcpClassifiedToolCall,
  type AcpCommandResult,
} from "./tool-classification.js";
import {
  acpToolKindSchema,
  type AcpContentBlock,
  type AcpSessionUpdate,
  type AcpToolCallContent,
  type AcpToolCallUpdateEvent,
  type AcpToolKind,
} from "./wire.js";

export interface AcpToolIdentity {
  name?: string;
  kind?: AcpToolKind;
}

export interface AcpDelegationReport {
  toolCallId: string;
  childRef: string;
  label: string;
  detail?: string;
}

type AcpCompactionOutcome =
  | { status: "completed" }
  | { status: "skipped"; detail: string }
  | { status: "failed"; error: string };

export interface AcpDialectSteering {
  midTurnPrompts: boolean;
  textOnly?: boolean;
}

export interface AcpDialectAgent {
  readonly sessionId: string;
  request<TResult>(
    method: string,
    params: Record<string, unknown>,
    resultSchema: z.ZodType<TResult>,
  ): Promise<TResult>;
}

export interface AcpClientCapabilitiesMetaContext {
  readonly hasInjectedUserQuestion: boolean;
}

export type AcpDialectQuestionResolution =
  | { kind: "answered"; answers: Record<string, string> }
  | { kind: "cancelled" };

export type AcpDialectQuestionOutcome =
  | { kind: "resolved"; allowPermission: boolean }
  | { kind: "unresolved"; detail: string };

export interface AcpDialectQuestionPlan {
  readonly toolCallId: string;
  readonly payload: UserQuestionPendingInteractionPayload;
  mapResolution(
    resolution: UserQuestionPendingInteractionResolution,
  ):
    | { kind: "answered"; answers: Record<string, string> }
    | { kind: "unmappable"; detail: string };
  resolve(
    agent: AcpDialectAgent,
    outcome: AcpDialectQuestionResolution,
  ): Promise<AcpDialectQuestionOutcome>;
}

export type AcpDialectQuestionMatch =
  | { kind: "question"; plan: AcpDialectQuestionPlan }
  | {
      kind: "invalid";
      toolCallId?: string;
      detail: string;
      cancel?(agent: AcpDialectAgent): Promise<void>;
    };

export interface AcpDialectInterruptionQuestion {
  fromPermission?(args: {
    toolCall: AcpToolCallUpdateEvent | undefined;
    startedToolCall: AcpToolCallUpdateEvent | undefined;
  }): AcpDialectQuestionMatch | undefined;
  fromSessionUpdate?(
    update: AcpSessionUpdate,
  ): AcpDialectQuestionMatch | undefined;
}

export type AcpBackgroundTaskEvent =
  | {
      kind: "started";
      familyId: string;
      taskType: string;
      description: string;
      stoppable: boolean;
      parentToolCallId?: string;
    }
  | {
      kind: "completed";
      familyId: string;
      taskStatus: Extract<
        BackgroundTaskStatus,
        "completed" | "failed" | "killed" | "stopped"
      >;
      summary?: string;
      error?: string;
    };

export type AcpStopBackgroundTaskResult =
  | { outcome: "stopped" }
  | { outcome: "already_exited" }
  | { outcome: "not_found" }
  | { outcome: "failed"; error: string };

export interface AcpDialect {
  readonly id: string;
  toolIdentity?(event: AcpToolCallUpdateEvent): AcpToolIdentity | undefined;
  classifyToolCall?(
    event: AcpToolCallUpdateEvent,
  ): AcpClassifiedToolCall | undefined;
  commandResult?(event: AcpToolCallUpdateEvent): AcpCommandResult | undefined;
  normalizeCommandEvent?(
    event: AcpToolCallUpdateEvent,
    call: AcpToolCallUpdateEvent,
  ): AcpToolCallUpdateEvent;
  normalizeToolCallEvent?(
    event: AcpToolCallUpdateEvent,
    call: AcpToolCallUpdateEvent,
  ): AcpToolCallUpdateEvent;
  readonly clientRequestMethods?: readonly string[];
  handleClientRequest?(
    method: string,
    params: unknown,
  ): AcpClientRequestOutcome | undefined;
  maintenance?: AcpMaintenanceDialect;
  concurrentPrompts?: AcpDialectSteering;
  presentModel?(model: AvailableModel): AvailableModel;
  modelSupportFromSessionModels?(
    models: unknown,
  ): ReadonlyMap<string, AcpNativeModelSupport>;
  readonly modelCatalogUpdateTimeoutMs?: number;
  readonly elicitationDescriptionIsHeading?: boolean;
  readonly nativeQuestion?: AcpNativeQuestion;
  readonly interruptionQuestion?: AcpDialectInterruptionQuestion;
  clientCapabilitiesMeta?(
    context: AcpClientCapabilitiesMetaContext,
  ): Record<string, unknown> | undefined;
  backgroundTaskEvent?(
    update: AcpSessionUpdate,
  ): AcpBackgroundTaskEvent | undefined;
  backgroundTaskFromToolCall?(
    event: AcpToolCallUpdateEvent,
  ): AcpBackgroundTaskEvent | undefined;
  stopBackgroundTask?(
    agent: AcpDialectAgent,
    familyId: string,
  ): Promise<AcpStopBackgroundTaskResult>;
  systemPromptParams?(
    instructions: string,
    capabilities: AcpAgentCapabilities,
  ): Record<string, unknown> | undefined;
  readonly deferBridgeTools?: boolean;
  steering?(capabilities: AcpAgentCapabilities): AcpSessionSteering | undefined;
  promptResultError?(result: unknown): string | undefined;
  compactionOutcome?(
    result: unknown,
    agentMessage: string,
  ): AcpCompactionOutcome | undefined;
}

export interface AcpNativeQuestion {
  readonly method: string;
  toElicitation(params: unknown): Record<string, unknown> | null;
  toResponse(params: unknown, response: AcpElicitationResponse): unknown;
}

export interface AcpClientRequestOutcome {
  result: Record<string, unknown>;
  delegation?: AcpDelegationReport;
}

export const GENERIC_ACP_DIALECT: AcpDialect = { id: "acp" };

const grokToolMetaSchema = z
  .object({
    "x.ai/tool": z
      .object({
        name: z.string().optional(),
        kind: z.string().optional(),
      })
      .passthrough(),
  })
  .passthrough();

const GROK_TOOL_KINDS: Readonly<Record<string, AcpToolKind>> = {
  web_fetch: "fetch",
  web_search: "search",
};

function grokToolIdentity(
  event: AcpToolCallUpdateEvent,
): AcpToolIdentity | undefined {
  const meta = grokToolMetaSchema.safeParse(event["_meta"]);
  if (!meta.success) {
    return undefined;
  }
  const tool = meta.data["x.ai/tool"];
  const kind = acpToolKindSchema.safeParse(
    GROK_TOOL_KINDS[tool.kind ?? ""] ?? tool.kind,
  );
  return {
    ...(tool.name !== undefined && tool.name.length > 0
      ? { name: tool.name }
      : {}),
    ...(kind.success ? { kind: kind.data } : {}),
  };
}

const GROK_SPAWN_SUBAGENT_TOOL = "spawn_subagent";
const GROK_ASK_USER_QUESTION_TOOL = "ask_user_question";
const grokAskUserQuestionInputSchema = z
  .object({
    questions: z
      .array(z.object({ question: z.string() }).passthrough())
      .optional(),
  })
  .passthrough();

function grokAskUserQuestionItem(
  event: AcpToolCallUpdateEvent,
): AcpClassifiedToolCall {
  const parsed = grokAskUserQuestionInputSchema.safeParse(event.rawInput);
  const question = parsed.success
    ? parsed.data.questions?.[0]?.question
    : undefined;
  return acpToolItem(
    event,
    GROK_ASK_USER_QUESTION_TOOL,
    withTitle(
      {
        label: { pending: "Asking a question", completed: "Asked a question" },
        icon: { glyph: "MessageQuestion" },
      },
      question === undefined ? undefined : presentationTitle(question),
    ),
  );
}
const grokSpawnSubagentInputSchema = z
  .object({
    description: z.string().optional(),
    prompt: z.string().optional(),
    subagent_type: z.string().optional(),
  })
  .passthrough();

function grokClassifyToolCall(
  event: AcpToolCallUpdateEvent,
): AcpClassifiedToolCall | undefined {
  const name = grokToolIdentity(event)?.name;
  if (name === GROK_ASK_USER_QUESTION_TOOL) {
    return grokAskUserQuestionItem(event);
  }
  if (name !== GROK_SPAWN_SUBAGENT_TOOL) {
    return undefined;
  }
  const parsed = grokSpawnSubagentInputSchema.safeParse(event.rawInput);
  const input = parsed.success ? parsed.data : undefined;
  const label =
    input?.description ?? input?.prompt ?? event.title ?? "Subagent";
  const shape: DeltaItemShape = {
    type: "delegation",
    childRef: event.toolCallId,
    label,
    background: false,
  };
  return {
    item: shape,
    presentation: delegationPresentation({
      label,
      ...(input?.subagent_type === undefined
        ? {}
        : { detail: input.subagent_type }),
    }),
  };
}

const grokModelMetaSchema = z
  .object({
    totalContextTokens: z.number().int().positive(),
  })
  .passthrough();

const grokPromptMetaSchema = z
  .object({
    inputTokens: z.number().int().nonnegative().optional(),
    totalTokens: z.number().int().nonnegative().optional(),
    usage: z
      .object({
        inputTokens: z.number().int().nonnegative().optional(),
        totalTokens: z.number().int().nonnegative().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const grokPromptResultSchema = z
  .object({
    _meta: grokPromptMetaSchema.optional(),
  })
  .passthrough();

const grokSessionModelSchema = z
  .object({
    modelId: z.string(),
    _meta: grokModelMetaSchema.optional(),
  })
  .passthrough();

const grokSessionModelsSchema = z
  .object({
    currentModelId: z.string().optional(),
    availableModels: z.array(grokSessionModelSchema).optional(),
  })
  .passthrough();

export function grokContextWindowSizeFromSessionModels(
  models: unknown,
): number | undefined {
  const parsed = grokSessionModelsSchema.safeParse(models);
  if (!parsed.success) {
    return undefined;
  }
  const available = parsed.data.availableModels ?? [];
  const currentId = parsed.data.currentModelId;
  const ordered = [
    ...(currentId === undefined
      ? []
      : available.filter((model) => model.modelId === currentId)),
    ...available,
  ];
  for (const model of ordered) {
    if (model._meta !== undefined) {
      return model._meta.totalContextTokens;
    }
  }
  return undefined;
}

export function grokContextUsageFromPromptResult(
  result: unknown,
): { used: number } | undefined {
  const parsed = grokPromptResultSchema.safeParse(result);
  if (!parsed.success) {
    return undefined;
  }
  const meta = parsed.data._meta;
  const used =
    meta?.usage?.inputTokens ??
    meta?.inputTokens ??
    meta?.usage?.totalTokens ??
    meta?.totalTokens;
  return used === undefined ? undefined : { used };
}

const grokReasoningEffortSchema = z
  .object({
    value: z.string().min(1),
    label: z.string().nullish(),
    description: z.string().nullish(),
    default: z.boolean().nullish(),
  })
  .passthrough();

const grokModelOptionSchema = z
  .object({
    id: z.string(),
    values: z.array(z.object({ value: z.string() }).passthrough()).nullish(),
  })
  .passthrough();

const grokModelSupportMetaSchema = z
  .object({
    supportsReasoningEffort: z.boolean().nullish(),
    reasoningEfforts: z.array(grokReasoningEffortSchema).nullish(),
    reasoningEffort: z.string().nullish(),
    modelOptions: z.array(grokModelOptionSchema).nullish(),
  })
  .passthrough();

const grokModelSupportListSchema = z
  .object({
    availableModels: z.array(
      z
        .object({
          modelId: z.string().min(1),
          _meta: grokModelSupportMetaSchema.nullish(),
        })
        .passthrough(),
    ),
  })
  .passthrough();

function grokModelSupportFromSessionModels(
  models: unknown,
): ReadonlyMap<string, AcpNativeModelSupport> {
  const parsed = grokModelSupportListSchema.safeParse(models);
  const supportByModel = new Map<string, AcpNativeModelSupport>();
  if (!parsed.success) {
    return supportByModel;
  }
  for (const model of parsed.data.availableModels) {
    const meta = model._meta;
    if (meta === null || meta === undefined) {
      continue;
    }
    const efforts =
      meta.supportsReasoningEffort === false
        ? []
        : (meta.reasoningEfforts ?? []);
    const currentValue =
      meta.reasoningEffort ??
      efforts.find((effort) => effort.default === true)?.value;
    const fast = (meta.modelOptions ?? []).some(
      (option) =>
        option.id === "fast" &&
        (option.values ?? []).some((value) => value.value === "true"),
    );
    supportByModel.set(model.modelId, {
      ...buildAcpNativeReasoningSupport({
        id: "reasoning_effort",
        category: "thought_level",
        type: "select",
        ...(currentValue === undefined || currentValue === null
          ? {}
          : { currentValue }),
        options: efforts.map((effort) => ({
          value: effort.value,
          ...(effort.label ? { name: effort.label } : {}),
          ...(effort.description ? { description: effort.description } : {}),
        })),
      }),
      supportedServiceTiers: fast ? [{ id: "fast" }] : [],
    });
  }
  return supportByModel;
}

const GROK_ASK_USER_QUESTION_METHOD = "_x.ai/ask_user_question";
const GROK_OTHER_SUFFIX = "__other";

const grokAskUserQuestionParamsSchema = z
  .object({
    questions: z
      .array(
        z
          .object({
            id: z.string().min(1).optional(),
            question: z.string().min(1),
            multiSelect: z.boolean().optional(),
            options: z
              .array(
                z
                  .object({
                    label: z.string().min(1),
                    description: z.string().optional(),
                  })
                  .passthrough(),
              )
              .default([]),
          })
          .passthrough(),
      )
      .min(1),
  })
  .passthrough();

type GrokQuestion = z.infer<
  typeof grokAskUserQuestionParamsSchema
>["questions"][number];

function grokQuestionKey(question: GrokQuestion, index: number): string {
  return question.id ?? `question_${index + 1}`;
}

const GROK_OTHER_CHOICE = "other";

function grokQuestionHasOther(question: GrokQuestion): boolean {
  return (
    question.options.length > 0 &&
    !question.options.some((option) => option.label === GROK_OTHER_CHOICE)
  );
}

function grokQuestionField(question: GrokQuestion): Record<string, unknown> {
  const choices = [
    ...question.options.map((option) => ({
      const: option.label,
      title: option.label,
      ...(option.description ? { description: option.description } : {}),
    })),
    ...(grokQuestionHasOther(question)
      ? [{ const: GROK_OTHER_CHOICE, title: "Other" }]
      : []),
  ];
  if (choices.length === 0) {
    return { title: question.question, type: "string" };
  }
  return question.multiSelect === true
    ? { title: question.question, type: "array", items: { anyOf: choices } }
    : { title: question.question, type: "string", oneOf: choices };
}

const GROK_NATIVE_QUESTION: AcpNativeQuestion = {
  method: GROK_ASK_USER_QUESTION_METHOD,
  toElicitation(params) {
    const parsed = grokAskUserQuestionParamsSchema.safeParse(params);
    if (!parsed.success) {
      return null;
    }
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    parsed.data.questions.forEach((question, index) => {
      const key = grokQuestionKey(question, index);
      properties[key] = grokQuestionField(question);
      if (grokQuestionHasOther(question)) {
        properties[`${key}${GROK_OTHER_SUFFIX}`] = {
          type: "string",
          title: "Other",
        };
      }
      if (question.options.length === 0 || grokQuestionHasOther(question)) {
        required.push(key);
      }
    });
    return {
      mode: "form",
      requestedSchema: { type: "object", properties, required },
    };
  },
  toResponse(params, response) {
    const parsed = grokAskUserQuestionParamsSchema.safeParse(params);
    if (!parsed.success || response.action !== "accept") {
      return { outcome: "cancelled" };
    }
    const answers: Record<string, string> = {};
    parsed.data.questions.forEach((question, index) => {
      const key = grokQuestionKey(question, index);
      const value = response.content[key];
      const other = response.content[`${key}${GROK_OTHER_SUFFIX}`];
      const hasOther = grokQuestionHasOther(question);
      const picked = [
        ...(Array.isArray(value) ? value : [value]).filter(
          (entry): entry is string =>
            typeof entry === "string" &&
            entry !== "" &&
            !(hasOther && entry === GROK_OTHER_CHOICE),
        ),
        ...(typeof other === "string" && other.trim() !== ""
          ? [other.trim()]
          : []),
      ];
      if (picked.length > 0) {
        answers[question.question] = picked.join(", ");
      }
    });
    return Object.keys(answers).length === 0
      ? { outcome: "cancelled" }
      : { outcome: "accepted", answers };
  },
};

function steerText(prompt: readonly AcpContentBlock[]): string {
  return prompt
    .map((block) => (typeof block["text"] === "string" ? block["text"] : ""))
    .join("\n");
}

const grokInterjectResultSchema = z
  .object({
    status: z.string().optional(),
    result: z.object({ status: z.string() }).passthrough().optional(),
  })
  .passthrough();

const GROK_STEERING: AcpSessionSteering = {
  takes: () => true,
  async send(agent, message) {
    const result = await agent.request(
      "_x.ai/interject",
      {
        sessionId: agent.sessionId,
        text: steerText(message.prompt),
        content: message.prompt,
      },
      grokInterjectResultSchema,
    );
    const status = result.result?.status ?? result.status;
    return status === "queued" ? "injected" : "refused";
  },
};

export const GROK_ACP_DIALECT: AcpDialect = {
  id: "grok",
  toolIdentity: grokToolIdentity,
  classifyToolCall: grokClassifyToolCall,
  maintenance: GROK_ACP_MAINTENANCE,
  modelSupportFromSessionModels: grokModelSupportFromSessionModels,
  nativeQuestion: GROK_NATIVE_QUESTION,
  steering: () => GROK_STEERING,
};

const ompBashRawInputSchema = z
  .object({
    command: z.string(),
    async: z.boolean().optional(),
  })
  .passthrough();

const ompBashRawOutputSchema = commandRawOutputSchema.extend({
  content: z.array(
    z
      .object({
        type: z.literal("text"),
        text: z.string(),
      })
      .passthrough(),
  ),
  details: z
    .object({
      exitCode: z.number().int().optional(),
      wallTimeMs: z.number().nonnegative().optional(),
      timedOut: z.boolean().optional(),
      signal: z.unknown().optional(),
      async: z.unknown().optional(),
    })
    .passthrough(),
});

function stripOmpTrailingNotice(text: string, notice: string): string {
  const suffix = `\n\n${notice}`;
  return text.endsWith(suffix) ? text.slice(0, -suffix.length) : text;
}

function ompCommandResult(
  event: AcpToolCallUpdateEvent,
): AcpCommandResult | undefined {
  if (event.kind !== "execute") {
    return undefined;
  }
  const parsedInput = ompBashRawInputSchema.safeParse(event.rawInput);
  const parsedOutput = ompBashRawOutputSchema.safeParse(event.rawOutput);
  if (
    !parsedInput.success ||
    parsedInput.data.command.trim().length === 0 ||
    !parsedOutput.success
  ) {
    return undefined;
  }
  const rawOutput = parsedOutput.data;
  const details = rawOutput.details;
  const hasGenericCommandResult =
    rawOutput.exitCode !== undefined ||
    rawOutput.exit_code !== undefined ||
    rawOutput.stdout !== undefined ||
    rawOutput.stderr !== undefined ||
    rawOutput.output_for_prompt !== undefined ||
    (rawOutput.signal !== undefined && rawOutput.signal !== null) ||
    rawOutput.timed_out === true;
  if (
    parsedInput.data.async === true ||
    details.async !== undefined ||
    hasGenericCommandResult
  ) {
    return undefined;
  }
  if (details.exitCode === undefined && details.wallTimeMs === undefined) {
    return undefined;
  }

  let output = rawOutput.content.map((block) => block.text).join("\n");
  if (details.exitCode !== undefined) {
    output = stripOmpTrailingNotice(
      output,
      `Command exited with code ${String(details.exitCode)}`,
    );
  }
  if (details.wallTimeMs !== undefined) {
    output = stripOmpTrailingNotice(
      output,
      `Wall time: ${(details.wallTimeMs / 1_000).toFixed(2)} seconds`,
    );
  }

  const isCompletedForegroundBash =
    event.status === "completed" &&
    details.timedOut !== true &&
    (details.signal === undefined || details.signal === null);
  const exitCode =
    details.exitCode ?? (isCompletedForegroundBash ? 0 : undefined);
  return {
    ...(exitCode === undefined ? {} : { exitCode }),
    ...(output.length === 0 ? {} : { output }),
  };
}

const OMP_COMPACTION_FAILURE_PATTERN = /\bcompaction failed\b/i;
const OMP_COMPACTION_NOOP_PATTERN =
  /\b(?:nothing to compact|already compacted)\b/i;

export function compactionOutcomeForEndTurn(
  dialect: AcpDialect,
  agentMessage: string,
  result?: unknown,
): AcpCompactionOutcome {
  const dialectOutcome = dialect.compactionOutcome?.(result, agentMessage);
  if (dialectOutcome !== undefined) {
    return dialectOutcome;
  }
  if (dialect.id !== "omp") {
    return { status: "completed" };
  }
  const text = agentMessage.trim();
  if (!OMP_COMPACTION_FAILURE_PATTERN.test(text)) {
    return { status: "completed" };
  }
  return OMP_COMPACTION_NOOP_PATTERN.test(text)
    ? { status: "skipped", detail: text }
    : { status: "failed", error: text };
}

function presentProviderPrefixedModel(model: AvailableModel): AvailableModel {
  const separator = model.id.indexOf("/");
  if (separator <= 0) {
    return model;
  }
  const routeProviderId = model.id.slice(0, separator);
  const prefix = `${routeProviderId}/`;
  return {
    ...model,
    displayName: model.displayName.startsWith(prefix)
      ? model.displayName.slice(prefix.length)
      : model.displayName,
    routeProviderId,
  };
}

export const OMP_ACP_DIALECT: AcpDialect = {
  id: "omp",
  commandResult: ompCommandResult,
  presentModel: presentProviderPrefixedModel,
  elicitationDescriptionIsHeading: true,
};

const openCodeCommandRawOutputSchema = z
  .object({
    output: z.unknown().optional(),
    metadata: z
      .object({
        exit: z.number().int().nullable().optional(),
        output: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

function normalizeOpenCodeCommandEvent(
  event: AcpToolCallUpdateEvent,
): AcpToolCallUpdateEvent {
  const parsed = openCodeCommandRawOutputSchema.safeParse(event.rawOutput);
  if (!parsed.success) {
    return event;
  }
  const rawOutput = parsed.data;
  const output =
    typeof rawOutput.output === "string"
      ? rawOutput.output
      : rawOutput.metadata?.output;
  const hasSharedOutput =
    rawOutput["stdout"] !== undefined ||
    rawOutput["stderr"] !== undefined ||
    rawOutput["output_for_prompt"] !== undefined;
  const hasSharedExitCode =
    rawOutput["exitCode"] !== undefined || rawOutput["exit_code"] !== undefined;
  const exitCode = rawOutput.metadata?.exit ?? undefined;
  if (
    (output === undefined || hasSharedOutput) &&
    (exitCode === undefined || hasSharedExitCode)
  ) {
    return event;
  }
  return {
    ...event,
    rawOutput: {
      ...rawOutput,
      ...(output === undefined || hasSharedOutput ? {} : { stdout: output }),
      ...(exitCode === undefined || hasSharedExitCode ? {} : { exitCode }),
    },
  };
}

export const OPENCODE_ACP_DIALECT: AcpDialect = {
  id: "opencode",
  normalizeCommandEvent: normalizeOpenCodeCommandEvent,
  presentModel: presentProviderPrefixedModel,
  modelCatalogUpdateTimeoutMs: 10_000,
};

const FX_STEER_MAX_BYTES = 64 * 1024;
const FX_TURN_ENDED_CODE = -32600;
const fxSteeringCapabilitySchema = z.object({
  fx: z.object({ steering: z.literal(true) }).passthrough(),
});
const fxSteerResultSchema = z
  .object({
    _meta: z
      .object({
        fx: z
          .object({ steering: z.string().optional() })
          .passthrough()
          .optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const FX_STEERING: AcpSessionSteering = {
  takes: (prompt) =>
    prompt.every((block) => block.type === "text") &&
    Buffer.byteLength(steerText(prompt)) <= FX_STEER_MAX_BYTES,
  async send(agent, message) {
    const response = agent.request(
      "session/prompt",
      {
        sessionId: agent.sessionId,
        prompt: message.prompt,
        _meta: { fx: { steer: true } },
      },
      fxSteerResultSchema,
    );
    message.accept();
    try {
      const result = await response;
      return result._meta?.fx?.steering === "dropped"
        ? "promptRequired"
        : "injected";
    } catch (error) {
      return error instanceof AcpAgentResponseError &&
        error.code === FX_TURN_ENDED_CODE
        ? "promptRequired"
        : "refused";
    }
  },
};

export const FX_ACP_DIALECT: AcpDialect = {
  id: "fx",
  steering: (capabilities) =>
    fxSteeringCapabilitySchema.safeParse(capabilities.meta).success
      ? FX_STEERING
      : undefined,
  systemPromptParams: (instructions, capabilities) =>
    capabilities.session.systemPrompt
      ? { systemPrompt: [{ type: "text", text: instructions }] }
      : undefined,
};

const antigravitySystemPromptAppendSchema = z.object({
  antigravity: z.object({
    systemPrompt: z.object({ append: z.literal(true) }),
  }),
});

export const ANTIGRAVITY_ACP_DIALECT: AcpDialect = {
  id: "antigravity",
  deferBridgeTools: true,
  systemPromptParams: (instructions, capabilities) =>
    antigravitySystemPromptAppendSchema.safeParse(capabilities.meta).success
      ? { _meta: { antigravity: { systemPrompt: { append: instructions } } } }
      : undefined,
};

export const DEVIN_ACP_DIALECT: AcpDialect = {
  id: "devin",
  concurrentPrompts: { midTurnPrompts: true, textOnly: true },
};

const codebuddyEffortOptionSchema = z
  .object({
    value: z.string().min(1),
    name: z.string().nullish(),
    description: z.string().nullish(),
  })
  .passthrough();

const codebuddyModelMetaSchema = z
  .object({
    supportsReasoning: z.boolean().nullish(),
    effortOptions: z.array(codebuddyEffortOptionSchema).nullish(),
  })
  .passthrough();

const codebuddySessionModelsSchema = z
  .object({
    availableModels: z.array(
      z
        .object({
          modelId: z.string().min(1),
          _meta: codebuddyModelMetaSchema.nullish(),
        })
        .passthrough(),
    ),
  })
  .passthrough();

function codebuddyModelSupportFromSessionModels(
  models: unknown,
): ReadonlyMap<string, AcpNativeModelSupport> {
  const parsed = codebuddySessionModelsSchema.safeParse(models);
  const supportByModel = new Map<string, AcpNativeModelSupport>();
  if (!parsed.success) {
    return supportByModel;
  }
  for (const model of parsed.data.availableModels) {
    const meta = model._meta;
    if (meta === null || meta === undefined) {
      continue;
    }
    if (meta.supportsReasoning === false) {
      supportByModel.set(model.modelId, {
        ...buildAcpNativeReasoningSupport({
          id: "thought_level",
          category: "thought_level",
          type: "select",
          options: [],
        }),
        supportedServiceTiers: [],
      });
      continue;
    }
    const efforts = meta.effortOptions;
    if (!efforts || efforts.length === 0) {
      continue;
    }
    const currentValue =
      efforts.find((effort) => effort.value === "medium")?.value ??
      efforts[0]?.value;
    supportByModel.set(model.modelId, {
      ...buildAcpNativeReasoningSupport({
        id: "thought_level",
        category: "thought_level",
        type: "select",
        ...(currentValue === undefined ? {} : { currentValue }),
        options: efforts.map((effort) => ({
          value: effort.value,
          ...(effort.name ? { name: effort.name } : {}),
          ...(effort.description ? { description: effort.description } : {}),
        })),
      }),
      supportedServiceTiers: [],
    });
  }
  return supportByModel;
}

const codebuddyPromptErrorMetaSchema = z
  .object({
    _meta: z
      .object({
        "codebuddy.ai/errorMessage": z.string().min(1).optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const codebuddyErrorPayloadSchema = z
  .object({
    message: z.string().min(1).optional(),
    data: z
      .object({
        details: z.string().min(1).optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

function codebuddyPromptResultError(result: unknown): string | undefined {
  const parsed = codebuddyPromptErrorMetaSchema.safeParse(result);
  if (!parsed.success) {
    return undefined;
  }
  const raw = parsed.data._meta?.["codebuddy.ai/errorMessage"]?.trim();
  if (!raw) {
    return undefined;
  }
  try {
    const payload = codebuddyErrorPayloadSchema.safeParse(JSON.parse(raw));
    if (payload.success) {
      const details = payload.data.data?.details?.trim();
      if (details) return details;
      const message = payload.data.message?.trim();
      if (message) return message;
    }
  } catch {
    return raw;
  }
  return raw;
}

const codebuddyToolMetaSchema = z
  .object({
    "codebuddy.ai/toolName": z.string().min(1).optional(),
    "codebuddy.ai/isSubagent": z.boolean().optional(),
    "codebuddy.ai/subagentType": z.string().min(1).nullish(),
    "codebuddy.ai/isBackground": z.boolean().optional(),
    "codebuddy.ai/memberName": z.string().min(1).nullish(),
    "codebuddy.ai/description": z.string().nullish(),
  })
  .passthrough();

const CODEBUDDY_TOOL_KINDS: Readonly<Record<string, AcpToolKind>> = {
  Read: "read",
  LS: "read",
  NotebookRead: "read",
  Write: "edit",
  Edit: "edit",
  MultiEdit: "edit",
  NotebookEdit: "edit",
  Bash: "execute",
  PowerShell: "execute",
  BashOutput: "execute",
  KillShell: "execute",
  Glob: "search",
  Grep: "search",
  WebSearch: "search",
  WebFetch: "fetch",
  TodoWrite: "think",
};

function codebuddyToolMeta(event: AcpToolCallUpdateEvent) {
  const parsed = codebuddyToolMetaSchema.safeParse(event["_meta"]);
  return parsed.success ? parsed.data : undefined;
}

function codebuddyToolIdentity(
  event: AcpToolCallUpdateEvent,
): AcpToolIdentity | undefined {
  const meta = codebuddyToolMeta(event);
  const name = meta?.["codebuddy.ai/toolName"];
  if (name === undefined) {
    return undefined;
  }
  const kind = CODEBUDDY_TOOL_KINDS[name];
  return {
    name,
    ...(kind === undefined ? {} : { kind }),
  };
}

const codebuddySubagentInputSchema = z
  .object({
    description: z.string().optional(),
    prompt: z.string().optional(),
    subagent_type: z.string().optional(),
    name: z.string().optional(),
    run_in_background: z.boolean().optional(),
  })
  .passthrough();

const codebuddyWebSearchInputSchema = z
  .object({
    query: z.string().min(1),
  })
  .passthrough();

function codebuddyClassifyToolCall(
  event: AcpToolCallUpdateEvent,
): AcpClassifiedToolCall | undefined {
  const meta = codebuddyToolMeta(event);
  const name = meta?.["codebuddy.ai/toolName"] ?? event.name;

  if (name === "AskUserQuestion") {
    const parsed = grokAskUserQuestionInputSchema.safeParse(event.rawInput);
    const question = parsed.success
      ? parsed.data.questions?.[0]?.question
      : undefined;
    return acpToolItem(
      event,
      "AskUserQuestion",
      withTitle(
        {
          label: {
            pending: "Asking a question",
            completed: "Asked a question",
          },
          icon: { glyph: "MessageQuestion" },
        },
        question === undefined ? undefined : presentationTitle(question),
      ),
    );
  }

  if (meta?.["codebuddy.ai/isSubagent"] === true || name === "Agent") {
    const parsed = codebuddySubagentInputSchema.safeParse(event.rawInput);
    const input = parsed.success ? parsed.data : undefined;
    const memberName =
      meta?.["codebuddy.ai/memberName"]?.trim() || input?.name?.trim();
    const subagentType =
      meta?.["codebuddy.ai/subagentType"]?.trim() ||
      input?.subagent_type?.trim();
    const description =
      meta?.["codebuddy.ai/description"]?.trim() || input?.description?.trim();
    const background =
      meta?.["codebuddy.ai/isBackground"] === true ||
      input?.run_in_background === true;
    const label =
      description ||
      (memberName ? `@${memberName}` : undefined) ||
      input?.prompt?.trim() ||
      event.title?.trim() ||
      "Subagent";
    const detail =
      memberName && subagentType
        ? `@${memberName} · ${subagentType}`
        : (subagentType ?? (memberName ? `@${memberName}` : undefined));
    const shape: DeltaItemShape = {
      type: "delegation",
      childRef: event.toolCallId,
      label,
      background,
    };
    return {
      item: shape,
      presentation: delegationPresentation({
        label,
        ...(detail === undefined ? {} : { detail }),
      }),
    };
  }

  if (name === "WebSearch") {
    const parsed = codebuddyWebSearchInputSchema.safeParse(event.rawInput);
    if (parsed.success) {
      return {
        item: { type: "search", mode: "content", query: parsed.data.query },
        presentation: searchPresentation({
          mode: "content",
          query: parsed.data.query,
        }),
      };
    }
  }

  return undefined;
}

const codebuddySteerResultSchema = z
  .object({
    steered: z.boolean(),
    ownerRequestId: z.string().min(1).optional(),
    reason: z.string().min(1).optional(),
  })
  .passthrough();

const CODEBUDDY_STEERING: AcpSessionSteering = {
  takes(prompt) {
    const text = steerText(prompt);
    if (text.trimStart().startsWith("/")) {
      return false;
    }
    return (
      text.trim().length > 0 || prompt.some((block) => block.type === "image")
    );
  },
  async send(agent, message) {
    try {
      const result = await agent.request(
        "session/steer",
        {
          sessionId: agent.sessionId,
          contentBlocks: message.prompt,
        },
        codebuddySteerResultSchema,
      );
      if (result.steered) {
        return "injected";
      }
      return result.reason === "idle" || result.reason === "stale"
        ? "promptRequired"
        : "refused";
    } catch {
      return "refused";
    }
  },
};

const codebuddyCompactResultMetaSchema = z
  .object({
    _meta: z
      .object({
        compact: z
          .object({
            status: z.string().min(1).optional(),
            message: z.string().min(1).optional(),
          })
          .passthrough()
          .optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

function codebuddyCompactionOutcome(
  result: unknown,
): AcpCompactionOutcome | undefined {
  const parsed = codebuddyCompactResultMetaSchema.safeParse(result);
  const compact = parsed.success ? parsed.data._meta?.compact : undefined;
  if (compact?.status === "skipped") {
    return {
      status: "skipped",
      detail: compact.message?.trim() || "Context compaction skipped",
    };
  }
  return undefined;
}

const CODEBUDDY_ASK_USER_QUESTION_TOOL = "AskUserQuestion";
const CODEBUDDY_RESOLVE_INTERRUPTION_METHOD =
  "_codebuddy.ai/resolveInterruption";
const CODEBUDDY_CANCEL_BACKGROUND_TASK_METHOD =
  "_codebuddy.ai/session/cancelBackgroundTask";

const codebuddyAskOptionSchema = z.union([
  z.string(),
  z
    .object({
      label: z.string(),
      description: z.string().optional(),
    })
    .passthrough(),
]);

const codebuddyAskQuestionSchema = z
  .object({
    id: z.string().optional(),
    question: z.string(),
    header: z.string().optional(),
    multiSelect: z.boolean().optional(),
    options: z.array(codebuddyAskOptionSchema).optional(),
    answers: z.array(codebuddyAskOptionSchema).optional(),
  })
  .passthrough();

const codebuddyAskInputSchema = z
  .object({
    questions: z.array(codebuddyAskQuestionSchema).min(1),
  })
  .passthrough();

const codebuddyResolveInterruptionResultSchema = z
  .object({
    resolved: z.boolean(),
    queued: z.boolean().optional(),
  })
  .passthrough();

const codebuddyInterruptionRequestPayloadSchema = z
  .object({
    interruptionId: z.string().min(1).optional(),
    toolCallId: z.string().min(1).optional(),
    toolName: z.string().min(1).optional(),
    toolInput: z.unknown().optional(),
  })
  .passthrough();

const codebuddySessionInfoInterruptionMetaSchema = z
  .object({
    "codebuddy.ai/interruptionRequest":
      codebuddyInterruptionRequestPayloadSchema,
  })
  .passthrough();

function parseCodeBuddyRawInput(rawInput: unknown): unknown {
  if (typeof rawInput !== "string") {
    return rawInput;
  }
  try {
    return JSON.parse(rawInput);
  } catch {
    return rawInput;
  }
}

function normalizeCodeBuddyAskOptions(
  rawOptions: readonly z.infer<typeof codebuddyAskOptionSchema>[] | undefined,
): { label: string; description?: string }[] {
  if (rawOptions === undefined) {
    return [];
  }
  const normalized: { label: string; description?: string }[] = [];
  for (const option of rawOptions) {
    if (typeof option === "string") {
      const label = option.trim();
      if (label.length > 0) {
        normalized.push({ label });
      }
      continue;
    }
    const label = option.label.trim();
    if (label.length === 0) {
      continue;
    }
    const description = option.description?.trim();
    normalized.push({
      label,
      ...(description !== undefined && description.length > 0
        ? { description }
        : {}),
    });
  }
  return normalized;
}

async function resolveCodeBuddyInterruption(
  agent: AcpDialectAgent,
  toolCallId: string,
  outcome: AcpDialectQuestionResolution,
): Promise<AcpDialectQuestionOutcome> {
  const params: Record<string, unknown> =
    outcome.kind === "answered"
      ? {
          sessionId: agent.sessionId,
          toolCallId,
          decision: "allow",
          answers: outcome.answers,
        }
      : {
          sessionId: agent.sessionId,
          toolCallId,
          decision: "deny",
        };
  try {
    const result = await agent.request(
      CODEBUDDY_RESOLVE_INTERRUPTION_METHOD,
      params,
      codebuddyResolveInterruptionResultSchema,
    );
    if (
      result.resolved ||
      (outcome.kind === "cancelled" && result.queued === true)
    ) {
      return {
        kind: "resolved",
        allowPermission: outcome.kind === "answered",
      };
    }
    return {
      kind: "unresolved",
      detail: "CodeBuddy had no active pending question to resolve",
    };
  } catch (error) {
    return {
      kind: "unresolved",
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

function buildCodeBuddyAskUserQuestionPlan(
  rawToolCallId: string,
  rawInput: unknown,
): AcpDialectQuestionMatch {
  const toolCallId = rawToolCallId.trim();
  const cancel =
    toolCallId.length === 0
      ? undefined
      : async (agent: AcpDialectAgent): Promise<void> => {
          await resolveCodeBuddyInterruption(agent, toolCallId, {
            kind: "cancelled",
          });
        };
  if (toolCallId.length === 0) {
    return {
      kind: "invalid",
      detail: "the AskUserQuestion request is missing toolCallId",
    };
  }
  const parsed = codebuddyAskInputSchema.safeParse(
    parseCodeBuddyRawInput(rawInput),
  );
  if (!parsed.success) {
    return {
      kind: "invalid",
      toolCallId,
      detail: "the AskUserQuestion input is invalid",
      ...(cancel === undefined ? {} : { cancel }),
    };
  }
  if (parsed.data.questions.length > USER_QUESTION_MAX_QUESTIONS) {
    return {
      kind: "invalid",
      toolCallId,
      detail: `bb shows at most ${USER_QUESTION_MAX_QUESTIONS} questions and this request has ${parsed.data.questions.length}`,
      ...(cancel === undefined ? {} : { cancel }),
    };
  }

  const usedIds = new Set<string>();
  const questions: PendingInteractionUserQuestionQuestion[] = [];
  for (const [index, rawQuestion] of parsed.data.questions.entries()) {
    const prompt = rawQuestion.question.trim();
    if (prompt.length === 0) {
      return {
        kind: "invalid",
        toolCallId,
        detail: `AskUserQuestion question ${index + 1} is blank`,
        ...(cancel === undefined ? {} : { cancel }),
      };
    }
    const baseId = rawQuestion.id?.trim() || `q_${index}`;
    const id = usedIds.has(baseId) ? `q_${index}_${usedIds.size}` : baseId;
    usedIds.add(id);
    const shortLabel = rawQuestion.header?.trim();
    const options = normalizeCodeBuddyAskOptions(
      rawQuestion.options ?? rawQuestion.answers,
    );
    if (options.length > USER_QUESTION_MAX_OPTIONS) {
      return {
        kind: "invalid",
        toolCallId,
        detail: `bb shows at most ${USER_QUESTION_MAX_OPTIONS} options per question and "${id}" has ${options.length}`,
        ...(cancel === undefined ? {} : { cancel }),
      };
    }
    questions.push({
      id,
      prompt,
      ...(shortLabel !== undefined && shortLabel.length > 0
        ? { shortLabel }
        : {}),
      multiSelect: rawQuestion.multiSelect === true,
      ...(options.length > 0
        ? {
            options: options.map((option) => ({
              value: option.label,
              label: option.label,
              ...(option.description === undefined
                ? {}
                : { description: option.description }),
            })),
          }
        : {}),
      allowFreeText: true,
      required: true,
    });
  }

  const payload = userQuestionPendingInteractionPayloadSchema.safeParse({
    kind: "user_question",
    questions,
  });
  if (!payload.success) {
    return {
      kind: "invalid",
      toolCallId,
      detail:
        payload.error.issues[0]?.message ??
        "the AskUserQuestion payload could not be shown",
      ...(cancel === undefined ? {} : { cancel }),
    };
  }

  return {
    kind: "question",
    plan: {
      toolCallId,
      payload: payload.data,
      mapResolution(resolution) {
        const answers: Record<string, string> = {};
        for (const question of payload.data.questions) {
          const answer = resolution.answers[question.id];
          const selected = (answer?.selected ?? [])
            .map((entry) => entry.trim())
            .filter((entry) => entry.length > 0);
          const freeText = answer?.freeText?.trim() || undefined;
          if (!question.multiSelect && selected.length > 1) {
            return {
              kind: "unmappable",
              detail: `multiple choices were selected for single-select question "${question.id}"`,
            };
          }
          if (selected.length > 0) {
            const allowed = new Set(
              (question.options ?? []).map((option) => option.value),
            );
            if (!selected.every((value) => allowed.has(value))) {
              return {
                kind: "unmappable",
                detail: `the answer to "${question.id}" does not match an offered option`,
              };
            }
          }
          const combined = [
            ...selected,
            ...(freeText === undefined ? [] : [freeText]),
          ];
          if (combined.length === 0) {
            return {
              kind: "unmappable",
              detail: `no answer was provided for "${question.id}"`,
            };
          }
          answers[question.prompt] = combined.join(", ");
        }
        return { kind: "answered", answers };
      },
      resolve: (agent, outcome) =>
        resolveCodeBuddyInterruption(agent, toolCallId, outcome),
    },
  };
}

function codebuddyToolNameForEvent(
  event: AcpToolCallUpdateEvent | undefined,
): string | undefined {
  if (event === undefined) {
    return undefined;
  }
  return codebuddyToolMeta(event)?.["codebuddy.ai/toolName"] ?? event.name;
}

function codebuddyInterruptionToolCallId(
  data: z.infer<typeof codebuddyInterruptionRequestPayloadSchema>,
): string {
  const explicit = data.toolCallId?.trim();
  if (explicit) {
    return explicit;
  }
  const interruptionId = data.interruptionId?.trim();
  if (!interruptionId) {
    return "";
  }
  return interruptionId.startsWith("ir-")
    ? interruptionId.slice(3).trim()
    : interruptionId;
}

const CODEBUDDY_INTERRUPTION_QUESTION: AcpDialectInterruptionQuestion = {
  fromPermission({ toolCall, startedToolCall }) {
    const toolName =
      codebuddyToolNameForEvent(toolCall) ??
      codebuddyToolNameForEvent(startedToolCall);
    if (toolName !== CODEBUDDY_ASK_USER_QUESTION_TOOL) {
      return undefined;
    }
    const toolCallId =
      toolCall?.toolCallId ?? startedToolCall?.toolCallId ?? "";
    const rawInput = toolCall?.rawInput ?? startedToolCall?.rawInput;
    return buildCodeBuddyAskUserQuestionPlan(toolCallId, rawInput);
  },
  fromSessionUpdate(update) {
    if (update.sessionUpdate === "interruption_request") {
      const parsed =
        codebuddyInterruptionRequestPayloadSchema.safeParse(update);
      if (
        !parsed.success ||
        parsed.data.toolName !== CODEBUDDY_ASK_USER_QUESTION_TOOL
      ) {
        return undefined;
      }
      return buildCodeBuddyAskUserQuestionPlan(
        codebuddyInterruptionToolCallId(parsed.data),
        parsed.data.toolInput,
      );
    }
    if (update.sessionUpdate === "session_info_update") {
      const parsedMeta = codebuddySessionInfoInterruptionMetaSchema.safeParse(
        update["_meta"],
      );
      if (!parsedMeta.success) {
        return undefined;
      }
      const req = parsedMeta.data["codebuddy.ai/interruptionRequest"];
      if (req.toolName !== CODEBUDDY_ASK_USER_QUESTION_TOOL) {
        return undefined;
      }
      return buildCodeBuddyAskUserQuestionPlan(
        codebuddyInterruptionToolCallId(req),
        req.toolInput,
      );
    }
    return undefined;
  },
};

const codebuddyTerminalExitStatusSchema = z
  .object({
    exitCode: z.number().int().nullable().optional(),
    signal: z.string().nullable().optional(),
  })
  .passthrough();

const codebuddyTerminalEndMetaSchema = z
  .object({
    reason: z.string().optional(),
    detail: z.string().optional(),
  })
  .passthrough();

const codebuddyTerminalUpdateSchema = z
  .object({
    sessionUpdate: z.literal("terminal_update"),
    terminalId: z.string().min(1),
    command: z.string().optional(),
    cwd: z.string().optional(),
    exitStatus: codebuddyTerminalExitStatusSchema.optional(),
    _meta: z
      .object({
        "codebuddy.ai": z
          .object({
            end: codebuddyTerminalEndMetaSchema.optional(),
          })
          .passthrough()
          .optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const codebuddyCommandInputSchema = z
  .object({
    command: z.string().optional(),
    description: z.string().optional(),
  })
  .passthrough();

function codebuddyBackgroundTaskEvent(
  update: AcpSessionUpdate,
): AcpBackgroundTaskEvent | undefined {
  if (update.sessionUpdate !== "terminal_update") {
    return undefined;
  }
  const parsed = codebuddyTerminalUpdateSchema.safeParse(update);
  if (!parsed.success) {
    return undefined;
  }
  const { terminalId, command, exitStatus, _meta } = parsed.data;
  const end = _meta?.["codebuddy.ai"]?.end;
  if (exitStatus !== undefined || end !== undefined) {
    const reason = end?.reason;
    const detail = end?.detail?.trim() || undefined;
    const exitCode = exitStatus?.exitCode ?? null;
    const signal = exitStatus?.signal ?? null;
    if (
      reason === "cancelled-by-user" ||
      reason === "stopped" ||
      reason === "interrupted"
    ) {
      return {
        kind: "completed",
        familyId: terminalId,
        taskStatus: "stopped",
      };
    }
    if (reason === "output-limit" || reason === "sandbox-denied") {
      return {
        kind: "completed",
        familyId: terminalId,
        taskStatus: "failed",
        ...(detail === undefined ? {} : { error: detail }),
      };
    }
    if (exitCode !== null) {
      return exitCode === 0
        ? {
            kind: "completed",
            familyId: terminalId,
            taskStatus: "completed",
          }
        : {
            kind: "completed",
            familyId: terminalId,
            taskStatus: "failed",
            error: detail ?? `Command exited with code ${exitCode}`,
          };
    }
    if (signal !== null) {
      return {
        kind: "completed",
        familyId: terminalId,
        taskStatus: "killed",
        ...(detail === undefined ? {} : { error: detail }),
      };
    }
    if (detail !== undefined) {
      return {
        kind: "completed",
        familyId: terminalId,
        taskStatus: "failed",
        error: detail,
      };
    }
    return {
      kind: "completed",
      familyId: terminalId,
      taskStatus: "completed",
    };
  }
  return {
    kind: "started",
    familyId: terminalId,
    taskType: LOCAL_BASH_TASK_TYPE,
    description: command?.trim() || "Background command",
    stoppable: true,
  };
}

function codebuddyBackgroundTaskFromToolCall(
  event: AcpToolCallUpdateEvent,
): AcpBackgroundTaskEvent | undefined {
  const terminal = event.content?.find(
    (entry): entry is Extract<AcpToolCallContent, { type: "terminal" }> =>
      entry.type === "terminal" && entry.terminalId.trim().length > 0,
  );
  if (terminal === undefined) {
    return undefined;
  }
  const toolName = codebuddyToolNameForEvent(event);
  if (
    toolName !== "Bash" &&
    toolName !== "PowerShell" &&
    event.kind !== "execute"
  ) {
    return undefined;
  }
  const parsedInput = codebuddyCommandInputSchema.safeParse(event.rawInput);
  const command = parsedInput.success
    ? parsedInput.data.command?.trim() || parsedInput.data.description?.trim()
    : undefined;
  const rawTitle = event.title?.trim();
  const title =
    rawTitle !== undefined &&
    rawTitle.length >= 2 &&
    rawTitle.startsWith("`") &&
    rawTitle.endsWith("`")
      ? rawTitle.slice(1, -1).trim()
      : rawTitle;
  return {
    kind: "started",
    familyId: terminal.terminalId.trim(),
    taskType: LOCAL_BASH_TASK_TYPE,
    description: command || title || "Background command",
    stoppable: true,
    parentToolCallId: event.toolCallId,
  };
}

const codebuddyCancelBackgroundTaskResultSchema = z
  .object({
    outcome: z.enum([
      "cancelled",
      "already_exited",
      "not_found",
      "cancel_failed",
    ]),
    terminalId: z.string().optional(),
  })
  .passthrough();

async function codebuddyStopBackgroundTask(
  agent: AcpDialectAgent,
  familyId: string,
): Promise<AcpStopBackgroundTaskResult> {
  const result = await agent.request(
    CODEBUDDY_CANCEL_BACKGROUND_TASK_METHOD,
    {
      sessionId: agent.sessionId,
      terminalId: familyId,
    },
    codebuddyCancelBackgroundTaskResultSchema,
  );
  switch (result.outcome) {
    case "cancelled":
      return { outcome: "stopped" };
    case "already_exited":
      return { outcome: "already_exited" };
    case "not_found":
      return { outcome: "not_found" };
    case "cancel_failed":
      return {
        outcome: "failed",
        error: `CodeBuddy failed to cancel background task "${familyId}"`,
      };
  }
}

export const CODEBUDDY_ACP_DIALECT: AcpDialect = {
  id: "codebuddy",
  toolIdentity: codebuddyToolIdentity,
  classifyToolCall: codebuddyClassifyToolCall,
  maintenance: CODEBUDDY_ACP_MAINTENANCE,
  modelSupportFromSessionModels: codebuddyModelSupportFromSessionModels,
  steering: () => CODEBUDDY_STEERING,
  promptResultError: codebuddyPromptResultError,
  compactionOutcome: codebuddyCompactionOutcome,
  clientCapabilitiesMeta: ({ hasInjectedUserQuestion }) => ({
    "codebuddy.ai": {
      ...(hasInjectedUserQuestion ? {} : { question: true }),
      terminalOutput: true,
    },
  }),
  interruptionQuestion: CODEBUDDY_INTERRUPTION_QUESTION,
  backgroundTaskEvent: codebuddyBackgroundTaskEvent,
  backgroundTaskFromToolCall: codebuddyBackgroundTaskFromToolCall,
  stopBackgroundTask: codebuddyStopBackgroundTask,
};

const BUILT_IN_DIALECTS: readonly AcpDialect[] = [
  GENERIC_ACP_DIALECT,
  CODEBUDDY_ACP_DIALECT,
  DEVIN_ACP_DIALECT,
  GROK_ACP_DIALECT,
  OMP_ACP_DIALECT,
  OPENCODE_ACP_DIALECT,
  FX_ACP_DIALECT,
  ANTIGRAVITY_ACP_DIALECT,
];

const DIALECTS_BY_ID = new Map<string, AcpDialect>(
  BUILT_IN_DIALECTS.map((dialect) => [dialect.id, dialect]),
);

export function registerAcpDialect(dialect: AcpDialect): void {
  if (dialect.id.trim() === "") {
    throw new Error("An ACP dialect needs a non-empty id.");
  }
  if (BUILT_IN_DIALECTS.some((builtIn) => builtIn.id === dialect.id)) {
    throw new Error(
      `ACP dialect id "${dialect.id}" is reserved by a built-in dialect.`,
    );
  }
  DIALECTS_BY_ID.set(dialect.id, dialect);
}

const DIALECT_IDS_BY_COMMAND: Readonly<Record<string, string>> = {
  cbc: CODEBUDDY_ACP_DIALECT.id,
  codebuddy: CODEBUDDY_ACP_DIALECT.id,
  "codebuddy-code": CODEBUDDY_ACP_DIALECT.id,
  devin: DEVIN_ACP_DIALECT.id,
  agy: ANTIGRAVITY_ACP_DIALECT.id,
  fx: FX_ACP_DIALECT.id,
  grok: GROK_ACP_DIALECT.id,
  omp: OMP_ACP_DIALECT.id,
  opencode: OPENCODE_ACP_DIALECT.id,
};

export function resolveAcpDialect(launch: {
  dialectId?: string | undefined;
  command: string;
}): AcpDialect {
  if (launch.dialectId !== undefined) {
    return DIALECTS_BY_ID.get(launch.dialectId) ?? GENERIC_ACP_DIALECT;
  }
  const byCommand = DIALECT_IDS_BY_COMMAND[basename(launch.command)];
  return byCommand === undefined
    ? GENERIC_ACP_DIALECT
    : (DIALECTS_BY_ID.get(byCommand) ?? GENERIC_ACP_DIALECT);
}
