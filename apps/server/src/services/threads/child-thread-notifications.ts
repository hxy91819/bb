import {
  emitPluginMessageCancelled,
  pluginTurnFailureDeadline,
  waitForPluginTurnFailed,
} from "../plugins/plugin-thread-events.js";
import { loadFailedTurn, retryChain } from "./turn-failed.js";
import { isParentNotifiableChildThread } from "./thread-parent.js";
import {
  childThreadOutcomeSchema,
  threadEventTurnStatusSchema,
  type ClientTurnRequestId,
  type PromptInput,
  type SystemMessageSubject,
  type ThreadEventTurnStatus,
  type ChildThreadOutcome,
  type TurnRequestEventData,
  type ThreadQueuedMessage,
} from "@bb/domain";
import {
  getThread,
  getPendingCoalescedQueuedThreadMessage,
  updateCoalescedQueuedThreadMessageInTransaction,
  deleteCoalescedQueuedThreadMessageInTransaction,
  getQueuedRetryOfTurnRequest,
  listActiveBackgroundTaskCountsByThreadIds,
  listStoredClientTurnRequestRowsByKeys,
  listStoredTurnRequestEventsForTurn,
} from "@bb/db";
import { renderTemplate } from "@bb/templates";
import { z } from "zod";
import type { LoggedPendingInteractionWorkSessionDeps } from "../../types.js";
import { requestQueuedMessageDispatchAt } from "./queued-message-dispatch.js";
import { buildExecutionOptions } from "./thread-commands.js";
import { toThreadQueuedMessage } from "./thread-queued-messages.js";
import { postCoalescedSystemNotice } from "./coalesced-system-notices.js";
import {
  buildParentSystemInputFromTemplateSlot,
  buildParentSystemThreadMention,
  parentSystemThreadLabel,
  queueParentSystemMessage,
  type ParentSystemInputSegment,
  type ParentSystemMessageTaxonomy,
  type ParentSystemRenderedMention,
  type ParentSystemThreadMentionSource,
} from "./parent-system-messages.js";
import {
  childOutcomeSystemMessageKind,
  systemMessageKindForTemplate,
} from "./system-message-kind.js";
import { parseStoredTurnRequestEvent } from "./thread-events.js";
import {
  getLastThreadErrorMessage,
  getTurnFinalOutput,
} from "./thread-data.js";
import { sliceUtf16Head } from "@bb/text-utils";

export type ChildThreadNotificationSource = ParentSystemThreadMentionSource;

export interface ChildThreadTurnAuthor {
  hasDirectUserInput: boolean;
  hasParentInput: boolean;
  hasOtherAgentInput: boolean;
  userInputExcerpt: string | null;
}

export function summarizeChildThreadTurnAuthor(
  requests: Pick<
    TurnRequestEventData,
    "source" | "initiator" | "senderThreadId" | "input"
  >[],
  parentThreadId: string,
): ChildThreadTurnAuthor {
  const directUserRequests = requests.filter(
    (request) =>
      request.source === "tell" &&
      request.initiator === "user" &&
      request.senderThreadId === null,
  );
  const userText = directUserRequests
    .flatMap((request) => request.input)
    .filter((input) => input.visibility !== "agent-only")
    .filter((input) => input.type === "text")
    .map((input) => input.text.trim())
    .filter(Boolean)
    .join("\n\n");
  return {
    hasDirectUserInput: directUserRequests.length > 0,
    hasParentInput: requests.some(
      (request) =>
        request.source === "spawn" || request.senderThreadId === parentThreadId,
    ),
    hasOtherAgentInput: requests.some(
      (request) =>
        request.source === "tell" &&
        request.senderThreadId !== null &&
        request.senderThreadId !== parentThreadId,
    ),
    userInputExcerpt: userText || null,
  };
}

