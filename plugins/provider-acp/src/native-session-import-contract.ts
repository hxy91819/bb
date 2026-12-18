import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

const boundedIdSchema = z.string().min(1).max(256);

export const nativeSessionProjectSchema = z
  .object({
    id: z.string().min(1).max(512),
    name: z.string().min(1).max(256),
    position: z.number().int().nonnegative(),
  })
  .strict();
export type NativeSessionProject = z.infer<typeof nativeSessionProjectSchema>;

export const nativeSessionSourceSchema = z
  .object({
    id: boundedIdSchema,
    path: z.string().min(1).max(4096),
    configured: z.boolean(),
    hasNames: z.boolean(),
  })
  .strict();
export type NativeSessionSource = z.infer<typeof nativeSessionSourceSchema>;

export const nativeSessionSummarySchema = z
  .object({
    sessionId: boundedIdSchema,
    cwd: z.string().min(1).max(4096),
    title: z.string().max(512).nullable(),
    updatedAt: z.string().nullable(),
    createdAt: z.string().nullable(),
    nativeProject: nativeSessionProjectSchema.nullable(),
  })
  .strict();
export type NativeSessionSummary = z.infer<typeof nativeSessionSummarySchema>;

export const nativeSessionUserContentSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string() }).strict(),
  z.object({ type: z.literal("image"), url: z.string().min(1) }).strict(),
  z.object({ type: z.literal("localImage"), path: z.string().min(1) }).strict(),
]);
export type NativeSessionUserContent = z.infer<
  typeof nativeSessionUserContentSchema
>;

export const nativeSessionItemStatusSchema = z.enum([
  "completed",
  "failed",
  "interrupted",
]);
export type NativeSessionItemStatus = z.infer<
  typeof nativeSessionItemStatusSchema
>;

export const nativeSessionItemSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("userMessage"),
      id: z.string().min(1),
      content: z.array(nativeSessionUserContentSchema),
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
      status: nativeSessionItemStatusSchema,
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
      status: nativeSessionItemStatusSchema,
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
]);
export type NativeSessionItem = z.infer<typeof nativeSessionItemSchema>;

export const nativeSessionTurnSchema = z
  .object({
    id: z.string().min(1),
    status: nativeSessionItemStatusSchema,
    startedAtMs: z.number().int().nonnegative().nullable(),
    completedAtMs: z.number().int().nonnegative().nullable(),
    items: z.array(nativeSessionItemSchema),
  })
  .strict();
export type NativeSessionTurn = z.infer<typeof nativeSessionTurnSchema>;

export const nativeSessionTranscriptSchema = z
  .object({
    sessionId: boundedIdSchema,
    cwd: z.string().min(1).max(4096),
    title: z.string().max(512).nullable(),
    createdAt: z.string().nullable(),
    updatedAt: z.string().nullable(),
    turns: z.array(nativeSessionTurnSchema),
  })
  .strict();
export type NativeSessionTranscript = z.infer<
  typeof nativeSessionTranscriptSchema
>;

export const nativeSessionImportHostContract = defineRpcContract({
  "nativeSessionImport.sources": {
    input: z
      .object({
        providerId: boundedIdSchema,
        providerOptions: z.record(z.string(), z.unknown()).optional(),
      })
      .strict(),
    output: z
      .object({
        supported: z.boolean(),
        sources: z.array(nativeSessionSourceSchema),
      })
      .strict(),
  },
  "nativeSessionImport.list": {
    input: z
      .object({
        providerId: boundedIdSchema,
        providerOptions: z.record(z.string(), z.unknown()).optional(),
        sourceId: boundedIdSchema.optional(),
        cursor: z.string().min(1).max(2048).optional(),
        archived: z.boolean().optional(),
      })
      .strict(),
    output: z
      .object({
        available: z.boolean(),
        supportsArchived: z.boolean(),
        sessions: z.array(nativeSessionSummarySchema),
        nextCursor: z.string().nullable(),
      })
      .strict(),
  },
  "nativeSessionImport.read": {
    input: z
      .object({
        providerId: boundedIdSchema,
        providerOptions: z.record(z.string(), z.unknown()).optional(),
        sessionId: boundedIdSchema,
        sourceId: boundedIdSchema.optional(),
        cwd: z.string().min(1).max(4096).optional(),
      })
      .strict(),
    output: nativeSessionTranscriptSchema,
  },
});
