/**
 * The host RPC contract a provider plugin implements when its declaration sets
 * `capabilities.experimental_supportsSessionImport: true`.
 *
 * Core calls `nativeSessionImport.sources` to discover local history stores on
 * an online host, `nativeSessionImport.list` to page through importable native
 * sessions, and `nativeSessionImport.read` to translate selected sessions into
 * BB's provider-agnostic transcript format. Native session files are strictly
 * read-only during discovery and import.
 */
import { z } from "zod";
import { defineRpcContract } from "./rpc-contract.js";

const boundedIdSchema = z.string().min(1).max(256);

export const experimental_nativeSessionProjectSchema = z
  .object({
    id: z.string().min(1).max(512),
    name: z.string().min(1).max(256),
    position: z.number().int().nonnegative(),
  })
  .strict();
export type ExperimentalNativeSessionProject = z.infer<
  typeof experimental_nativeSessionProjectSchema
>;

export const experimental_nativeSessionSourceSchema = z
  .object({
    id: boundedIdSchema,
    path: z.string().min(1).max(4096),
    configured: z.boolean(),
    hasNames: z.boolean(),
  })
  .strict();
export type ExperimentalNativeSessionSource = z.infer<
  typeof experimental_nativeSessionSourceSchema
>;

export const experimental_nativeSessionSummarySchema = z
  .object({
    sessionId: boundedIdSchema,
    cwd: z.string().min(1).max(4096),
    title: z.string().max(512).nullable(),
    updatedAt: z.string().nullable(),
    createdAt: z.string().nullable(),
    nativeProject: experimental_nativeSessionProjectSchema.nullable(),
  })
  .strict();
export type ExperimentalNativeSessionSummary = z.infer<
  typeof experimental_nativeSessionSummarySchema
>;

export const experimental_nativeSessionUserContentSchema = z.discriminatedUnion(
  "type",
  [
    z.object({ type: z.literal("text"), text: z.string() }).strict(),
    z.object({ type: z.literal("image"), url: z.string().min(1) }).strict(),
    z
      .object({ type: z.literal("localImage"), path: z.string().min(1) })
      .strict(),
  ],
);
export type ExperimentalNativeSessionUserContent = z.infer<
  typeof experimental_nativeSessionUserContentSchema
>;

export const experimental_nativeSessionItemStatusSchema = z.enum([
  "completed",
  "failed",
  "interrupted",
]);
export type ExperimentalNativeSessionItemStatus = z.infer<
  typeof experimental_nativeSessionItemStatusSchema
>;

export const experimental_nativeSessionItemSchema = z.discriminatedUnion(
  "type",
  [
    z
      .object({
        type: z.literal("userMessage"),
        id: z.string().min(1),
        content: z.array(experimental_nativeSessionUserContentSchema),
      })
      .strict(),
    z
      .object({
        type: z.literal("agentMessage"),
        id: z.string().min(1),
        text: z.string(),
      })
      .strict(),
    z
      .object({
        type: z.literal("reasoning"),
        id: z.string().min(1),
        summary: z.array(z.string()),
        content: z.array(z.string()),
      })
      .strict(),
    z
      .object({
        type: z.literal("commandExecution"),
        id: z.string().min(1),
        command: z.string(),
        cwd: z.string(),
        status: experimental_nativeSessionItemStatusSchema,
        aggregatedOutput: z.string().optional(),
        exitCode: z.number().int().optional(),
        durationMs: z.number().nonnegative().optional(),
      })
      .strict(),
    z
      .object({
        type: z.literal("toolCall"),
        id: z.string().min(1),
        server: z.string().optional(),
        tool: z.string().min(1),
        arguments: z.record(z.string(), z.unknown()).optional(),
        status: experimental_nativeSessionItemStatusSchema,
        result: z.unknown().optional(),
        error: z.string().optional(),
        durationMs: z.number().nonnegative().optional(),
      })
      .strict(),
    z
      .object({
        type: z.literal("webSearch"),
        id: z.string().min(1),
        queries: z.array(z.string()).min(1),
        resultText: z.string().nullable(),
      })
      .strict(),
    z
      .object({
        type: z.literal("imageView"),
        id: z.string().min(1),
        path: z.string().min(1),
      })
      .strict(),
  ],
);
export type ExperimentalNativeSessionItem = z.infer<
  typeof experimental_nativeSessionItemSchema