export function getChildThreadTurnAuthor(
  deps: LoggedPendingInteractionWorkSessionDeps,
  args: { threadId: string; turnId: string; parentThreadId: string },
): ChildThreadTurnAuthor | null {
  try {
    const requests = listStoredTurnRequestEventsForTurn(deps.db, args).map(
      (row) => ({
        request: parseStoredTurnRequestEvent(row),
        sequence: row.sequence,
      }),
    );
    const retryKeys = requests.flatMap(({ request, sequence }) =>
      request.retryOfRequestId === undefined
        ? []
        : [
            {
              requestId: request.retryOfRequestId,
              threadId: args.threadId,
              acceptedSequence: sequence,
            },
          ],
    );
    const retriedOriginals = new Map<
      ClientTurnRequestId,
      TurnRequestEventData
    >();
    if (retryKeys.length > 0) {
      for (const row of listStoredClientTurnRequestRowsByKeys(deps.db, {
        keys: retryKeys,
      })) {
        try {
          const original = parseStoredTurnRequestEvent(row);
          retriedOriginals.set(original.requestId, original);
        } catch {
          continue;
        }
      }
    }
    return summarizeChildThreadTurnAuthor(
      requests.map(
        ({ request }) =>
          (request.retryOfRequestId === undefined
            ? undefined
            : retriedOriginals.get(request.retryOfRequestId)) ?? request,
      ),
      args.parentThreadId,
    );
  } catch (error) {
    deps.logger.warn(
      {
        err: error,
        threadId: args.threadId,
        turnId: args.turnId,
      },
      "Failed to resolve child thread turn author",
    );
    return null;
  }
}

const childThreadTurnNotificationBatchItemSchema = z.object({
  author: z
    .object({
      hasDirectUserInput: z.boolean(),
      hasParentInput: z.boolean(),
      hasOtherAgentInput: z.boolean(),
      userInputExcerpt: z.string().nullable(),
    })
    .nullable()
    .default(null),
  activeWorkflowCount: z.number().int().nonnegative(),
  childThread: z.object({
    id: z.string(),
    projectId: z.string(),
    title: z.string().nullable(),
  }),
  terminalOutput: z.string().nullable(),
  turnStatus: threadEventTurnStatusSchema,
  failureContext: z.string().optional(),
  failureReason: z.string().optional(),
  interruption: childThreadOutcomeSchema.shape.interruption,
});
const storedChildThreadTurnNotificationSchema =
  childThreadTurnNotificationBatchItemSchema.extend({
    sendAfter: z.number().default(0),
    retryDecision: z
      .object({ deadline: z.number(), requestId: z.string().nullable() })
      .nullable()
      .default(null),
  });
const childThreadTurnNotificationBatchSchema = z.array(
  storedChildThreadTurnNotificationSchema,
);
type StoredChildThreadTurnNotification = z.infer<
  typeof storedChildThreadTurnNotificationSchema
>;
export type ChildThreadTurnNotificationBatchItem = z.infer<
  typeof childThreadTurnNotificationBatchItemSchema
>;

interface ChildThreadTurnStatusBatchLine {
  item: ChildThreadTurnNotificationBatchItem;
  mention: ParentSystemRenderedMention;
}

interface RenderChildThreadTurnStatusBatchTextArgs {
  lines: ChildThreadTurnStatusBatchLine[];
}

interface FormatChildThreadTurnStatusLineArgs {
  line: ChildThreadTurnStatusBatchLine;
}

interface BuildChildThreadTurnStatusBatchInputArgs {
  items: ChildThreadTurnNotificationBatchItem[];
}

interface BuildChildThreadNeedsAttentionInputArgs {
  blockerSummary: string | null;
  childThread: ChildThreadNotificationSource;
}

interface QueueChildThreadTurnNotificationArgs {
  author?: ChildThreadTurnAuthor | null;
  childThread: ChildThreadNotificationSource;
  parentThreadId: string;
  turnStatus: ThreadEventTurnStatus;
  turnId: string | null;
  failureContext?: string;
  interruption?: ChildThreadOutcome["interruption"];
}

interface QueueChildThreadNeedsAttentionNotificationArgs {
  blockerSummary: string | null;
  childThread: ChildThreadNotificationSource;
  parentThreadId: string;
}

const CHILD_THREAD_TURN_NOTIFICATION_BATCH_DELAY_MS = 2_000;
const CHILD_THREAD_TURN_NOTIFICATION_COALESCE_KEY = "child-outcomes";
const CHILD_THREAD_OUTCOME_BATCH_UPDATES_SLOT =
  "__BB_CHILD_THREAD_OUTCOME_BATCH_UPDATES__";
