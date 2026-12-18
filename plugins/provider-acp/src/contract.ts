import { defineRpcContract } from "@get-bb/plugin-sdk";
import { experimental_nativeRootsHostContract } from "@get-bb/plugin-sdk/host";
import { experimental_acpAgentProbeSchema } from "@get-bb/plugin-sdk/provider-bridge/acp";
import { z } from "zod";
import { nativeSessionImportHostContract } from "./native-session-import-contract.js";

export const acpHostContract = defineRpcContract({
  probeAgent: {
    input: z
      .object({
        cwd: z.string().min(1).optional(),
        command: z.string().min(1),
        args: z.array(z.string()),
        env: z.record(z.string(), z.string()),
      })
      .strict(),
    output: experimental_acpAgentProbeSchema,
  },
  ...experimental_nativeRootsHostContract,
  ...nativeSessionImportHostContract,
});
