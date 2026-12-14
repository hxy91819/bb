import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

const [project, machine, provider, model] = process.argv.slice(2);
const url = new URL(process.env.BB_SERVER_URL);
assert.ok(
  project &&
    machine &&
    model &&
    ["acp-agy", "acp-cursor-sdk"].includes(provider),
);
const bb = (...args) =>
  JSON.parse(
    execFileSync("bb", [...args, "--json"], {
      encoding: "utf8",
      timeout: 155000,
      maxBuffer: 8000000,
    }),
  );
const log = (id) => bb("thread", "log", id, "--all");
const turn = (e) =>
  e.type === "turn/completed" && e.data.status === "completed";
const replies = (events) =>
  events
    .filter(
      (e) => e.type === "item/completed" && e.data.item.type === "agentMessage",
    )
    .map((e) => e.data.item.text);
function finish(id) {
  bb("thread", "wait", id, "--timeout", "140s");
  const events = log(id);
  const last = events.findLast((e) => e.type === "turn/completed");
  assert.ok(last && turn(last), id);
  return { last, reply: replies(events).at(-1) };
}
const tell = (id, prompt, mode = "auto") =>
  bb("thread", "tell", id, prompt, "--mode", mode);
const token = () => randomBytes(5).toString("hex").toUpperCase();
const first = token(),
  second = token(),
  extra = token();
const remember = (t) =>
  "Remember token " + t + ". Reply only " + t + ". No tools.";
const recall =
  "List only the exact tokens you were asked to remember. No tools.";
const { id } = bb(
  "thread",
  "spawn",
  "--project",
  project,
  "--machine",
  machine,
  "--provider",
  provider,
  "--model",
  model,
  "--permission-mode",
  provider === "acp-agy" ? "full" : "accept-edits",
  "--prompt",
  remember(first),
);
const { last, reply } = finish(id);
assert.ok(last.data.providerCheckpointId && reply.includes(first), id);
tell(id, remember(second));
assert.ok(finish(id).reply.includes(second));
const history = bb(
  "thread",
  "fork",
  id,
  "--source-seq-end",
  String(last.seq),
  "--prompt",
  recall,
).id;
const response = await fetch(
  new URL("/api/v1/plugins/side-chat/rpc/createSideChat", url),
  {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: url.origin },
    body: JSON.stringify({
      sourceThreadId: id,
      sourceSeqEnd: last.seq,
      anchorText: first,
    }),
  },
);
const side = (await response.json()).result.threadId;
tell(side, recall);
for (const branch of [history, side]) {
  const { reply } = finish(branch);
  assert.ok(reply.includes(first) && !reply.includes(second), branch);
}
tell(history, remember(extra));
assert.ok(finish(history).reply.includes(extra));
const tip = bb("thread", "fork", id, "--prompt", recall).id;
tell(id, recall);
for (const branch of [tip, id]) {
  const { reply } = finish(branch);
  assert.ok(
    reply.includes(first) && reply.includes(second) && !reply.includes(extra),
    branch,
  );
}
if (provider === "acp-agy") {
  assert.equal(bb("settings", "usage")[provider].status, "ok");
  const marker = token();
  const before = log(id).at(-1).seq;
  tell(id, "Run sleep 12 in a shell and then reply DONE.");
  await sleep(5000);
  assert.equal(
    tell(id, "Reply " + marker + " exactly once instead.", "steer").mode,
    "steer",
  );
  finish(id);
  const events = log(id).filter((e) => e.seq > before);
  assert.equal(events.filter(turn).length, 1);
  assert.equal(replies(events).join("").split(marker).length, 2);
  const scheduled = token();
  bb(
    "automation",
    "create",
    "--project",
    project,
    "--target-thread",
    id,
    "--provider",
    provider,
    "--model",
    model,
    "--name",
    "Enhanced QA",
    "--in",
    "30s",
    "--prompt",
    "Reply only " + scheduled + ". No tools.",
  );
  for (let n = 0; n < 30 && !replies(log(id)).at(-1)?.includes(scheduled); n++)
    await sleep(4000);
  assert.ok(finish(id).reply.includes(scheduled));
}
console.log("Verified", provider, model, id, history, side, tip);