const CHILD_THREAD_MENTION_SLOT = "__BB_CHILD_THREAD_MENTION__";
const CHILD_THREAD_TERMINAL_OUTPUT_EXCERPT_CHAR_LIMIT = 12_000;
const CHILD_THREAD_FAILURE_REASON_CHAR_LIMIT = 1_000;
const CHILD_THREAD_USER_INPUT_TRUNCATION_MARKER =
  "\n\n[... input truncated ...]";
const CHILD_THREAD_USER_INPUT_EXCERPT_CHAR_LIMIT = 1_000;
const CHILD_THREAD_INSPECTION_GUIDANCE =
  "Review the thread before deciding next steps.";
const CHILD_THREAD_DIRECT_USER_GUIDANCE =
  "The user's direct instructions to this thread take precedence over your earlier instructions. Review the thread before sending corrective, stop, or reassignment instructions.";
const CHILD_THREAD_BATCH_DIRECT_USER_GUIDANCE =
  "The user's direct instructions to those threads take precedence over your earlier instructions. Review each affected thread before sending corrective, stop, or reassignment instructions.";
const CHILD_THREAD_NEEDS_ATTENTION_FALLBACK_SUMMARY =
  "It is blocked on a pending interaction.";
const CHILD_THREAD_RUNNING_WORKFLOW_GUIDANCE =
  "A workflow it started is still running, so this output is not its final result. The thread will report again when the workflow finishes.";
const CHILD_THREAD_BATCH_RUNNING_WORKFLOW_GUIDANCE =
  "Threads with a workflow still running have not finished; they will report again when their workflow does.";

function childThreadTurnStatusLabel(
  item: ChildThreadTurnNotificationBatchItem,
): string {
  if (item.failureContext) return item.failureContext;
  const { turnStatus } = item;
  switch (turnStatus) {
    case "completed":
      return "completed";
    case "failed":
      return item.failureReason ? `failed: ${item.failureReason}` : "failed";
    case "interrupted":
      return `was interrupted${childThreadInterruptionCauseText(item.interruption)}`;
    default: {
      const exhaustiveCheck: never = turnStatus;
      return exhaustiveCheck;
    }
  }
}

function childThreadInterruptionCauseText(
  interruption: ChildThreadOutcome["interruption"],
): string {
  if (!interruption) return "";
  if (interruption.cause === "host-connection-lost")
    return " because its host connection was lost";
  switch (interruption.reason) {
    case "host-daemon-restarted":
      return " because its host daemon restarted";
    case "host-removed":
      return " because its host was removed";
    case "provider-turn-idle":
      return " because its provider turn went idle";
    case "server-restarted":
      return " because the bb server restarted";
    case "manual-stop":
      return "";
  }
}

function childThreadOutputTruncationMarker(args: {
  omittedLength: number;
  threadId: string;
}): string {
  const count = args.omittedLength.toLocaleString("en-US");
  const unit = args.omittedLength === 1 ? "character" : "characters";
  return `\n\n[... output truncated: ${count} more ${unit}. The whole report: \`bb thread output ${args.threadId}\`, or \`threads.output\` in the SDK ...]`;
}

function truncateChildThreadOutput(args: {
  limit: number;
  text: string;
  threadId: string;
}): string {
  const { limit, text, threadId } = args;
  if (text.length <= limit) {
    return text;
  }

  const longestMarkerLength = childThreadOutputTruncationMarker({
    omittedLength: text.length,
    threadId,
  }).length;
  const retained = sliceUtf16Head(
    text,
    Math.max(0, limit - longestMarkerLength),
  ).trimEnd();
  const marker = childThreadOutputTruncationMarker({
    omittedLength: text.length - retained.length,
    threadId,
  });
  return retained === "" ? marker.trimStart() : `${retained}${marker}`;
}

function formatChildThreadCompletionOutputExcerpt(args: {
  output: string | null;
  threadId: string;
}): string {
  const trimmedOutput = args.output?.trim();
  if (!trimmedOutput) {
    return "No final output was recorded.";
  }
  return truncateChildThreadOutput({
    limit: CHILD_THREAD_TERMINAL_OUTPUT_EXCERPT_CHAR_LIMIT,
    text: trimmedOutput,
    threadId: args.threadId,
  });
}

