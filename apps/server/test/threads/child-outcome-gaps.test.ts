import { moveThreadStatus } from "../helpers/thread-status.js";
import {
  getQueuedThreadMessage,
  getThread,
  listQueuedThreadMessages,
} from "@bb/db";
import {
  encodeClientTurnRequestIdNumber,
  threadScope,
  turnScope,
  turnRequestEventDataSchema,
} from "@bb/domain";
import { groupHostDaemonEvents } from "@bb/host-daemon-contract";
import { afterEach, describe, expect, it, vi } from "vitest";
import { retryFailedTurn } from "../../src/services/threads/turn-retry.js";
import {
  finalizeStoppedThread,
  interruptActiveThreadsForHost,
  requestThreadStopForCurrentState,
} from "../../src/services/threads/thread-lifecycle.js";
import { queueChildThreadTurnNotificationBestEffort } from "../../src/services/threads/child-thread-notifications.js";
import { interruptEnvironmentProvisioningForHost } from "../../src/services/environments/environment-engine.js";
import { failThreadProvisioning } from "../../src/services/threads/thread-provisioning-environment.js";
import { recordQueuedMessageDrainFailure } from "../../src/services/threads/queue-drain-failure.js";
import {
  seedQueuedMessage,
  seedEnvironment,
  seedEvent,
  seedHost,
  seedStoredEvent,
  seedThread,
  seedThreadFixture,
  seedThreadRuntimeState,
  seedTurnStarted,
} from "../helpers/seed.js";
import { flushChildThreadNotifications } from "../helpers/child-thread-notification-clock.js";
import { textInput } from "../helpers/prompt-input.js";
import {
  internalAuthHeaders,
  reportQueuedCommandSuccess,
  waitForQueuedCommand,
} from "../helpers/commands.js";
import { withTestHarness, type TestAppHarness } from "../helpers/test-app.js";
import { listEvents } from "@bb/db/testing";

function seedParentAndChild(
  harness: TestAppHarness,
  childStatus: "active" | "starting" | "idle",
) {
  const {
    project,
    environment,
    session,
    thread: parent,
  } = seedThreadFixture(harness);
  seedThreadRuntimeState(harness.deps, {
    threadId: parent.id,
    environmentId: environment.id,
    providerThreadId: "parent-provider-thread",
  });
  const child = seedThread(harness.deps, {
    projectId: project.id,
    environmentId: environment.id,
    parentThreadId: parent.id,
    status: childStatus,
    title: "Worker child",
  });
  return { parent, child, environment, session };
}

function parentSystemRequests(harness: TestAppHarness, parentThreadId: string) {
  return listEvents(harness.db, { threadId: parentThreadId })
    .filter((row) => row.type === "client/turn/requested")
    .map((row) => turnRequestEventDataSchema.parse(JSON.parse(row.data)))
    .filter((data) => data.initiator === "system");
}

afterEach(() => vi.useRealTimers());

async function postChildTurnEvent(
  harness: TestAppHarness,
  args: {
    sessionId: string;
    threadId: string;
    turnId: string;
    status: "completed" | "interrupted" | null;
  },
): Promise<void> {
  const scope = turnScope(args.turnId);
  const response = await harness.app.request("/internal/session/events", {
    method: "POST",
    headers: internalAuthHeaders(harness),
    body: JSON.stringify({
      sessionId: args.sessionId,
      eventGroups: groupHostDaemonEvents([
        {
          threadId: args.threadId,
          event:
            args.status === null
              ? {
                  type: "turn/started",
                  threadId: args.threadId,
                  providerThreadId: "provider-child-turn",
                  scope,
                }
              : {
                  type: "turn/completed",
                  threadId: args.threadId,
                  providerThreadId: "provider-child-turn",
                  scope,
                  status: args.status,
                },
        },
      ]),
    }),
  });
  expect(response.status).toBe(200);
}

