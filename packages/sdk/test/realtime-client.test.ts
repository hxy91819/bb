import { expect, it, vi } from "vitest";
import { createBbSdk } from "../src/core.js";
import { createHttpTransport } from "../src/transport-http.js";
import type { BbRealtimeSocket } from "../src/transport.js";

it("closes a failing socket once even when close reports another error", () => {
  let closes = 0;
  const sockets: BbRealtimeSocket[] = [];
  const sdk = createBbSdk({
    transport: createHttpTransport({
      baseUrl: "http://bb.test",
      runtime: "node",
      websocket: () => {
        const socket: BbRealtimeSocket = {
          close() {
            closes += 1;
            socket.onerror?.();
          },
          onclose: null,
          onerror: null,
          onmessage: null,
          onopen: null,
          readyState: 0,
          send() {},
        };
        sockets.push(socket);
        return socket;
      },
    }),
  });

  const unsubscribe = sdk.subscribe({
    event: "thread:changed",
    callback: () => {},
  });
  const [socket] = sockets;
  expect(socket).toBeDefined();
  expect(() => socket?.onerror?.()).not.toThrow();
  expect(closes).toBe(1);
  unsubscribe();
});

it("reconnects after a first connection fails without a close event", async () => {
  vi.useFakeTimers();
  try {
    const sockets: BbRealtimeSocket[] = [];
    const sdk = createBbSdk({
      transport: createHttpTransport({
        baseUrl: "http://bb.test",
        runtime: "node",
        websocket: () => {
          const socket: BbRealtimeSocket = {
            close() {},
            onclose: null,
            onerror: null,
            onmessage: null,
            onopen: null,
            readyState: 0,
            send() {},
          };
          sockets.push(socket);
          return socket;
        },
      }),
    });

    const unsubscribe = sdk.subscribe({
      event: "thread:changed",
      callback: () => {},
    });
    expect(sockets).toHaveLength(1);
    sockets[0]?.onerror?.();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets.length).toBeGreaterThan(1);
    unsubscribe();
  } finally {
    vi.useRealTimers();
  }
});

it("keeps the timeline change but omits extension event names from subscriptions", () => {
  const socket: BbRealtimeSocket = {
    close() {},
    onclose: null,
    onerror: null,
    onmessage: null,
    onopen: null,
    readyState: 0,
    send() {},
  };
  const sdk = createBbSdk({
    transport: createHttpTransport({
      baseUrl: "http://bb.test",
      runtime: "node",
      websocket: () => socket,
    }),
  });
  const callback = vi.fn();
  const unsubscribe = sdk.subscribe({ event: "thread:changed", callback });
  try {
    socket.onmessage?.({
      data: JSON.stringify({
        type: "changed",
        entity: "thread",
        id: "thr_1",
        changes: ["events-appended"],
        metadata: {
          eventTypes: ["turn/input/delivery", "turn/input/accepted"],
          timelineSequence: 42,
        },
      }),
    });
    expect(callback).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: { eventTypes: ["turn/input/accepted"], timelineSequence: 42 },
      }),
    );
  } finally {
    unsubscribe();
  }
});