function formatChildThreadUserInputExcerpt(excerpt: string): string {
  const text =
    excerpt.length <= CHILD_THREAD_USER_INPUT_EXCERPT_CHAR_LIMIT
      ? excerpt
      : sliceUtf16Head(
          excerpt,
          CHILD_THREAD_USER_INPUT_EXCERPT_CHAR_LIMIT -
            CHILD_THREAD_USER_INPUT_TRUNCATION_MARKER.length,
        ).trimEnd() + CHILD_THREAD_USER_INPUT_TRUNCATION_MARKER;
  return `> ${text.replace(/\r\n|[\r\n\u2028\u2029]/gu, "\n> ")}`;
}

function formatChildThreadAuthorIntroduction(
  author: ChildThreadTurnAuthor | null,
  includeUserExcerpt: boolean,
): string {
  if (author?.hasDirectUserInput) {
    const excerpt = includeUserExcerpt ? author.userInputExcerpt?.trim() : null;
    const quotedInput = excerpt
      ? `\n\nUser message:\n${formatChildThreadUserInputExcerpt(excerpt)}`
      : "";
    return `This turn included input from the user directly in this thread; you did not initiate that input.${quotedInput}\n\n`;
  }
  return author?.hasOtherAgentInput
    ? "This turn included input from another agent thread.\n\n"
    : "";
}

function formatChildThreadBatchUserInput(
  author: ChildThreadTurnAuthor | null,
): string {
  const excerpt = author?.hasDirectUserInput
    ? author.userInputExcerpt?.trim()
    : null;
  if (!excerpt) {
    return "";
  }
  const truncated = formatChildThreadUserInputExcerpt(excerpt);
  return `\n  User message:\n  ${truncated.replace(/\n/g, "\n  ")}`;
}

function directUserGuidance(author: ChildThreadTurnAuthor | null): string {
  return author?.hasDirectUserInput
    ? `\n\n${CHILD_THREAD_DIRECT_USER_GUIDANCE}`
    : "";
}

function formatChildThreadNeedsAttentionSummary(
  summary: string | null,
): string {
  const trimmedSummary = summary?.trim();
  if (!trimmedSummary) {
    return CHILD_THREAD_NEEDS_ATTENTION_FALLBACK_SUMMARY;
  }
  return trimmedSummary;
}

function formatChildThreadRunningWorkflowClause(count: number): string {
  if (count < 1) {
    return "";
  }
  return count === 1
    ? ", with 1 workflow still running"
    : `, with ${count} workflows still running`;
}

function buildSingleChildThreadTurnStatusSegments(
  args: FormatChildThreadTurnStatusLineArgs,
): ParentSystemInputSegment[] {
  const { line } = args;
  switch (line.item.turnStatus) {
    case "completed": {
      const workflowClause = formatChildThreadRunningWorkflowClause(
        line.item.activeWorkflowCount,
      );
      const workflowGuidance =
        workflowClause === ""
          ? ""
          : `\n\n${CHILD_THREAD_RUNNING_WORKFLOW_GUIDANCE}`;
      return [
        { kind: "mention", mention: line.mention },
        {
          kind: "text",
          text: ` completed${workflowClause}:\n\n${formatChildThreadAuthorIntroduction(line.item.author, true)}${formatChildThreadCompletionOutputExcerpt({ output: line.item.terminalOutput, threadId: line.item.childThread.id })}${workflowGuidance}${directUserGuidance(line.item.author)}`,
        },
      ];
    }
    case "failed":
      return [
        { kind: "mention", mention: line.mention },
        {
          kind: "text",
          text: ` ${childThreadTurnStatusLabel(line.item)}.\n\n${formatChildThreadAuthorIntroduction(line.item.author, false)}${CHILD_THREAD_INSPECTION_GUIDANCE}${directUserGuidance(line.item.author)}`,
        },
      ];
    case "interrupted":
      return [
        { kind: "mention", mention: line.mention },
        {
          kind: "text",
          text: ` ${childThreadTurnStatusLabel(line.item)}.\n\n${formatChildThreadAuthorIntroduction(line.item.author, false)}${CHILD_THREAD_INSPECTION_GUIDANCE}${directUserGuidance(line.item.author)}`,
        },
      ];
    default: {
      const exhaustiveCheck: never = line.item.turnStatus;
      return exhaustiveCheck;
    }
  }
}

