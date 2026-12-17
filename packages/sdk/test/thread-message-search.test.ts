import { expect, it } from "vitest";
import { createBrowserBbSdk } from "../src/browser.js";

it("gets a page of message matches without a Team or activity request", async () => {
  const requests: URL[] = [];
  const result = {
    total: 26,
    matches: [
      {
        sourceKind: "assistant_message",
        sourceSeq: 8,
        timestamp: 1000,
        text: "中",
        highlightRanges: [{ start: 0, end: 1 }],
      },
    ],
  };
  const sdk = createBrowserBbSdk({
    baseUrl: "http://bb.test",
    fetch: async (input) => {
      requests.push(new URL(input instanceof Request ? input.url : input));
      return Response.json(result);
    },
  });
  expect(
    await sdk.threads.experimental_searchMessages({
      threadId: "thr_a",
      query: "中",
      limit: 25,
      offset: 25,
    }),
  ).toEqual(result);
  expect(requests.map((url) => url.pathname)).toEqual([
    "/api/v1/threads/thr_a/search",
  ]);
  expect(Object.fromEntries(requests[0].searchParams)).toEqual({
    query: "中",
    limit: "25",
    offset: "25",
  });
});
