import { homedir } from "node:os";
import { defineRpcContract } from "@get-bb/plugin-sdk";
import {
  experimental_defineHostEntry,
  experimental_nativeRootsHostContract,
} from "@get-bb/plugin-sdk/host";
import { resolvePiNativeRoots } from "./native-roots.js";
import { nativeSessionImportHostContract } from "./native-session-import-contract.js";
import {
  listPiSessions,
  listPiSessionSources,
  readPiSessionTranscript,
} from "./native-session-import.js";

export { experimental_providerBridge } from "./bridge/bridge.js";

const piHostContract = defineRpcContract({
  ...experimental_nativeRootsHostContract,
  ...nativeSessionImportHostContract,
});

export default experimental_defineHostEntry({
  contract: piHostContract,
  handlers: {
    resolveNativeRoots: () =>
      resolvePiNativeRoots({ homeDir: homedir(), env: process.env }),
    "nativeSessionImport.sources": () =>
      listPiSessionSources({ env: process.env, homeDir: homedir() }),
    "nativeSessionImport.list": (input) =>
      listPiSessions({
        env: process.env,
        homeDir: homedir(),
        cursor: input.cursor,
        archived: input.archived,
      }),
    "nativeSessionImport.read": (input) =>
      readPiSessionTranscript({
        env: process.env,
        homeDir: homedir(),
        sessionId: input.sessionId,
        cwd: input.cwd,
      }),
  },
});
