import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

const contract = defineRpcContract({
  history: {
    input: z.object({ marker: z.string() }),
    output: z.array(z.string()),
  },
});

export default function activate(bb: BbPluginApi) {
  const db = bb.storage.database();
  bb.storage.migrate(db, ["CREATE TABLE log (value TEXT NOT NULL)"]);
  function append(value: string) {
    db.prepare("INSERT INTO log VALUES (?)").run(value);
  }
  append("activate");
  bb.onDispose(() => append("dispose"));
  bb.rpc.register(contract, {
    history({ marker }) {
      append(marker);
      return z
        .array(z.string())
        .parse(
          db.prepare("SELECT value FROM log ORDER BY rowid").pluck().all(),
        );
    },
  });
}