async function stopChildAndAwaitCommand(
  harness: TestAppHarness,
  child: Parameters<typeof requestThreadStopForCurrentState>[1],
) {
  requestThreadStopForCurrentState(harness.deps, child);
  return waitForQueuedCommand(
    harness,
    ({ command }) =>
      command.type === "thread.stop" && command.threadId === child.id,
  );
}

describe("child outcomes without provider completion", () => {
  it("keeps a manual Stop silent when it synthesizes an open turn interruption", async () => {
    await withTestHarness(async (harness) => {
      const { parent, child, environment } = seedParentAndChild(
        harness,
        "active",
      );
      seedTurnStarted(harness.deps, {
        environmentId: environment.id,
        threadId: child.id,
        turnId: "child-turn",
      });

      vi.useFakeTimers();
      finalizeStoppedThread(harness.deps, { fence: true, threadId: child.id });
      finalizeStoppedThread(harness.deps, { fence: true, threadId: child.id });
      await vi.advanceTimersByTimeAsync(2_000);

      expect(parentSystemRequests(harness, parent.id)).toHaveLength(0);
      expect(
        listEvents(harness.db, { threadId: child.id }).some(
          (event) =>
            event.type === "turn/completed" &&
            JSON.parse(event.data).status === "interrupted",
        ),
      ).toBe(true);
    });
  });

  it.each([
    { reason: "manual-stop", expectedNotices: 0 },
    { reason: "host-daemon-restarted", expectedNotices: 1 },
  ])(
    "sends $expectedNotices parent notices for a provider interruption after $reason",
    async ({ reason, expectedNotices }) => {
      await withTestHarness(async (harness) => {
        const { parent, child, environment, session } = seedParentAndChild(
          harness,
          "active",
        );
        seedTurnStarted(harness.deps, {
          environmentId: environment.id,
          threadId: child.id,
          turnId: "child-turn",
        });
        seedEvent(harness.deps, {
          threadId: child.id,
          environmentId: environment.id,
          providerThreadId: "provider-child-turn",
          sequence: 2,
          type: "system/thread/interrupted",
          scope: threadScope(),
          data: { reason },
        });

        vi.useFakeTimers();
        const response = await harness.app.request("/internal/session/events", {
          method: "POST",
          headers: internalAuthHeaders(harness),
          body: JSON.stringify({
            sessionId: session.id,
            eventGroups: groupHostDaemonEvents([
              {
                threadId: child.id,
                event: {
                  type: "turn/completed",
                  threadId: child.id,
                  providerThreadId: "provider-child-turn",
                  scope: turnScope("child-turn"),
                  status: "interrupted",
                },
              },
            ]),
          }),
        });
        expect(response.status).toBe(200);
        await vi.advanceTimersByTimeAsync(2_000);
        if (expectedNotices === 1) {
          await vi.waitFor(() =>
            expect(parentSystemRequests(harness, parent.id)).toHaveLength(1),
          );
          expect(
            parentSystemRequests(harness, parent.id)[0]?.systemMessageSubject,
          ).toMatchObject({
            outcomes: [
              {
                threadId: child.id,
                status: "interrupted",
                interruption: { reason: "host-daemon-restarted" },
              },
            ],
          });
        } else {
          expect(parentSystemRequests(harness, parent.id)).toHaveLength(0);
        }
      });
    },
  );

  it("keeps each interruption cause attached to its child in a batch", async () => {
    await withTestHarness(async (harness) => {
      const { parent, child } = seedParentAndChild(harness, "idle");
      const sibling = seedThread(harness.deps, {
        projectId: parent.projectId,
        environmentId: child.environmentId,
        parentThreadId: parent.id,
        status: "idle",
        title: "Sibling child",
      });

      vi.useFakeTimers();
      await queueChildThreadTurnNotificationBestEffort(harness.deps, {
        author: null,
        childThread: child,
        parentThreadId: parent.id,
        turnStatus: "interrupted",
        turnId: null,
        interruption: {
          reason: "host-daemon-restarted",
          cause: "host-connection-lost",
        },
      });
      await queueChildThreadTurnNotificationBestEffort(harness.deps, {
        author: null,
        childThread: child,
        parentThreadId: parent.id,
        turnStatus: "interrupted",
        turnId: null,
      });
      await queueChildThreadTurnNotificationBestEffort(harness.deps, {
        author: null,
        childThread: sibling,
        parentThreadId: parent.id,
        turnStatus: "interrupted",
        turnId: null,
        interruption: { reason: "host-daemon-restarted" },
      });
      await vi.advanceTimersByTimeAsync(2_000);

      await vi.waitFor(() =>
        expect(parentSystemRequests(harness, parent.id)).toHaveLength(1),
      );
      const [notice] = parentSystemRequests(harness, parent.id);
      expect(notice?.systemMessageKind).toBe("child-outcome-batch");
      expect(notice?.systemMessageSubject).toEqual({
        kind: "thread-batch",
        count: 2,
        outcomes: [
          {
            threadId: child.id,
            status: "interrupted",
            interruption: {
              reason: "host-daemon-restarted",
              cause: "host-connection-lost",
            },
          },
          {
            threadId: sibling.id,
            status: "interrupted",
            interruption: { reason: "host-daemon-restarted" },
          },
        ],
      });
      expect(JSON.stringify(notice?.input)).toContain(
        `@thread:${child.id} was interrupted because its host connection was lost`,
      );
      expect(JSON.stringify(notice?.input)).toContain(
        `@thread:${sibling.id} was interrupted because its host daemon restarted`,
      );
    });
  });

  it("names direct user input on a host-interrupted child outcome", async () => {
    await withTestHarness(async (harness) => {
      const { parent, child, environment } = seedParentAndChild(
        harness,
        "active",
      );
      const requestId = encodeClientTurnRequestIdNumber({ value: 1 });
      seedEvent(harness.deps, {
        threadId: child.id,
        environmentId: environment.id,
        sequence: 1,
        type: "client/turn/requested",
        scope: threadScope(),
        data: {
          direction: "outbound",
          requestId,
          source: "tell",
          initiator: "user",
          senderThreadId: null,
          input: textInput("You may delete the old files."),
          target: { kind: "new-turn" },
          request: { method: "turn/start", params: {} },
          execution: {
            model: "gpt-5",
            serviceTier: "default",
            reasoningLevel: "medium",
            permissionMode: "full",
            source: "client/turn/requested",
          },
        },
      });
      seedTurnStarted(harness.deps, {
        environmentId: environment.id,
        threadId: child.id,
        turnId: "child-turn",
        sequence: 2,
      });
      seedEvent(harness.deps, {
        threadId: child.id,
        environmentId: environment.id,
        providerThreadId: "provider-child-turn",
        sequence: 3,
        type: "turn/input/accepted",
        scope: turnScope("child-turn"),
        data: { clientRequestId: requestId },
      });

      vi.useFakeTimers();
      interruptActiveThreadsForHost(harness.deps, {
        hostId: environment.hostId,
        reason: "host-daemon-restarted",
        includeStopping: false,
        resumingThreadIds: new Set(),
      });
      await flushChildThreadNotifications(harness);

      const [notice] = parentSystemRequests(harness, parent.id);
      expect(notice?.systemMessageKind).toBe("child-interrupted");
      expect(notice?.systemMessageSubject).toMatchObject({
        outcomes: [
          {
            threadId: child.id,
            status: "interrupted",
            directUserInput: true,
            interruption: { reason: "host-daemon-restarted" },
          },
        ],
      });
      const noticeText = JSON.stringify(notice?.input);
      expect(noticeText).toContain(
        "This turn included input from the user directly in this thread",
      );
      expect(noticeText).toContain(
        "direct instructions to this thread take precedence",
      );
    });
  });

  it("attributes a retried turn to the original requester", async () => {
    await withTestHarness(async (harness) => {
      const { parent, child, environment } = seedParentAndChild(
        harness,
        "active",
      );
      const originalRequestId = encodeClientTurnRequestIdNumber({ value: 1 });
      const retryRequestId = encodeClientTurnRequestIdNumber({ value: 2 });
      const requestExecution = {
        model: "gpt-5",
        serviceTier: "default",
        reasoningLevel: "medium",
        permissionMode: "full",
        source: "client/turn/requested",
      };
      seedEvent(harness.deps, {
        threadId: child.id,
        environmentId: environment.id,
        sequence: 1,
        type: "client/turn/requested",
        scope: threadScope(),
        data: {
          direction: "outbound",
          requestId: originalRequestId,
          source: "tell",
          initiator: "user",
          senderThreadId: null,
          input: textInput("You may delete the old files."),
          target: { kind: "new-turn" },
          request: { method: "turn/start", params: {} },
          execution: requestExecution,
        },
      });
      seedEvent(harness.deps, {
        threadId: child.id,
        environmentId: environment.id,
        sequence: 2,
        type: "client/turn/requested",
        scope: threadScope(),
        data: {
          direction: "outbound",
          requestId: retryRequestId,
          retryOfRequestId: originalRequestId,
          retryAttempt: 2,
          source: "tell",
          initiator: "system",
          senderThreadId: null,
          input: textInput("You may delete the old files."),
          target: { kind: "new-turn" },
          request: { method: "turn/start", params: {} },
          execution: requestExecution,
        },
      });
      seedTurnStarted(harness.deps, {
        environmentId: environment.id,
        threadId: child.id,
        turnId: "child-turn",
        sequence: 3,
      });
      seedEvent(harness.deps, {
        threadId: child.id,
        environmentId: environment.id,
        providerThreadId: "provider-child-turn",
        sequence: 4,
        type: "turn/input/accepted",
        scope: turnScope("child-turn"),
        data: { clientRequestId: retryRequestId },
      });

      vi.useFakeTimers();
      interruptActiveThreadsForHost(harness.deps, {
        hostId: environment.hostId,
        reason: "host-daemon-restarted",
        includeStopping: false,
        resumingThreadIds: new Set(),
      });
      await flushChildThreadNotifications(harness);

      const [notice] = parentSystemRequests(harness, parent.id);
      expect(notice?.systemMessageSubject).toMatchObject({
        outcomes: [
          { threadId: child.id, status: "interrupted", directUserInput: true },
        ],
      });
      expect(JSON.stringify(notice?.input)).toContain(
        "This turn included input from the user directly in this thread",
      );
    });
  });

  it("still notifies the parent when a stored turn request is malformed", async () => {
    await withTestHarness(async (harness) => {
      const { parent, child, environment } = seedParentAndChild(
        harness,
        "active",
      );
      const requestId = encodeClientTurnRequestIdNumber({ value: 1 });
      seedStoredEvent(harness.deps, {
        threadId: child.id,
        environmentId: environment.id,
        sequence: 1,
        type: "client/turn/requested",
        scope: threadScope(),
        data: {
          direction: "outbound",
          requestId,
          source: "tell",
          senderThreadId: null,
          input: textInput("Delete the old files."),
          target: { kind: "new-turn" },
          request: { method: "turn/start", params: {} },
          execution: {
            model: "gpt-5",
            serviceTier: "default",
            reasoningLevel: "medium",
            permissionMode: "full",
            source: "client/turn/requested",
          },
        },
      });
      seedTurnStarted(harness.deps, {
        environmentId: environment.id,
        threadId: child.id,
        turnId: "child-turn",
        sequence: 2,
      });
      seedEvent(harness.deps, {
        threadId: child.id,
        environmentId: environment.id,
        providerThreadId: "provider-child-turn",
        sequence: 3,
        type: "turn/input/accepted",
        scope: turnScope("child-turn"),
        data: { clientRequestId: requestId },
      });

      vi.useFakeTimers();
      interruptActiveThreadsForHost(harness.deps, {
        hostId: environment.hostId,
        reason: "host-daemon-restarted",
        includeStopping: false,
        resumingThreadIds: new Set(),
      });
      await flushChildThreadNotifications(harness);

      const [notice] = parentSystemRequests(harness, parent.id);
      expect(notice?.systemMessageKind).toBe("child-interrupted");
      expect(notice?.systemMessageSubject).toMatchObject({
        outcomes: [
          {
            threadId: child.id,
            status: "interrupted",
            interruption: { reason: "host-daemon-restarted" },
          },
        ],
      });
      const outcome =
        notice?.systemMessageSubject?.kind === "thread"
          ? notice.systemMessageSubject.outcomes?.[0]
          : undefined;
      expect(outcome).not.toHaveProperty("directUserInput");
      expect(JSON.stringify(notice?.input)).not.toContain(
        "did not initiate that input",
      );
    });
  });

  it("notifies the parent when setup fails before the child starts a turn", async () => {
    await withTestHarness(async (harness) => {
      const { parent, child, environment } = seedParentAndChild(
        harness,
        "starting",
      );

      vi.useFakeTimers();
      failThreadProvisioning(harness.deps, {
        thread: child,
        environmentId: environment.id,
        detail: "Environment setup failed",
      });
      await vi.advanceTimersByTimeAsync(2_000);

      await vi.waitFor(() =>
        expect(parentSystemRequests(harness, parent.id)).toMatchObject([
          { systemMessageKind: "child-failed" },
        ]),
      );
      expect(
        JSON.stringify(parentSystemRequests(harness, parent.id)[0]?.input),
      ).toContain("failed during environment setup before a turn began");
    });
  });

  it("notifies the parent when an environment fails during setup", async () => {
    await withTestHarness(async (harness) => {
      const { parent } = seedParentAndChild(harness, "idle");
      const host = seedHost(harness.deps);
      const environment = seedEnvironment(harness.deps, {
        hostId: host.id,
        projectId: parent.projectId,
        status: "provisioning",
      });
      seedThread(harness.deps, {
        projectId: parent.projectId,
        environmentId: environment.id,
        parentThreadId: parent.id,
        status: "starting",
      });

      vi.useFakeTimers();
      interruptEnvironmentProvisioningForHost(harness.deps, {
        hostId: host.id,
        reason: "Host disconnected during setup",
      });
      await vi.advanceTimersByTimeAsync(2_000);

      await vi.waitFor(() =>
        expect(parentSystemRequests(harness, parent.id)).toMatchObject([
          { systemMessageKind: "child-failed" },
        ]),
      );
    });
  });

  it.each(["inline", "retry"] as const)(
    "notifies once after a queued %s exhausts retries, even if its row is deleted",
    async (kind) => {
      await withTestHarness(async (harness) => {
        const { parent, child, environment } = seedParentAndChild(
          harness,
          kind === "retry" ? "active" : "idle",
        );
        vi.useFakeTimers();
        if (kind === "retry") {
          seedThreadRuntimeState(harness.deps, {
            threadId: child.id,
            environmentId: environment.id,
            providerThreadId: "child-provider",
          });
          moveThreadStatus(harness.deps, {
            threadId: child.id,
            move: "run.failed",
          });
          await retryFailedTurn(harness.deps, {
            thread: getThread(harness.db, child.id)!,
            request: {
              turnRequestId: null,
              sendAt: Date.now() + 60000,
              reason: "Provider overloaded",
            },
          });
        } else {
          seedQueuedMessage(harness.deps, {
            threadId: child.id,
            content: textInput("Continue the child work"),
            waitingOn: { kind: "thread-busy" },
          });
        }
        const row = listQueuedThreadMessages(harness.db, child.id)[0]!;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          recordQueuedMessageDrainFailure(harness.deps, {
            error: new Error("dispatch failed"),
            now: Date.now(),
            row,
            thread: child,
          });
        }
        expect(
          getQueuedThreadMessage(harness.db, row.id)?.nextAttemptAt,
        ).not.toBeNull();
        expect(parentSystemRequests(harness, parent.id)).toHaveLength(0);

        recordQueuedMessageDrainFailure(harness.deps, {
          error: new Error("dispatch failed"),
          now: Date.now(),
          row,
          thread: child,
        });
        await vi.advanceTimersByTimeAsync(2_000);

        expect(
          getQueuedThreadMessage(harness.db, row.id)?.nextAttemptAt,
        ).toBeNull();
        await vi.waitFor(() =>
          expect(parentSystemRequests(harness, parent.id)).toMatchObject([
            { systemMessageKind: "child-failed" },
          ]),
        );
        expect(
          JSON.stringify(parentSystemRequests(harness, parent.id)[0]?.input),
        ).toContain("could not send a queued message after retrying");
        expect(listQueuedThreadMessages(harness.db, parent.id)).toHaveLength(0);
        seedTurnStarted(harness.deps, {
          threadId: parent.id,
          environmentId: environment.id,
          turnId: "parent-notification-turn",
        });
        const response = await harness.app.request(
          `/api/v1/threads/${child.id}/queued-messages/${row.id}`,
          { method: "DELETE" },
        );
        expect(response.status).toBe(200);
        await vi.advanceTimersByTimeAsync(2000);
        expect(parentSystemRequests(harness, parent.id)).toHaveLength(1);
        expect(listQueuedThreadMessages(harness.db, parent.id)).toHaveLength(0);
      });
    },
  );
});