function buildChildThreadBatchStatusLineSegments(
  args: FormatChildThreadTurnStatusLineArgs,
): ParentSystemInputSegment[] {
  const { line } = args;
  const workflowClause = formatChildThreadRunningWorkflowClause(
    line.item.activeWorkflowCount,
  );
  const authorFlag = line.item.author?.hasDirectUserInput
    ? " (turn included direct user input)"
    : line.item.author?.hasOtherAgentInput
      ? " (turn included input from another agent)"
      : "";
  return [
    { kind: "mention", mention: line.mention },
    {
      kind: "text",
      text: ` ${childThreadTurnStatusLabel(line.item)}${workflowClause}${authorFlag}.${formatChildThreadBatchUserInput(line.item.author)}`,
    },
  ];
}

function getChildThreadCompletionOutput(
  deps: LoggedPendingInteractionWorkSessionDeps,
  args: QueueChildThreadTurnNotificationArgs,
): string | null {
  if (args.turnStatus !== "completed" || args.turnId === null) {
    return null;
  }
  return getTurnFinalOutput(deps.db, {
    threadId: args.childThread.id,
    turnId: args.turnId,
  });
}

function getChildThreadFailureReason(
  deps: LoggedPendingInteractionWorkSessionDeps,
  args: QueueChildThreadTurnNotificationArgs,
): string | null {
  if (args.turnStatus !== "failed" || args.failureContext !== undefined) {
    return null;
  }
  const message = getLastThreadErrorMessage(
    deps.db,
    args.childThread.id,
  )?.trim();
  if (!message) {
    return null;
  }
  return message.length <= CHILD_THREAD_FAILURE_REASON_CHAR_LIMIT
    ? message
    : `${sliceUtf16Head(message, CHILD_THREAD_FAILURE_REASON_CHAR_LIMIT).trimEnd()}…`;
}

function getChildThreadActiveWorkflowCount(
  deps: LoggedPendingInteractionWorkSessionDeps,
  args: QueueChildThreadTurnNotificationArgs,
): number {
  const [activity] = listActiveBackgroundTaskCountsByThreadIds(deps.db, {
    threadIds: [args.childThread.id],
  });
  return activity?.activeWorkflowCount ?? 0;
}

function buildChildThreadTurnStatusBatchSegments(
  args: RenderChildThreadTurnStatusBatchTextArgs,
): ParentSystemInputSegment[] {
  if (args.lines.length === 1 && args.lines[0]) {
    return buildSingleChildThreadTurnStatusSegments({
      line: args.lines[0],
    });
  }

  const segments: ParentSystemInputSegment[] = [];
  segments.push({ kind: "text", text: "Child thread updates:" });
  args.lines.forEach((line, index) => {
    segments.push({ kind: "text", text: index === 0 ? "\n\n- " : "\n- " });
    segments.push(...buildChildThreadBatchStatusLineSegments({ line }));
  });
  if (args.lines.some((line) => line.item.author?.hasDirectUserInput)) {
    segments.push({
      kind: "text",
      text: `\n\n${CHILD_THREAD_BATCH_DIRECT_USER_GUIDANCE}`,
    });
  }
  if (args.lines.some((line) => line.item.activeWorkflowCount > 0)) {
    segments.push({
      kind: "text",
      text: `\n\n${CHILD_THREAD_BATCH_RUNNING_WORKFLOW_GUIDANCE}`,
    });
  }
  return segments;
}

function buildChildThreadTurnStatusBatchLines(
  args: BuildChildThreadTurnStatusBatchInputArgs,
): ChildThreadTurnStatusBatchLine[] {
  return args.items.map((item) => ({
    item,
    mention: buildParentSystemThreadMention({
      thread: item.childThread,
    }),
  }));
}

function childThreadSubject(
  thread: ChildThreadNotificationSource,
): SystemMessageSubject {
  return {
    kind: "thread",
    threadId: thread.id,
    threadName: parentSystemThreadLabel(thread),
  };
}

