#!/usr/bin/env node
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  strict: false,
  options: {
    "permission-mode": { type: "string", default: "bypassPermissions" },
    "dangerously-skip-permissions": { type: "boolean" },
    "allow-dangerously-skip-permissions": { type: "boolean" },
  },
});

if (
  values["permission-mode"] === "bypassPermissions" ||
  values["dangerously-skip-permissions"] ||
  values["allow-dangerously-skip-permissions"]
) {
  process.stderr.write(
    "--dangerously-skip-permissions cannot be used with root/sudo privileges for security reasons\n",
  );
  process.exit(1);
}

for await (const line of createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (message.type !== "control_request") process.exit(1);
  let response;
  switch (message.request.subtype) {
    case "initialize":
      response = {
        account: {},
        commands: [{ name: "simplify", description: "Simplify" }],
        models: [
          {
            value: "claude-fixture",
            displayName: "Fixture",
            description: "Fixture",
          },
        ],
      };
      break;
    case "get_context_usage":
      response = { totalTokens: 1 };
      break;
    default:
      throw new Error(`Unexpected request: ${message.request.subtype}`);
  }
  process.stdout.write(
    `${JSON.stringify({
      type: "control_response",
      response: {
        subtype: "success",
        request_id: message.request_id,
        response,
      },
    })}\n`,
  );
}