>;

export const experimental_nativeSessionTurnSchema = z
  .object({
    id: z.string().min(1),
    status: experimental_nativeSessionItemStatusSchema,
    startedAtMs: z.number().int().nonnegative().nullable(),
    completedAtMs: z.number().int().nonnegative().nullable(),
    items: z.array(experimental_nativeSessionItemSchema),
  })
  .strict();
export type ExperimentalNativeSessionTurn = z.infer<
  typeof experimental_nativeSessionTurnSchema
>;

export const experimental_nativeSessionTranscriptSchema = z
  .object({
    sessionId: boundedIdSchema,
    cwd: z.string().min(1).max(4096),
    title: z.string().max(512).nullable(),
    createdAt: z.string().nullable(),
    updatedAt: z.string().nullable(),
    turns: z.array(experimental_nativeSessionTurnSchema),
  })
  .strict();
export type ExperimentalNativeSessionTranscript = z.infer<
  typeof experimental_nativeSessionTranscriptSchema
>;

export const experimental_nativeSessionImportSourcesInputSchema = z
  .object({
    providerId: boundedIdSchema,
    providerOptions: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export type ExperimentalNativeSessionImportSourcesInput = z.infer<
  typeof experimental_nativeSessionImportSourcesInputSchema
>;

export const experimental_nativeSessionImportSourcesOutputSchema = z
  .object({
    supported: z.boolean(),
    sources: z.array(experimental_nativeSessionSourceSchema),
  })
  .strict();
export type ExperimentalNativeSessionImportSourcesOutput = z.infer<
  typeof experimental_nativeSessionImportSourcesOutputSchema
>;

export const experimental_nativeSessionImportListInputSchema = z
  .object({
    providerId: boundedIdSchema,
    providerOptions: z.record(z.string(), z.unknown()).optional(),
    sourceId: boundedIdSchema.optional(),
    cursor: z.string().min(1).max(2048).optional(),
    archived: z.boolean().optional(),
  })
  .strict();
export type ExperimentalNativeSessionImportListInput = z.infer<
  typeof experimental_nativeSessionImportListInputSchema
>;

export const experimental_nativeSessionImportListOutputSchema = z
  .object({
    available: z.boolean(),
    supportsArchived: z.boolean(),
    sessions: z.array(experimental_nativeSessionSummarySchema),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type ExperimentalNativeSessionImportListOutput = z.infer<
  typeof experimental_nativeSessionImportListOutputSchema
>;

export const experimental_nativeSessionImportReadInputSchema = z
  .object({
    providerId: boundedIdSchema,
    providerOptions: z.record(z.string(), z.unknown()).optional(),
    sessionId: boundedIdSchema,
    sourceId: boundedIdSchema.optional(),
    cwd: z.string().min(1).max(4096).optional(),
  })
  .strict();
export type ExperimentalNativeSessionImportReadInput = z.infer<
  typeof experimental_nativeSessionImportReadInputSchema
>;

export const experimental_nativeSessionImportReadOutputSchema =
  experimental_nativeSessionTranscriptSchema;
export type ExperimentalNativeSessionImportReadOutput =
  ExperimentalNativeSessionTranscript;

export const experimental_sessionImportHostContract = defineRpcContract({
  "nativeSessionImport.sources": {
    input: experimental_nativeSessionImportSourcesInputSchema,
    output: experimental_nativeSessionImportSourcesOutputSchema,
    experimental_retryable: true,
  },
  "nativeSessionImport.list": {
    input: experimental_nativeSessionImportListInputSchema,
    output: experimental_nativeSessionImportListOutputSchema,
    experimental_retryable: true,
  },
  "nativeSessionImport.read": {
    input: experimental_nativeSessionImportReadInputSchema,
    output: experimental_nativeSessionImportReadOutputSchema,
    experimental_retryable: true,
  },
});
export type ExperimentalSessionImportHostContract =
  typeof experimental_sessionImportHostContract;
