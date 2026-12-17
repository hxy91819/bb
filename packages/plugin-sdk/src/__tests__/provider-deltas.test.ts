import { expect, expectTypeOf, it } from "vitest";
import {
  type ThreadDeltaKind,
  type ThreadDelta,
  type SteeringThreadDeltaKind,
  experimental_steeringThreadDeltaNotificationParamsSchema,
  threadDeltaNotificationParamsSchema,
  threadDeltaSchema,
} from "../provider-bridge.js";

const extensions = [
  {
    kind: "input.delivery",
    clientRequestId: "creq_abcdefghjk",
    delivery: "queued",
  },
  {
    kind: "input.rejected",
    clientRequestId: "creq_abcdefghjk",
    reason: "steer_not_sent",
    message: "Stopped",
  },
];

it("keeps steering extensions out of the default plugin grammar", () => {
  for (const delta of extensions) {
    expect(threadDeltaSchema.safeParse(delta).success).toBe(false);
    expect(
      threadDeltaNotificationParamsSchema.safeParse({
        threadId: "t",
        deltas: [delta],
      }).success,
    ).toBe(false);
  }
});

type Known =
  | "input.accepted"
  | "input.provider"
  | "turn.open"
  | "turn.mainRun"
  | "turn.boundary"
  | "item.open"
  | "item.close"
  | "item.progress"
  | "item.textDelta"
  | "item.textClose"
  | "item.outputDelta"
  | "command.outputSnapshot"
  | "usage"
  | "contextWindow"
  | "context.compacted"
  | "context.cleared"
  | "turn.diff"
  | "thread.started"
  | "thread.identity"
  | "thread.name"
  | "extension.state"
  | "provider.rateLimits"
  | "provider.error"
  | "provider.modelFallback"
  | "provider.warning"
  | "unhandled"
  | "session.ended"
  | "session.reset";

it("accepts an exhaustive 0.6.255 lookup table unchanged", () => {
  expectTypeOf<Record<Known, string>>().toEqualTypeOf<
    Record<ThreadDeltaKind, string>
  >();
  expectTypeOf<ThreadDelta["kind"]>().toEqualTypeOf<Known>();
  expectTypeOf<SteeringThreadDeltaKind>().toEqualTypeOf<
    Known | "input.delivery" | "input.rejected"
  >();
});

it("preserves mixed batches for consumers opting into steering", () => {
  const params = {
    threadId: "t",
    deltas: [{ kind: "turn.open" }, ...extensions],
  };
  expect(
    experimental_steeringThreadDeltaNotificationParamsSchema.parse(params),
  ).toEqual(params);
});