describe("child parent-notification policy", () => {
  it.each([
    { status: "completed", notifiedPolicies: ["auto"] },
    { status: "failed", notifiedPolicies: ["auto", "stuck"] },
  ] as const)(
    "notifies the parent of a $status turn only for $notifiedPolicies children",
    async ({ status, notifiedPolicies }) => {
      await withTestHarness(async (harness) => {
        const {
          project,
          environment,
          session,
          thread: parent,
        } = seedThreadFixture(harness);
        seedThreadRuntimeState(harness.deps, {
          threadId: parent.id,
          environmentId: environment.id,
          providerThreadId: "parent-provider-thread",
        });
        const policies = ["auto", "stuck", "off"] as const;
        const children = policies.map((parentNotifications) => {
          const child = seedThread(harness.deps, {
            projectId: project.id,
            environmentId: environment.id,
            parentThreadId: parent.id,
            parentNotifications,
            status: "active",
            title: `${parentNotifications} child`,
          });
          seedTurnStarted(harness.deps, {
            environmentId: environment.id,
            threadId: child.id,
            turnId: `${parentNotifications}-turn`,
          });
          return { child, parentNotifications };
        });

        vi.useFakeTimers();
        const response = await harness.app.request("/internal/session/events", {
          method: "POST",
          headers: internalAuthHeaders(harness),
          body: JSON.stringify({
            sessionId: session.id,
            eventGroups: groupHostDaemonEvents(
              children.map(({ child, parentNotifications }) => ({
                threadId: child.id,
                event: {
                  type: "turn/completed",
                  threadId: child.id,
                  providerThreadId: `provider-${parentNotifications}`,
                  scope: turnScope(`${parentNotifications}-turn`),
                  status,
                },
              })),
            ),
          }),
        });
        expect(response.status).toBe(200);
        await vi.advanceTimersByTimeAsync(2_000);

        const expectedThreadIds = children
          .filter(({ parentNotifications }) =>
            notifiedPolicies.some((policy) => policy === parentNotifications),
          )
          .map(({ child }) => child.id);
        await vi.waitFor(() =>
          expect(parentSystemRequests(harness, parent.id)).toHaveLength(1),
        );
        const outcomes = parentSystemRequests(harness, parent.id)[0]
          ?.systemMessageSubject;
        expect(outcomes).toMatchObject({
          outcomes: expectedThreadIds.map((threadId) => ({ threadId, status })),
        });
      });
    },
  );
});