function childThreadTurnStatusBatchTaxonomy(
  items: ChildThreadTurnNotificationBatchItem[],
): ParentSystemMessageTaxonomy {
  const outcomes: ChildThreadOutcome[] = items.map((item) => ({
    threadId: item.childThread.id,
    status: item.turnStatus,
    ...(item.author?.hasDirectUserInput
      ? { directUserInput: true as const }
      : {}),
    ...(item.interruption ? { interruption: item.interruption } : {}),
  }));
  const single = items.length === 1 ? items[0] : undefined;
  if (single) {
    return {
      systemMessageKind: childOutcomeSystemMessageKind(single.turnStatus),
      systemMessageSubject: {
        kind: "thread",
        threadId: single.childThread.id,
        threadName: parentSystemThreadLabel(single.childThread),
        outcomes,
      },
    };
  }
  return {
    systemMessageKind: "child-outcome-batch",
    systemMessageSubject: {
      kind: "thread-batch",
      count: items.length,
      outcomes,
    },
  };
}

export function buildChildThreadTurnStatusBatchInput(
  args: BuildChildThreadTurnStatusBatchInputArgs,
): PromptInput[] {
  const lines = buildChildThreadTurnStatusBatchLines(args);
  const renderedText = renderTemplate("systemMessageChildThreadOutcomeBatch", {
    updates: CHILD_THREAD_OUTCOME_BATCH_UPDATES_SLOT,
  });
  return buildParentSystemInputFromTemplateSlot({
    renderedText,
    slot: CHILD_THREAD_OUTCOME_BATCH_UPDATES_SLOT,
    segments: buildChildThreadTurnStatusBatchSegments({ lines }),
  });
}

export function buildChildThreadNeedsAttentionInput(
  args: BuildChildThreadNeedsAttentionInputArgs,
): PromptInput[] {
  const mention = buildParentSystemThreadMention({
    thread: args.childThread,
  });
  const renderedText = renderTemplate(
    "systemMessageChildThreadNeedsAttention",
    {
      blockerSummary: formatChildThreadNeedsAttentionSummary(
        args.blockerSummary,
      ),
      threadMention: CHILD_THREAD_MENTION_SLOT,
    },
  );
  return buildParentSystemInputFromTemplateSlot({
    renderedText,
    slot: CHILD_THREAD_MENTION_SLOT,
    segments: [{ kind: "mention", mention }],
  });
}

function childThreadTurnNotificationLogMessage(
  turnStatus: ThreadEventTurnStatus,
): string {
  switch (turnStatus) {
    case "completed":
      return "Failed to queue parent completed-thread notification";
    case "failed":
      return "Failed to queue parent failed-thread notification";
    case "interrupted":
      return "Failed to queue parent interrupted-thread notification";
    default: {
      const exhaustiveCheck: never = turnStatus;
      return exhaustiveCheck;
    }
  }
}

function mergeChildThreadTurnNotificationItem<
  T extends ChildThreadTurnNotificationBatchItem,
>(items: readonly T[], item: T): T[] {
  const existingIndex = items.findIndex(
    (entry) =>
      entry.childThread.id === item.childThread.id &&
      entry.failureContext === item.failureContext,
  );
  if (existingIndex === -1) {
    return [...items, item];
  }
  const previous = items[existingIndex];
  const merged =
    item.turnStatus === "interrupted" &&
    !item.interruption &&
    previous?.turnStatus === "interrupted" &&
    previous.interruption
      ? { ...item, interruption: previous.interruption }
      : item;
  return items.map((entry, index) =>
    index === existingIndex ? merged : entry,
  );
}

function shouldNotifyChildFailure(
  deps: Pick<LoggedPendingInteractionWorkSessionDeps, "db">,
  threadId: string,
  failedRequestId: string | null,
): boolean {
  if (getThread(deps.db, threadId) === null) return false;
  const failed = loadFailedTurn(deps.db, threadId);
  if ((failed?.request.requestId ?? null) !== failedRequestId) return false;
  if (!failed) return true;
  const retry = getQueuedRetryOfTurnRequest(deps.db, {
    threadId,
    retryOfTurnRequestId: retryChain(failed.request).originalRequestId,
  });
  return retry === null || retry.state === "failed_exhausted";
}