describe("child provider failures", () => {
  it("tells the parent why the provider failed the child's turn", async () => {
    await withTestHarness(async (harness) => {
      const { parent, child, environment, session } = seedParentAndChild(
        harness,
        "active",
      );
      seedTurnStarted(harness.deps, {
        environmentId: environment.id,
        threadId: child.id,
        turnId: "refused-turn",
      });
      const refusal =
        "This content was flagged for possible cybersecurity risk. If this seems wrong, try rephrasing your request.";

      vi.useFakeTimers();
      const response = await harness.app.request("/internal/session/events", {
        method: "POST",
        headers: internalAuthHeaders(harness),
        body: JSON.stringify({
          sessionId: session.id,
          eventGroups: groupHostDaemonEvents([
            {
              threadId: child.id,
              event: {
                type: "provider/error",
                threadId: child.id,
                providerThreadId: "provider-child-turn",
                scope: turnScope("refused-turn"),
                message: "Provider error",
                detail: refusal,
                willRetry: false,
                errorInfo: {
                  category: "policy",
                  providerCode: "cyberPolicy",
                  httpStatusCode: null,
                },
              },
            },
            {
              threadId: child.id,
              event: {
                type: "turn/completed",
                threadId: child.id,
                providerThreadId: "provider-child-turn",
                scope: turnScope("refused-turn"),
                status: "failed",
              },
            },
          ]),
        }),
      });
      expect(response.status).toBe(200);
      await vi.advanceTimersByTimeAsync(2_000);

      await vi.waitFor(() =>
        expect(parentSystemRequests(harness, parent.id)).toMatchObject([
          { systemMessageKind: "child-failed" },
        ]),
      );
      const [request] = parentSystemRequests(harness, parent.id);
      const text = request?.input
        .map((part) => (part.type === "text" ? part.text : ""))
        .join("");
      expect(text).toContain(
        `failed: ${refusal} (policy, cyberPolicy).\n\nReview the thread before deciding next steps.`,
      );
    });
  });
});

describe("child turns that end around a stop", () => {
  it("tells the parent about a turn that completes before its stop lands", async () => {
    await withTestHarness(async (harness) => {
      const { parent, child, environment, session } = seedParentAndChild(
        harness,
        "active",
      );
      seedTurnStarted(harness.deps, {
        environmentId: environment.id,
        threadId: child.id,
        turnId: "child-turn",
      });
      await stopChildAndAwaitCommand(harness, child);

      vi.useFakeTimers();
      await postChildTurnEvent(harness, {
        sessionId: session.id,
        threadId: child.id,
        turnId: "child-turn",
        status: "completed",
      });
      await vi.advanceTimersByTimeAsync(2_000);

      await vi.waitFor(() =>
        expect(parentSystemRequests(harness, parent.id)).toHaveLength(1),
      );
      expect(
        parentSystemRequests(harness, parent.id)[0]?.systemMessageSubject,
      ).toMatchObject({
        outcomes: [{ threadId: child.id, status: "completed" }],
      });
    });
  });

  it("keeps the parent silent about a turn the stop was aimed at that starts after it", async () => {
    await withTestHarness(async (harness) => {
      const { parent, child, environment, session } = seedParentAndChild(
        harness,
        "active",
      );
      seedThreadRuntimeState(harness.deps, {
        environmentId: environment.id,
        providerThreadId: "provider-child-aimed",
        threadId: child.id,
      });
      seedTurnStarted(harness.deps, {
        environmentId: environment.id,
        threadId: child.id,
        turnId: "child-turn",
      });
      const stop = await stopChildAndAwaitCommand(harness, child);
      await postChildTurnEvent(harness, {
        sessionId: session.id,
        threadId: child.id,
        turnId: "child-turn",
        status: "interrupted",
      });
      await reportQueuedCommandSuccess(harness, stop, {
        providerCheckpointId: null,
      });
      await postChildTurnEvent(harness, {
        sessionId: session.id,
        threadId: child.id,
        turnId: "late-turn",
        status: null,
      });
      await waitForQueuedCommand(
        harness,
        ({ command }) =>
          command.type === "thread.stop" && command.threadId === child.id,
      );

      vi.useFakeTimers();
      await postChildTurnEvent(harness, {
        sessionId: session.id,
        threadId: child.id,
        turnId: "late-turn",
        status: "interrupted",
      });
      await vi.advanceTimersByTimeAsync(2_000);

      expect(parentSystemRequests(harness, parent.id)).toHaveLength(0);
    });
  });
});