export function reconcileChildThreadRetryNotifications(
  deps: Pick<LoggedPendingInteractionWorkSessionDeps, "db" | "hub">,
  parentThreadId: string,
): void {
  const change = deps.db.transaction(
    (tx) => {
      const row = getPendingCoalescedQueuedThreadMessage(tx, {
        coalesceKey: CHILD_THREAD_TURN_NOTIFICATION_COALESCE_KEY,
        threadId: parentThreadId,
      });
      if (row?.coalesceState == null) return null;
      const previous = childThreadTurnNotificationBatchSchema.parse(
        JSON.parse(row.coalesceState),
      );
      let changed = false;
      const items = previous.flatMap((entry) => {
        const decision = entry.retryDecision;
        if (decision === null || decision.deadline > Date.now()) return [entry];
        changed = true;
        return shouldNotifyChildFailure(
          deps,
          entry.childThread.id,
          decision.requestId,
        )
          ? [{ ...entry, retryDecision: null }]
          : [];
      });
      if (!changed) return null;
      if (items.length === 0) {
        const deleted = deleteCoalescedQueuedThreadMessageInTransaction(
          tx,
          row,
        );
        return deleted === null ? null : { cancelled: true, row: deleted };
      }
      const taxonomy = childThreadTurnStatusBatchTaxonomy(items);
      const updated = updateCoalescedQueuedThreadMessageInTransaction(tx, {
        id: row.id,
        threadId: parentThreadId,
        coalesceState: JSON.stringify(items),
        content: buildChildThreadTurnStatusBatchInput({ items }),
        systemNotice: {
          kind: taxonomy.systemMessageKind,
          subject: taxonomy.systemMessageSubject,
        },
        windowEndsAt: row.sendAt ?? Date.now(),
      });
      return updated === null ? null : { cancelled: false, row: updated };
    },
    { behavior: "immediate" },
  );
  if (change === null) return;
  if (change.cancelled)
    emitPluginMessageCancelled(toThreadQueuedMessage(change.row));
  deps.hub.notifyThread(parentThreadId, ["queue-changed"]);
}

async function queueChildThreadTurnNotificationBatchItem(
  deps: LoggedPendingInteractionWorkSessionDeps,
  args: QueueChildThreadTurnNotificationArgs,
): Promise<void> {
  const failedRequestId =
    args.turnStatus === "failed" && !args.failureContext
      ? (loadFailedTurn(deps.db, args.childThread.id)?.request.requestId ??
        null)
      : null;
  const deadline =
    args.turnStatus === "failed" && !args.failureContext
      ? pluginTurnFailureDeadline(args.childThread.id)
      : null;
  if (
    args.turnStatus === "failed" &&
    !args.failureContext &&
    deadline === null &&
    !shouldNotifyChildFailure(deps, args.childThread.id, failedRequestId)
  )
    return;
  const parentThread = getThread(deps.db, args.parentThreadId);
  if (
    !parentThread ||
    parentThread.archivedAt !== null ||
    parentThread.deletedAt !== null
  ) {
    return;
  }
  const failureReason = getChildThreadFailureReason(deps, args);
  const item: StoredChildThreadTurnNotification = {
    sendAfter: Date.now() + CHILD_THREAD_TURN_NOTIFICATION_BATCH_DELAY_MS,
    retryDecision:
      deadline === null ? null : { deadline, requestId: failedRequestId },
    activeWorkflowCount: getChildThreadActiveWorkflowCount(deps, args),
    author:
      args.author === undefined && args.turnId !== null
        ? getChildThreadTurnAuthor(deps, {
            threadId: args.childThread.id,
            turnId: args.turnId,
            parentThreadId: args.parentThreadId,
          })
        : (args.author ?? null),
    childThread: args.childThread,
    terminalOutput: getChildThreadCompletionOutput(deps, args),
    turnStatus: args.turnStatus,
    ...(args.failureContext ? { failureContext: args.failureContext } : {}),
    ...(failureReason === null ? {} : { failureReason }),
    ...(args.interruption ? { interruption: args.interruption } : {}),
  };
  const execution = await buildExecutionOptions(
    deps,
    {},
    { threadId: parentThread.id },
  );
  const settlement =
    deadline === null ? null : waitForPluginTurnFailed(args.childThread.id);
  const post = (
    merge: (
      previous: StoredChildThreadTurnNotification[] | null,
    ) => StoredChildThreadTurnNotification[] | null,
  ) => {
    const row = postCoalescedSystemNotice<StoredChildThreadTurnNotification[]>(
      deps,
      {
        coalesceKey: CHILD_THREAD_TURN_NOTIFICATION_COALESCE_KEY,
        execution,
        merge: (previous) => {
          const items = merge(previous);
          if (items === null || items.length === 0) return null;
          const taxonomy = childThreadTurnStatusBatchTaxonomy(items);
          return {
            input: buildChildThreadTurnStatusBatchInput({ items }),
            notice: {
              kind: taxonomy.systemMessageKind,
              subject: taxonomy.systemMessageSubject,
            },
            state: items,
            sendAt: Math.max(
              Date.now(),
              ...items.map((entry) =>
                Math.max(entry.sendAfter, entry.retryDecision?.deadline ?? 0),
              ),
            ),
          };
        },
        parseState: (stored) =>
          childThreadTurnNotificationBatchSchema.parse(JSON.parse(stored)),
        threadId: parentThread.id,
        windowMs: 0,
      },
    );
    if (row !== null && row.state === "scheduled" && row.sendAt !== null)
      requestQueuedMessageDispatchAt(deps, row.sendAt);
  };
  post((previous) =>
    mergeChildThreadTurnNotificationItem(previous ?? [], item),
  );
  if (settlement !== null) {
    void settlement
      .then(() => {
        post((previous) =>
          previous === null
            ? null
            : previous.flatMap((entry) => {
                if (
                  entry.childThread.id !== args.childThread.id ||
                  entry.retryDecision?.deadline !== deadline ||
                  entry.retryDecision.requestId !== failedRequestId
                )
                  return [entry];
                return shouldNotifyChildFailure(
                  deps,
                  args.childThread.id,
                  failedRequestId,
                )
                  ? [{ ...entry, retryDecision: null }]
                  : [];
              }),
        );
      })
      .catch((error) => {
        deps.logger.error(
          {
            err: error,
            childThreadId: args.childThread.id,
            parentThreadId: args.parentThreadId,
          },
          "Failed to settle child retry notification",
        );
      });
  }
}

export async function queueChildThreadTurnNotificationBestEffort(
  deps: LoggedPendingInteractionWorkSessionDeps,
  args: QueueChildThreadTurnNotificationArgs,
): Promise<void> {
  try {
    await queueChildThreadTurnNotificationBatchItem(deps, args);
  } catch (error) {
    deps.logger.error(
      {
        childThreadId: args.childThread.id,
        parentThreadId: args.parentThreadId,
        turnStatus: args.turnStatus,
        err: error,
      },
      childThreadTurnNotificationLogMessage(args.turnStatus),
    );
  }
}

export async function queueChildThreadNeedsAttentionNotificationBestEffort(
  deps: LoggedPendingInteractionWorkSessionDeps,
  args: QueueChildThreadNeedsAttentionNotificationArgs,
): Promise<void> {
  try {
    await queueParentSystemMessage(deps, {
      input: buildChildThreadNeedsAttentionInput({
        blockerSummary: args.blockerSummary,
        childThread: args.childThread,
      }),
      parentThreadId: args.parentThreadId,
      systemMessageKind: systemMessageKindForTemplate(
        "systemMessageChildThreadNeedsAttention",
      ),
      systemMessageSubject: childThreadSubject(args.childThread),
    });
  } catch (error) {
    deps.logger.error(
      {
        childThreadId: args.childThread.id,
        parentThreadId: args.parentThreadId,
        err: error,
      },
      "Failed to queue parent needs-attention notification",
    );
  }
}

export async function queueChildThreadRetryCancelledNotificationBestEffort(
  deps: LoggedPendingInteractionWorkSessionDeps,
  entry: ThreadQueuedMessage,
): Promise<void> {
  if (entry.payload.kind !== "retry" || entry.state === "failed_exhausted")
    return;
  const thread = getThread(deps.db, entry.threadId);
  if (
    !thread ||
    thread.status !== "error" ||
    !isParentNotifiableChildThread(thread, "failed")
  )
    return;
  const failed = loadFailedTurn(deps.db, thread.id);
  if (
    !failed ||
    retryChain(failed.request).originalRequestId !==
      entry.payload.retryOfTurnRequestId
  )
    return;
  await queueChildThreadTurnNotificationBestEffort(deps, {
    childThread: thread,
    parentThreadId: thread.parentThreadId,
    turnStatus: "failed",
    turnId: null,
  });
}
